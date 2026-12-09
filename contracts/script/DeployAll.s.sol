// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import {JuryEscrow} from "../src/JuryEscrow.sol";
import {HonkVerifier as AccuracyHonkVerifier} from "../src/AccuracyVerifier.sol";
import {MockUSDC} from "../test/mocks/MockUSDC.sol";

contract DeployAll is Script {
    function run(
        address usdcAddr,
        address arbiterAddr,
        address[5] calldata jurors
    ) external returns (address usdcOut, address verifierOut, address escrowOut) {
        vm.startBroadcast();
        if (usdcAddr == address(0)) {
            MockUSDC mockUsdc = new MockUSDC();
            mockUsdc.mint(msg.sender, 1_000_000_000_000); // 1M mock USDC
            usdcOut = address(mockUsdc);
        } else {
            usdcOut = usdcAddr;
        }
        AccuracyHonkVerifier verifier = new AccuracyHonkVerifier();
        JuryEscrow escrow = new JuryEscrow(usdcOut, address(verifier), arbiterAddr, jurors);
        vm.stopBroadcast();

        verifierOut = address(verifier);
        escrowOut = address(escrow);
    }
}
