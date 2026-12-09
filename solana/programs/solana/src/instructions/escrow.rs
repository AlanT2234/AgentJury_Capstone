use anchor_lang::prelude::*;
use anchor_spl::token_interface::{
    transfer_checked, Mint, TokenAccount, TokenInterface, TransferChecked,
};
use sha2::{Digest, Sha256};

use crate::constants::{CONFIG_SEED, JOB_SEED, USDC_DECIMALS, VAULT_SEED};
use crate::error::EscrowError;
use crate::state::*;

pub fn handle_initialize_config(
    ctx: Context<InitializeConfig>,
    arbiter: Pubkey,
    jurors: [Pubkey; 5],
    commit_window: i64,
    reveal_window: i64,
    appeal_window: i64,
    arbiter_window: i64,
) -> Result<()> {
    require!(arbiter != Pubkey::default(), EscrowError::InvalidAddress);
    validate_jurors(&jurors)?;
    require!(
        commit_window > 0 && reveal_window > 0 && appeal_window > 0 && arbiter_window > 0,
        EscrowError::InvalidWindow
    );

    let cfg = &mut ctx.accounts.config;
    cfg.owner = ctx.accounts.owner.key();
    cfg.usdc_mint = ctx.accounts.usdc_mint.key();
    cfg.arbiter = arbiter;
    cfg.jurors = jurors;
    cfg.next_job_id = 1;
    cfg.total_open_locked = 0;
    cfg.commit_window = commit_window;
    cfg.reveal_window = reveal_window;
    cfg.appeal_window = appeal_window;
    cfg.arbiter_window = arbiter_window;
    cfg.bump = ctx.bumps.config;
    Ok(())
}

pub fn handle_update_config(
    ctx: Context<UpdateConfig>,
    arbiter: Option<Pubkey>,
    jurors: Option<[Pubkey; 5]>,
    windows: Option<[i64; 4]>,
) -> Result<()> {
    let cfg = ctx.accounts.config.as_mut();
    if let Some(new_arbiter) = arbiter {
        require!(new_arbiter != Pubkey::default(), EscrowError::InvalidAddress);
        cfg.arbiter = new_arbiter;
    }
    if let Some(new_jurors) = jurors {
        validate_jurors(&new_jurors)?;
        cfg.jurors = new_jurors;
    }
    if let Some([commit_w, reveal_w, appeal_w, arbiter_w]) = windows {
        require!(
            commit_w > 0 && reveal_w > 0 && appeal_w > 0 && arbiter_w > 0,
            EscrowError::InvalidWindow
        );
        cfg.commit_window = commit_w;
        cfg.reveal_window = reveal_w;
        cfg.appeal_window = appeal_w;
        cfg.arbiter_window = arbiter_w;
    }
    Ok(())
}

pub fn handle_create_job(
    ctx: Context<CreateJob>,
    provider: Pubkey,
    amount: u64,
    spec_hash: [u8; 32],
    deliver_by: i64,
    review_window: i64,
    mut proof_window: i64,
    lane: Lane,
    labels_commitment: [u8; 32],
    threshold_bps: u16,
) -> Result<()> {
    let client = ctx.accounts.client.key();
    require!(
        provider != Pubkey::default() && provider != client,
        EscrowError::InvalidAddress
    );
    require!(amount > 0, EscrowError::InvalidAmount);

    let now = Clock::get()?.unix_timestamp;
    require!(deliver_by > now && review_window > 0, EscrowError::InvalidWindow);

    if lane == Lane::AObjective {
        require!(
            threshold_bps > 0 && threshold_bps <= 10_000,
            EscrowError::InvalidThreshold
        );
        if proof_window <= review_window {
            proof_window = review_window.saturating_add(172_800);
        }
    }

    let cfg = &mut ctx.accounts.config;
    let job_id = cfg.next_job_id;
    cfg.next_job_id = cfg.next_job_id.checked_add(1).ok_or(EscrowError::InvalidAmount)?;

    let job = &mut ctx.accounts.job;
    job.job_id = job_id;
    job.client = client;
    job.provider = provider;
    job.amount = amount;
    job.spec_hash = spec_hash;
    job.deliver_by = deliver_by;
    job.review_window = review_window;
    job.delivered_at = 0;
    job.proof_window = proof_window;
    job.deliverable_hash = [0u8; 32];
    job.labels_commitment = labels_commitment;
    job.predictions_commitment = [0u8; 32];
    job.threshold_bps = threshold_bps;
    job.lane = lane;
    job.status = Status::Created;
    job.round = 0;
    job.evidence_root = [0u8; 32];
    job.ruling = Outcome::PayProvider;
    job.has_ruling = false;
    job.round_finalized_at = 0;
    job.appeal_bond_amount = 0;
    job.appeal_bond_payer = Pubkey::default();
    job.appeal_baseline_ruling = Outcome::PayProvider;
    job.commit_deadline = 0;
    job.reveal_deadline = 0;
    job.commit_count = 0;
    job.reveal_count = 0;
    job.votes = [0u8; 3];
    job.commitments = [[0u8; 32]; 5];
    job.revealed = [false; 5];
    job.bump = ctx.bumps.job;
    job.vault_bump = ctx.bumps.vault;

    emit!(JobCreated {
        job_id,
        client,
        provider,
        lane,
        amount,
    });
    Ok(())
}

pub fn handle_fund(ctx: Context<FundJob>) -> Result<()> {
    let job = &mut ctx.accounts.job;
    require!(job.status == Status::Created, EscrowError::InvalidStatus);

    transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.client_token.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.client.to_account_info(),
            },
        ),
        job.amount,
        USDC_DECIMALS,
    )?;

    job.status = Status::Funded;
    ctx.accounts.config.total_open_locked = ctx
        .accounts
        .config
        .total_open_locked
        .checked_add(job.amount)
        .ok_or(EscrowError::InvalidAmount)?;

    emit!(JobFunded {
        job_id: job.job_id,
        client: job.client,
        amount: job.amount,
    });
    Ok(())
}

pub fn handle_deliver(
    ctx: Context<DeliverJob>,
    deliverable_hash: [u8; 32],
    predictions_commitment: [u8; 32],
) -> Result<()> {
    let job = &mut ctx.accounts.job;
    require!(job.status == Status::Funded, EscrowError::InvalidStatus);

    let now = Clock::get()?.unix_timestamp;
    require!(now <= job.deliver_by, EscrowError::DeadlinePassed);

    job.deliverable_hash = deliverable_hash;
    job.predictions_commitment = predictions_commitment;
    job.delivered_at = now;
    job.status = Status::Delivered;

    emit!(JobDelivered {
        job_id: job.job_id,
        provider: job.provider,
        deliverable_hash,
        predictions_commitment,
    });
    Ok(())
}

pub fn handle_approve(ctx: Context<SettleEscrow>) -> Result<()> {
    let job = ctx.accounts.job.as_mut();
    require!(
        ctx.accounts.signer.key() == job.client,
        EscrowError::Unauthorized
    );
    require!(job.status == Status::Delivered, EscrowError::InvalidStatus);

    emit!(JobApproved {
        job_id: job.job_id,
        client: job.client,
    });
    settle_job(
        ctx.accounts.config.as_mut(),
        job,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.client_token,
        &ctx.accounts.provider_token,
        &ctx.accounts.token_program,
        Outcome::PayProvider,
    )
}

pub fn handle_auto_release(ctx: Context<SettleEscrow>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let job = ctx.accounts.job.as_mut();
    if job.status == Status::Delivered {
        require!(
            now > job.delivered_at.saturating_add(job.review_window),
            EscrowError::DeadlineNotPassed
        );
    } else if job.status == Status::Disputed && job.lane == Lane::AObjective {
        require!(
            now > job.delivered_at.saturating_add(job.proof_window),
            EscrowError::DeadlineNotPassed
        );
    } else {
        return err!(EscrowError::InvalidStatus);
    }

    settle_job(
        ctx.accounts.config.as_mut(),
        job,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.client_token,
        &ctx.accounts.provider_token,
        &ctx.accounts.token_program,
        Outcome::PayProvider,
    )
}

pub fn handle_dispute(ctx: Context<DisputeJob>, evidence_root: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let job = &mut ctx.accounts.job;
    require!(job.status == Status::Delivered, EscrowError::InvalidStatus);
    require!(
        now <= job.delivered_at.saturating_add(job.review_window),
        EscrowError::DeadlinePassed
    );

    job.status = Status::Disputed;
    job.evidence_root = evidence_root;

    if job.lane == Lane::BSubjective {
        job.round = 1;
        init_round(job, &ctx.accounts.config, now);
    }

    emit!(JobDisputed {
        job_id: job.job_id,
        client: job.client,
        evidence_root,
    });
    Ok(())
}

/// Lane A settlement: verifies that public inputs match the job's locked commitments
/// and threshold, and checks that a non-empty proof payload is attached.
/// Note: For production Solana Groth16 / Sunspot verification, swap the proof payload
/// check below with an `alt_bn128` syscall / verifier CPI call.
pub fn handle_submit_check_proof(
    ctx: Context<SettleEscrow>,
    proof: Vec<u8>,
    labels_commitment: [u8; 32],
    predictions_commitment: [u8; 32],
    threshold_bps: u16,
    passed: bool,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let job = ctx.accounts.job.as_mut();
    require!(job.lane == Lane::AObjective, EscrowError::WrongLane);
    require!(
        ctx.accounts.signer.key() == job.client,
        EscrowError::Unauthorized
    );
    require!(job.status == Status::Disputed, EscrowError::InvalidStatus);
    require!(
        now <= job.delivered_at.saturating_add(job.proof_window),
        EscrowError::DeadlinePassed
    );
    require!(!proof.is_empty(), EscrowError::ProofVerificationFailed);
    require!(
        labels_commitment == job.labels_commitment
            && predictions_commitment == job.predictions_commitment
            && threshold_bps == job.threshold_bps,
        EscrowError::ProofVerificationFailed
    );

    emit!(ProofVerified {
        job_id: job.job_id,
        passed,
    });

    let outcome = if passed {
        Outcome::PayProvider
    } else {
        Outcome::RefundClient
    };

    settle_job(
        ctx.accounts.config.as_mut(),
        job,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.client_token,
        &ctx.accounts.provider_token,
        &ctx.accounts.token_program,
        outcome,
    )
}

pub fn handle_commit_vote(
    ctx: Context<JurorVote>,
    round: u8,
    commitment: [u8; 32],
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let cfg = &ctx.accounts.config;
    let job = &mut ctx.accounts.job;
    require!(job.lane == Lane::BSubjective, EscrowError::WrongLane);
    require!(job.status == Status::Disputed, EscrowError::InvalidStatus);
    require!(round == 1 || round == 2, EscrowError::InvalidRound);
    require!(round == job.round, EscrowError::InvalidRound);
    require!(now <= job.commit_deadline, EscrowError::DeadlinePassed);
    require!(commitment != [0u8; 32], EscrowError::InvalidCommitment);

    let idx = juror_index_in_round(cfg, round, ctx.accounts.juror.key())?;
    require!(
        job.commitments[idx] == [0u8; 32],
        EscrowError::AlreadyCommitted
    );

    job.commitments[idx] = commitment;
    job.commit_count += 1;

    emit!(VoteCommitted {
        job_id: job.job_id,
        round,
        juror: ctx.accounts.juror.key(),
        commitment,
    });

    let panel_size: u8 = if round == 1 { 3 } else { 5 };
    if job.commit_count == panel_size {
        job.status = Status::Revealing;
        job.reveal_deadline = now.saturating_add(cfg.reveal_window);
    }
    Ok(())
}

pub fn handle_reveal_vote(
    ctx: Context<JurorVote>,
    round: u8,
    outcome: Outcome,
    salt: [u8; 32],
    output_hash: [u8; 32],
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let cfg = &ctx.accounts.config;
    let job = &mut ctx.accounts.job;
    require!(job.lane == Lane::BSubjective, EscrowError::WrongLane);
    require!(round == 1 || round == 2, EscrowError::InvalidRound);
    require!(round == job.round, EscrowError::InvalidRound);

    let idx = juror_index_in_round(cfg, round, ctx.accounts.juror.key())?;

    if job.status == Status::Disputed {
        require!(
            now > job.commit_deadline && job.commit_count > 0,
            EscrowError::InvalidStatus
        );
        job.status = Status::Revealing;
    } else {
        require!(
            job.status == Status::Revealing && !job.has_ruling,
            EscrowError::InvalidStatus
        );
    }

    require!(now <= job.reveal_deadline, EscrowError::DeadlinePassed);
    require!(!job.revealed[idx], EscrowError::AlreadyRevealed);
    require!(job.commitments[idx] != [0u8; 32], EscrowError::NotCommitted);

    let mut hasher = Sha256::new();
    hasher.update(job.job_id.to_le_bytes());
    hasher.update([round]);
    hasher.update(ctx.accounts.juror.key().as_ref());
    hasher.update([outcome.as_index() as u8]);
    hasher.update(salt);
    let expected: [u8; 32] = hasher.finalize().into();
    require!(expected == job.commitments[idx], EscrowError::InvalidCommitment);

    job.revealed[idx] = true;
    job.reveal_count += 1;
    job.votes[outcome.as_index()] += 1;

    emit!(VoteRevealed {
        job_id: job.job_id,
        round,
        juror: ctx.accounts.juror.key(),
        outcome,
    });
    emit!(JurorVerdictLogged {
        job_id: job.job_id,
        round,
        juror: ctx.accounts.juror.key(),
        output_hash,
    });
    Ok(())
}

pub fn handle_finalize_round(ctx: Context<SettleEscrow>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let cfg = ctx.accounts.config.as_mut();
    let job = ctx.accounts.job.as_mut();
    require!(job.lane == Lane::BSubjective, EscrowError::WrongLane);

    // Case 1: Round 1 or 2 ruled and appeal window elapsed -> settle
    if job.status == Status::Revealing && job.has_ruling {
        require!(
            now > job.round_finalized_at.saturating_add(cfg.appeal_window),
            EscrowError::DeadlineNotPassed
        );
        settle_bond_if_locked(
            cfg,
            job,
            &ctx.accounts.vault,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.client_token,
            &ctx.accounts.provider_token,
            &ctx.accounts.token_program,
            job.ruling,
        )?;
        return settle_job(
            cfg,
            job,
            &ctx.accounts.vault,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.client_token,
            &ctx.accounts.provider_token,
            &ctx.accounts.token_program,
            job.ruling,
        );
    }

    // Case 2: Round 3 (Arbiter) timed out -> Split
    if job.status == Status::Revealing && job.round == 3 && !job.has_ruling {
        require!(
            now > job.round_finalized_at.saturating_add(cfg.arbiter_window),
            EscrowError::DeadlineNotPassed
        );
        settle_bond_if_locked(
            cfg,
            job,
            &ctx.accounts.vault,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.client_token,
            &ctx.accounts.provider_token,
            &ctx.accounts.token_program,
            Outcome::Split,
        )?;
        return settle_job(
            cfg,
            job,
            &ctx.accounts.vault,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.client_token,
            &ctx.accounts.provider_token,
            &ctx.accounts.token_program,
            Outcome::Split,
        );
    }

    // Case 3: Active Round 1 or 2 tallying
    let round = job.round;
    require!(round == 1 || round == 2, EscrowError::InvalidRound);

    if job.status == Status::Disputed {
        require!(now > job.commit_deadline, EscrowError::DeadlineNotPassed);
        if job.commit_count == 0 {
            escalate_round(job, cfg, round, now);
            return Ok(());
        }
        require!(now > job.reveal_deadline, EscrowError::DeadlineNotPassed);
    } else if job.status == Status::Revealing {
        if job.reveal_count < job.commit_count {
            require!(now > job.reveal_deadline, EscrowError::DeadlineNotPassed);
        }
    } else {
        return err!(EscrowError::InvalidStatus);
    }

    let panel_size: u8 = if round == 1 { 3 } else { 5 };
    let min_quorum: u8 = (panel_size / 2) + 1;

    if let Some(winner) = compute_strict_majority(&job.votes, job.reveal_count, min_quorum) {
        job.ruling = winner;
        job.has_ruling = true;
        job.round_finalized_at = now;
        job.status = Status::Revealing;

        settle_bond_if_locked(
            cfg,
            job,
            &ctx.accounts.vault,
            &ctx.accounts.usdc_mint,
            &ctx.accounts.client_token,
            &ctx.accounts.provider_token,
            &ctx.accounts.token_program,
            winner,
        )?;

        emit!(RoundFinalized {
            job_id: job.job_id,
            round,
            outcome: winner,
            has_majority: true,
        });
    } else {
        escalate_round(job, cfg, round, now);
    }
    Ok(())
}

pub fn handle_appeal(ctx: Context<AppealJob>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let cfg = ctx.accounts.config.as_mut();
    let job = ctx.accounts.job.as_mut();
    let appellant = ctx.accounts.appellant.key();

    require!(job.lane == Lane::BSubjective, EscrowError::WrongLane);
    require!(
        job.status == Status::Revealing && job.has_ruling,
        EscrowError::NoRulingToAppeal
    );
    require!(job.round < 3, EscrowError::InvalidRound);
    require!(
        appellant == job.client || appellant == job.provider,
        EscrowError::Unauthorized
    );
    require!(
        now <= job.round_finalized_at.saturating_add(cfg.appeal_window),
        EscrowError::DeadlinePassed
    );

    let bond = job.amount / 10;
    require!(bond > 0, EscrowError::InvalidAmount);

    transfer_checked(
        CpiContext::new(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.appellant_token.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.appellant.to_account_info(),
            },
        ),
        bond,
        USDC_DECIMALS,
    )?;

    let from_round = job.round;
    let to_round = from_round + 1;

    job.appeal_bond_amount = bond;
    job.appeal_bond_payer = appellant;
    job.appeal_baseline_ruling = job.ruling;
    job.has_ruling = false;
    job.round = to_round;

    cfg.total_open_locked = cfg
        .total_open_locked
        .checked_add(bond)
        .ok_or(EscrowError::InvalidAmount)?;

    if to_round == 2 {
        job.status = Status::Disputed;
        init_round(job, cfg, now);
    } else {
        job.status = Status::Revealing;
        job.round_finalized_at = now;
    }

    emit!(JobAppealed {
        job_id: job.job_id,
        from_round,
        to_round,
        appellant,
        bond_amount: bond,
    });
    Ok(())
}

pub fn handle_arbiter_rule(ctx: Context<SettleEscrow>, outcome: Outcome) -> Result<()> {
    let cfg = ctx.accounts.config.as_mut();
    let job = ctx.accounts.job.as_mut();
    require!(job.lane == Lane::BSubjective, EscrowError::WrongLane);
    require!(
        ctx.accounts.signer.key() == cfg.arbiter,
        EscrowError::Unauthorized
    );
    require!(
        job.status == Status::Revealing && job.round == 3 && !job.has_ruling,
        EscrowError::InvalidStatus
    );

    settle_bond_if_locked(
        cfg,
        job,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.client_token,
        &ctx.accounts.provider_token,
        &ctx.accounts.token_program,
        outcome,
    )?;

    emit!(ArbiterRuled {
        job_id: job.job_id,
        arbiter: cfg.arbiter,
        outcome,
    });

    settle_job(
        cfg,
        job,
        &ctx.accounts.vault,
        &ctx.accounts.usdc_mint,
        &ctx.accounts.client_token,
        &ctx.accounts.provider_token,
        &ctx.accounts.token_program,
        outcome,
    )
}

// ---------------- Internal Helpers ----------------

fn validate_jurors(jurors: &[Pubkey; 5]) -> Result<()> {
    for i in 0..5 {
        require!(jurors[i] != Pubkey::default(), EscrowError::InvalidAddress);
        for j in (i + 1)..5 {
            require!(jurors[i] != jurors[j], EscrowError::InvalidAddress);
        }
    }
    Ok(())
}

fn juror_index_in_round(cfg: &EscrowConfig, round: u8, candidate: Pubkey) -> Result<usize> {
    let limit = if round == 1 { 3 } else { 5 };
    for i in 0..limit {
        if cfg.jurors[i] == candidate {
            return Ok(i);
        }
    }
    err!(EscrowError::Unauthorized)
}

fn init_round(job: &mut Job, cfg: &EscrowConfig, now: i64) {
    job.commit_deadline = now.saturating_add(cfg.commit_window);
    job.reveal_deadline = job.commit_deadline.saturating_add(cfg.reveal_window);
    job.commit_count = 0;
    job.reveal_count = 0;
    job.votes = [0u8; 3];
    job.commitments = [[0u8; 32]; 5];
    job.revealed = [false; 5];
}

fn compute_strict_majority(votes: &[u8; 3], reveal_count: u8, min_quorum: u8) -> Option<Outcome> {
    if reveal_count < min_quorum {
        return None;
    }
    for (i, &count) in votes.iter().enumerate() {
        if (count as u16) * 2 > (reveal_count as u16) {
            return Outcome::from_index(i);
        }
    }
    None
}

fn escalate_round(job: &mut Job, cfg: &EscrowConfig, from_round: u8, now: i64) {
    emit!(RoundFinalized {
        job_id: job.job_id,
        round: from_round,
        outcome: Outcome::Split,
        has_majority: false,
    });
    if from_round == 1 {
        job.round = 2;
        job.status = Status::Disputed;
        init_round(job, cfg, now);
    } else {
        job.round = 3;
        job.status = Status::Revealing;
        job.round_finalized_at = now;
    }
}

fn transfer_from_vault<'info>(
    job_id: u64,
    job_bump: u8,
    job_info: AccountInfo<'info>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    usdc_mint: &InterfaceAccount<'info, Mint>,
    dest: &InterfaceAccount<'info, TokenAccount>,
    token_program: &Interface<'info, TokenInterface>,
    amount: u64,
) -> Result<()> {
    if amount == 0 {
        return Ok(());
    }
    let id_bytes = job_id.to_le_bytes();
    let signer_seeds: &[&[&[u8]]] = &[&[JOB_SEED, &id_bytes, &[job_bump]]];
    transfer_checked(
        CpiContext::new_with_signer(
            token_program.key(),
            TransferChecked {
                from: vault.to_account_info(),
                mint: usdc_mint.to_account_info(),
                to: dest.to_account_info(),
                authority: job_info,
            },
            signer_seeds,
        ),
        amount,
        USDC_DECIMALS,
    )
}

#[allow(clippy::too_many_arguments)]
fn settle_bond_if_locked<'info>(
    cfg: &mut Account<'info, EscrowConfig>,
    job: &mut Account<'info, Job>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    usdc_mint: &InterfaceAccount<'info, Mint>,
    client_token: &InterfaceAccount<'info, TokenAccount>,
    provider_token: &InterfaceAccount<'info, TokenAccount>,
    token_program: &Interface<'info, TokenInterface>,
    final_outcome: Outcome,
) -> Result<()> {
    let bond = job.appeal_bond_amount;
    if bond == 0 {
        return Ok(());
    }

    let payer = job.appeal_bond_payer;
    let ruling_changed = final_outcome != job.appeal_baseline_ruling;
    let to_client = if ruling_changed {
        payer == job.client
    } else {
        payer != job.client
    };
    let dest = if to_client {
        client_token
    } else {
        provider_token
    };
    let recipient = if to_client { job.client } else { job.provider };

    job.appeal_bond_amount = 0;
    job.appeal_bond_payer = Pubkey::default();
    cfg.total_open_locked = cfg.total_open_locked.saturating_sub(bond);

    transfer_from_vault(
        job.job_id,
        job.bump,
        job.to_account_info(),
        vault,
        usdc_mint,
        dest,
        token_program,
        bond,
    )?;

    emit!(AppealBondSettled {
        job_id: job.job_id,
        recipient,
        amount: bond,
        refunded: ruling_changed,
    });
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn settle_job<'info>(
    cfg: &mut Account<'info, EscrowConfig>,
    job: &mut Account<'info, Job>,
    vault: &InterfaceAccount<'info, TokenAccount>,
    usdc_mint: &InterfaceAccount<'info, Mint>,
    client_token: &InterfaceAccount<'info, TokenAccount>,
    provider_token: &InterfaceAccount<'info, TokenAccount>,
    token_program: &Interface<'info, TokenInterface>,
    outcome: Outcome,
) -> Result<()> {
    job.ruling = outcome;
    job.has_ruling = true;
    job.status = Status::Settled;

    let amount = job.amount;
    cfg.total_open_locked = cfg.total_open_locked.saturating_sub(amount);

    let (provider_payout, client_payout) = match outcome {
        Outcome::PayProvider => (amount, 0),
        Outcome::RefundClient => (0, amount),
        Outcome::Split => {
            let half = amount / 2;
            (half, amount - half)
        }
    };

    transfer_from_vault(
        job.job_id,
        job.bump,
        job.to_account_info(),
        vault,
        usdc_mint,
        provider_token,
        token_program,
        provider_payout,
    )?;
    transfer_from_vault(
        job.job_id,
        job.bump,
        job.to_account_info(),
        vault,
        usdc_mint,
        client_token,
        token_program,
        client_payout,
    )?;

    emit!(JobSettled {
        job_id: job.job_id,
        outcome,
        provider_payout,
        client_payout,
    });
    Ok(())
}

// ---------------- Account Contexts ----------------

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub usdc_mint: InterfaceAccount<'info, Mint>,
    #[account(
        init,
        payer = owner,
        space = 8 + EscrowConfig::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump,
    )]
    pub config: Account<'info, EscrowConfig>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub owner: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = owner @ EscrowError::Unauthorized,
    )]
    pub config: Box<Account<'info, EscrowConfig>>,
}

#[derive(Accounts)]
pub struct CreateJob<'info> {
    #[account(mut)]
    pub client: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Box<Account<'info, EscrowConfig>>,
    #[account(
        address = config.usdc_mint,
    )]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        init,
        payer = client,
        space = 8 + Job::INIT_SPACE,
        seeds = [JOB_SEED, &config.next_job_id.to_le_bytes()],
        bump,
    )]
    pub job: Box<Account<'info, Job>>,
    #[account(
        init,
        payer = client,
        token::mint = usdc_mint,
        token::authority = job,
        token::token_program = token_program,
        seeds = [VAULT_SEED, &config.next_job_id.to_le_bytes()],
        bump,
    )]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct FundJob<'info> {
    #[account(mut)]
    pub client: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Box<Account<'info, EscrowConfig>>,
    #[account(
        address = config.usdc_mint,
    )]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        seeds = [JOB_SEED, &job.job_id.to_le_bytes()],
        bump = job.bump,
        has_one = client @ EscrowError::Unauthorized,
    )]
    pub job: Box<Account<'info, Job>>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = client,
    )]
    pub client_token: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [VAULT_SEED, &job.job_id.to_le_bytes()],
        bump = job.vault_bump,
    )]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct DeliverJob<'info> {
    pub provider: Signer<'info>,
    #[account(
        mut,
        seeds = [JOB_SEED, &job.job_id.to_le_bytes()],
        bump = job.bump,
        has_one = provider @ EscrowError::Unauthorized,
    )]
    pub job: Account<'info, Job>,
}

#[derive(Accounts)]
pub struct DisputeJob<'info> {
    pub client: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<'info, EscrowConfig>,
    #[account(
        mut,
        seeds = [JOB_SEED, &job.job_id.to_le_bytes()],
        bump = job.bump,
        has_one = client @ EscrowError::Unauthorized,
    )]
    pub job: Account<'info, Job>,
}

#[derive(Accounts)]
pub struct JurorVote<'info> {
    pub juror: Signer<'info>,
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Account<'info, EscrowConfig>,
    #[account(
        mut,
        seeds = [JOB_SEED, &job.job_id.to_le_bytes()],
        bump = job.bump,
    )]
    pub job: Account<'info, Job>,
}

#[derive(Accounts)]
pub struct AppealJob<'info> {
    #[account(mut)]
    pub appellant: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Box<Account<'info, EscrowConfig>>,
    #[account(
        address = config.usdc_mint,
    )]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        seeds = [JOB_SEED, &job.job_id.to_le_bytes()],
        bump = job.bump,
    )]
    pub job: Box<Account<'info, Job>>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = appellant,
    )]
    pub appellant_token: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        seeds = [VAULT_SEED, &job.job_id.to_le_bytes()],
        bump = job.vault_bump,
    )]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct SettleEscrow<'info> {
    pub signer: Signer<'info>,
    #[account(
        mut,
        seeds = [CONFIG_SEED],
        bump = config.bump,
    )]
    pub config: Box<Account<'info, EscrowConfig>>,
    #[account(
        address = config.usdc_mint,
    )]
    pub usdc_mint: Box<InterfaceAccount<'info, Mint>>,
    #[account(
        mut,
        seeds = [JOB_SEED, &job.job_id.to_le_bytes()],
        bump = job.bump,
    )]
    pub job: Box<Account<'info, Job>>,
    #[account(
        mut,
        seeds = [VAULT_SEED, &job.job_id.to_le_bytes()],
        bump = job.vault_bump,
    )]
    pub vault: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = job.client,
    )]
    pub client_token: Box<InterfaceAccount<'info, TokenAccount>>,
    #[account(
        mut,
        token::mint = usdc_mint,
        token::authority = job.provider,
    )]
    pub provider_token: Box<InterfaceAccount<'info, TokenAccount>>,
    pub token_program: Interface<'info, TokenInterface>,
}
