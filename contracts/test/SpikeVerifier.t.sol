// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {HonkVerifier as SpikeHonkVerifier} from "../src/spike/SpikeVerifier.sol";

contract SpikeVerifierTest is Test {
    SpikeHonkVerifier internal verifier;

    function setUp() public {
        verifier = new SpikeHonkVerifier();
    }

    function test_VerifySpikeProof() public view {
        bytes memory proof = vm.readFileBinary("../circuits/spike/target/proof");
        bytes memory rawInputs = vm.readFileBinary("../circuits/spike/target/public_inputs");
        assertEq(rawInputs.length % 32, 0);

        uint256 count = rawInputs.length / 32;
        bytes32[] memory publicInputs = new bytes32[](count);
        for (uint256 i = 0; i < count; i++) {
            bytes32 word;
            assembly {
                word := mload(add(add(rawInputs, 32), mul(i, 32)))
            }
            publicInputs[i] = word;
        }

        bool ok = verifier.verify(proof, publicInputs);
        assertTrue(ok, "Spike ZK proof should verify on-chain");
    }

    function test_RejectTamperedPublicInput() public {
        bytes memory proof = vm.readFileBinary("../circuits/spike/target/proof");
        bytes32[] memory publicInputs = new bytes32[](1);
        publicInputs[0] = bytes32(uint256(10)); // 3*3 != 10

        vm.expectRevert();
        verifier.verify(proof, publicInputs);
    }
}
