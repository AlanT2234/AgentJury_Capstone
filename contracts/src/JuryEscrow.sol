// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IZKVerifier} from "./IZKVerifier.sol";

/**
 * @title JuryEscrow
 * @notice Two-lane USDC escrow for human, company, and AI-agent jobs on Arc testnet.
 *         Lane A (objective): settled via ZK pass/fail proof against committed labels & predictions.
 *         Lane B (subjective): settled via commit-reveal AI juror panel with appeals to a human arbiter.
 * @dev Non-payable: all token accounting uses the ERC-20 USDC interface (6 decimals) to avoid
 *      mixing Arc's 18-decimal native gas representation with 6-decimal ERC-20 amounts.
 */
contract JuryEscrow is ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    enum Lane {
        A_OBJECTIVE,
        B_SUBJECTIVE
    }

    enum Status {
        Created,
        Funded,
        Delivered,
        Disputed,
        Revealing,
        Settled
    }

    enum Outcome {
        PayProvider,
        RefundClient,
        Split
    }

    struct Job {
        address client;
        address provider;
        uint256 amount;
        bytes32 specHash;
        uint64 deliverBy;
        uint64 reviewWindow;
        uint64 deliveredAt;
        uint64 proofWindow;
        bytes32 deliverableHash;
        bytes32 labelsCommitment;
        bytes32 predictionsCommitment;
        uint16 thresholdBps;
        Lane lane;
        Status status;
        uint8 round;
        bytes32 evidenceRoot;
        Outcome ruling;
        bool hasRuling;
        uint64 roundFinalizedAt;
        uint256 appealBondAmount;
        address appealBondPayer;
        Outcome appealBaselineRuling;
    }

    struct RoundState {
        uint64 commitDeadline;
        uint64 revealDeadline;
        uint8 commitCount;
        uint8 revealCount;
        uint8[3] votes; // indexed by uint8(Outcome)
    }

    IERC20 public immutable usdc;
    IZKVerifier public zkVerifier;
    address public arbiter;
    address[5] public jurors;

    uint64 public commitWindow = 1 days;
    uint64 public revealWindow = 1 days;
    uint64 public appealWindow = 2 days;
    uint64 public arbiterWindow = 7 days;

    uint256 public nextJobId = 1;
    uint256 public totalOpenLockedAmount;

    mapping(uint256 => Job) private _jobs;
    mapping(uint256 => mapping(uint8 => RoundState)) private _rounds;
    mapping(uint256 => mapping(uint8 => mapping(address => bytes32))) public voteCommitments;
    mapping(uint256 => mapping(uint8 => mapping(address => bool))) public hasRevealed;

    // Events
    event JobCreated(
        uint256 indexed jobId,
        address indexed client,
        address indexed provider,
        Lane lane,
        uint256 amount
    );
    event JobFunded(uint256 indexed jobId, address indexed client, uint256 amount);
    event JobDelivered(
        uint256 indexed jobId,
        address indexed provider,
        bytes32 deliverableHash,
        bytes32 predictionsCommitment
    );
    event JobApproved(uint256 indexed jobId, address indexed client);
    event JobDisputed(uint256 indexed jobId, address indexed client, bytes32 evidenceRoot);
    event ProofVerified(uint256 indexed jobId, bool passed);
    event VoteCommitted(
        uint256 indexed jobId,
        uint8 indexed round,
        address indexed juror,
        bytes32 commitment
    );
    event VoteRevealed(
        uint256 indexed jobId,
        uint8 indexed round,
        address indexed juror,
        Outcome outcome
    );
    event JurorVerdictLogged(
        uint256 indexed jobId,
        uint8 indexed round,
        address indexed juror,
        bytes32 outputHash
    );
    event RoundFinalized(
        uint256 indexed jobId,
        uint8 indexed round,
        Outcome outcome,
        bool hasMajority
    );
    event JobAppealed(
        uint256 indexed jobId,
        uint8 indexed fromRound,
        uint8 indexed toRound,
        address appellant,
        uint256 bondAmount
    );
    event AppealBondSettled(
        uint256 indexed jobId,
        address indexed recipient,
        uint256 amount,
        bool refunded
    );
    event ArbiterRuled(uint256 indexed jobId, address indexed arbiter, Outcome outcome);
    event JobSettled(
        uint256 indexed jobId,
        Outcome outcome,
        uint256 providerPayout,
        uint256 clientPayout
    );
    event JurorsUpdated(address[5] jurors);
    event ArbiterUpdated(address indexed arbiter);
    event ZKVerifierUpdated(address indexed verifier);

    // Custom errors
    error InvalidAddress();
    error InvalidAmount();
    error InvalidWindow();
    error InvalidThreshold();
    error JobNotFound();
    error InvalidStatus(Status expected, Status actual);
    error Unauthorized();
    error WrongLane();
    error DeadlineNotPassed();
    error DeadlinePassed();
    error AlreadyCommitted();
    error NotCommitted();
    error AlreadyRevealed();
    error InvalidCommitment();
    error InvalidRound();
    error ProofVerificationFailed();
    error InvalidPublicInputs();
    error NoRulingToAppeal();

    constructor(
        address _usdc,
        address _zkVerifier,
        address _arbiter,
        address[5] memory _jurors
    ) Ownable(msg.sender) {
        if (_usdc == address(0) || _arbiter == address(0)) revert InvalidAddress();
        _validateJurors(_jurors);
        usdc = IERC20(_usdc);
        zkVerifier = IZKVerifier(_zkVerifier);
        arbiter = _arbiter;
        jurors = _jurors;
    }

    function setJurors(address[5] calldata _jurors) external onlyOwner {
        _validateJurors(_jurors);
        jurors = _jurors;
        emit JurorsUpdated(_jurors);
    }

    function setArbiter(address _arbiter) external onlyOwner {
        if (_arbiter == address(0)) revert InvalidAddress();
        arbiter = _arbiter;
        emit ArbiterUpdated(_arbiter);
    }

    function setZKVerifier(address _zkVerifier) external onlyOwner {
        if (_zkVerifier == address(0)) revert InvalidAddress();
        zkVerifier = IZKVerifier(_zkVerifier);
        emit ZKVerifierUpdated(_zkVerifier);
    }

    function setWindows(
        uint64 _commitWindow,
        uint64 _revealWindow,
        uint64 _appealWindow,
        uint64 _arbiterWindow
    ) external onlyOwner {
        if (_commitWindow == 0 || _revealWindow == 0 || _appealWindow == 0 || _arbiterWindow == 0) {
            revert InvalidWindow();
        }
        commitWindow = _commitWindow;
        revealWindow = _revealWindow;
        appealWindow = _appealWindow;
        arbiterWindow = _arbiterWindow;
    }

    function getJob(uint256 jobId) external view returns (Job memory) {
        Job memory job = _jobs[jobId];
        if (job.client == address(0)) revert JobNotFound();
        return job;
    }

    function getJurors() external view returns (address[5] memory) {
        return jurors;
    }

    function getRoundState(uint256 jobId, uint8 round) external view returns (RoundState memory) {
        return _rounds[jobId][round];
    }

    function createJob(
        address provider,
        uint256 amount,
        bytes32 specHash,
        uint64 deliverBy,
        uint64 reviewWindow,
        uint64 proofWindow,
        Lane lane,
        bytes32 labelsCommitment,
        uint16 thresholdBps
    ) external returns (uint256 jobId) {
        if (provider == address(0) || provider == msg.sender) revert InvalidAddress();
        if (amount == 0) revert InvalidAmount();
        if (deliverBy <= block.timestamp || reviewWindow == 0) revert InvalidWindow();
        if (lane == Lane.A_OBJECTIVE) {
            if (thresholdBps == 0 || thresholdBps > 10_000) revert InvalidThreshold();
            if (proofWindow <= reviewWindow) {
                proofWindow = reviewWindow + 2 days;
            }
        }

        jobId = nextJobId++;
        Job storage job = _jobs[jobId];
        job.client = msg.sender;
        job.provider = provider;
        job.amount = amount;
        job.specHash = specHash;
        job.deliverBy = deliverBy;
        job.reviewWindow = reviewWindow;
        job.proofWindow = proofWindow;
        job.lane = lane;
        job.labelsCommitment = labelsCommitment;
        job.thresholdBps = thresholdBps;
        job.status = Status.Created;

        emit JobCreated(jobId, msg.sender, provider, lane, amount);
    }

    function fund(uint256 jobId) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (msg.sender != job.client) revert Unauthorized();
        if (job.status != Status.Created) revert InvalidStatus(Status.Created, job.status);

        job.status = Status.Funded;
        totalOpenLockedAmount += job.amount;
        usdc.safeTransferFrom(msg.sender, address(this), job.amount);

        emit JobFunded(jobId, msg.sender, job.amount);
    }

    function deliver(
        uint256 jobId,
        bytes32 deliverableHash,
        bytes32 predictionsCommitment
    ) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (msg.sender != job.provider) revert Unauthorized();
        if (job.status != Status.Funded) revert InvalidStatus(Status.Funded, job.status);
        if (block.timestamp > job.deliverBy) revert DeadlinePassed();

        job.deliverableHash = deliverableHash;
        job.predictionsCommitment = predictionsCommitment;
        job.deliveredAt = uint64(block.timestamp);
        job.status = Status.Delivered;

        emit JobDelivered(jobId, msg.sender, deliverableHash, predictionsCommitment);
    }

    function approve(uint256 jobId) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (msg.sender != job.client) revert Unauthorized();
        if (job.status != Status.Delivered) revert InvalidStatus(Status.Delivered, job.status);

        emit JobApproved(jobId, msg.sender);
        _settle(jobId, job, Outcome.PayProvider);
    }

    /**
     * @notice Releases funds to provider after the review window passes in silence,
     *         OR on Lane A if the client failed to submit a proof within proofWindow after delivery.
     */
    function autoRelease(uint256 jobId) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (job.status == Status.Delivered) {
            if (block.timestamp <= uint256(job.deliveredAt) + uint256(job.reviewWindow)) {
                revert DeadlineNotPassed();
            }
            _settle(jobId, job, Outcome.PayProvider);
            return;
        }
        if (job.status == Status.Disputed && job.lane == Lane.A_OBJECTIVE) {
            if (block.timestamp <= uint256(job.deliveredAt) + uint256(job.proofWindow)) {
                revert DeadlineNotPassed();
            }
            _settle(jobId, job, Outcome.PayProvider);
            return;
        }
        revert InvalidStatus(Status.Delivered, job.status);
    }

    function dispute(uint256 jobId, bytes32 evidenceRoot) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (msg.sender != job.client) revert Unauthorized();
        if (job.status != Status.Delivered) revert InvalidStatus(Status.Delivered, job.status);
        if (block.timestamp > uint256(job.deliveredAt) + uint256(job.reviewWindow)) {
            revert DeadlinePassed();
        }

        job.status = Status.Disputed;
        job.evidenceRoot = evidenceRoot;

        if (job.lane == Lane.B_SUBJECTIVE) {
            job.round = 1;
            _initRound(jobId, 1);
        }

        emit JobDisputed(jobId, msg.sender, evidenceRoot);
    }

    /**
     * @notice Lane A: verifies a Noir/Barretenberg proof against labelsCommitment,
     *         predictionsCommitment, thresholdBps, and public passed flag.
     * @dev Public inputs layout (4 words when SHA-256 hashes are split or masked, OR
     *      for SHA-256 Noir circuits with 32-byte arrays each byte is a field element, OR
     *      2-limb / field-reduced public inputs). We bind publicInputs via:
     *      publicInputs[0..31] = labelsCommitment bytes (32 fields)
     *      publicInputs[32..63] = predictionsCommitment bytes (32 fields)
     *      publicInputs[64] = bytes32(uint256(thresholdBps))
     *      publicInputs[65] = bytes32(uint256(passed ? 1 : 0))
     *      Wait: also support compact 4-word form (if verifier uses 4 words) or 66-word form!
     */
    function submitCheckProof(
        uint256 jobId,
        bytes calldata proof,
        bytes32[] calldata publicInputs
    ) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (job.lane != Lane.A_OBJECTIVE) revert WrongLane();
        if (msg.sender != job.client) revert Unauthorized();
        if (job.status != Status.Disputed) revert InvalidStatus(Status.Disputed, job.status);
        if (block.timestamp > uint256(job.deliveredAt) + uint256(job.proofWindow)) {
            revert DeadlinePassed();
        }
        if (address(zkVerifier) == address(0)) revert InvalidAddress();

        bool passed = _validateLaneAPublicInputs(job, publicInputs);
        if (!zkVerifier.verify(proof, publicInputs)) revert ProofVerificationFailed();

        emit ProofVerified(jobId, passed);
        _settle(jobId, job, passed ? Outcome.PayProvider : Outcome.RefundClient);
    }

    function commitVote(
        uint256 jobId,
        uint8 round,
        bytes32 commitment
    ) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (job.lane != Lane.B_SUBJECTIVE) revert WrongLane();
        if (job.status != Status.Disputed) revert InvalidStatus(Status.Disputed, job.status);
        if (round == 0 || round > 2 || round != job.round) revert InvalidRound();
        if (!_isJurorInRound(round, msg.sender)) revert Unauthorized();

        RoundState storage rs = _rounds[jobId][round];
        if (block.timestamp > rs.commitDeadline) revert DeadlinePassed();
        if (voteCommitments[jobId][round][msg.sender] != bytes32(0)) revert AlreadyCommitted();
        if (commitment == bytes32(0)) revert InvalidCommitment();

        voteCommitments[jobId][round][msg.sender] = commitment;
        rs.commitCount += 1;

        emit VoteCommitted(jobId, round, msg.sender, commitment);

        uint8 panelSize = _panelSize(round);
        if (rs.commitCount == panelSize) {
            job.status = Status.Revealing;
            rs.revealDeadline = uint64(block.timestamp) + revealWindow;
        }
    }

    function revealVote(
        uint256 jobId,
        uint8 round,
        Outcome outcome,
        bytes32 salt,
        bytes32 outputHash
    ) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (job.lane != Lane.B_SUBJECTIVE) revert WrongLane();
        if (round == 0 || round > 2 || round != job.round) revert InvalidRound();
        if (!_isJurorInRound(round, msg.sender)) revert Unauthorized();

        RoundState storage rs = _rounds[jobId][round];
        if (job.status == Status.Disputed) {
            if (block.timestamp <= rs.commitDeadline || rs.commitCount == 0) {
                revert InvalidStatus(Status.Revealing, job.status);
            }
            job.status = Status.Revealing;
            if (rs.revealDeadline == 0) {
                rs.revealDeadline = uint64(block.timestamp) + revealWindow;
            }
        } else if (job.status != Status.Revealing || job.hasRuling) {
            revert InvalidStatus(Status.Revealing, job.status);
        }

        if (block.timestamp > rs.revealDeadline) revert DeadlinePassed();
        if (hasRevealed[jobId][round][msg.sender]) revert AlreadyRevealed();

        bytes32 storedCommitment = voteCommitments[jobId][round][msg.sender];
        if (storedCommitment == bytes32(0)) revert NotCommitted();

        bytes32 expected = keccak256(abi.encode(jobId, round, msg.sender, outcome, salt));
        if (expected != storedCommitment) revert InvalidCommitment();

        hasRevealed[jobId][round][msg.sender] = true;
        rs.revealCount += 1;
        rs.votes[uint8(outcome)] += 1;

        emit VoteRevealed(jobId, round, msg.sender, outcome);
        emit JurorVerdictLogged(jobId, round, msg.sender, outputHash);
    }

    /**
     * @notice Finalizes an active Lane B jury round once all committed jurors revealed or revealDeadline passed,
     *         OR settles a ruled round once the appeal window expires without an appeal,
     *         OR settles Round 3 (Arbiter) to Split if the arbiter fails to rule before arbiterWindow expires.
     */
    function finalizeRound(uint256 jobId) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (job.lane != Lane.B_SUBJECTIVE) revert WrongLane();

        // Case 1: Round 1 or 2 already has a ruling and appealWindow expired -> settle
        if (job.status == Status.Revealing && job.hasRuling) {
            if (block.timestamp <= uint256(job.roundFinalizedAt) + uint256(appealWindow)) {
                revert DeadlineNotPassed();
            }
            _settleBondIfLocked(jobId, job, job.ruling);
            _settle(jobId, job, job.ruling);
            return;
        }

        // Case 2: Round 3 (Arbiter) timed out without arbiter ruling -> pay Split
        if (job.status == Status.Revealing && job.round == 3 && !job.hasRuling) {
            if (block.timestamp <= uint256(job.roundFinalizedAt) + uint256(arbiterWindow)) {
                revert DeadlineNotPassed();
            }
            _settleBondIfLocked(jobId, job, Outcome.Split);
            _settle(jobId, job, Outcome.Split);
            return;
        }

        // Case 3: Active Round 1 or 2 tallying
        uint8 round = job.round;
        if (round == 0 || round > 2) revert InvalidRound();

        RoundState storage rs = _rounds[jobId][round];
        if (job.status == Status.Disputed) {
            if (block.timestamp <= rs.commitDeadline) revert DeadlineNotPassed();
            // If nobody even committed by commitDeadline, escalate directly
            if (rs.commitCount == 0) {
                _escalateRound(jobId, job, round, Outcome.PayProvider, false);
                return;
            }
            // Some committed, none revealed yet; ensure reveal window was given
            if (rs.revealDeadline == 0) {
                rs.revealDeadline = rs.commitDeadline + revealWindow;
            }
            if (block.timestamp <= rs.revealDeadline) revert DeadlineNotPassed();
        } else if (job.status == Status.Revealing) {
            if (rs.revealCount < rs.commitCount && block.timestamp <= rs.revealDeadline) {
                revert DeadlineNotPassed();
            }
        } else {
            revert InvalidStatus(Status.Revealing, job.status);
        }

        uint8 panelSize = _panelSize(round);
        uint8 minPanelQuorum = (panelSize / 2) + 1;

        (bool hasMajority, Outcome winner) = _computeStrictMajority(
            rs.votes,
            rs.revealCount,
            minPanelQuorum
        );

        if (hasMajority) {
            job.ruling = winner;
            job.hasRuling = true;
            job.roundFinalizedAt = uint64(block.timestamp);
            job.status = Status.Revealing;

            // Resolve any pending appeal bond from the prior round immediately
            _settleBondIfLocked(jobId, job, winner);

            emit RoundFinalized(jobId, round, winner, true);
        } else {
            _escalateRound(jobId, job, round, Outcome.Split, false);
        }
    }

    function appeal(uint256 jobId) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (job.lane != Lane.B_SUBJECTIVE) revert WrongLane();
        if (job.status != Status.Revealing || !job.hasRuling) revert NoRulingToAppeal();
        if (job.round >= 3) revert InvalidRound();
        if (msg.sender != job.client && msg.sender != job.provider) revert Unauthorized();
        if (block.timestamp > uint256(job.roundFinalizedAt) + uint256(appealWindow)) {
            revert DeadlinePassed();
        }

        uint256 bond = job.amount / 10;
        if (bond == 0) revert InvalidAmount();

        uint8 fromRound = job.round;
        uint8 toRound = fromRound + 1;

        job.appealBondAmount = bond;
        job.appealBondPayer = msg.sender;
        job.appealBaselineRuling = job.ruling;
        job.hasRuling = false;
        job.round = toRound;

        totalOpenLockedAmount += bond;
        usdc.safeTransferFrom(msg.sender, address(this), bond);

        if (toRound == 2) {
            job.status = Status.Disputed;
            _initRound(jobId, 2);
        } else {
            // Round 3: Human arbiter
            job.status = Status.Revealing;
            job.roundFinalizedAt = uint64(block.timestamp);
        }

        emit JobAppealed(jobId, fromRound, toRound, msg.sender, bond);
    }

    function arbiterRule(uint256 jobId, Outcome outcome) external nonReentrant {
        Job storage job = _requireJob(jobId);
        if (job.lane != Lane.B_SUBJECTIVE) revert WrongLane();
        if (msg.sender != arbiter) revert Unauthorized();
        if (job.status != Status.Revealing || job.round != 3 || job.hasRuling) {
            revert InvalidStatus(Status.Revealing, job.status);
        }

        _settleBondIfLocked(jobId, job, outcome);
        emit ArbiterRuled(jobId, msg.sender, outcome);
        _settle(jobId, job, outcome);
    }

    // ---------------- Internal Helpers ----------------

    function _requireJob(uint256 jobId) internal view returns (Job storage job) {
        job = _jobs[jobId];
        if (job.client == address(0)) revert JobNotFound();
    }

    function _validateJurors(address[5] memory _jurors) internal pure {
        for (uint256 i = 0; i < 5; i++) {
            if (_jurors[i] == address(0)) revert InvalidAddress();
            for (uint256 j = i + 1; j < 5; j++) {
                if (_jurors[i] == _jurors[j]) revert InvalidAddress();
            }
        }
    }

    function _panelSize(uint8 round) internal pure returns (uint8) {
        return round == 1 ? 3 : 5;
    }

    function _isJurorInRound(uint8 round, address candidate) internal view returns (bool) {
        uint8 limit = _panelSize(round);
        for (uint8 i = 0; i < limit; i++) {
            if (jurors[i] == candidate) return true;
        }
        return false;
    }

    function _initRound(uint256 jobId, uint8 round) internal {
        RoundState storage rs = _rounds[jobId][round];
        rs.commitDeadline = uint64(block.timestamp) + commitWindow;
        rs.revealDeadline = rs.commitDeadline + revealWindow;
    }

    function _computeStrictMajority(
        uint8[3] memory votes,
        uint8 revealCount,
        uint8 minPanelQuorum
    ) internal pure returns (bool hasMajority, Outcome winner) {
        if (revealCount < minPanelQuorum) {
            return (false, Outcome.Split);
        }
        for (uint8 i = 0; i < 3; i++) {
            if (uint256(votes[i]) * 2 > uint256(revealCount)) {
                return (true, Outcome(i));
            }
        }
        return (false, Outcome.Split);
    }

    function _escalateRound(
        uint256 jobId,
        Job storage job,
        uint8 fromRound,
        Outcome placeholder,
        bool hasMajority
    ) internal {
        emit RoundFinalized(jobId, fromRound, placeholder, hasMajority);
        if (fromRound == 1) {
            job.round = 2;
            job.status = Status.Disputed;
            _initRound(jobId, 2);
        } else {
            // Round 2 escalates to Round 3 (Human Arbiter)
            job.round = 3;
            job.status = Status.Revealing;
            job.roundFinalizedAt = uint64(block.timestamp);
        }
    }

    function _settleBondIfLocked(
        uint256 jobId,
        Job storage job,
        Outcome finalOutcome
    ) internal {
        uint256 bond = job.appealBondAmount;
        if (bond == 0) return;

        address payer = job.appealBondPayer;
        bool rulingChanged = finalOutcome != job.appealBaselineRuling;
        address recipient = rulingChanged
            ? payer
            : (payer == job.client ? job.provider : job.client);

        job.appealBondAmount = 0;
        job.appealBondPayer = address(0);
        totalOpenLockedAmount -= bond;

        usdc.safeTransfer(recipient, bond);
        emit AppealBondSettled(jobId, recipient, bond, rulingChanged);
    }

    function _settle(
        uint256 jobId,
        Job storage job,
        Outcome outcome
    ) internal {
        job.ruling = outcome;
        job.hasRuling = true;
        job.status = Status.Settled;

        uint256 amount = job.amount;
        totalOpenLockedAmount -= amount;

        uint256 providerPayout = 0;
        uint256 clientPayout = 0;

        if (outcome == Outcome.PayProvider) {
            providerPayout = amount;
            usdc.safeTransfer(job.provider, providerPayout);
        } else if (outcome == Outcome.RefundClient) {
            clientPayout = amount;
            usdc.safeTransfer(job.client, clientPayout);
        } else {
            providerPayout = amount / 2;
            clientPayout = amount - providerPayout;
            if (providerPayout > 0) usdc.safeTransfer(job.provider, providerPayout);
            if (clientPayout > 0) usdc.safeTransfer(job.client, clientPayout);
        }

        emit JobSettled(jobId, outcome, providerPayout, clientPayout);
    }

    /**
     * @dev Validates Lane A public inputs against the job's commitments & threshold.
     *      Supports the Noir SHA-256 circuit layout:
     *        - [0..31]: labelsCommitment bytes (32 fields, 0..255 each)
     *        - [32..63]: predictionsCommitment bytes (32 fields, 0..255 each)
     *        - [64]: thresholdBps
     *        - [65]: passed (0 or 1)
     *      Also supports compact 4-word mock/packed layout when length == 4:
     *        - [0]: labelsCommitment
     *        - [1]: predictionsCommitment
     *        - [2]: bytes32(uint256(thresholdBps))
     *        - [3]: bytes32(uint256(passed ? 1 : 0))
     */
    function _validateLaneAPublicInputs(
        Job storage job,
        bytes32[] calldata publicInputs
    ) internal view returns (bool passed) {
        if (publicInputs.length == 66) {
            bytes32 labelsReconstructed;
            bytes32 predsReconstructed;
            for (uint256 i = 0; i < 32; i++) {
                uint256 bLabel = uint256(publicInputs[i]);
                uint256 bPred = uint256(publicInputs[32 + i]);
                if (bLabel > 255 || bPred > 255) revert InvalidPublicInputs();
                labelsReconstructed |= bytes32(bLabel << ((31 - i) * 8));
                predsReconstructed |= bytes32(bPred << ((31 - i) * 8));
            }
            if (
                labelsReconstructed != job.labelsCommitment ||
                predsReconstructed != job.predictionsCommitment ||
                uint256(publicInputs[64]) != uint256(job.thresholdBps)
            ) {
                revert InvalidPublicInputs();
            }
            uint256 flag = uint256(publicInputs[65]);
            if (flag > 1) revert InvalidPublicInputs();
            return flag == 1;
        }

        if (publicInputs.length == 4) {
            if (
                publicInputs[0] != job.labelsCommitment ||
                publicInputs[1] != job.predictionsCommitment ||
                uint256(publicInputs[2]) != uint256(job.thresholdBps)
            ) {
                revert InvalidPublicInputs();
            }
            uint256 flag = uint256(publicInputs[3]);
            if (flag > 1) revert InvalidPublicInputs();
            return flag == 1;
        }

        revert InvalidPublicInputs();
    }
}
