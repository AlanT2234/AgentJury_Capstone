use sha256::sha256_var;

global N: u32 = 64;

fn commit_vector(bits: [u8; 64], salt: [u8; 32]) -> [u8; 32] {
    let mut preimage: [u8; 96] = [0; 96];
    for i in 0..64 {
        assert((bits[i] == 0) | (bits[i] == 1));
        preimage[i] = bits[i];
    }
    for i in 0..32 {
        preimage[64 + i] = salt[i];
    }
    sha256_var(preimage, 96)
}

fn main(
    labels: [u8; 64],
    label_salt: [u8; 32],
    predictions: [u8; 64],
    prediction_salt: [u8; 32],
    labels_commitment: pub [u8; 32],
    predictions_commitment: pub [u8; 32],
    threshold_bps: pub u32
) -> pub bool {
    assert(threshold_bps <= 10000);

    let computed_labels = commit_vector(labels, label_salt);
    let computed_preds = commit_vector(predictions, prediction_salt);
    assert(computed_labels == labels_commitment);
    assert(computed_preds == predictions_commitment);

    let mut matches: u32 = 0;
    for i in 0..64 {
        if labels[i] == predictions[i] {
            matches += 1;
        }
    }

    // accuracy_bps = (matches * 10000) / 64 >= threshold_bps
    // Avoid integer division rounding issues: matches * 10000 >= threshold_bps * 64
    (matches * 10000) >= (threshold_bps * N)
}

#[test]
fn test_pass_exact_threshold() {
    let labels: [u8; 64] = [1; 64];
    let mut preds: [u8; 64] = [1; 64];
    // 58 / 64 = 90.625% -> 9062.5 bps >= 9000 bps
    for i in 0..6 {
        preds[i] = 0;
    }
    let l_salt: [u8; 32] = [7; 32];
    let p_salt: [u8; 32] = [9; 32];
    let lc = commit_vector(labels, l_salt);
    let pc = commit_vector(preds, p_salt);
    let passed = main(labels, l_salt, preds, p_salt, lc, pc, 9000);
    assert(passed);
}

#[test]
fn test_fail_below_threshold() {
    let labels: [u8; 64] = [1; 64];
    let mut preds: [u8; 64] = [1; 64];
    // 57 / 64 = 89.0625% < 9000 bps
    for i in 0..7 {
        preds[i] = 0;
    }
    let l_salt: [u8; 32] = [3; 32];
    let p_salt: [u8; 32] = [4; 32];
    let lc = commit_vector(labels, l_salt);
    let pc = commit_vector(preds, p_salt);
    let passed = main(labels, l_salt, preds, p_salt, lc, pc, 9000);
    assert(!passed);
}
