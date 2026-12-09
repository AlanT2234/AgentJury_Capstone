// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {JuryEscrow} from "../src/JuryEscrow.sol";
import {HonkVerifier as AccuracyHonkVerifier} from "../src/AccuracyVerifier.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract JuryEscrowZKIntegrationTest is Test {
    MockUSDC internal usdc;
    AccuracyHonkVerifier internal accuracyVerifier;
    JuryEscrow internal escrow;

    address internal client = makeAddr("zkClient");
    address internal provider = makeAddr("zkProvider");
    address internal arbiter = makeAddr("zkArbiter");
    address[5] internal jurors;

    // SHA-256 commitments matching circuits/accuracy/build_and_prove.sh & TypeScript commitBinaryVectorSha256
    bytes32 internal constant LC =
        0x17b1f0f2e1f9a78903ae6ba037cb02d5249bce11fc1b3031fd1b286eb673a2ca;
    bytes32 internal constant PC_PASS =
        0x8f44b192b526753dfec6db3ed3782586335990edb48c2ef1b3e7aec851f27cb0;
    bytes32 internal constant PC_FAIL =
        0x2603b0b141002bc8f0e2fc8f4cfa15b13957064baef16568363b22d40f403d93;

    function setUp() public {
        usdc = new MockUSDC();
        accuracyVerifier = new AccuracyHonkVerifier();
        for (uint256 i = 0; i < 5; i++) {
            jurors[i] = makeAddr(string.concat("zkJuror", vm.toString(i)));
        }
        escrow = new JuryEscrow(address(usdc), address(accuracyVerifier), arbiter, jurors);

        usdc.mint(client, 10_000_000_000);
        vm.prank(client);
        usdc.approve(address(escrow), type(uint256).max);
    }

    function _readPublicInputs(string memory path) internal view returns (bytes32[] memory out) {
        bytes memory raw = vm.readFileBinary(path);
        assertEq(raw.length % 32, 0);
        uint256 n = raw.length / 32;
        out = new bytes32[](n);
        for (uint256 i = 0; i < n; i++) {
            bytes32 w;
            assembly {
                w := mload(add(add(raw, 32), mul(i, 32)))
            }
            out[i] = w;
        }
    }

    function test_RealZKProofPassSettlesPayProvider() public {
        uint256 amount = 1_500_000_000;
        vm.prank(client);
        uint256 jobId = escrow.createJob(
            provider,
            amount,
            keccak256("zk-spec"),
            uint64(block.timestamp + 5 days),
            2 days,
            4 days,
            JuryEscrow.Lane.A_OBJECTIVE,
            LC,
            9000
        );
        vm.prank(client);
        escrow.fund(jobId);

        vm.prank(provider);
        escrow.deliver(jobId, keccak256("model"), PC_PASS);

        vm.prank(client);
        escrow.dispute(jobId, keccak256("ev"));

        bytes memory proof = vm.readFileBinary("../circuits/accuracy/target/pass_out/proof");
        bytes32[] memory pubInputs = _readPublicInputs(
            "../circuits/accuracy/target/pass_out/public_inputs"
        );
        assertEq(pubInputs.length, 66);

        uint256 providerBefore = usdc.balanceOf(provider);
        vm.prank(client);
        escrow.submitCheckProof(jobId, proof, pubInputs);

        assertEq(usdc.balanceOf(provider) - providerBefore, amount);
        assertEq(uint8(escrow.getJob(jobId).ruling), uint8(JuryEscrow.Outcome.PayProvider));
    }

    function test_RealZKProofFailSettlesRefundClient() public {
        uint256 amount = 1_500_000_000;
        vm.prank(client);
        uint256 jobId = escrow.createJob(
            provider,
            amount,
            keccak256("zk-spec"),
            uint64(block.timestamp + 5 days),
            2 days,
            4 days,
            JuryEscrow.Lane.A_OBJECTIVE,
            LC,
            9000
        );
        vm.prank(client);
        escrow.fund(jobId);

        vm.prank(provider);
        escrow.deliver(jobId, keccak256("model"), PC_FAIL);

        vm.prank(client);
        escrow.dispute(jobId, keccak256("ev"));

        bytes memory proof = vm.readFileBinary("../circuits/accuracy/target/fail_out/proof");
        bytes32[] memory pubInputs = _readPublicInputs(
            "../circuits/accuracy/target/fail_out/public_inputs"
        );
        assertEq(pubInputs.length, 66);

        uint256 clientBefore = usdc.balanceOf(client);
        vm.prank(client);
        escrow.submitCheckProof(jobId, proof, pubInputs);

        assertEq(usdc.balanceOf(client) - clientBefore, amount);
        assertEq(uint8(escrow.getJob(jobId).ruling), uint8(JuryEscrow.Outcome.RefundClient));
    }
}
