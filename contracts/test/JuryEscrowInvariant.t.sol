// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {JuryEscrow} from "../src/JuryEscrow.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";
import {MockZKVerifier} from "./mocks/MockZKVerifier.sol";

contract JuryEscrowHandler is Test {
    JuryEscrow public escrow;
    MockUSDC public usdc;
    address public client;
    address public provider;
    address public arbiter;
    address[5] public jurors;

    uint256[] public jobIds;

    constructor(
        JuryEscrow _escrow,
        MockUSDC _usdc,
        address _client,
        address _provider,
        address _arbiter,
        address[5] memory _jurors
    ) {
        escrow = _escrow;
        usdc = _usdc;
        client = _client;
        provider = _provider;
        arbiter = _arbiter;
        jurors = _jurors;
    }

    function createAndFund(uint96 rawAmount, bool isLaneA) external {
        uint256 amount = bound(uint256(rawAmount), 100, 10_000_000_000);
        usdc.mint(client, amount);
        vm.startPrank(client);
        usdc.approve(address(escrow), amount);
        uint256 id = escrow.createJob(
            provider,
            amount,
            keccak256("spec"),
            uint64(block.timestamp + 10 days),
            1 days,
            3 days,
            isLaneA ? JuryEscrow.Lane.A_OBJECTIVE : JuryEscrow.Lane.B_SUBJECTIVE,
            keccak256("labels"),
            isLaneA ? 9000 : 0
        );
        escrow.fund(id);
        vm.stopPrank();
        jobIds.push(id);
    }

    function deliverJob(uint256 seed) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[seed % jobIds.length];
        JuryEscrow.Job memory j = escrow.getJob(id);
        if (j.status != JuryEscrow.Status.Funded || block.timestamp > j.deliverBy) return;
        vm.prank(provider);
        escrow.deliver(id, keccak256("deliv"), keccak256("preds"));
    }

    function approveJob(uint256 seed) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[seed % jobIds.length];
        JuryEscrow.Job memory j = escrow.getJob(id);
        if (j.status != JuryEscrow.Status.Delivered) return;
        vm.prank(client);
        escrow.approve(id);
    }

    function disputeJob(uint256 seed) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[seed % jobIds.length];
        JuryEscrow.Job memory j = escrow.getJob(id);
        if (j.status != JuryEscrow.Status.Delivered) return;
        if (block.timestamp > uint256(j.deliveredAt) + uint256(j.reviewWindow)) return;
        vm.prank(client);
        escrow.dispute(id, keccak256("ev"));
    }

    function settleLaneA(uint256 seed, bool passed) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[seed % jobIds.length];
        JuryEscrow.Job memory j = escrow.getJob(id);
        if (j.lane != JuryEscrow.Lane.A_OBJECTIVE || j.status != JuryEscrow.Status.Disputed) return;
        if (block.timestamp > uint256(j.deliveredAt) + uint256(j.proofWindow)) return;

        bytes32[] memory pubInputs = new bytes32[](4);
        pubInputs[0] = j.labelsCommitment;
        pubInputs[1] = j.predictionsCommitment;
        pubInputs[2] = bytes32(uint256(j.thresholdBps));
        pubInputs[3] = bytes32(uint256(passed ? 1 : 0));

        vm.prank(client);
        escrow.submitCheckProof(id, hex"01", pubInputs);
    }

    function runRoundVoteAndFinalize(uint256 seed, uint8 outcomeSeed) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[seed % jobIds.length];
        JuryEscrow.Job memory j = escrow.getJob(id);
        if (j.lane != JuryEscrow.Lane.B_SUBJECTIVE || j.status != JuryEscrow.Status.Disputed) {
            return;
        }
        uint8 panel = j.round == 1 ? 3 : 5;
        JuryEscrow.Outcome o = JuryEscrow.Outcome(outcomeSeed % 3);
        for (uint8 i = 0; i < panel; i++) {
            bytes32 salt = keccak256(abi.encode(id, j.round, i));
            bytes32 comm = keccak256(abi.encode(id, j.round, jurors[i], o, salt));
            vm.prank(jurors[i]);
            escrow.commitVote(id, j.round, comm);
        }
        for (uint8 i = 0; i < panel; i++) {
            bytes32 salt = keccak256(abi.encode(id, j.round, i));
            vm.prank(jurors[i]);
            escrow.revealVote(id, j.round, o, salt, keccak256("out"));
        }
        escrow.finalizeRound(id);
    }

    function appealJob(uint256 seed, bool byClient) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[seed % jobIds.length];
        JuryEscrow.Job memory j = escrow.getJob(id);
        if (
            j.lane != JuryEscrow.Lane.B_SUBJECTIVE ||
            j.status != JuryEscrow.Status.Revealing ||
            !j.hasRuling ||
            j.round >= 3
        ) return;
        if (block.timestamp > uint256(j.roundFinalizedAt) + uint256(escrow.appealWindow())) return;

        address payer = byClient ? client : provider;
        uint256 bond = j.amount / 10;
        usdc.mint(payer, bond);
        vm.startPrank(payer);
        usdc.approve(address(escrow), bond);
        escrow.appeal(id);
        vm.stopPrank();
    }

    function arbiterRuleJob(uint256 seed, uint8 outcomeSeed) external {
        if (jobIds.length == 0) return;
        uint256 id = jobIds[seed % jobIds.length];
        JuryEscrow.Job memory j = escrow.getJob(id);
        if (
            j.lane != JuryEscrow.Lane.B_SUBJECTIVE ||
            j.status != JuryEscrow.Status.Revealing ||
            j.round != 3 ||
            j.hasRuling
        ) return;
        vm.prank(arbiter);
        escrow.arbiterRule(id, JuryEscrow.Outcome(outcomeSeed % 3));
    }

    function warpAndAutoRelease(uint256 seed) external {
        vm.warp(block.timestamp + 1 days);
        if (jobIds.length == 0) return;
        uint256 id = jobIds[seed % jobIds.length];
        JuryEscrow.Job memory j = escrow.getJob(id);
        if (
            (j.status == JuryEscrow.Status.Delivered &&
                block.timestamp > uint256(j.deliveredAt) + uint256(j.reviewWindow)) ||
            (j.status == JuryEscrow.Status.Disputed &&
                j.lane == JuryEscrow.Lane.A_OBJECTIVE &&
                block.timestamp > uint256(j.deliveredAt) + uint256(j.proofWindow))
        ) {
            escrow.autoRelease(id);
        }
    }

    function sumOpenJobsLocked() external view returns (uint256 sum) {
        for (uint256 i = 0; i < jobIds.length; i++) {
            JuryEscrow.Job memory j = escrow.getJob(jobIds[i]);
            if (j.status != JuryEscrow.Status.Settled) {
                sum += j.amount + j.appealBondAmount;
            }
        }
    }
}

contract JuryEscrowInvariantTest is StdInvariant, Test {
    MockUSDC internal usdc;
    MockZKVerifier internal verifier;
    JuryEscrow internal escrow;
    JuryEscrowHandler internal handler;

    address internal client = makeAddr("invClient");
    address internal provider = makeAddr("invProvider");
    address internal arbiter = makeAddr("invArbiter");
    address[5] internal jurors;

    function setUp() public {
        usdc = new MockUSDC();
        verifier = new MockZKVerifier();
        for (uint256 i = 0; i < 5; i++) {
            jurors[i] = makeAddr(string.concat("invJuror", vm.toString(i)));
        }
        escrow = new JuryEscrow(address(usdc), address(verifier), arbiter, jurors);
        handler = new JuryEscrowHandler(escrow, usdc, client, provider, arbiter, jurors);
        targetContract(address(handler));
    }

    function invariant_EscrowBalanceEqualsSumOfOpenJobs() public view {
        uint256 openSum = handler.sumOpenJobsLocked();
        assertEq(escrow.totalOpenLockedAmount(), openSum);
        assertEq(usdc.balanceOf(address(escrow)), openSum);
    }
}
