#!/usr/bin/env bash
set -euo pipefail
export PATH="/home/alant/.nargo/bin:/home/alant/.bb:/usr/local/bin:/usr/bin:/bin"

cd /mnt/c/Users/Dell/.gemini/antigravity/scratch/agentjury/circuits/accuracy

python3 - <<'PY'
import hashlib

def commit_vec(bits, salt_byte):
    pre = bytes(bits) + bytes([salt_byte] * 32)
    return list(hashlib.sha256(pre).digest())

labels = [1] * 64
preds_pass = [1 if i < 60 else 0 for i in range(64)]
preds_fail = [1 if i < 50 else 0 for i in range(64)]

lc = commit_vec(labels, 7)
pc_pass = commit_vec(preds_pass, 9)
pc_fail = commit_vec(preds_fail, 9)

def write_toml(path, preds, pc):
    with open(path, "w") as f:
        f.write(f"labels = {labels}\n")
        f.write(f"label_salt = {[7]*32}\n")
        f.write(f"predictions = {preds}\n")
        f.write(f"prediction_salt = {[9]*32}\n")
        f.write(f"labels_commitment = {lc}\n")
        f.write(f"predictions_commitment = {pc}\n")
        f.write("threshold_bps = 9000\n")

write_toml("Prover.toml", preds_pass, pc_pass)
write_toml("ProverFail.toml", preds_fail, pc_fail)
PY

nargo test
nargo compile

# Pass proof
nargo execute pass_witness
bb write_vk -b ./target/accuracy.json -o ./target -t evm
bb prove -b ./target/accuracy.json -w ./target/pass_witness.gz -k ./target/vk -o ./target/pass_out -t evm
bb verify -k ./target/vk -p ./target/pass_out/proof -i ./target/pass_out/public_inputs -t evm

# Fail proof
cp Prover.toml ProverPass.toml.bak
cp ProverFail.toml Prover.toml
nargo execute fail_witness
cp ProverPass.toml.bak Prover.toml
rm -f ProverPass.toml.bak
bb prove -b ./target/accuracy.json -w ./target/fail_witness.gz -k ./target/vk -o ./target/fail_out -t evm
bb verify -k ./target/vk -p ./target/fail_out/proof -i ./target/fail_out/public_inputs -t evm

# Generate Solidity verifier (renamed to AccuracyHonkVerifier to avoid colliding with SpikeVerifier)
bb write_solidity_verifier -k ./target/vk -o ./target/AccuracyVerifier.sol -t evm
cp ./target/AccuracyVerifier.sol /mnt/c/Users/Dell/.gemini/antigravity/scratch/agentjury/contracts/src/AccuracyVerifier.sol
echo "Generated AccuracyVerifier.sol and pass/fail proofs."
