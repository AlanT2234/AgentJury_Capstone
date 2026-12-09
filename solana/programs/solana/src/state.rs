use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Lane {
    AObjective,
    BSubjective,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Status {
    Created,
    Funded,
    Delivered,
    Disputed,
    Revealing,
    Settled,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum Outcome {
    PayProvider,
    RefundClient,
    Split,
}

impl Outcome {
    pub fn as_index(self) -> usize {
        match self {
            Outcome::PayProvider => 0,
            Outcome::RefundClient => 1,
            Outcome::Split => 2,
        }
    }

    pub fn from_index(idx: usize) -> Option<Self> {
        match idx {
            0 => Some(Outcome::PayProvider),
            1 => Some(Outcome::RefundClient),
            2 => Some(Outcome::Split),
            _ => None,
        }
    }
}

#[account]
#[derive(InitSpace)]
pub struct EscrowConfig {
    pub owner: Pubkey,
    pub usdc_mint: Pubkey,
    pub arbiter: Pubkey,
    pub jurors: [Pubkey; 5],
    pub next_job_id: u64,
    pub total_open_locked: u64,
    pub commit_window: i64,
    pub reveal_window: i64,
    pub appeal_window: i64,
    pub arbiter_window: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Job {
    pub job_id: u64,
    pub client: Pubkey,
    pub provider: Pubkey,
    pub amount: u64,
    pub spec_hash: [u8; 32],
    pub deliver_by: i64,
    pub review_window: i64,
    pub delivered_at: i64,
    pub proof_window: i64,
    pub deliverable_hash: [u8; 32],
    pub labels_commitment: [u8; 32],
    pub predictions_commitment: [u8; 32],
    pub threshold_bps: u16,
    pub lane: Lane,
    pub status: Status,
    pub round: u8,
    pub evidence_root: [u8; 32],
    pub ruling: Outcome,
    pub has_ruling: bool,
    pub round_finalized_at: i64,
    pub appeal_bond_amount: u64,
    pub appeal_bond_payer: Pubkey,
    pub appeal_baseline_ruling: Outcome,
    pub commit_deadline: i64,
    pub reveal_deadline: i64,
    pub commit_count: u8,
    pub reveal_count: u8,
    pub votes: [u8; 3],
    pub commitments: [[u8; 32]; 5],
    pub revealed: [bool; 5],
    pub bump: u8,
    pub vault_bump: u8,
}

#[event]
pub struct JobCreated {
    pub job_id: u64,
    pub client: Pubkey,
    pub provider: Pubkey,
    pub lane: Lane,
    pub amount: u64,
}

#[event]
pub struct JobFunded {
    pub job_id: u64,
    pub client: Pubkey,
    pub amount: u64,
}

#[event]
pub struct JobDelivered {
    pub job_id: u64,
    pub provider: Pubkey,
    pub deliverable_hash: [u8; 32],
    pub predictions_commitment: [u8; 32],
}

#[event]
pub struct JobApproved {
    pub job_id: u64,
    pub client: Pubkey,
}

#[event]
pub struct JobDisputed {
    pub job_id: u64,
    pub client: Pubkey,
    pub evidence_root: [u8; 32],
}

#[event]
pub struct ProofVerified {
    pub job_id: u64,
    pub passed: bool,
}

#[event]
pub struct VoteCommitted {
    pub job_id: u64,
    pub round: u8,
    pub juror: Pubkey,
    pub commitment: [u8; 32],
}

#[event]
pub struct VoteRevealed {
    pub job_id: u64,
    pub round: u8,
    pub juror: Pubkey,
    pub outcome: Outcome,
}

#[event]
pub struct JurorVerdictLogged {
    pub job_id: u64,
    pub round: u8,
    pub juror: Pubkey,
    pub output_hash: [u8; 32],
}

#[event]
pub struct RoundFinalized {
    pub job_id: u64,
    pub round: u8,
    pub outcome: Outcome,
    pub has_majority: bool,
}

#[event]
pub struct JobAppealed {
    pub job_id: u64,
    pub from_round: u8,
    pub to_round: u8,
    pub appellant: Pubkey,
    pub bond_amount: u64,
}

#[event]
pub struct AppealBondSettled {
    pub job_id: u64,
    pub recipient: Pubkey,
    pub amount: u64,
    pub refunded: bool,
}

#[event]
pub struct ArbiterRuled {
    pub job_id: u64,
    pub arbiter: Pubkey,
    pub outcome: Outcome,
}

#[event]
pub struct JobSettled {
    pub job_id: u64,
    pub outcome: Outcome,
    pub provider_payout: u64,
    pub client_payout: u64,
}
