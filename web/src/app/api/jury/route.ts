import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import type { Hex } from "viem";
import { getJobMetadata, upsertJobMetadata, type StoredJobMetadata } from "@/lib/evidenceStore";
import { computeStrictMajorityOutcome } from "@/lib/juryEvaluator";
import { evaluateRoundWithLiveLlms } from "@/lib/liveJurors";
import { decodeSolanaJobAccount } from "@/lib/solanaCodec";
import {
  anchorDisc,
  computeSolanaVoteCommitment,
  deriveDeterministicSalt,
  loadClusterJurorKeypairs,
  outcomeByte,
  sendAndConfirmHttp,
  u64Le,
} from "@/lib/solanaServer";
import {
  computeEvmVoteCommitment,
  deriveEvmDeterministicSalt,
  EVM_JURY_ESCROW_ABI,
  getEvmClusterClients,
} from "@/lib/evmServer";
import type { AuditEvent, Job, Outcome, Verdict } from "@/services/types";

const ZERO_BYTES32: Hex =
  "0x0000000000000000000000000000000000000000000000000000000000000000";

function parseNumericJobId(jobIdStr: string): bigint {
  const clean = jobIdStr.replace(/^(sol|arc)-/, "");
  if (!/^\d+$/.test(clean)) {
    throw new Error(`Invalid job ID "${jobIdStr}".`);
  }
  return BigInt(clean);
}

function hydrateJobForJury(
  decodedJob: Job,
  meta: StoredJobMetadata | null
): Job {
  if (!meta) return decodedJob;
  return {
    ...decodedJob,
    title: meta.title ?? decodedJob.title,
    description: meta.description ?? decodedJob.description,
    clauses: meta.clauses?.length ? meta.clauses : decodedJob.clauses,
    evidence: {
      ...decodedJob.evidence,
      ...(meta.evidence ?? {}),
    },
    appealBond: decodedJob.appealBond
      ? {
          ...decodedJob.appealBond,
          reason: meta.appealReason ?? decodedJob.appealBond.reason,
          supplementalTestOutput:
            meta.appealSupplementalOutput ?? decodedJob.appealBond.supplementalTestOutput,
          postedBy: meta.appealPostedBy ?? decodedJob.appealBond.postedBy,
        }
      : undefined,
    verdicts: meta.verdicts ?? decodedJob.verdicts,
  };
}

function outcomeUint(outcome: Outcome): number {
  return outcome === "PayProvider" ? 0 : outcome === "RefundClient" ? 1 : 2;
}

async function handleEvmJury(params: {
  jobId: string;
  cluster: string;
  action: "commit" | "reveal" | "run";
  metaKey: string;
}) {
  const numId = parseNumericJobId(params.jobId);
  const { escrowAddress, publicClient, jurors } = getEvmClusterClients(params.cluster);
  const raw = await publicClient.readContract({
    address: escrowAddress,
    abi: EVM_JURY_ESCROW_ABI,
    functionName: "getJob",
    args: [numId],
  });
  if (raw.lane !== 1) {
    return NextResponse.json({ error: "AI Jury only applies to Lane B jobs." }, { status: 400 });
  }

  const targetRound = Number(raw.round) === 0 ? 1 : Number(raw.round);
  if (targetRound !== 1 && targetRound !== 2) {
    return NextResponse.json(
      { error: `Jury rounds are only 1 or 2 (current round: ${targetRound}).` },
      { status: 400 }
    );
  }

  const meta = await getJobMetadata(params.metaKey);
  const baseJob: Job = {
    id: `arc-${numId.toString()}`,
    title: `Arc Escrow #${numId.toString()}`,
    description: `EVM JuryEscrow at ${escrowAddress}`,
    lane: "B_SUBJECTIVE",
    status: raw.status === 3 ? "Disputed" : raw.status === 4 ? "Revealing" : "Settled",
    round: targetRound,
    client: { name: "Client", kind: "human", address: raw.client },
    provider: { name: "Provider", kind: "human", address: raw.provider },
    arbiterAddress: "Arc Arbiter",
    arbiterName: "Arc Arbiter",
    amount: raw.amount,
    clauses: ["On-chain specification clauses."],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    deliverBy: Number(raw.deliverBy) * 1000,
    reviewWindowSeconds: Number(raw.reviewWindow),
    reviewWindowEnds: Number(raw.deliverBy) * 1000,
    proofStatus: "none",
    appealBond:
      raw.appealBondAmount > 0n
        ? {
            amount: raw.appealBondAmount,
            postedBy:
              raw.appealBondPayer.toLowerCase() === raw.client.toLowerCase()
                ? "client"
                : "provider",
            round: targetRound,
            status: "locked",
          }
        : undefined,
    evidence: {
      deliverableSummary: "On-chain deliverable",
      testOutput: "On-chain evidence",
      clientStatement: "Client dispute",
      providerStatement: "Provider response",
    },
    verdicts: [],
  };

  const hydratedJob = hydrateJobForJury(baseJob, meta);
  const panelSize = targetRound === 1 ? 3 : 5;
  const cachedRound = (meta?.verdicts ?? []).filter(
    (v) => v.round === targetRound && v.outcome
  );
  const evaluated =
    cachedRound.length === panelSize
      ? { verdicts: cachedRound, liveCount: 0 }
      : await evaluateRoundWithLiveLlms(hydratedJob, targetRound);

  const existingVerdicts = (meta?.verdicts ?? []).filter((v) => v.round !== targetRound);
  const newEvents: AuditEvent[] = [];

  if (params.action === "commit" || params.action === "run") {
    for (let i = 0; i < panelSize; i++) {
      const juror = jurors[i];
      const existingComm = await publicClient.readContract({
        address: escrowAddress,
        abi: EVM_JURY_ESCROW_ABI,
        functionName: "voteCommitments",
        args: [numId, targetRound, juror.account.address],
      });
      if (existingComm !== ZERO_BYTES32) continue;

      const v = evaluated.verdicts[i];
      const outcome = v.outcome ?? "RefundClient";
      const salt = deriveEvmDeterministicSalt(juror.privateKey, numId, targetRound);
      const commitment = computeEvmVoteCommitment({
        jobId: numId,
        round: targetRound,
        juror: juror.account.address,
        outcome,
        salt,
      });
      const txHash = await juror.walletClient.writeContract({
        address: escrowAddress,
        abi: EVM_JURY_ESCROW_ABI,
        functionName: "commitVote",
        args: [numId, targetRound, commitment],
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      newEvents.push({
        id: `${hydratedJob.id}-commit-r${targetRound}-${i}-${Date.now()}`,
        jobId: hydratedJob.id,
        type: "VoteCommitted",
        timestamp: Date.now(),
        txHash,
        actor: v.vendor,
        details: `Round ${targetRound}: ${v.vendor} committed keccak256 vote on Arc.`,
      });
    }

    if (params.action === "commit") {
      const sealed: Verdict[] = evaluated.verdicts.map((v) => ({
        ...v,
        state: "sealed",
      }));
      await upsertJobMetadata(params.metaKey, {
        verdicts: [...existingVerdicts, ...sealed],
        extraEvents: newEvents,
      });
      return NextResponse.json({
        ok: true,
        round: targetRound,
        phase: "committed",
        liveCount: evaluated.liveCount,
      });
    }
  }

  if (params.action === "reveal" || params.action === "run") {
    for (let i = 0; i < panelSize; i++) {
      const juror = jurors[i];
      const alreadyRev = await publicClient.readContract({
        address: escrowAddress,
        abi: EVM_JURY_ESCROW_ABI,
        functionName: "hasRevealed",
        args: [numId, targetRound, juror.account.address],
      });
      if (alreadyRev) continue;

      const v = evaluated.verdicts[i];
      if (v.state === "no_reveal" || !v.outcome) continue;
      const salt = deriveEvmDeterministicSalt(juror.privateKey, numId, targetRound);
      const outputHash = ("0x" +
        createHash("sha256")
          .update(v.rationale || `${hydratedJob.id}-${targetRound}-${i}`)
          .digest("hex")) as Hex;
      const txHash = await juror.walletClient.writeContract({
        address: escrowAddress,
        abi: EVM_JURY_ESCROW_ABI,
        functionName: "revealVote",
        args: [numId, targetRound, outcomeUint(v.outcome), salt, outputHash],
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      newEvents.push({
        id: `${hydratedJob.id}-reveal-r${targetRound}-${i}-${Date.now()}`,
        jobId: hydratedJob.id,
        type: "VoteRevealed",
        timestamp: Date.now(),
        txHash,
        actor: v.vendor,
        details: `Round ${targetRound}: ${v.vendor} revealed ${v.outcome} on Arc.`,
      });
    }

    const roundState = await publicClient.readContract({
      address: escrowAddress,
      abi: EVM_JURY_ESCROW_ABI,
      functionName: "getRoundState",
      args: [numId, targetRound],
    });
    let rulingReasonPatch: string | undefined;
    if (roundState.commitCount > 0 && roundState.revealCount === roundState.commitCount) {
      const finHash = await jurors[0].walletClient.writeContract({
        address: escrowAddress,
        abi: EVM_JURY_ESCROW_ABI,
        functionName: "finalizeRound",
        args: [numId],
      });
      await publicClient.waitForTransactionReceipt({ hash: finHash });
      const majority = computeStrictMajorityOutcome(evaluated.verdicts);
      rulingReasonPatch = majority
        ? `Round ${targetRound} majority selected ${majority}.`
        : `Round ${targetRound} produced no strict majority and escalated.`;
      newEvents.push({
        id: `${hydratedJob.id}-fin-r${targetRound}-${Date.now()}`,
        jobId: hydratedJob.id,
        type: "RoundFinalized",
        timestamp: Date.now(),
        txHash: finHash,
        actor: "EscrowVault",
        details: rulingReasonPatch,
      });
    }

    await upsertJobMetadata(params.metaKey, {
      verdicts: [...existingVerdicts, ...evaluated.verdicts],
      ...(rulingReasonPatch ? { rulingReason: rulingReasonPatch } : {}),
      extraEvents: newEvents,
    });
  }

  return NextResponse.json({
    ok: true,
    round: targetRound,
    phase: "revealed",
    liveCount: evaluated.liveCount,
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      jobId?: string;
      cluster?: string;
      action?: "commit" | "reveal" | "run";
      metaKey?: string;
    };
    if (!body?.jobId) {
      return NextResponse.json({ error: "Missing jobId." }, { status: 400 });
    }
    const cluster = body.cluster || "solana-localnet";
    const action = body.action || "run";
    const numId = parseNumericJobId(body.jobId);
    const metaKey = body.metaKey || `${cluster}:${numId.toString()}`;

    if (cluster.startsWith("arc-")) {
      return await handleEvmJury({ jobId: body.jobId, cluster, action, metaKey });
    }

    const { connection, programId, jurors } = await loadClusterJurorKeypairs(cluster);
    const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("config")], programId);
    const [jobPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("job"), u64Le(numId)],
      programId
    );

    const jobInfo = await connection.getAccountInfo(jobPda);
    if (!jobInfo) {
      return NextResponse.json({ error: `Solana Job #${numId} not found.` }, { status: 404 });
    }

    const decoded = decodeSolanaJobAccount(jobPda, jobInfo.data);
    if (decoded.lane !== "B_SUBJECTIVE") {
      return NextResponse.json({ error: "AI Jury only applies to Lane B jobs." }, { status: 400 });
    }

    const meta = await getJobMetadata(metaKey);
    const hydratedJob = hydrateJobForJury(decoded.job, meta);
    const targetRound = decoded.round === 0 ? 1 : decoded.round;
    if (targetRound !== 1 && targetRound !== 2) {
      return NextResponse.json(
        { error: `Jury rounds are only 1 or 2 (current round: ${targetRound}).` },
        { status: 400 }
      );
    }

    const panelSize = targetRound === 1 ? 3 : 5;
    const cachedRound = (meta?.verdicts ?? []).filter(
      (v) => v.round === targetRound && v.outcome
    );
    const evaluated =
      cachedRound.length === panelSize
        ? { verdicts: cachedRound, liveCount: 0 }
        : await evaluateRoundWithLiveLlms(hydratedJob, targetRound);

    const existingVerdicts = (meta?.verdicts ?? []).filter((v) => v.round !== targetRound);
    const newEvents: AuditEvent[] = [];

    if (action === "commit" || action === "run") {
      const commitDisc = anchorDisc("commit_vote");
      for (let i = 0; i < panelSize; i++) {
        const alreadyCommitted = decoded.commitments[i].some((b) => b !== 0);
        if (alreadyCommitted) continue;

        const v = evaluated.verdicts[i];
        const outcome = v.outcome ?? "RefundClient";
        const jurorKp = jurors[i];
        const salt = deriveDeterministicSalt(jurorKp.secretKey, numId, targetRound);
        const commitment = computeSolanaVoteCommitment({
          jobId: numId,
          round: targetRound,
          jurorPubkey: jurorKp.publicKey,
          outcome,
          salt,
        });

        const ix = new TransactionInstruction({
          programId,
          keys: [
            { pubkey: jurorKp.publicKey, isSigner: true, isWritable: false },
            { pubkey: configPda, isSigner: false, isWritable: false },
            { pubkey: jobPda, isSigner: false, isWritable: true },
          ],
          data: Buffer.concat([commitDisc, Buffer.from([targetRound]), Buffer.from(commitment)]),
        });
        const sig = await sendAndConfirmHttp(connection, new Transaction().add(ix), [jurorKp]);
        newEvents.push({
          id: `${hydratedJob.id}-commit-r${targetRound}-${i}-${Date.now()}`,
          jobId: hydratedJob.id,
          type: "VoteCommitted",
          timestamp: Date.now(),
          txHash: sig,
          actor: v.vendor,
          details: `Round ${targetRound}: ${v.vendor} committed SHA-256 vote on Solana.`,
        });
      }

      if (action === "commit") {
        const sealed: Verdict[] = evaluated.verdicts.map((v) => ({
          ...v,
          state: "sealed",
        }));
        await upsertJobMetadata(metaKey, {
          verdicts: [...existingVerdicts, ...sealed],
          extraEvents: newEvents,
        });
        return NextResponse.json({
          ok: true,
          round: targetRound,
          phase: "committed",
          liveCount: evaluated.liveCount,
        });
      }
    }

    if (action === "reveal" || action === "run") {
      const freshInfo = await connection.getAccountInfo(jobPda);
      const freshDecoded = freshInfo ? decodeSolanaJobAccount(jobPda, freshInfo.data) : decoded;
      const revealDisc = anchorDisc("reveal_vote");

      for (let i = 0; i < panelSize; i++) {
        if (freshDecoded.revealed[i]) continue;
        const v = evaluated.verdicts[i];
        if (v.state === "no_reveal" || !v.outcome) continue;

        const jurorKp = jurors[i];
        const salt = deriveDeterministicSalt(jurorKp.secretKey, numId, targetRound);
        const outputHash = createHash("sha256")
          .update(v.rationale || `${hydratedJob.id}-${targetRound}-${i}`)
          .digest();

        const ix = new TransactionInstruction({
          programId,
          keys: [
            { pubkey: jurorKp.publicKey, isSigner: true, isWritable: false },
            { pubkey: configPda, isSigner: false, isWritable: false },
            { pubkey: jobPda, isSigner: false, isWritable: true },
          ],
          data: Buffer.concat([
            revealDisc,
            Buffer.from([targetRound, outcomeByte(v.outcome)]),
            Buffer.from(salt),
            outputHash,
          ]),
        });
        const sig = await sendAndConfirmHttp(connection, new Transaction().add(ix), [jurorKp]);
        newEvents.push({
          id: `${hydratedJob.id}-reveal-r${targetRound}-${i}-${Date.now()}`,
          jobId: hydratedJob.id,
          type: "VoteRevealed",
          timestamp: Date.now(),
          txHash: sig,
          actor: v.vendor,
          details: `Round ${targetRound}: ${v.vendor} revealed ${v.outcome} on Solana.`,
        });
      }

      const afterRevealInfo = await connection.getAccountInfo(jobPda);
      const afterReveal = afterRevealInfo
        ? decodeSolanaJobAccount(jobPda, afterRevealInfo.data)
        : freshDecoded;
      let rulingReasonPatch: string | undefined;

      if (
        afterReveal.commitCount > 0 &&
        afterReveal.revealCount === afterReveal.commitCount &&
        !afterReveal.hasRuling
      ) {
        const cfgInfo = await connection.getAccountInfo(configPda);
        if (cfgInfo) {
          const usdcMint = new PublicKey(cfgInfo.data.subarray(8 + 32, 8 + 64));
          const [vaultPda] = PublicKey.findProgramAddressSync(
            [Buffer.from("vault"), u64Le(numId)],
            programId
          );
          const signerKp = jurors[0];
          const clientAta = getAssociatedTokenAddressSync(usdcMint, afterReveal.client);
          const providerAta = getAssociatedTokenAddressSync(usdcMint, afterReveal.provider);
          const finIx = new TransactionInstruction({
            programId,
            keys: [
              { pubkey: signerKp.publicKey, isSigner: true, isWritable: false },
              { pubkey: configPda, isSigner: false, isWritable: true },
              { pubkey: usdcMint, isSigner: false, isWritable: false },
              { pubkey: jobPda, isSigner: false, isWritable: true },
              { pubkey: vaultPda, isSigner: false, isWritable: true },
              { pubkey: clientAta, isSigner: false, isWritable: true },
              { pubkey: providerAta, isSigner: false, isWritable: true },
              { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
            ],
            data: anchorDisc("finalize_round"),
          });
          const finTx = new Transaction().add(
            createAssociatedTokenAccountIdempotentInstruction(
              signerKp.publicKey,
              clientAta,
              afterReveal.client,
              usdcMint
            ),
            createAssociatedTokenAccountIdempotentInstruction(
              signerKp.publicKey,
              providerAta,
              afterReveal.provider,
              usdcMint
            ),
            finIx
          );
          const finSig = await sendAndConfirmHttp(connection, finTx, [signerKp]);
          const majority = computeStrictMajorityOutcome(evaluated.verdicts);
          rulingReasonPatch = majority
            ? `Round ${targetRound} majority selected ${majority}. Appeal window open.`
            : `Round ${targetRound} produced no strict majority and escalated.`;
          newEvents.push({
            id: `${hydratedJob.id}-fin-r${targetRound}-${Date.now()}`,
            jobId: hydratedJob.id,
            type: "RoundFinalized",
            timestamp: Date.now(),
            txHash: finSig,
            actor: "EscrowVault",
            details: rulingReasonPatch,
          });
        }
      }

      await upsertJobMetadata(metaKey, {
        verdicts: [...existingVerdicts, ...evaluated.verdicts],
        ...(rulingReasonPatch ? { rulingReason: rulingReasonPatch } : {}),
        extraEvents: newEvents,
      });
    }

    return NextResponse.json({
      ok: true,
      round: targetRound,
      phase: "revealed",
      liveCount: evaluated.liveCount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run AI jury." },
      { status: 500 }
    );
  }
}
