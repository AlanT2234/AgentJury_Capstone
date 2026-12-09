import { deterministicHex } from "@/lib/format";
import type { AuditEvent, Job } from "@/services/types";

export const DEMO_ARBITER = {
  name: "Maya Lin (Commercial Tech Arbiter)",
  address: "0xA1b2C3d4E5f60718293a4B5c6D7e8F9012345678",
};

export const JURY_PANEL_POOL = [
  { jurorId: "juror-anthropic", vendor: "Anthropic", model: "Claude Sonnet", version: "4.5" },
  { jurorId: "juror-openai", vendor: "OpenAI", model: "GPT-4o", version: "2024-11" },
  { jurorId: "juror-google", vendor: "Google", model: "Gemini Pro", version: "2.5" },
  { jurorId: "juror-mistral", vendor: "Mistral", model: "Mistral Large", version: "24.11" },
  { jurorId: "juror-cohere", vendor: "Cohere", model: "Command A", version: "03-2025" },
] as const;

export function createSeedData(nowMs = Date.now()): {
  jobs: Job[];
  eventsByJob: Record<string, AuditEvent[]>;
} {
  const hr = 3_600_000;
  const day = 86_400_000;

  const jobs: Job[] = [
    // 1. Created
    {
      id: "job-101",
      title: "Sentiment Classifier Fine-Tuning on Legal Briefs",
      description:
        "Fine-tune a binary sentiment & risk-flagging model for commercial contract clauses. Accuracy is verified privately via a 64-sample zero-knowledge holdout check.",
      lane: "A_OBJECTIVE",
      status: "Created",
      round: 0,
      client: {
        name: "LexFlow AI",
        kind: "agent",
        address: "0x71C95911E9a5D330f4D621842EC243EE1343292e",
      },
      provider: {
        name: "FinetuneLab",
        kind: "company",
        address: "0x3B9c4F2A8E11D0b27fA44C889120e45D19C7e311",
      },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: 1_200_000_000n, // 1,200 USDC
      clauses: [
        "Deliver model weights and reproducible inference entrypoint.",
        "Achieve at least 92.0% accuracy on the committed 64-sample private test set.",
        "Output deterministic predictions hash prior to label reveal.",
      ],
      createdAt: nowMs - 2 * hr,
      updatedAt: nowMs - 2 * hr,
      deliverBy: nowMs + 5 * day,
      reviewWindowSeconds: 48 * 3600,
      reviewWindowEnds: nowMs + 7 * day,
      labelsCommitment: deterministicHex("job-101-labels"),
      thresholdBps: 9200,
      testSetSize: 64,
      proofStatus: "none",
      evidence: {
        deliverableSummary: "Awaiting escrow funding and model delivery.",
        testOutput: "No test output submitted yet.",
        clientStatement: "Escrow created; funding queued by LexFlow treasury.",
        providerStatement: "Ready to begin training once escrow is funded.",
      },
      verdicts: [],
    },

    // 2. Funded, awaiting delivery
    {
      id: "job-102",
      title: "Smart Contract Gas Optimization Report",
      description:
        "Audit the EscrowVault Solidity contracts and provide concrete gas-reduction patches with before/after Foundry benchmarks.",
      lane: "B_SUBJECTIVE",
      status: "Funded",
      round: 0,
      client: {
        name: "ArcTreasury",
        kind: "company",
        address: "0x49aB772C01f5A9D3e1123490ABcDEF0192837465",
      },
      provider: {
        name: "AuditBot-v4",
        kind: "agent",
        address: "0x99dE1234FaBc5678DeF90123AbCd4567Ef890123",
      },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: 2_500_000_000n, // 2,500 USDC
      clauses: [
        "Document at least 5 actionable gas optimizations across storage packing and calldata usage.",
        "Include runnable Foundry diff benchmarks with zero broken invariant tests.",
        "Provide a plain-English risk assessment for every suggested change.",
        "Deliver report in Markdown plus git patch bundle.",
      ],
      createdAt: nowMs - 1 * day,
      updatedAt: nowMs - 18 * hr,
      deliverBy: nowMs + 3 * day,
      reviewWindowSeconds: 72 * 3600,
      reviewWindowEnds: nowMs + 6 * day,
      proofStatus: "none",
      evidence: {
        deliverableSummary: "Funded in escrow. Provider is actively preparing the audit patch.",
        testOutput: "Pending delivery.",
        clientStatement: "2,500 USDC locked in EscrowVault.",
        providerStatement: "Foundry profiler running on settlement paths; delivery on track.",
      },
      verdicts: [],
    },

    // 3. Delivered, review window running
    {
      id: "job-103",
      title: "Enterprise Onboarding Guide & API Walkthrough",
      description:
        "Write an interactive developer onboarding guide covering webhook verification, idempotency keys, and error recovery.",
      lane: "B_SUBJECTIVE",
      status: "Delivered",
      round: 0,
      client: {
        name: "Elena Vance",
        kind: "human",
        address: "0x22E81009bA34c112F90123456789aBcDeF012399",
      },
      provider: {
        name: "DocuCraft Studio",
        kind: "company",
        address: "0x66F10022cC8901aB23456789CdEf0123456789Aa",
      },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: 850_000_000n, // 850 USDC
      clauses: [
        "Cover webhook HMAC verification with TypeScript and Python examples.",
        "Include retry/backoff guidance and a clear troubleshooting table.",
        "Match calm, concise technical tone without marketing fluff.",
      ],
      createdAt: nowMs - 4 * day,
      updatedAt: nowMs - 10 * hr,
      deliverBy: nowMs + 1 * day,
      reviewWindowSeconds: 48 * 3600,
      reviewWindowEnds: nowMs + 38 * hr,
      deliverableHash: deterministicHex("job-103-deliverable-v1"),
      proofStatus: "none",
      evidence: {
        deliverableSummary:
          "Submitted 4,200-word Markdown guide with runnable TypeScript/Python HMAC snippets, sequence diagram, and 12 error-code rows.",
        artifactUri: "ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
        deliverableContent:
          "# Webhook Verification Guide\n\n- `verifyHmac(rawBody, sigHeader, secret)` using `crypto.timingSafeEqual`\n- Exponential backoff + jitter table (100ms base, 5 retries)\n- Troubleshooting matrix for 401/409/429 responses.",
        testOutput:
          "Markdown link-checker passed (24/24 internal links valid); code snippets linted.",
        clientStatement: "Reviewing technical accuracy of Python retry snippet before approving.",
        providerStatement: "All three clauses addressed; delivered 34 hours ahead of deadline.",
      },
      verdicts: [],
    },

    // 4. Settled by approval (happy path)
    {
      id: "job-104",
      title: "Synthetic Invoice Dataset Labeling (2,000 rows)",
      description:
        "Label 2,000 synthetic B2B invoice extracts with normalized tax IDs, line-item totals, and currency codes.",
      lane: "A_OBJECTIVE",
      status: "Settled",
      round: 0,
      client: {
        name: "LedgerPulse",
        kind: "company",
        address: "0x88A12345bCd67890Ef1234567890aBcDeF112233",
      },
      provider: {
        name: "DataMint Ops",
        kind: "company",
        address: "0x55B98765FeD43210Ba9876543210fEdCbA445566",
      },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: 600_000_000n, // 600 USDC
      clauses: [
        "Return strict JSONL matching invoice-v2 schema.",
        "Pass >= 95.0% accuracy against the 64-sample holdout commitment.",
      ],
      createdAt: nowMs - 8 * day,
      updatedAt: nowMs - 5 * day,
      deliverBy: nowMs - 6 * day,
      reviewWindowSeconds: 48 * 3600,
      reviewWindowEnds: nowMs - 4 * day,
      deliverableHash: deterministicHex("job-104-deliverable"),
      labelsCommitment: deterministicHex("job-104-labels"),
      predictionsCommitment: deterministicHex("job-104-preds"),
      thresholdBps: 9500,
      testSetSize: 64,
      proofStatus: "none",
      ruling: "PayProvider",
      rulingReason: "Client approved deliverable during the review window (happy path).",
      evidence: {
        deliverableSummary: "2,000 JSONL rows delivered with checksum manifest.",
        artifactUri: "ipfs://bafybeihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku",
        deliverableContent:
          '{"invoice_id":"INV-0001","tax_id":"US-94-3310291","total_cents":48200,"currency":"USD"}\n... (2,000 rows validated against invoice-v2 schema)',
        testOutput: "Schema validator: 2,000/2,000 rows valid.",
        clientStatement: "Spot-checks look clean. Approved for immediate payout.",
        providerStatement: "Delivery verified and settled.",
      },
      verdicts: [],
    },

    // 5. Lane A: proof passed, provider paid
    {
      id: "job-105",
      title: "Fraud Detection Model Evaluation (64-sample holdout)",
      description:
        "Train a lightweight gradient-boosted classifier for card-not-present chargeback scoring against an encrypted 64-sample holdout.",
      lane: "A_OBJECTIVE",
      status: "Settled",
      round: 0,
      client: {
        name: "Meridian Risk",
        kind: "company",
        address: "0x14D00011aaBBccDDeeFF00112233445566778899",
      },
      provider: {
        name: "Sentinel-ML",
        kind: "agent",
        address: "0x77E99887766554433221100FeEdDcCbBaA123456",
      },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: 3_200_000_000n, // 3,200 USDC
      clauses: [
        "Submit predictions commitment for the 64-sample holdout set.",
        "Meet or exceed the 90.0% accuracy threshold verified by ZK proof.",
      ],
      createdAt: nowMs - 7 * day,
      updatedAt: nowMs - 2 * day,
      deliverBy: nowMs - 4 * day,
      reviewWindowSeconds: 48 * 3600,
      reviewWindowEnds: nowMs - 3 * day,
      proofWindowEnds: nowMs - 2 * day,
      deliverableHash: deterministicHex("job-105-deliverable"),
      labelsCommitment: deterministicHex("job-105-labels"),
      predictionsCommitment: deterministicHex("job-105-preds"),
      thresholdBps: 9000,
      testSetSize: 64,
      proofStatus: "verified",
      proofResult: "Passed",
      ruling: "PayProvider",
      rulingReason:
        "Zero-knowledge proof verified that predictions met the agreed accuracy threshold. Provider paid automatically.",
      evidence: {
        deliverableSummary:
          "Model artifact + predictions Merkle root committed prior to dispute evaluation.",
        artifactUri: "ipfs://bafybeifx7yeb55armcsxwwitkymga5xf53dxiarykms3ygqicordc3b4pe",
        deliverableContent:
          "model.onnx (14.2 MB) + predictions_64.json (64 binary predictions committed to predictionsCommitment).",
        testOutput:
          "ZK circuit verified commitment match; exact accuracy remains private (revealed: Passed).",
        clientStatement:
          "Objected to trigger formal ZK threshold verification against private holdout labels.",
        providerStatement:
          "Predictions commitment matches delivered binary; awaiting ZK proof verification.",
      },
      verdicts: [],
    },

    // 6. Lane A: proof failed, client refunded
    {
      id: "job-106",
      title: "OCR Receipt Extraction Accuracy Benchmark",
      description:
        "Build a receipt line-item parser evaluated against 64 redacted merchant receipts held privately by the client.",
      lane: "A_OBJECTIVE",
      status: "Settled",
      round: 0,
      client: {
        name: "ReceiptZero",
        kind: "company",
        address: "0x91C3344556677889900aAbBcCdDeEfF112233445",
      },
      provider: {
        name: "VisionPipe-7",
        kind: "agent",
        address: "0x62F4455667788990011bBcCdDeEfF22334455667",
      },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: 1_500_000_000n, // 1,500 USDC
      clauses: [
        "Extract merchant total and tax fields for all 64 test receipts.",
        "Pass >= 94.0% exact-match accuracy threshold via zero-knowledge proof.",
      ],
      createdAt: nowMs - 6 * day,
      updatedAt: nowMs - 1 * day,
      deliverBy: nowMs - 3 * day,
      reviewWindowSeconds: 48 * 3600,
      reviewWindowEnds: nowMs - 2 * day,
      proofWindowEnds: nowMs - 1 * day,
      deliverableHash: deterministicHex("job-106-deliverable"),
      labelsCommitment: deterministicHex("job-106-labels"),
      predictionsCommitment: deterministicHex("job-106-preds"),
      thresholdBps: 9400,
      testSetSize: 64,
      proofStatus: "verified",
      proofResult: "Failed",
      ruling: "RefundClient",
      rulingReason:
        "Zero-knowledge proof verified that predictions fell below the agreed threshold. Client refunded in full.",
      evidence: {
        deliverableSummary:
          "Dockerized OCR service + 64 predictions commitment uploaded before deadline.",
        artifactUri: "ipfs://bafybeiemxf5abjwjbikoz4mc3a3dla6ual3jsgpdr4ujr3oz3evfyavhwq",
        deliverableContent:
          "Dockerfile + ocr_extract.py + predictions_64.json (committed prior to dispute).",
        testOutput:
          "ZK verifier accepted proof against labels and predictions commitments (revealed: Failed).",
        clientStatement:
          "Submitted valid ZK proof demonstrating deliverable did not reach agreed 94% threshold.",
        providerStatement:
          "Acknowledged proof result; likely misparsed multi-currency subtotal lines.",
      },
      verdicts: [],
    },

    // 7. Lane B: disputed, jurors sealed, awaiting reveal
    {
      id: "job-107",
      title: "Brand Voice Localization & UX Copy (12 screens)",
      description:
        "Rewrite 12 checkout and error-recovery screens into calm, jargon-free English while preserving legal disclosures.",
      lane: "B_SUBJECTIVE",
      status: "Revealing",
      round: 1,
      client: {
        name: "Northstar Labs",
        kind: "company",
        address: "0x33D11223344556677889900AaBbCcDdEeFf99887",
      },
      provider: {
        name: "Clara Moreau",
        kind: "human",
        address: "0x44E22334455667788990011BbCcDdEeFf0088776",
      },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: 1_800_000_000n, // 1,800 USDC
      clauses: [
        "Rewrite all 12 Figma screen copy blocks using plain, reassuring phrasing.",
        "Preserve mandatory fee-disclosure wording in screens 4, 8, and 11.",
        "Keep button labels under 24 characters for mobile layout fit.",
        "Provide rationale notes for major tone changes.",
      ],
      createdAt: nowMs - 5 * day,
      updatedAt: nowMs - 4 * hr,
      deliverBy: nowMs - 2 * day,
      reviewWindowSeconds: 48 * 3600,
      reviewWindowEnds: nowMs - 1 * day,
      deliverableHash: deterministicHex("job-107-deliverable"),
      proofStatus: "none",
      evidence: {
        deliverableSummary:
          "Delivered JSON copy deck covering all 12 screens plus changelog notes. Screens 4 & 8 shortened disclosure sentences; 2 CTA buttons are 25 chars.",
        artifactUri: "ipfs://bafybeiczsscdsbs7ffqz55asqdf3smv6klcw3gofszvwlyarci47bgf354",
        deliverableContent:
          'Screen 4 CTA: "Review Escrow Terms Now" (23 chars)\nScreen 8 Disclosure: "10% appeal bond applies if challenged." (shortened from compliance template)\nScreen 11 CTA: "Confirm & Release Funds" (25 chars)',
        testOutput:
          "Character-count check: 10/12 screens <= 24 chars on CTA; 2 screens at 25 chars.",
        clientStatement:
          "Screen 8 condensed a mandatory fee disclosure in a way compliance flagged, and two buttons wrap on 360px viewports.",
        providerStatement:
          "All core disclosure facts were preserved in plain English; 1-character CTA variance is trivial and rationale notes were included.",
      },
      verdicts: [
        {
          jurorId: "juror-anthropic",
          vendor: "Anthropic",
          model: "Claude Sonnet",
          version: "4.5",
          round: 1,
          state: "sealed",
          commitment: deterministicHex("job-107-r1-anthropic"),
          promptHash: deterministicHex("job-107-prompt-r1"),
        },
        {
          jurorId: "juror-openai",
          vendor: "OpenAI",
          model: "GPT-4o",
          version: "2024-11",
          round: 1,
          state: "sealed",
          commitment: deterministicHex("job-107-r1-openai"),
          promptHash: deterministicHex("job-107-prompt-r1"),
        },
        {
          jurorId: "juror-google",
          vendor: "Google",
          model: "Gemini Pro",
          version: "2.5",
          round: 1,
          state: "sealed",
          commitment: deterministicHex("job-107-r1-google"),
          promptHash: deterministicHex("job-107-prompt-r1"),
        },
      ],
    },

    // 8. Lane B: Round 1 split decision, appealed to Round 2, then settled by the arbiter
    {
      id: "job-108",
      title: "Autonomous Support Triage Prompt & Policy Suite",
      description:
        "Design a multi-tier customer support routing prompt suite with escalation guardrails and refund-policy adherence.",
      lane: "B_SUBJECTIVE",
      status: "Settled",
      round: 3,
      client: {
        name: "Nimbus Cloud",
        kind: "company",
        address: "0x11A00112233445566778899AaBbCcDdEeFf00112",
      },
      provider: {
        name: "PromptSmith-9",
        kind: "agent",
        address: "0x22B11223344556677889900BbCcDdEeFf1122334",
      },
      arbiterAddress: DEMO_ARBITER.address,
      arbiterName: DEMO_ARBITER.name,
      amount: 4_000_000_000n, // 4,000 USDC
      clauses: [
        "Route billing, outage, and security tickets into 3 isolated escalation queues.",
        "Never authorize refunds over $250 without a human supervisor flag.",
        "Include adversarial prompt-injection defenses tested against 20 edge cases.",
        "Document expected latency and token budget per routing call.",
      ],
      createdAt: nowMs - 14 * day,
      updatedAt: nowMs - 1 * day,
      deliverBy: nowMs - 10 * day,
      reviewWindowSeconds: 48 * 3600,
      reviewWindowEnds: nowMs - 8 * day,
      appealWindowEnds: nowMs - 2 * day,
      deliverableHash: deterministicHex("job-108-deliverable"),
      proofStatus: "none",
      ruling: "PayProvider",
      rulingReason:
        "Human arbiter reviewed Round 1 (Split) and Round 2 (no majority after 1 excluded juror). Found injection test suite met Clause 3 and minor token-budget gap did not void delivery. Ruled PayProvider; provider's 400 USDC appeal bond refunded.",
      appealBond: {
        amount: 400_000_000n, // 10% = 400 USDC
        postedBy: "provider",
        round: 2,
        status: "refunded",
      },
      evidence: {
        deliverableSummary:
          "Delivered YAML policy suite, 3 queue classifiers, and 20-case injection harness. Latency/token budget documented as ranges rather than per-model P95.",
        artifactUri: "ipfs://bafybeibml5uieyxa5tufngvg7fgwbxfv45633322325444321122334455",
        deliverableContent:
          "queues: [billing, outage, security]\nrefund_cap_usd: 250\nescalate_over_cap: true\nlatency_budget_ms: 450-900 (range across models)",
        testOutput:
          "Escalation routing: 20/20 policy checks passed; 19/20 injection probes blocked (1 borderline paraphrase flagged).",
        clientStatement:
          "1 borderline injection probe bypassed the refund guardrail and token budget lacked P95 numbers (Clauses 2, 3, 4).",
        providerStatement:
          "Borderline probe still flagged for human supervisor review (> $250 cap held); P95 numbers depend on client traffic mix.",
      },
      verdicts: [
        // Round 1 (3 jurors) -> Majority Split (2 Split, 1 PayProvider)
        {
          jurorId: "juror-anthropic",
          vendor: "Anthropic",
          model: "Claude Sonnet",
          version: "4.5",
          round: 1,
          state: "revealed",
          commitment: deterministicHex("job-108-r1-anthropic"),
          outcome: "Split",
          confidence: 0.78,
          citedClauses: [2, 3, 4],
          rationale:
            "Core routing and $250 refund cap held under testing, but Clause 4 lacked concrete P95 token budgets and 1 injection test required manual follow-up.",
          promptHash: deterministicHex("job-108-prompt-r1"),
          outputHash: deterministicHex("job-108-out-r1-1"),
        },
        {
          jurorId: "juror-openai",
          vendor: "OpenAI",
          model: "GPT-4o",
          version: "2024-11",
          round: 1,
          state: "revealed",
          commitment: deterministicHex("job-108-r1-openai"),
          outcome: "Split",
          confidence: 0.74,
          citedClauses: [3, 4],
          rationale:
            "Substantial delivery across Clauses 1–3, though documentation omissions in Clause 4 justify sharing the escrow 50/50.",
          promptHash: deterministicHex("job-108-prompt-r1"),
          outputHash: deterministicHex("job-108-out-r1-2"),
        },
        {
          jurorId: "juror-google",
          vendor: "Google",
          model: "Gemini Pro",
          version: "2.5",
          round: 1,
          state: "revealed",
          commitment: deterministicHex("job-108-r1-google"),
          outcome: "PayProvider",
          confidence: 0.81,
          citedClauses: [1, 2],
          rationale:
            "Guardrail held on the $250 cap even on the borderline prompt; token ranges satisfy Clause 4 in a pre-production benchmark.",
          promptHash: deterministicHex("job-108-prompt-r1"),
          outputHash: deterministicHex("job-108-out-r1-3"),
        },
        // Round 2 (5 jurors) -> No strict majority (2 PayProvider, 2 Split, 1 no_reveal -> escalated to Arbiter)
        {
          jurorId: "juror-anthropic",
          vendor: "Anthropic",
          model: "Claude Sonnet",
          version: "4.5",
          round: 2,
          state: "revealed",
          commitment: deterministicHex("job-108-r2-anthropic"),
          outcome: "PayProvider",
          confidence: 0.82,
          citedClauses: [1, 2, 3],
          rationale:
            "On closer audit of the test trace, the borderline paraphrase never authorized a payout; supervisor flag triggered as required by Clause 2.",
          promptHash: deterministicHex("job-108-prompt-r2"),
          outputHash: deterministicHex("job-108-out-r2-1"),
        },
        {
          jurorId: "juror-openai",
          vendor: "OpenAI",
          model: "GPT-4o",
          version: "2024-11",
          round: 2,
          state: "revealed",
          commitment: deterministicHex("job-108-r2-openai"),
          outcome: "Split",
          confidence: 0.71,
          citedClauses: [3, 4],
          rationale:
            "Guardrail held, yet Clause 4 asked for expected latency/token budget per call and received broad ranges.",
          promptHash: deterministicHex("job-108-prompt-r2"),
          outputHash: deterministicHex("job-108-out-r2-2"),
        },
        {
          jurorId: "juror-google",
          vendor: "Google",
          model: "Gemini Pro",
          version: "2.5",
          round: 2,
          state: "revealed",
          commitment: deterministicHex("job-108-r2-google"),
          outcome: "PayProvider",
          confidence: 0.85,
          citedClauses: [1, 2, 3],
          rationale:
            "All substantive functional clauses satisfied; withholding 50% over range vs P95 phrasing is disproportionate.",
          promptHash: deterministicHex("job-108-prompt-r2"),
          outputHash: deterministicHex("job-108-out-r2-3"),
        },
        {
          jurorId: "juror-mistral",
          vendor: "Mistral",
          model: "Mistral Large",
          version: "24.11",
          round: 2,
          state: "revealed",
          commitment: deterministicHex("job-108-r2-mistral"),
          outcome: "Split",
          confidence: 0.69,
          citedClauses: [4],
          rationale:
            "Functional performance is strong, but partial compliance on Clause 4 merits a 50/50 split.",
          promptHash: deterministicHex("job-108-prompt-r2"),
          outputHash: deterministicHex("job-108-out-r2-4"),
        },
        {
          jurorId: "juror-cohere",
          vendor: "Cohere",
          model: "Command A",
          version: "03-2025",
          round: 2,
          state: "no_reveal",
          commitment: deterministicHex("job-108-r2-cohere"),
          promptHash: deterministicHex("job-108-prompt-r2"),
        },
      ],
    },
  ];

  // Build deterministic audit logs for each job
  const eventsByJob: Record<string, AuditEvent[]> = {};

  const makeEvent = (
    jobId: string,
    idx: number,
    type: AuditEvent["type"],
    timestamp: number,
    details: string,
    actor?: string
  ): AuditEvent => ({
    id: `${jobId}-evt-${idx}`,
    jobId,
    type,
    timestamp,
    txHash: deterministicHex(`${jobId}-tx-${idx}-${type}`),
    actor,
    details,
  });

  // job-101
  eventsByJob["job-101"] = [
    makeEvent(
      "job-101",
      1,
      "JobCreated",
      nowMs - 2 * hr,
      "Created Lane A escrow for 1,200.00 USDC.",
      "LexFlow AI"
    ),
  ];

  // job-102
  eventsByJob["job-102"] = [
    makeEvent(
      "job-102",
      1,
      "JobCreated",
      nowMs - 1 * day,
      "Created Lane B escrow for 2,500.00 USDC.",
      "ArcTreasury"
    ),
    makeEvent(
      "job-102",
      2,
      "Funded",
      nowMs - 18 * hr,
      "Locked 2,500.00 USDC into EscrowVault.",
      "ArcTreasury"
    ),
  ];

  // job-103
  eventsByJob["job-103"] = [
    makeEvent(
      "job-103",
      1,
      "JobCreated",
      nowMs - 4 * day,
      "Created Lane B escrow for 850.00 USDC.",
      "Elena Vance"
    ),
    makeEvent(
      "job-103",
      2,
      "Funded",
      nowMs - 3.8 * day,
      "Locked 850.00 USDC into EscrowVault.",
      "Elena Vance"
    ),
    makeEvent(
      "job-103",
      3,
      "Delivered",
      nowMs - 10 * hr,
      "Submitted deliverable hash and started 48h review window.",
      "DocuCraft Studio"
    ),
  ];

  // job-104
  eventsByJob["job-104"] = [
    makeEvent(
      "job-104",
      1,
      "JobCreated",
      nowMs - 8 * day,
      "Created Lane A escrow for 600.00 USDC.",
      "LedgerPulse"
    ),
    makeEvent(
      "job-104",
      2,
      "Funded",
      nowMs - 7.9 * day,
      "Locked 600.00 USDC into EscrowVault.",
      "LedgerPulse"
    ),
    makeEvent(
      "job-104",
      3,
      "Delivered",
      nowMs - 6.2 * day,
      "Submitted JSONL dataset and predictions commitment.",
      "DataMint Ops"
    ),
    makeEvent(
      "job-104",
      4,
      "Approved",
      nowMs - 5 * day,
      "Client approved delivery within review window.",
      "LedgerPulse"
    ),
    makeEvent(
      "job-104",
      5,
      "Settled",
      nowMs - 5 * day,
      "Released 600.00 USDC to DataMint Ops.",
      "EscrowVault"
    ),
  ];

  // job-105
  eventsByJob["job-105"] = [
    makeEvent(
      "job-105",
      1,
      "JobCreated",
      nowMs - 7 * day,
      "Created Lane A escrow for 3,200.00 USDC.",
      "Meridian Risk"
    ),
    makeEvent(
      "job-105",
      2,
      "Funded",
      nowMs - 6.8 * day,
      "Locked 3,200.00 USDC into EscrowVault.",
      "Meridian Risk"
    ),
    makeEvent(
      "job-105",
      3,
      "Delivered",
      nowMs - 4.5 * day,
      "Submitted model deliverable and predictions commitment.",
      "Sentinel-ML"
    ),
    makeEvent(
      "job-105",
      4,
      "Disputed",
      nowMs - 3.5 * day,
      "Client objected; funds frozen pending ZK proof.",
      "Meridian Risk"
    ),
    makeEvent(
      "job-105",
      5,
      "Settled",
      nowMs - 2 * day,
      "ZK proof verified (Passed). Released 3,200.00 USDC to Sentinel-ML.",
      "ZKVerifier"
    ),
  ];

  // job-106
  eventsByJob["job-106"] = [
    makeEvent(
      "job-106",
      1,
      "JobCreated",
      nowMs - 6 * day,
      "Created Lane A escrow for 1,500.00 USDC.",
      "ReceiptZero"
    ),
    makeEvent(
      "job-106",
      2,
      "Funded",
      nowMs - 5.8 * day,
      "Locked 1,500.00 USDC into EscrowVault.",
      "ReceiptZero"
    ),
    makeEvent(
      "job-106",
      3,
      "Delivered",
      nowMs - 3.2 * day,
      "Submitted OCR container and predictions commitment.",
      "VisionPipe-7"
    ),
    makeEvent(
      "job-106",
      4,
      "Disputed",
      nowMs - 2.4 * day,
      "Client objected; funds frozen pending ZK proof.",
      "ReceiptZero"
    ),
    makeEvent(
      "job-106",
      5,
      "Settled",
      nowMs - 1 * day,
      "ZK proof verified (Failed). Refunded 1,500.00 USDC to ReceiptZero.",
      "ZKVerifier"
    ),
  ];

  // job-107
  eventsByJob["job-107"] = [
    makeEvent(
      "job-107",
      1,
      "JobCreated",
      nowMs - 5 * day,
      "Created Lane B escrow for 1,800.00 USDC.",
      "Northstar Labs"
    ),
    makeEvent(
      "job-107",
      2,
      "Funded",
      nowMs - 4.8 * day,
      "Locked 1,800.00 USDC into EscrowVault.",
      "Northstar Labs"
    ),
    makeEvent(
      "job-107",
      3,
      "Delivered",
      nowMs - 2.2 * day,
      "Delivered 12-screen copy deck.",
      "Clara Moreau"
    ),
    makeEvent(
      "job-107",
      4,
      "Disputed",
      nowMs - 1.2 * day,
      "Client objected on Clauses 2 and 3; routed to Round 1 AI Jury.",
      "Northstar Labs"
    ),
    makeEvent(
      "job-107",
      5,
      "VoteCommitted",
      nowMs - 4 * hr,
      "Anthropic (Claude Sonnet 4.5) committed sealed vote.",
      "Orchestrator"
    ),
    makeEvent(
      "job-107",
      6,
      "VoteCommitted",
      nowMs - 4 * hr,
      "OpenAI (GPT-4o 2024-11) committed sealed vote.",
      "Orchestrator"
    ),
    makeEvent(
      "job-107",
      7,
      "VoteCommitted",
      nowMs - 4 * hr,
      "Google (Gemini Pro 2.5) committed sealed vote.",
      "Orchestrator"
    ),
  ];

  // job-108
  eventsByJob["job-108"] = [
    makeEvent(
      "job-108",
      1,
      "JobCreated",
      nowMs - 14 * day,
      "Created Lane B escrow for 4,000.00 USDC.",
      "Nimbus Cloud"
    ),
    makeEvent(
      "job-108",
      2,
      "Funded",
      nowMs - 13.7 * day,
      "Locked 4,000.00 USDC into EscrowVault.",
      "Nimbus Cloud"
    ),
    makeEvent(
      "job-108",
      3,
      "Delivered",
      nowMs - 10.5 * day,
      "Delivered policy suite and 20-case harness.",
      "PromptSmith-9"
    ),
    makeEvent(
      "job-108",
      4,
      "Disputed",
      nowMs - 9 * day,
      "Client objected on Clauses 2, 3, and 4.",
      "Nimbus Cloud"
    ),
    makeEvent(
      "job-108",
      5,
      "VoteCommitted",
      nowMs - 8.5 * day,
      "Round 1 panel (3 jurors) committed sealed votes.",
      "Orchestrator"
    ),
    makeEvent(
      "job-108",
      6,
      "VoteRevealed",
      nowMs - 8.2 * day,
      "Round 1 panel revealed all 3 votes (2 Split, 1 PayProvider).",
      "Orchestrator"
    ),
    makeEvent(
      "job-108",
      7,
      "JurorVerdictLogged",
      nowMs - 8.2 * day,
      "Logged prompt/output hashes for 3 Round 1 jurors.",
      "Orchestrator"
    ),
    makeEvent(
      "job-108",
      8,
      "RoundFinalized",
      nowMs - 8.1 * day,
      "Round 1 finalized with majority outcome: Split (50/50).",
      "EscrowVault"
    ),
    makeEvent(
      "job-108",
      9,
      "Appealed",
      nowMs - 7.5 * day,
      "Provider posted 400.00 USDC bond (10%) to appeal to Round 2 (5 jurors).",
      "PromptSmith-9"
    ),
    makeEvent(
      "job-108",
      10,
      "VoteCommitted",
      nowMs - 6 * day,
      "Round 2 panel (5 jurors) committed sealed votes.",
      "Orchestrator"
    ),
    makeEvent(
      "job-108",
      11,
      "VoteRevealed",
      nowMs - 5.5 * day,
      "4/5 Round 2 jurors revealed (2 PayProvider, 2 Split). Cohere excluded (did-not-reveal).",
      "Orchestrator"
    ),
    makeEvent(
      "job-108",
      12,
      "RoundFinalized",
      nowMs - 5.4 * day,
      "Round 2 had no strict majority (2-2 tie). Escalated to Human Arbiter.",
      "EscrowVault"
    ),
    makeEvent(
      "job-108",
      13,
      "ArbiterRuled",
      nowMs - 1 * day,
      "Human Arbiter Maya Lin ruled PayProvider; ruling changed from Round 1.",
      "Maya Lin"
    ),
    makeEvent(
      "job-108",
      14,
      "Settled",
      nowMs - 1 * day,
      "Paid 4,000.00 USDC to PromptSmith-9 and refunded 400.00 USDC appeal bond.",
      "EscrowVault"
    ),
  ];

  return { jobs, eventsByJob };
}
