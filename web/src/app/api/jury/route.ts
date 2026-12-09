import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { getJobMetadata, upsertJobMetadata } from "@/lib/evidenceStore";
import {
  buildCommittedPanel,
  computeStrictMajorityOutcome,
  evaluateRevealedRound,
} from "@/lib/juryEvaluator";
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
import type { AuditEvent, Job } from "@/services/types";

function parseNumericJobId(jobIdStr: string): bigint {
  const clean = jobIdStr.replace(/^sol-/, "");
  if (!/^\d+$/.test(clean)) {
    throw new Error(`Invalid Solana job ID "${jobIdStr}".`);
  }
  return BigInt(clean);
}

function hydrateJobForJury(
  decodedJob: Job,
  meta: Awaited<ReturnType<typeof getJobMetadata>>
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
    const panelCommitted = buildCommittedPanel(hydratedJob.id, targetRound);
    const evaluatedVerdicts = evaluateRevealedRound(hydratedJob, panelCommitted, targetRound);

    const existingVerdicts = (meta?.verdicts ?? []).filter((v) => v.round !== targetRound);
    const newEvents: AuditEvent[] = [];

    if (action === "commit" || action === "run") {
      const commitDisc = anchorDisc("commit_vote");
      for (let i = 0; i < panelSize; i++) {
        const alreadyCommitted = decoded.commitments[i].some((b) => b !== 0);
        if (alreadyCommitted) continue;

        const v = evaluatedVerdicts[i];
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
          actor: panelCommitted[i].vendor,
          details: `Round ${targetRound}: ${panelCommitted[i].vendor} committed SHA-256 vote on Solana.`,
        });
      }

      if (action === "commit") {
        await upsertJobMetadata(metaKey, {
          verdicts: [...existingVerdicts, ...panelCommitted],
          extraEvents: newEvents,
        });
        return NextResponse.json({ ok: true, round: targetRound, phase: "committed" });
      }
    }

    if (action === "reveal" || action === "run") {
      // Re-read on-chain state in case commits just landed
      const freshInfo = await connection.getAccountInfo(jobPda);
      const freshDecoded = freshInfo ? decodeSolanaJobAccount(jobPda, freshInfo.data) : decoded;
      const revealDisc = anchorDisc("reveal_vote");

      for (let i = 0; i < panelSize; i++) {
        if (freshDecoded.revealed[i]) continue;
        const v = evaluatedVerdicts[i];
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
      const afterReveal = afterRevealInfo ? decodeSolanaJobAccount(jobPda, afterRevealInfo.data) : freshDecoded;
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
          const majority = computeStrictMajorityOutcome(evaluatedVerdicts);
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
        verdicts: [...existingVerdicts, ...evaluatedVerdicts],
        ...(rulingReasonPatch ? { rulingReason: rulingReasonPatch } : {}),
        extraEvents: newEvents,
      });
    }

    return NextResponse.json({ ok: true, round: targetRound, phase: "revealed" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run Solana AI jury." },
      { status: 500 }
    );
  }
}
