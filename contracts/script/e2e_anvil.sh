#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/alant/.local/bin:/home/alant/.nargo/bin:/home/alant/.bb:/mnt/c/Program Files/nodejs:$PATH"

ROOT="/mnt/c/Users/Dell/.gemini/antigravity/scratch/agentjury"
cd "$ROOT/contracts"

arc-anvil --network arc --port 8547 > /tmp/arc-anvil-e2e.log 2>&1 &
ANVIL_PID=$!
trap 'kill $ANVIL_PID 2>/dev/null || true' EXIT
sleep 2

RPC="http://127.0.0.1:8547"
# Default anvil accounts 0..6
PK0="0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
ADDR0="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266" # Client & Orchestrator
PK1="0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
ADDR1="0x70997970C51812dc3A010C7d01b50e0d17dc79C8" # Provider
PK2="0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"
ADDR2="0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" # Arbiter

# 5 Jurors using Anvil accounts 3..7
PK3="0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"
PK4="0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a"
PK5="0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba"
PK6="0x92db14e403b83dfe3df234f83dfa1e098b91b77154b67474a5969a3c4ec6527a"
PK7="0x4bbbf85ce3377467afe5d46f804f221813b2bb87f24d81f60f1fcdbf7cbf4356"
ADDR3=$(arc-cast wallet address --private-key "$PK3")
ADDR4=$(arc-cast wallet address --private-key "$PK4")
ADDR5=$(arc-cast wallet address --private-key "$PK5")
ADDR6=$(arc-cast wallet address --private-key "$PK6")
ADDR7=$(arc-cast wallet address --private-key "$PK7")
arc-cast rpc anvil_setBalance "$ADDR6" "0x56bc75e2d63100000" --rpc-url "$RPC" > /dev/null
arc-cast rpc anvil_setBalance "$ADDR7" "0x56bc75e2d63100000" --rpc-url "$RPC" > /dev/null
JURORS="[${ADDR3},${ADDR4},${ADDR5},${ADDR6},${ADDR7}]"

export JUROR_KEYS="${PK3},${PK4},${PK5},${PK6},${PK7}"
export WSLENV=JUROR_KEYS

echo "=== 1. Deploying MockUSDC, AccuracyVerifier, JuryEscrow ==="
DEPLOY_OUT=$(arc-forge script script/DeployAll.s.sol:DeployAll \
  --sig "run(address,address,address[5])" \
  "0x0000000000000000000000000000000000000000" \
  "$ADDR2" \
  "$JURORS" \
  --rpc-url "$RPC" --private-key "$PK0" --broadcast)

USDC_ADDR=$(echo "$DEPLOY_OUT" | grep -oE 'usdcOut: address 0x[0-9a-fA-F]{40}' | awk '{print $3}' | tail -n1)
VERIFIER_ADDR=$(echo "$DEPLOY_OUT" | grep -oE 'verifierOut: address 0x[0-9a-fA-F]{40}' | awk '{print $3}' | tail -n1)
ESCROW_ADDR=$(echo "$DEPLOY_OUT" | grep -oE 'escrowOut: address 0x[0-9a-fA-F]{40}' | awk '{print $3}' | tail -n1)
echo "USDC=$USDC_ADDR VERIFIER=$VERIFIER_ADDR ESCROW=$ESCROW_ADDR"

# Mint USDC to provider (ADDR1) for appeals
arc-cast send "$USDC_ADDR" "mint(address,uint256)" "$ADDR1" "100000000000" --rpc-url "$RPC" --private-key "$PK0" > /dev/null

# Shorten review & appeal windows for E2E demo
arc-cast send "$ESCROW_ADDR" "setWindows(uint64,uint64,uint64,uint64)" 60 60 10 120 --rpc-url "$RPC" --private-key "$PK0" > /dev/null

CLI="node.exe C:\\Users\\Dell\\.gemini\\antigravity\\scratch\\agentjury\\orchestrator\\node_modules\\tsx\\dist\\cli.mjs C:\\Users\\Dell\\.gemini\\antigravity\\scratch\\agentjury\\orchestrator\\src\\cli.ts"

echo "=== 2. Happy Path (Job 1) ==="
$CLI create-job --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --usdc "$USDC_ADDR" --provider "$ADDR1" --amount 100000000 --lane B
$CLI deliver --rpc "$RPC" --chainId 31337 --pk "$PK1" --escrow "$ESCROW_ADDR" --job 1 --deliverable "happy-artifact"
arc-cast send "$ESCROW_ADDR" "approve(uint256)" 1 --rpc-url "$RPC" --private-key "$PK0" > /dev/null
echo "Job 1 approved & settled!"

LC="0x17b1f0f2e1f9a78903ae6ba037cb02d5249bce11fc1b3031fd1b286eb673a2ca"
PC_PASS="0x8f44b192b526753dfec6db3ed3782586335990edb48c2ef1b3e7aec851f27cb0"
PC_FAIL="0x2603b0b141002bc8f0e2fc8f4cfa15b13957064baef16568363b22d40f403d93"

PASS_PROOF="0x$(od -An -tx1 -v "$ROOT/circuits/accuracy/target/pass_out/proof" | tr -d ' \n')"
FAIL_PROOF="0x$(od -An -tx1 -v "$ROOT/circuits/accuracy/target/fail_out/proof" | tr -d ' \n')"
PASS_PUB=$(python3 -c "d=open('$ROOT/circuits/accuracy/target/pass_out/public_inputs','rb').read(); print('['+','.join('0x'+d[i:i+32].hex() for i in range(0,len(d),32))+']')")
FAIL_PUB=$(python3 -c "d=open('$ROOT/circuits/accuracy/target/fail_out/public_inputs','rb').read(); print('['+','.join('0x'+d[i:i+32].hex() for i in range(0,len(d),32))+']')")

echo "=== 3. Lane A Pass (Job 2) ==="
$CLI create-job --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --usdc "$USDC_ADDR" --provider "$ADDR1" --amount 200000000 --lane A --labels "$LC" --threshold 9000
$CLI deliver --rpc "$RPC" --chainId 31337 --pk "$PK1" --escrow "$ESCROW_ADDR" --job 2 --deliverable "zk-pass-model" --predictions "$PC_PASS"
$CLI dispute --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --job 2
arc-cast send "$ESCROW_ADDR" "submitCheckProof(uint256,bytes,bytes32[])" 2 "$PASS_PROOF" "$PASS_PUB" --rpc-url "$RPC" --private-key "$PK0" > /dev/null
echo "Job 2 settled via real Noir ZK proof (Passed -> PayProvider)!"

echo "=== 4. Lane A Fail (Job 3) ==="
$CLI create-job --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --usdc "$USDC_ADDR" --provider "$ADDR1" --amount 200000000 --lane A --labels "$LC" --threshold 9000
$CLI deliver --rpc "$RPC" --chainId 31337 --pk "$PK1" --escrow "$ESCROW_ADDR" --job 3 --deliverable "zk-fail-model" --predictions "$PC_FAIL"
$CLI dispute --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --job 3
arc-cast send "$ESCROW_ADDR" "submitCheckProof(uint256,bytes,bytes32[])" 3 "$FAIL_PROOF" "$FAIL_PUB" --rpc-url "$RPC" --private-key "$PK0" > /dev/null
echo "Job 3 settled via real Noir ZK proof (Failed -> RefundClient)!"

echo "=== 5. Lane B Ruling (Job 4) ==="
EVIDENCE_WSL="$ROOT/contracts/cache/e2e-evidence.json"
EVIDENCE_WIN="C:\\Users\\Dell\\.gemini\\antigravity\\scratch\\agentjury\\contracts\\cache\\e2e-evidence.json"
mkdir -p "$ROOT/contracts/cache"
cat > "$EVIDENCE_WSL" <<'JSON'
{
  "jobId": "4",
  "clauses": ["Deliver clean schema export.", "All unit tests must pass."],
  "deliverable": "Clean export delivered.",
  "testOutput": "All checks passed (10/10).",
  "clientStatement": "Verify schema compliance.",
  "providerStatement": "Delivered and all tests passed."
}
JSON
$CLI create-job --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --usdc "$USDC_ADDR" --provider "$ADDR1" --amount 300000000 --lane B
$CLI deliver --rpc "$RPC" --chainId 31337 --pk "$PK1" --escrow "$ESCROW_ADDR" --job 4 --deliverable "lane-b-deliverable"
$CLI dispute --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --job 4 --evidence "$EVIDENCE_WIN"
$CLI run-jury --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --job 4 --round 1 --evidence "$EVIDENCE_WIN" --mock
arc-cast rpc evm_increaseTime 15 --rpc-url "$RPC" > /dev/null
arc-cast rpc evm_mine --rpc-url "$RPC" > /dev/null
arc-cast send "$ESCROW_ADDR" "finalizeRound(uint256)" 4 --rpc-url "$RPC" --private-key "$PK0" > /dev/null
echo "Job 4 settled via Lane B Round 1 jury!"

echo "=== 6. Lane B Appeal + Round 2 + Arbiter Ruling (Job 5) ==="
$CLI create-job --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --usdc "$USDC_ADDR" --provider "$ADDR1" --amount 400000000 --lane B
$CLI deliver --rpc "$RPC" --chainId 31337 --pk "$PK1" --escrow "$ESCROW_ADDR" --job 5 --deliverable "contested-deliverable"
$CLI dispute --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --job 5 --evidence "$EVIDENCE_WIN"
$CLI run-jury --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --job 5 --round 1 --evidence "$EVIDENCE_WIN" --mock
$CLI appeal --rpc "$RPC" --chainId 31337 --pk "$PK1" --escrow "$ESCROW_ADDR" --usdc "$USDC_ADDR" --job 5 --bond 40000000
$CLI run-jury --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --job 5 --round 2 --evidence "$EVIDENCE_WIN" --mock
$CLI appeal --rpc "$RPC" --chainId 31337 --pk "$PK0" --escrow "$ESCROW_ADDR" --usdc "$USDC_ADDR" --job 5 --bond 40000000
arc-cast send "$ESCROW_ADDR" "arbiterRule(uint256,uint8)" 5 2 --rpc-url "$RPC" --private-key "$PK2" > /dev/null
echo "Job 5 settled via Appeal -> Round 2 -> Human Arbiter (Split)!"

OPEN_LOCKED=$(arc-cast call "$ESCROW_ADDR" "totalOpenLockedAmount()(uint256)" --rpc-url "$RPC")
ESCROW_BAL=$(arc-cast call "$USDC_ADDR" "balanceOf(address)(uint256)" "$ESCROW_ADDR" --rpc-url "$RPC")
echo "Final invariant check: totalOpenLockedAmount=$OPEN_LOCKED, escrowUsdcBalance=$ESCROW_BAL"
