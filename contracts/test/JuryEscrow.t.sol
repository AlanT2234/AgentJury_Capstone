// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {JuryEscrow} from "../src/JuryEscrow.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";
import {MockZKVerifier} from "./mocks/MockZKVerifier.sol";

contract JuryEscrowTest is Test {
    MockUSDC internal usdc;
    MockZKVerifier internal verifier;
    JuryEscrow internal escrow;

    address internal client = makeAddr("client");
    address internal provider = makeAddr("provider");
    address internal arbiter = makeAddr("arbiter");
    address[5] internal jurors;

    uint256 internal constant ONE_THOUSAND = 1_000_000_000; // 1,000 USDC (6 decimals)
    bytes32 internal constant SPEC_HASH = keccak256("spec-v1");
    bytes32 internal constant LABELS_COMMIT = keccak256("labels-64");
    bytes32 internal constant PREDS_COMMIT = keccak256("preds-64");
    bytes32 internal constant DELIVERABLE_HASH = keccak256("deliverable-1");
    bytes32 internal constant EVIDENCE_ROOT = keccak256("evidence-1");

    function setUp() public {
        usdc = new MockUSDC();
        verifier = new MockZKVerifier();
        for (uint256 i = 0; i < 5; i++) {
            jurors[i] = makeAddr(string.concat("juror", vm.toString(i)));
        }

        escrow = new JuryEscrow(address(usdc), address(verifier), arbiter, jurors);

        usdc.mint(client, 100_000_000_000); // 100k USDC
        usdc.mint(provider, 100_000_000_000);
        vm.prank(client);
        usdc.approve(address(escrow), type(uint256).max);
        vm.prank(provider);
        usdc.approve(address(escrow), type(uint256).max);
    }

    function _createAndFund(JuryEscrow.Lane lane, uint256 amount) internal returns (uint256 jobId) {
        vm.prank(client);
        jobId = escrow.createJob(
            provider,
            amount,
            SPEC_HASH,
            uint64(block.timestamp + 5 days),
            2 days,
            4 days,
            lane,
            lane == JuryEscrow.Lane.A_OBJECTIVE ? LABELS_COMMIT : bytes32(0),
            lane == JuryEscrow.Lane.A_OBJECTIVE ? 9000 : 0
        );
        vm.prank(client);
        escrow.fund(jobId);
    }

    function _commit(
        uint256 jobId,
        uint8 round,
        address juror,
        JuryEscrow.Outcome outcome,
        bytes32 salt
    ) internal {
        bytes32 c = keccak256(abi.encode(jobId, round, juror, outcome, salt));
        vm.prank(juror);
        escrow.commitVote(jobId, round, c);
    }

    function _reveal(
        uint256 jobId,
        uint8 round,
        address juror,
        JuryEscrow.Outcome outcome,
        bytes32 salt
    ) internal {
        vm.prank(juror);
        escrow.revealVote(jobId, round, outcome, salt, keccak256(abi.encode("out", juror, round)));
    }

    // ---------- Happy Path & Review Timeout ----------

    function test_HappyPathApprove() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.B_SUBJECTIVE, ONE_THOUSAND);
        uint256 providerBefore = usdc.balanceOf(provider);

        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, bytes32(0));

        vm.prank(client);
        escrow.approve(jobId);

        JuryEscrow.Job memory j = escrow.getJob(jobId);
        assertEq(uint8(j.status), uint8(JuryEscrow.Status.Settled));
        assertEq(uint8(j.ruling), uint8(JuryEscrow.Outcome.PayProvider));
        assertEq(usdc.balanceOf(provider) - providerBefore, ONE_THOUSAND);
        assertEq(escrow.totalOpenLockedAmount(), 0);
    }

    function test_AutoReleaseAfterReviewWindow() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.B_SUBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, bytes32(0));

        // Cannot auto-release before reviewWindow
        vm.warp(block.timestamp + 2 days);
        vm.expectRevert(JuryEscrow.DeadlineNotPassed.selector);
        escrow.autoRelease(jobId);

        // Succeeds 1 second after reviewWindow
        vm.warp(block.timestamp + 1);
        uint256 providerBefore = usdc.balanceOf(provider);
        escrow.autoRelease(jobId);

        assertEq(usdc.balanceOf(provider) - providerBefore, ONE_THOUSAND);
        assertEq(uint8(escrow.getJob(jobId).status), uint8(JuryEscrow.Status.Settled));
    }

    // ---------- Lane A: ZK Proof & Proof Timeout ----------

    function test_LaneA_ProofPassedPaysProvider() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.A_OBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, PREDS_COMMIT);
        vm.prank(client);
        escrow.dispute(jobId, EVIDENCE_ROOT);

        bytes32[] memory pubInputs = new bytes32[](4);
        pubInputs[0] = LABELS_COMMIT;
        pubInputs[1] = PREDS_COMMIT;
        pubInputs[2] = bytes32(uint256(9000));
        pubInputs[3] = bytes32(uint256(1)); // passed

        uint256 providerBefore = usdc.balanceOf(provider);
        vm.prank(client);
        escrow.submitCheckProof(jobId, hex"1234", pubInputs);

        assertEq(usdc.balanceOf(provider) - providerBefore, ONE_THOUSAND);
        assertEq(uint8(escrow.getJob(jobId).ruling), uint8(JuryEscrow.Outcome.PayProvider));
    }

    function test_LaneA_ProofFailedRefundsClient() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.A_OBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, PREDS_COMMIT);
        vm.prank(client);
        escrow.dispute(jobId, EVIDENCE_ROOT);

        bytes32[] memory pubInputs = new bytes32[](4);
        pubInputs[0] = LABELS_COMMIT;
        pubInputs[1] = PREDS_COMMIT;
        pubInputs[2] = bytes32(uint256(9000));
        pubInputs[3] = bytes32(uint256(0)); // failed

        uint256 clientBefore = usdc.balanceOf(client);
        vm.prank(client);
        escrow.submitCheckProof(jobId, hex"1234", pubInputs);

        assertEq(usdc.balanceOf(client) - clientBefore, ONE_THOUSAND);
        assertEq(uint8(escrow.getJob(jobId).ruling), uint8(JuryEscrow.Outcome.RefundClient));
    }

    function test_LaneA_InvalidProofReverts() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.A_OBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, PREDS_COMMIT);
        vm.prank(client);
        escrow.dispute(jobId, EVIDENCE_ROOT);

        verifier.setShouldVerify(false);
        bytes32[] memory pubInputs = new bytes32[](4);
        pubInputs[0] = LABELS_COMMIT;
        pubInputs[1] = PREDS_COMMIT;
        pubInputs[2] = bytes32(uint256(9000));
        pubInputs[3] = bytes32(uint256(1));

        vm.prank(client);
        vm.expectRevert(JuryEscrow.ProofVerificationFailed.selector);
        escrow.submitCheckProof(jobId, hex"1234", pubInputs);
    }

    function test_LaneA_NoProofWithinWindowPaysProvider() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.A_OBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, PREDS_COMMIT);
        vm.prank(client);
        escrow.dispute(jobId, EVIDENCE_ROOT);

        vm.warp(block.timestamp + 4 days + 1);
        uint256 providerBefore = usdc.balanceOf(provider);
        escrow.autoRelease(jobId);

        assertEq(usdc.balanceOf(provider) - providerBefore, ONE_THOUSAND);
        assertEq(uint8(escrow.getJob(jobId).status), uint8(JuryEscrow.Status.Settled));
    }

    // ---------- Lane B: Commit-Reveal, Escalation, Appeals, Arbiter ----------

    function test_LaneB_Round1MajorityAndSettleAfterAppealWindow() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.B_SUBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, bytes32(0));
        vm.prank(client);
        escrow.dispute(jobId, EVIDENCE_ROOT);

        bytes32 s0 = keccak256("s0");
        bytes32 s1 = keccak256("s1");
        bytes32 s2 = keccak256("s2");

        _commit(jobId, 1, jurors[0], JuryEscrow.Outcome.Split, s0);
        _commit(jobId, 1, jurors[1], JuryEscrow.Outcome.PayProvider, s1);
        _commit(jobId, 1, jurors[2], JuryEscrow.Outcome.Split, s2);

        _reveal(jobId, 1, jurors[0], JuryEscrow.Outcome.Split, s0);
        _reveal(jobId, 1, jurors[1], JuryEscrow.Outcome.PayProvider, s1);
        _reveal(jobId, 1, jurors[2], JuryEscrow.Outcome.Split, s2);

        escrow.finalizeRound(jobId);
        JuryEscrow.Job memory j = escrow.getJob(jobId);
        assertTrue(j.hasRuling);
        assertEq(uint8(j.ruling), uint8(JuryEscrow.Outcome.Split));

        // After appeal window expires, finalizeRound settles 50/50
        vm.warp(block.timestamp + 2 days + 1);
        uint256 clientBefore = usdc.balanceOf(client);
        uint256 providerBefore = usdc.balanceOf(provider);
        escrow.finalizeRound(jobId);

        assertEq(usdc.balanceOf(client) - clientBefore, 500_000_000);
        assertEq(usdc.balanceOf(provider) - providerBefore, 500_000_000);
        assertEq(escrow.totalOpenLockedAmount(), 0);
    }

    function test_LaneB_TieAndInsufficientRevealsEscalateToArbiter() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.B_SUBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, bytes32(0));
        vm.prank(client);
        escrow.dispute(jobId, EVIDENCE_ROOT);

        // Round 1: only 1 of 3 jurors reveals (< majority of panel -> escalates to Round 2)
        bytes32 s0 = keccak256("r1-0");
        _commit(jobId, 1, jurors[0], JuryEscrow.Outcome.PayProvider, s0);
        _commit(jobId, 1, jurors[1], JuryEscrow.Outcome.RefundClient, keccak256("r1-1"));
        _commit(jobId, 1, jurors[2], JuryEscrow.Outcome.Split, keccak256("r1-2"));

        _reveal(jobId, 1, jurors[0], JuryEscrow.Outcome.PayProvider, s0);
        vm.warp(block.timestamp + 1 days + 1);
        escrow.finalizeRound(jobId);

        JuryEscrow.Job memory j = escrow.getJob(jobId);
        assertEq(j.round, 2);
        assertEq(uint8(j.status), uint8(JuryEscrow.Status.Disputed));

        // Round 2: 5 jurors commit, 4 reveal in a 2-2 tie -> escalates to Round 3 (Arbiter)
        bytes32[5] memory salts = [
            keccak256("r2-0"),
            keccak256("r2-1"),
            keccak256("r2-2"),
            keccak256("r2-3"),
            keccak256("r2-4")
        ];
        _commit(jobId, 2, jurors[0], JuryEscrow.Outcome.PayProvider, salts[0]);
        _commit(jobId, 2, jurors[1], JuryEscrow.Outcome.PayProvider, salts[1]);
        _commit(jobId, 2, jurors[2], JuryEscrow.Outcome.Split, salts[2]);
        _commit(jobId, 2, jurors[3], JuryEscrow.Outcome.Split, salts[3]);
        _commit(jobId, 2, jurors[4], JuryEscrow.Outcome.RefundClient, salts[4]);

        _reveal(jobId, 2, jurors[0], JuryEscrow.Outcome.PayProvider, salts[0]);
        _reveal(jobId, 2, jurors[1], JuryEscrow.Outcome.PayProvider, salts[1]);
        _reveal(jobId, 2, jurors[2], JuryEscrow.Outcome.Split, salts[2]);
        _reveal(jobId, 2, jurors[3], JuryEscrow.Outcome.Split, salts[3]);
        // jurors[4] fails to reveal

        vm.warp(block.timestamp + 1 days + 1);
        escrow.finalizeRound(jobId);

        j = escrow.getJob(jobId);
        assertEq(j.round, 3);
        assertEq(uint8(j.status), uint8(JuryEscrow.Status.Revealing));

        // Arbiter rules PayProvider
        uint256 providerBefore = usdc.balanceOf(provider);
        vm.prank(arbiter);
        escrow.arbiterRule(jobId, JuryEscrow.Outcome.PayProvider);

        assertEq(usdc.balanceOf(provider) - providerBefore, ONE_THOUSAND);
        assertEq(uint8(escrow.getJob(jobId).status), uint8(JuryEscrow.Status.Settled));
    }

    function test_LaneB_AppealBondRefundedWhenChangedAndForfeitedWhenUpheld() public {
        // Case A: Ruling changes -> bond refunded to appellant
        uint256 job1 = _createAndFund(JuryEscrow.Lane.B_SUBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(job1, DELIVERABLE_HASH, bytes32(0));
        vm.prank(client);
        escrow.dispute(job1, EVIDENCE_ROOT);

        for (uint256 i = 0; i < 3; i++) {
            _commit(job1, 1, jurors[i], JuryEscrow.Outcome.RefundClient, keccak256(abi.encode("j1", i)));
        }
        for (uint256 i = 0; i < 3; i++) {
            _reveal(job1, 1, jurors[i], JuryEscrow.Outcome.RefundClient, keccak256(abi.encode("j1", i)));
        }
        escrow.finalizeRound(job1);

        // Provider appeals (100 USDC bond)
        uint256 providerAfterDeposit = usdc.balanceOf(provider) - 100_000_000;
        vm.prank(provider);
        escrow.appeal(job1);
        assertEq(usdc.balanceOf(provider), providerAfterDeposit);

        // Round 2 rules PayProvider -> ruling changed -> bond refunded to provider
        for (uint256 i = 0; i < 5; i++) {
            _commit(job1, 2, jurors[i], JuryEscrow.Outcome.PayProvider, keccak256(abi.encode("j1-r2", i)));
        }
        for (uint256 i = 0; i < 5; i++) {
            _reveal(job1, 2, jurors[i], JuryEscrow.Outcome.PayProvider, keccak256(abi.encode("j1-r2", i)));
        }
        escrow.finalizeRound(job1);
        assertEq(usdc.balanceOf(provider), providerAfterDeposit + 100_000_000);

        // Case B: Ruling upheld -> bond forfeited to opposing party
        uint256 job2 = _createAndFund(JuryEscrow.Lane.B_SUBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(job2, DELIVERABLE_HASH, bytes32(0));
        vm.prank(client);
        escrow.dispute(job2, EVIDENCE_ROOT);

        for (uint256 i = 0; i < 3; i++) {
            _commit(job2, 1, jurors[i], JuryEscrow.Outcome.RefundClient, keccak256(abi.encode("j2", i)));
        }
        for (uint256 i = 0; i < 3; i++) {
            _reveal(job2, 1, jurors[i], JuryEscrow.Outcome.RefundClient, keccak256(abi.encode("j2", i)));
        }
        escrow.finalizeRound(job2);

        uint256 clientBeforeAppeal = usdc.balanceOf(client);
        vm.prank(provider);
        escrow.appeal(job2);

        // Round 2 upholds RefundClient -> bond forfeited to client immediately
        for (uint256 i = 0; i < 5; i++) {
            _commit(job2, 2, jurors[i], JuryEscrow.Outcome.RefundClient, keccak256(abi.encode("j2-r2", i)));
        }
        for (uint256 i = 0; i < 5; i++) {
            _reveal(job2, 2, jurors[i], JuryEscrow.Outcome.RefundClient, keccak256(abi.encode("j2-r2", i)));
        }
        escrow.finalizeRound(job2);
        assertEq(usdc.balanceOf(client), clientBeforeAppeal + 100_000_000);
    }

    function test_LaneB_ArbiterTimeoutPaysSplit() public {
        uint256 jobId = _createAndFund(JuryEscrow.Lane.B_SUBJECTIVE, ONE_THOUSAND);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, bytes32(0));
        vm.prank(client);
        escrow.dispute(jobId, EVIDENCE_ROOT);

        // Force Round 1 and Round 2 timeouts with 0 commits -> reaches Round 3
        vm.warp(block.timestamp + 1 days + 1);
        escrow.finalizeRound(jobId);
        vm.warp(block.timestamp + 1 days + 1);
        escrow.finalizeRound(jobId);
        assertEq(escrow.getJob(jobId).round, 3);

        // Arbiter does not rule within 7 days -> Split
        vm.warp(block.timestamp + 7 days + 1);
        uint256 clientBefore = usdc.balanceOf(client);
        uint256 providerBefore = usdc.balanceOf(provider);
        escrow.finalizeRound(jobId);

        assertEq(usdc.balanceOf(client) - clientBefore, 500_000_000);
        assertEq(usdc.balanceOf(provider) - providerBefore, 500_000_000);
    }

    // ---------- Fuzz Tests ----------

    function testFuzz_SplitConservesExactAmount(uint96 rawAmount) public {
        uint256 amount = bound(uint256(rawAmount), 10, 50_000_000_000);
        usdc.mint(client, amount);

        uint256 jobId = _createAndFund(JuryEscrow.Lane.B_SUBJECTIVE, amount);
        vm.prank(provider);
        escrow.deliver(jobId, DELIVERABLE_HASH, bytes32(0));
        vm.prank(client);
        escrow.dispute(jobId, EVIDENCE_ROOT);

        for (uint256 i = 0; i < 3; i++) {
            _commit(jobId, 1, jurors[i], JuryEscrow.Outcome.Split, keccak256(abi.encode("fz", i)));
        }
        for (uint256 i = 0; i < 3; i++) {
            _reveal(jobId, 1, jurors[i], JuryEscrow.Outcome.Split, keccak256(abi.encode("fz", i)));
        }
        escrow.finalizeRound(jobId);
        vm.warp(block.timestamp + 2 days + 1);

        uint256 clientBefore = usdc.balanceOf(client);
        uint256 providerBefore = usdc.balanceOf(provider);
        escrow.finalizeRound(jobId);

        uint256 paidProvider = usdc.balanceOf(provider) - providerBefore;
        uint256 paidClient = usdc.balanceOf(client) - clientBefore;
        assertEq(paidProvider + paidClient, amount);
        assertEq(escrow.totalOpenLockedAmount(), 0);
    }
}
