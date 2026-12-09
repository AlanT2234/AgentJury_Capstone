use anchor_lang::prelude::*;

#[error_code]
pub enum EscrowError {
    #[msg("Invalid address or duplicate party/juror.")]
    InvalidAddress,
    #[msg("Amount or bond must be greater than zero.")]
    InvalidAmount,
    #[msg("Invalid window or deadline.")]
    InvalidWindow,
    #[msg("Invalid Lane A accuracy threshold (must be 1..=10000 bps).")]
    InvalidThreshold,
    #[msg("Invalid job status for this operation.")]
    InvalidStatus,
    #[msg("Signer is not authorized for this action.")]
    Unauthorized,
    #[msg("Wrong dispute lane for this operation.")]
    WrongLane,
    #[msg("Deadline has not passed yet.")]
    DeadlineNotPassed,
    #[msg("Deadline has already passed.")]
    DeadlinePassed,
    #[msg("Juror already committed for this round.")]
    AlreadyCommitted,
    #[msg("Juror has not committed for this round.")]
    NotCommitted,
    #[msg("Juror already revealed for this round.")]
    AlreadyRevealed,
    #[msg("Invalid commitment hash.")]
    InvalidCommitment,
    #[msg("Invalid dispute round.")]
    InvalidRound,
    #[msg("Invalid ZK proof or mismatched public commitments.")]
    ProofVerificationFailed,
    #[msg("No ruling available to appeal.")]
    NoRulingToAppeal,
}
