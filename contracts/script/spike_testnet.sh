#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/alant/.local/bin:/home/alant/.nargo/bin:/home/alant/.bb:/usr/local/bin:/usr/bin:/bin"

cd /mnt/c/Users/Dell/.gemini/antigravity/scratch/agentjury/contracts

source /mnt/c/Users/Dell/.gemini/antigravity/scratch/agentjury/.env

SCRIPT_OUT=$(arc-forge script script/DeploySpike.s.sol:DeploySpike \
  --rpc-url "$ARC_RPC_URL" \
  --private-key "$PRIVATE_KEY" \
  --broadcast --legacy)

echo "$SCRIPT_OUT"

ADDR=$(echo "$SCRIPT_OUT" | grep -oE 'verifierAddr: address 0x[0-9a-fA-F]{40}' | awk '{print $3}' | tail -n1)
echo "Testnet SpikeVerifier deployed at: $ADDR"

PROOF_HEX="0x$(od -An -tx1 -v ../circuits/spike/target/proof | tr -d ' \n')"
PUB_HEX="0x$(od -An -tx1 -v ../circuits/spike/target/public_inputs | tr -d ' \n')"

RESULT=$(arc-cast call "$ADDR" "verify(bytes,bytes32[])(bool)" "$PROOF_HEX" "[$PUB_HEX]" --rpc-url "$ARC_RPC_URL")
echo "Arc Testnet verify() result: $RESULT"
