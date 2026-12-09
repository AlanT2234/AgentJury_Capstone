#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/alant/.local/bin:/usr/local/bin:/usr/bin:/bin"

ENV_FILE="/mnt/c/Users/Dell/.gemini/antigravity/scratch/agentjury/.env"

if [ ! -f "$ENV_FILE" ]; then
  JSON=$(arc-cast wallet new --json)
  ADDR=$(python3 -c 'import json,sys; d=json.loads(sys.argv[1]); print(d[0]["address"])' "$JSON")
  PK=$(python3 -c 'import json,sys; d=json.loads(sys.argv[1]); print(d[0]["private_key"])' "$JSON")
  cat > "$ENV_FILE" <<EOF
ARC_RPC_URL=https://rpc.testnet.arc.io
ARC_CHAIN_ID=5042002
PRIVATE_KEY=${PK}
ARBITER_ADDRESS=${ADDR}
JURY_ESCROW_ADDRESS=
ZK_VERIFIER_ADDRESS=
USDC_ADDRESS=0x3600000000000000000000000000000000000000
OPENAI_API_KEY=
ANTHROPIC_API_KEY=
GEMINI_API_KEY=
OPENAI_MODEL=gpt-4o-2024-11-20
ANTHROPIC_MODEL=claude-sonnet-4-5-20250929
GEMINI_MODEL=gemini-2.5-pro
EOF
  chmod 600 "$ENV_FILE"
fi

PK_VAL=$(grep '^PRIVATE_KEY=' "$ENV_FILE" | cut -d= -f2-)
ADDR_VAL=$(arc-cast wallet address --private-key "$PK_VAL")
echo "Burner address: $ADDR_VAL"
arc-cast balance "$ADDR_VAL" --rpc-url https://rpc.testnet.arc.io
