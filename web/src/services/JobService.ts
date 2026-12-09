import type {
  AuditEvent,
  CreateJobInput,
  DeliverInput,
  Job,
  Outcome,
  SubmitProofInput,
} from "@/services/types";

export interface JobService {
  listJobs(): Promise<Job[]>;
  getJob(jobId: string): Promise<Job | null>;
  createJob(input: CreateJobInput): Promise<Job>;
  fund(jobId: string): Promise<Job>;
  deliver(jobId: string, input: DeliverInput): Promise<Job>;
  submitStatement(
    jobId: string,
    side: "client" | "provider",
    statement: string,
    testOutput?: string
  ): Promise<Job>;
  approve(jobId: string): Promise<Job>;
  dispute(jobId: string, reason: string): Promise<Job>;
  submitProof(jobId: string, input: SubmitProofInput): Promise<Job>;
  expireProofWindow(jobId: string): Promise<Job>;
  autoRelease(jobId: string): Promise<Job>;
  runJuryCommit(jobId: string): Promise<Job>;
  runJuryReveal(jobId: string): Promise<Job>;
  runJury(jobId: string): Promise<Job>;
  finalizeRound(jobId: string): Promise<Job>;
  appeal(
    jobId: string,
    by: "client" | "provider",
    reason?: string,
    supplementalTestOutput?: string
  ): Promise<Job>;
  arbiterRule(jobId: string, outcome: Outcome, reason: string): Promise<Job>;
  getAudit(jobId: string): Promise<AuditEvent[]>;
  subscribe(jobId: string, cb: (job: Job, events: AuditEvent[]) => void): () => void;
  resetDemoData(): Promise<void>;
}

export class NotImplementedServiceError extends Error {
  constructor(message = "On-chain data source is not implemented in this prototype.") {
    super(message);
    this.name = "NotImplementedServiceError";
  }
}
