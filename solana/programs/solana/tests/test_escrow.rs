use {
    anchor_lang::{
        prelude::{AccountMeta, Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    sha2::{Digest, Sha256},
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

const MINT_LEN: usize = 82;
const TOKEN_ACCOUNT_LEN: usize = 165;

fn v3_pk(pk: &spl_token::solana_program::pubkey::Pubkey) -> Pubkey {
    Pubkey::new_from_array(pk.to_bytes())
}

fn v2_pk(pk: &Pubkey) -> spl_token::solana_program::pubkey::Pubkey {
    spl_token::solana_program::pubkey::Pubkey::new_from_array(pk.to_bytes())
}

fn spl_token_id() -> Pubkey {
    v3_pk(&spl_token::id())
}

fn convert_spl_ix(ix: spl_token::solana_program::instruction::Instruction) -> Instruction {
    Instruction {
        program_id: v3_pk(&ix.program_id),
        accounts: ix
            .accounts
            .into_iter()
            .map(|m| AccountMeta {
                pubkey: v3_pk(&m.pubkey),
                is_signer: m.is_signer,
                is_writable: m.is_writable,
            })
            .collect(),
        data: ix.data,
    }
}

fn create_account_ix(
    payer: &Pubkey,
    new_account: &Pubkey,
    lamports: u64,
    space: u64,
    owner: &Pubkey,
) -> Instruction {
    let mut data = Vec::with_capacity(52);
    data.extend_from_slice(&0u32.to_le_bytes()); // SystemInstruction::CreateAccount
    data.extend_from_slice(&lamports.to_le_bytes());
    data.extend_from_slice(&space.to_le_bytes());
    data.extend_from_slice(owner.as_ref());
    Instruction {
        program_id: system_program::ID,
        accounts: vec![
            AccountMeta::new(*payer, true),
            AccountMeta::new(*new_account, true),
        ],
        data,
    }
}

fn vote_commitment(
    job_id: u64,
    round: u8,
    juror: &Pubkey,
    outcome: solana::state::Outcome,
    salt: &[u8; 32],
) -> [u8; 32] {
    let mut hasher = Sha256::new();
    hasher.update(job_id.to_le_bytes());
    hasher.update([round]);
    hasher.update(juror.as_ref());
    hasher.update([outcome.as_index() as u8]);
    hasher.update(salt);
    hasher.finalize().into()
}

fn setup_mint_and_atas(
    svm: &mut LiteSVM,
    payer: &Keypair,
    owners: &[&Keypair],
    mint_amount: u64,
) -> (Pubkey, Vec<Pubkey>) {
    let mint = Keypair::new();
    let token_program = spl_token_id();
    let v2_token_program = spl_token::id();
    let rent = svm.minimum_balance_for_rent_exemption(MINT_LEN);

    let create_mint_ix = create_account_ix(
        &payer.pubkey(),
        &mint.pubkey(),
        rent,
        MINT_LEN as u64,
        &token_program,
    );
    let init_mint_ix = convert_spl_ix(
        spl_token::instruction::initialize_mint2(
            &v2_token_program,
            &v2_pk(&mint.pubkey()),
            &v2_pk(&payer.pubkey()),
            None,
            6,
        )
        .unwrap(),
    );

    let bh = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(
        &[create_mint_ix, init_mint_ix],
        Some(&payer.pubkey()),
        &bh,
    );
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer, &mint]).unwrap();
    svm.send_transaction(tx).unwrap();

    let mut token_accounts = Vec::new();
    for owner in owners {
        let ta = Keypair::new();
        let ta_rent = svm.minimum_balance_for_rent_exemption(TOKEN_ACCOUNT_LEN);
        let create_ta = create_account_ix(
            &payer.pubkey(),
            &ta.pubkey(),
            ta_rent,
            TOKEN_ACCOUNT_LEN as u64,
            &token_program,
        );
        let init_ta = convert_spl_ix(
            spl_token::instruction::initialize_account3(
                &v2_token_program,
                &v2_pk(&ta.pubkey()),
                &v2_pk(&mint.pubkey()),
                &v2_pk(&owner.pubkey()),
            )
            .unwrap(),
        );
        let mint_to = convert_spl_ix(
            spl_token::instruction::mint_to(
                &v2_token_program,
                &v2_pk(&mint.pubkey()),
                &v2_pk(&ta.pubkey()),
                &v2_pk(&payer.pubkey()),
                &[],
                mint_amount,
            )
            .unwrap(),
        );
        let bh2 = svm.latest_blockhash();
        let msg2 = Message::new_with_blockhash(
            &[create_ta, init_ta, mint_to],
            Some(&payer.pubkey()),
            &bh2,
        );
        let tx2 =
            VersionedTransaction::try_new(VersionedMessage::Legacy(msg2), &[payer, &ta]).unwrap();
        svm.send_transaction(tx2).unwrap();
        token_accounts.push(ta.pubkey());
    }

    (mint.pubkey(), token_accounts)
}

fn token_balance(svm: &LiteSVM, account: &Pubkey) -> u64 {
    let acc = svm.get_account(account).unwrap();
    u64::from_le_bytes(acc.data[64..72].try_into().unwrap())
}

fn send_ix(svm: &mut LiteSVM, payer: &Keypair, signers: &[&Keypair], ix: Instruction) {
    svm.expire_blockhash();
    let bh = svm.latest_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &bh);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), signers).unwrap();
    let res = svm.send_transaction(tx);
    assert!(res.is_ok(), "Transaction failed: {:?}", res.err());
}

#[test]
fn test_solana_escrow_happy_lane_a_and_lane_b_appeal() {
    let program_id = solana::id();
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/solana.so"));
    svm.add_program(program_id, bytes).unwrap();

    // Advance clock to a realistic unix timestamp so deliver_by > now
    let mut clock = svm.get_sysvar::<Clock>();
    clock.unix_timestamp = 1_750_000_000;
    svm.set_sysvar(&clock);

    let owner = Keypair::new();
    let client = Keypair::new();
    let provider = Keypair::new();
    let arbiter = Keypair::new();
    let jurors = [
        Keypair::new(),
        Keypair::new(),
        Keypair::new(),
        Keypair::new(),
        Keypair::new(),
    ];

    for kp in [&owner, &client, &provider, &arbiter] {
        svm.airdrop(&kp.pubkey(), 2_000_000_000).unwrap();
    }
    for j in &jurors {
        svm.airdrop(&j.pubkey(), 1_000_000_000).unwrap();
    }

    let (usdc_mint, atas) =
        setup_mint_and_atas(&mut svm, &owner, &[&client, &provider], 10_000_000_000);
    let client_token = atas[0];
    let provider_token = atas[1];

    let config_pda =
        Pubkey::find_program_address(&[solana::constants::CONFIG_SEED], &program_id).0;

    let juror_pubkeys = [
        jurors[0].pubkey(),
        jurors[1].pubkey(),
        jurors[2].pubkey(),
        jurors[3].pubkey(),
        jurors[4].pubkey(),
    ];

    // 1. Initialize config
    send_ix(
        &mut svm,
        &owner,
        &[&owner],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::InitializeConfig {
                arbiter: arbiter.pubkey(),
                jurors: juror_pubkeys,
                commit_window: 3600,
                reveal_window: 3600,
                appeal_window: 3600,
                arbiter_window: 7200,
            }
            .data(),
            solana::accounts::InitializeConfig {
                owner: owner.pubkey(),
                usdc_mint,
                config: config_pda,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );

    // 2. Job 1: Happy path approve (1,000 USDC)
    let job1_id: u64 = 1;
    let job1_pda = Pubkey::find_program_address(
        &[solana::constants::JOB_SEED, &job1_id.to_le_bytes()],
        &program_id,
    )
    .0;
    let vault1_pda = Pubkey::find_program_address(
        &[solana::constants::VAULT_SEED, &job1_id.to_le_bytes()],
        &program_id,
    )
    .0;

    let amount: u64 = 1_000_000_000;
    send_ix(
        &mut svm,
        &client,
        &[&client],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::CreateJob {
                provider: provider.pubkey(),
                amount,
                spec_hash: [1u8; 32],
                deliver_by: 1_750_100_000,
                review_window: 3600,
                proof_window: 7200,
                lane: solana::state::Lane::BSubjective,
                labels_commitment: [0u8; 32],
                threshold_bps: 0,
            }
            .data(),
            solana::accounts::CreateJob {
                client: client.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job1_pda,
                vault: vault1_pda,
                token_program: spl_token_id(),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );

    send_ix(
        &mut svm,
        &client,
        &[&client],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::Fund {}.data(),
            solana::accounts::FundJob {
                client: client.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job1_pda,
                client_token,
                vault: vault1_pda,
                token_program: spl_token_id(),
            }
            .to_account_metas(None),
        ),
    );
    assert_eq!(token_balance(&svm, &vault1_pda), amount);

    send_ix(
        &mut svm,
        &provider,
        &[&provider],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::Deliver {
                deliverable_hash: [2u8; 32],
                predictions_commitment: [0u8; 32],
            }
            .data(),
            solana::accounts::DeliverJob {
                provider: provider.pubkey(),
                job: job1_pda,
            }
            .to_account_metas(None),
        ),
    );

    let prov_before = token_balance(&svm, &provider_token);
    send_ix(
        &mut svm,
        &client,
        &[&client],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::Approve {}.data(),
            solana::accounts::SettleEscrow {
                signer: client.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job1_pda,
                vault: vault1_pda,
                client_token,
                provider_token,
                token_program: spl_token_id(),
            }
            .to_account_metas(None),
        ),
    );
    assert_eq!(token_balance(&svm, &provider_token) - prov_before, amount);
    assert_eq!(token_balance(&svm, &vault1_pda), 0);

    // 3. Job 2: Lane B -> Round 1 RefundClient -> Provider appeals (10% bond) -> Round 2 PayProvider (bond refunded)
    let job2_id: u64 = 2;
    let job2_pda = Pubkey::find_program_address(
        &[solana::constants::JOB_SEED, &job2_id.to_le_bytes()],
        &program_id,
    )
    .0;
    let vault2_pda = Pubkey::find_program_address(
        &[solana::constants::VAULT_SEED, &job2_id.to_le_bytes()],
        &program_id,
    )
    .0;

    send_ix(
        &mut svm,
        &client,
        &[&client],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::CreateJob {
                provider: provider.pubkey(),
                amount,
                spec_hash: [3u8; 32],
                deliver_by: 1_750_100_000,
                review_window: 3600,
                proof_window: 7200,
                lane: solana::state::Lane::BSubjective,
                labels_commitment: [0u8; 32],
                threshold_bps: 0,
            }
            .data(),
            solana::accounts::CreateJob {
                client: client.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job2_pda,
                vault: vault2_pda,
                token_program: spl_token_id(),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        ),
    );
    send_ix(
        &mut svm,
        &client,
        &[&client],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::Fund {}.data(),
            solana::accounts::FundJob {
                client: client.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job2_pda,
                client_token,
                vault: vault2_pda,
                token_program: spl_token_id(),
            }
            .to_account_metas(None),
        ),
    );
    send_ix(
        &mut svm,
        &provider,
        &[&provider],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::Deliver {
                deliverable_hash: [4u8; 32],
                predictions_commitment: [0u8; 32],
            }
            .data(),
            solana::accounts::DeliverJob {
                provider: provider.pubkey(),
                job: job2_pda,
            }
            .to_account_metas(None),
        ),
    );
    send_ix(
        &mut svm,
        &client,
        &[&client],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::Dispute {
                evidence_root: [5u8; 32],
            }
            .data(),
            solana::accounts::DisputeJob {
                client: client.pubkey(),
                config: config_pda,
                job: job2_pda,
            }
            .to_account_metas(None),
        ),
    );

    // Round 1 (3 jurors vote RefundClient)
    let salt = [7u8; 32];
    for j in &jurors[0..3] {
        let comm = vote_commitment(
            job2_id,
            1,
            &j.pubkey(),
            solana::state::Outcome::RefundClient,
            &salt,
        );
        send_ix(
            &mut svm,
            j,
            &[j],
            Instruction::new_with_bytes(
                program_id,
                &solana::instruction::CommitVote {
                    round: 1,
                    commitment: comm,
                }
                .data(),
                solana::accounts::JurorVote {
                    juror: j.pubkey(),
                    config: config_pda,
                    job: job2_pda,
                }
                .to_account_metas(None),
            ),
        );
    }
    for j in &jurors[0..3] {
        send_ix(
            &mut svm,
            j,
            &[j],
            Instruction::new_with_bytes(
                program_id,
                &solana::instruction::RevealVote {
                    round: 1,
                    outcome: solana::state::Outcome::RefundClient,
                    salt,
                    output_hash: [8u8; 32],
                }
                .data(),
                solana::accounts::JurorVote {
                    juror: j.pubkey(),
                    config: config_pda,
                    job: job2_pda,
                }
                .to_account_metas(None),
            ),
        );
    }
    send_ix(
        &mut svm,
        &client,
        &[&client],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::FinalizeRound {}.data(),
            solana::accounts::SettleEscrow {
                signer: client.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job2_pda,
                vault: vault2_pda,
                client_token,
                provider_token,
                token_program: spl_token_id(),
            }
            .to_account_metas(None),
        ),
    );

    // Provider appeals with 10% bond (100 USDC)
    let prov_before_appeal = token_balance(&svm, &provider_token);
    send_ix(
        &mut svm,
        &provider,
        &[&provider],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::Appeal {}.data(),
            solana::accounts::AppealJob {
                appellant: provider.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job2_pda,
                appellant_token: provider_token,
                vault: vault2_pda,
                token_program: spl_token_id(),
            }
            .to_account_metas(None),
        ),
    );
    assert_eq!(prov_before_appeal - token_balance(&svm, &provider_token), 100_000_000);

    // Round 2 (5 jurors vote PayProvider -> ruling changes -> bond refunded to provider)
    for j in &jurors {
        let comm = vote_commitment(
            job2_id,
            2,
            &j.pubkey(),
            solana::state::Outcome::PayProvider,
            &salt,
        );
        send_ix(
            &mut svm,
            j,
            &[j],
            Instruction::new_with_bytes(
                program_id,
                &solana::instruction::CommitVote {
                    round: 2,
                    commitment: comm,
                }
                .data(),
                solana::accounts::JurorVote {
                    juror: j.pubkey(),
                    config: config_pda,
                    job: job2_pda,
                }
                .to_account_metas(None),
            ),
        );
    }
    for j in &jurors {
        send_ix(
            &mut svm,
            j,
            &[j],
            Instruction::new_with_bytes(
                program_id,
                &solana::instruction::RevealVote {
                    round: 2,
                    outcome: solana::state::Outcome::PayProvider,
                    salt,
                    output_hash: [9u8; 32],
                }
                .data(),
                solana::accounts::JurorVote {
                    juror: j.pubkey(),
                    config: config_pda,
                    job: job2_pda,
                }
                .to_account_metas(None),
            ),
        );
    }
    send_ix(
        &mut svm,
        &provider,
        &[&provider],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::FinalizeRound {}.data(),
            solana::accounts::SettleEscrow {
                signer: provider.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job2_pda,
                vault: vault2_pda,
                client_token,
                provider_token,
                token_program: spl_token_id(),
            }
            .to_account_metas(None),
        ),
    );
    // Bond refunded immediately on Round 2 ruling change!
    assert_eq!(token_balance(&svm, &provider_token), prov_before_appeal);

    // Warp past appeal window and settle final PayProvider payout
    let mut clock2 = svm.get_sysvar::<Clock>();
    clock2.unix_timestamp += 4000;
    svm.set_sysvar(&clock2);

    send_ix(
        &mut svm,
        &provider,
        &[&provider],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::FinalizeRound {}.data(),
            solana::accounts::SettleEscrow {
                signer: provider.pubkey(),
                config: config_pda,
                usdc_mint,
                job: job2_pda,
                vault: vault2_pda,
                client_token,
                provider_token,
                token_program: spl_token_id(),
            }
            .to_account_metas(None),
        ),
    );

    assert_eq!(token_balance(&svm, &provider_token), prov_before_appeal + amount);
    assert_eq!(token_balance(&svm, &vault2_pda), 0);

    let cfg_acc = svm.get_account(&config_pda).unwrap();
    let mut cfg_data: &[u8] = &cfg_acc.data;
    let cfg_state = solana::state::EscrowConfig::try_deserialize(&mut cfg_data).unwrap();
    assert_eq!(cfg_state.total_open_locked, 0);

    // 4. Owner governance: update windows cleanly
    send_ix(
        &mut svm,
        &owner,
        &[&owner],
        Instruction::new_with_bytes(
            program_id,
            &solana::instruction::UpdateConfig {
                arbiter: None,
                jurors: None,
                windows: Some([1800, 1800, 3600, 7200]),
            }
            .data(),
            solana::accounts::UpdateConfig {
                owner: owner.pubkey(),
                config: config_pda,
            }
            .to_account_metas(None),
        ),
    );
    let cfg_acc2 = svm.get_account(&config_pda).unwrap();
    let mut cfg_data2: &[u8] = &cfg_acc2.data;
    let cfg_state2 = solana::state::EscrowConfig::try_deserialize(&mut cfg_data2).unwrap();
    assert_eq!(cfg_state2.commit_window, 1800);
}
