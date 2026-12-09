#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/alant/.local/bin:/home/alant/.nargo/bin:/home/alant/.bb:/usr/local/bin:/usr/bin:/bin"

cd /mnt/c/Users/Dell/.gemini/antigravity/scratch/agentjury/contracts

arc-anvil --network arc --port 8546 > /tmp/arc-anvil-spike.log 2>&1 &
ANVIL_PID=$!
trap 'kill $ANVIL_PID 2>/dev/null || true' EXIT

sleep 2

SCRIPT_OUT=$(arc-forge script script/DeploySpike.s.sol:DeploySpike \
  --rpc-url http://127.0.0.1:8546 \
  --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  --broadcast)

echo "$SCRIPT_OUT"

ADDR=$(echo "$SCRIPT_OUT" | grep -oE 'verifierAddr: address 0x[0-9a-fA-F]{40}' | awk '{print $3}' | tail -n1)
echo "Verifier deployed at: $ADDR"

PROOF_HEX="0x$(od -An -tx1 -v ../circuits/spike/target/proof | tr -d ' \n')"
PUB_HEX="0x$(od -An -tx1 -v ../circuits/spike/target/public_inputs | tr -d ' \n')"

RESULT=$(arc-cast call "$ADDR" "verify(bytes,bytes32[])(bool)" "$PROOF_HEX" "[$PUB_HEX]" --rpc-url http://127.0.0.1:8546)
echo "On-chain verify() result: $RESULT"
