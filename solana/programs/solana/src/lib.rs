pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("3FpfzvoAAW8M7odMiCPsne6ErZ66hc2a3rDCcrQGq2uW");

#[program]
pub mod solana {
    use super::*;

    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        arbiter: Pubkey,
        jurors: [Pubkey; 5],
        commit_window: i64,
        reveal_window: i64,
        appeal_window: i64,
        arbiter_window: i64,
    ) -> Result<()> {
        crate::instructions::escrow::handle_initialize_config(
            ctx,
            arbiter,
            jurors,
            commit_window,
            reveal_window,
            appeal_window,
            arbiter_window,
        )
    }

    pub fn create_job(
        ctx: Context<CreateJob>,
        provider: Pubkey,
        amount: u64,
        spec_hash: [u8; 32],
        deliver_by: i64,
        review_window: i64,
        proof_window: i64,
        lane: Lane,
        labels_commitment: [u8; 32],
        threshold_bps: u16,
    ) -> Result<()> {
        crate::instructions::escrow::handle_create_job(
            ctx,
            provider,
            amount,
            spec_hash,
            deliver_by,
            review_window,
            proof_window,
            lane,
            labels_commitment,
            threshold_bps,
        )
    }

    pub fn fund(ctx: Context<FundJob>) -> Result<()> {
        crate::instructions::escrow::handle_fund(ctx)
    }

    pub fn deliver(
        ctx: Context<DeliverJob>,
        deliverable_hash: [u8; 32],
        predictions_commitment: [u8; 32],
    ) -> Result<()> {
        crate::instructions::escrow::handle_deliver(ctx, deliverable_hash, predictions_commitment)
    }

    pub fn approve(ctx: Context<SettleEscrow>) -> Result<()> {
        crate::instructions::escrow::handle_approve(ctx)
    }

    pub fn auto_release(ctx: Context<SettleEscrow>) -> Result<()> {
        crate::instructions::escrow::handle_auto_release(ctx)
    }

    pub fn dispute(ctx: Context<DisputeJob>, evidence_root: [u8; 32]) -> Result<()> {
        crate::instructions::escrow::handle_dispute(ctx, evidence_root)
    }

    pub fn submit_check_proof(
        ctx: Context<SettleEscrow>,
        proof: Vec<u8>,
        labels_commitment: [u8; 32],
        predictions_commitment: [u8; 32],
        threshold_bps: u16,
        passed: bool,
    ) -> Result<()> {
        crate::instructions::escrow::handle_submit_check_proof(
            ctx,
            proof,
            labels_commitment,
            predictions_commitment,
            threshold_bps,
            passed,
        )
    }

    pub fn commit_vote(
        ctx: Context<JurorVote>,
        round: u8,
        commitment: [u8; 32],
    ) -> Result<()> {
        crate::instructions::escrow::handle_commit_vote(ctx, round, commitment)
    }

    pub fn reveal_vote(
        ctx: Context<JurorVote>,
        round: u8,
        outcome: Outcome,
        salt: [u8; 32],
        output_hash: [u8; 32],
    ) -> Result<()> {
        crate::instructions::escrow::handle_reveal_vote(ctx, round, outcome, salt, output_hash)
    }

    pub fn finalize_round(ctx: Context<SettleEscrow>) -> Result<()> {
        crate::instructions::escrow::handle_finalize_round(ctx)
    }

    pub fn appeal(ctx: Context<AppealJob>) -> Result<()> {
        crate::instructions::escrow::handle_appeal(ctx)
    }

    pub fn arbiter_rule(ctx: Context<SettleEscrow>, outcome: Outcome) -> Result<()> {
        crate::instructions::escrow::handle_arbiter_rule(ctx, outcome)
    }

    pub fn update_config(
        ctx: Context<UpdateConfig>,
        arbiter: Option<Pubkey>,
        jurors: Option<[Pubkey; 5]>,
        windows: Option<[i64; 4]>,
    ) -> Result<()> {
        crate::instructions::escrow::handle_update_config(ctx, arbiter, jurors, windows)
    }
}
