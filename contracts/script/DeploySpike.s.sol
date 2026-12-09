// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import {HonkVerifier as SpikeHonkVerifier} from "../src/spike/SpikeVerifier.sol";

contract DeploySpike is Script {
    function run() external returns (address verifierAddr) {
        vm.startBroadcast();
        SpikeHonkVerifier verifier = new SpikeHonkVerifier();
        vm.stopBroadcast();
        verifierAddr = address(verifier);
    }
}
