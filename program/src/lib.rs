//! Payday Ticket resolver (devnet only). A program PDA is the pm-AMM market authority.
//! create_ladder (3): once per ticket. Records one Pyth SOL/USD base price S0 and the shared end_ts in a Ladder PDA.
//! create_round (0): one rung. strike = S0 * (10000 + offset_bps) / 10000, computed on-chain from the Ladder PDA,
//!                    stored in a Round PDA; creates the pm-AMM market by CPI with authority = auth PDA.
//! record_print (2):  permissionless. Stores the Pyth (price, publish_time) in the Round PDA ONLY if
//!                    end <= publish_time <= end + MAX_SETTLE_LAG (600 s). An earlier in-window print
//!                    replaces a stored later one, and an equal or later one is refused
//!                    (PrintNotEarlier, 24), so the stored print is always a real print from inside
//!                    the window, but it is not unique. A print before end, or more than 600 s after
//!                    it, is refused. Partial verification is rejected; only Full PriceUpdateV2
//!                    from the Pyth receiver, with the SOL/USD feed_id, is accepted. Confidence
//!                    <= 1% of price.
//!                    THE WINDOW BOUNDS publish_time, NOT WHEN THIS IS CALLED: the instruction never
//!                    reads the clock, so an in-window print can be recorded long after the window
//!                    closes. Resolution is what waits: resolve refuses with TooEarly (21) until
//!                    end + MAX_SETTLE_LAG (600 s) has passed, so nobody can settle on the first
//!                    in-window print before the window is over, and the earliest in-window print
//!                    recorded by then is the one that decides. Nothing here expires a round: it
//!                    stays open until an in-window print is recorded, and if none ever is it never
//!                    settles (resolve reverts NoPrint, 23) and nothing refunds the money. A
//!                    non-crossing print is never accepted.
//!                    Reaching a round after its window needs a signed Pyth update stamped inside
//!                    that window, posted through the receiver: read_pyth accepts any Full
//!                    PriceUpdateV2 owned by the receiver, including one a keeper posts. The live
//!                    push account is not the only source: every stranded rung on the devnet
//!                    deployment was closed with an update fetched for its window from a keyed
//!                    historical endpoint and posted with postUpdateAtomic. That needs a source
//!                    outside the program, which is why the resolve gate exists. See README, traction.
//! resolve (1):       permissionless. Needs now >= end + MAX_SETTLE_LAG (600 s) and a stored print.
//!                    YES iff print price > strike.
//!                    CPIs pm-AMM resolve_market with the auth PDA signing.
//! create_ticket (4): receipt/index only. Ticket PDA (owner, ladder, planned_amount,
//!                    tokens_per_rung, rung market keys, quote paid, created_at). Appended
//!                    last to the buy tx: verifies each rung's YES ATA balance >= tokens_per_rung
//!                    and enforces ACTUAL USDC spend: pre-buy balance (client-supplied, read
//!                    before buy tx 1) minus post-buy balance must be <= max_cost, else
//!                    MaxCostExceeded (28). Tokens stay in the user's ATAs; no custody change.
//! sweep_creator_fee (5): permissionless. PDA-signed SPL transfer of the whole creator
//!                    USDC ATA balance (auth PDA) to the ROUND CREATOR's USDC ATA only.
//!                    Anyone may call it; funds can only go to the creator. Zero -> 30.
//! No outcome argument, no admin key, no price setter.
use borsh::{BorshDeserialize, BorshSerialize};
use solana_program::{
    account_info::{next_account_info, AccountInfo},
    clock::Clock,
    entrypoint,
    entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction},
    msg,
    program::{invoke, invoke_signed},
    program_error::ProgramError,
    pubkey,
    pubkey::Pubkey,
    rent::Rent,
    system_instruction,
    sysvar::Sysvar,
};

entrypoint!(process);

pub const PYTH_OWNER: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
pub const SOL_FEED_ACCOUNT: Pubkey = pubkey!("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
/// sha256("account:PriceUpdateV2")[..8], verified live on the devnet feed account
/// (discriminator bytes 22f123639d7ef4cd).
pub const PRICE_UPDATE_V2_DISC: [u8; 8] = [0x22, 0xf1, 0x23, 0x63, 0x9d, 0x7e, 0xf4, 0xcd];
pub const SOL_FEED_ID: [u8; 32] = [
    0xef, 0x0d, 0x8b, 0x6f, 0xda, 0x2c, 0xeb, 0xa4, 0x1d, 0xa1, 0x5d, 0x40, 0x95, 0xd1, 0xda, 0x39, 0x2a, 0x0d, 0x2f, 0x8e, 0xd0, 0xc6, 0xc7, 0xbc, 0x0f, 0x4c, 0xfa, 0xc8, 0xc2, 0x80, 0xb5, 0x6d,
];
pub const PMAMM_PROGRAM: Pubkey = pubkey!("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
pub const TOKEN_PROGRAM: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
pub const USDC_MINT: Pubkey = pubkey!("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
pub const INIT_MARKET_DISC: [u8; 8] = [35, 35, 189, 193, 155, 48, 170, 203];
pub const RESOLVE_DISC: [u8; 8] = [155, 23, 80, 173, 46, 74, 23, 239];
/// The pm-AMM requires end_ts > now + 300, so a 301-second round is rejected at the
/// margin: 301 was rejected live, 302 passed. 303 ships, one second of slack.
pub const MIN_DURATION: i64 = 303;
/// Settlement lag bound: the deciding print must be published no later than `end + 600 s`.
/// There is no predecessor term in the rule (see `crossing_ok`), so without an upper bound
/// "any print at or after end" would let whoever records first pick any later print, and the
/// choice would not be unique on chain. 600 s sits far above the measured feed gaps (19, 16,
/// 2, 22 s) and far below any window in which the price has moved on.
pub const MAX_SETTLE_LAG: i64 = 600;
pub const MAX_PYTH_AGE: i64 = 60;
pub const MAX_LADDER_AGE: i64 = 600; // S0 must have been published at most 10 min before a rung is created
pub const MAX_CONF_BPS: u64 = 100; // 1%
pub const MAX_OFFSET_BPS: i32 = 9000;
/// Bounds on the opening probability a caller may set for a rung, in basis points.
/// 100 bps = 1c, 9900 bps = 99c. Absent means PARITY_DEFAULT_BPS, which is what this
/// instruction did before the field existed, so an old client keeps working.
pub const MIN_INIT_PRICE_BPS: u16 = 100;
pub const MAX_INIT_PRICE_BPS: u16 = 9900;
pub const PARITY_DEFAULT_BPS: u16 = 5000;
pub const ROUND_TAG: u8 = 8;
pub const LADDER_TAG: u8 = 9;
pub const TICKET_TAG: u8 = 10;
pub const ROUND_LEN: usize = 174;
pub const LADDER_LEN: usize = 70;
pub const TICKET_LEN: usize = 242;

#[repr(u32)]
pub enum RErr {
    BadInstruction = 1,
    BadAccount = 2,
    BadPyth = 10,
    PythStale = 11,
    PythWideConf = 12,
    BadParams = 13,
    NotOpen = 20,
    TooEarly = 21,
    PriceBeforeEnd = 22,
    NoPrint = 23,
    PrintNotEarlier = 24,
    LadderMismatch = 25,
    LadderStale = 26,
    /// A print that does not strictly straddle end
    /// (prev_publish_time < end <= publish_time fails, or prev is 0 / == publish_time).
    /// NOTE: the fix spec suggested 25, but 25/26 were already taken by
    /// LadderMismatch/LadderStale, so PrintNotCrossing takes the next free code, 27.
    PrintNotCrossing = 27,
    /// Actual USDC spent on the ticket (pre-buy balance minus post-buy balance)
    /// exceeds the quoted maximum.
    MaxCostExceeded = 28,
    /// A rung's YES token balance in the buyer's ATA is below tokens_per_rung.
    TicketTokensMissing = 29,
    /// The creator USDC ATA holds no creator fee to sweep.
    NoCreatorFee = 30,
    /// The print is more than MAX_SETTLE_LAG (600 s) after end, so it cannot be the
    /// deciding print.
    PrintTooLate = 31,
}
fn e(x: RErr) -> ProgramError {
    ProgramError::Custom(x as u32)
}

#[derive(BorshSerialize, BorshDeserialize, Clone, Copy)]
pub struct Round {
    pub tag: u8,
    pub bump: u8,
    pub auth_bump: u8,
    pub round_id: u64,
    pub ladder_id: u64,
    pub market: [u8; 32],
    pub creator: [u8; 32],
    pub end_ts: i64,
    pub expo: i32,
    pub base_sol: i64,   // S0 copied from the Ladder PDA
    pub offset_bps: i32, // signed demo/real offset, strike = S0 * (10000 + offset_bps) / 10000
    pub strike: i64,
    pub state: u8,       // 0 open, 1 resolved
    pub outcome: u8,     // 0 none, 1 YES (print > strike), 2 NO (print <= strike)
    pub print_price: i64,
    pub print_pub: i64,
    pub has_print: u8,
    pub resolver: [u8; 32],
    pub resolved_at: i64,
}

#[derive(BorshSerialize, BorshDeserialize, Clone, Copy)]
pub struct Ladder {
    pub tag: u8,
    pub bump: u8,
    pub ladder_id: u64,
    pub end_ts: i64,
    pub expo: i32,
    pub base_sol: i64,
    pub base_pub: i64,
    pub creator: [u8; 32],
}

/// Receipt/index only: no custody — YES/NO tokens stay in the buyer's ATAs.
/// Layout size must equal TICKET_LEN (242).
#[derive(BorshSerialize, BorshDeserialize, Clone, Copy)]
pub struct Ticket {
    pub tag: u8,
    pub bump: u8,
    pub ticket_id: u64,
    pub owner: [u8; 32],
    pub ladder_id: u64,
    pub planned_amount: u64,
    pub tokens_per_rung: [u64; 4],
    pub markets: [[u8; 32]; 4],
    pub quote_paid: u64, // actual USDC spent (pre-buy balance minus post-buy balance)
    pub max_cost: u64,
    pub created_at: i64,
}

/// Parse an SPL token account: (mint, owner, amount). Layout: mint 0..32,
/// owner 32..64, amount u64 LE 64..72. Requires the full 165-byte account.
fn parse_token_account(d: &[u8], account_owner: &Pubkey) -> Result<([u8; 32], [u8; 32], u64), ProgramError> {
    if *account_owner != TOKEN_PROGRAM {
        return Err(e(RErr::BadAccount));
    }
    if d.len() < 165 {
        return Err(e(RErr::BadAccount));
    }
    let mut mint = [0u8; 32];
    let mut owner = [0u8; 32];
    mint.copy_from_slice(&d[0..32]);
    owner.copy_from_slice(&d[32..64]);
    Ok((mint, owner, u64::from_le_bytes(d[64..72].try_into().unwrap())))
}

/// True iff actual spend (pre minus post, saturating) exceeds max_cost.
fn spend_exceeds(pre: u64, post: u64, max_cost: u64) -> bool {
    pre.saturating_sub(post) > max_cost
}

struct Px {
    price: i64,
    expo: i32,
    publish_time: i64,
    prev_publish_time: i64,
}

/// Crossing test: the print is published at or after `end`.
///
/// The predecessor term is deliberately NOT part of this rule. The devnet SOL/USD
/// feed stamps `prev_publish_time` exactly one second before `publish_time` on every
/// update, so a rule requiring `prev < end <= publish` reduces to `publish == end`,
/// and the feed publishes irregularly (measured gaps of 19, 16, 2 and 22 seconds).
/// Only about one end second in fourteen carries a print at all, which is why no
/// ladder could settle.
///
/// This test alone does not pick a print: every update after `end` passes it. What makes
/// the choice unique is the combination used in `record_print`: this test, the
/// `MAX_SETTLE_LAG` upper bound, and the write-once-earliest check. The window
/// `[end, end + 600]` is finite; inside it the earliest print is stored first and every
/// later one is refused.
fn crossing_ok(publish_time: i64, end: i64) -> bool {
    publish_time >= end
}

/// Upper bound on lateness: the print must be published no later than `end + MAX_SETTLE_LAG`.
fn within_settle_lag(publish_time: i64, end: i64) -> bool {
    publish_time <= end + MAX_SETTLE_LAG
}

/// Pure PriceUpdateV2 parser (Full verification only). Layout verified live on the
/// devnet SOL/USD push account (134 bytes, owner = Pyth receiver):
///   0..8   Anchor discriminator == sha256("account:PriceUpdateV2")[..8]
///   8..40  write_authority
///   40     verification_level (1 = Full; 0 = Partial is REJECTED)
///   41..   price_message: feed_id 41..73, price 73..81, conf 81..89, expo 89..93,
///           publish_time 93..101, prev_publish_time 101..109, ema_price 109..117,
///           ema_conf 117..125.
/// For a Partial update every price_message offset shifts by 1 (num_signatures byte
/// at 41) — irrelevant here because Partial is rejected outright.
fn parse_price_update_v2(d: &[u8], want_feed: &[u8; 32]) -> Result<Px, ProgramError> {
    if d.len() < 134 {
        return Err(e(RErr::BadPyth));
    }
    if d[0..8] != PRICE_UPDATE_V2_DISC {
        return Err(e(RErr::BadPyth));
    }
    let vl = d[40];
    if vl != 1 {
        return Err(e(RErr::BadPyth));
    }
    let o = 41;
    if &d[o..o + 32] != want_feed {
        return Err(e(RErr::BadPyth));
    }
    let price = i64::from_le_bytes(d[73..81].try_into().unwrap());
    let conf = u64::from_le_bytes(d[81..89].try_into().unwrap());
    let expo = i32::from_le_bytes(d[89..93].try_into().unwrap());
    let publish_time = i64::from_le_bytes(d[93..101].try_into().unwrap());
    let prev_publish_time = i64::from_le_bytes(d[101..109].try_into().unwrap());
    if price <= 0 {
        return Err(e(RErr::BadPyth));
    }
    if (conf as u128) * 10000 > (price as u128) * (MAX_CONF_BPS as u128) {
        return Err(e(RErr::PythWideConf));
    }
    Ok(Px { price, expo, publish_time, prev_publish_time })
}

fn read_pyth(a: &AccountInfo, want_feed: &[u8; 32]) -> Result<Px, ProgramError> {
    if *a.owner != PYTH_OWNER {
        return Err(e(RErr::BadPyth));
    }
    let d = a.try_borrow_data()?;
    parse_price_update_v2(&d, want_feed)
}

/// strike = base * (10000 + bps) / 10000, floor. Rejects non-positive or out-of-range results.
pub fn strike_for(base: i64, bps: i32) -> Result<i64, ProgramError> {
    if bps < -MAX_OFFSET_BPS || bps > MAX_OFFSET_BPS {
        return Err(e(RErr::BadParams));
    }
    let v = (base as i128) * (10_000i128 + bps as i128) / 10_000i128;
    if v <= 0 || v > i64::MAX as i128 {
        return Err(e(RErr::BadParams));
    }
    Ok(v as i64)
}

fn rd_u64(d: &[u8], o: &mut usize) -> Result<u64, ProgramError> {
    let s = d.get(*o..*o + 8).ok_or(e(RErr::BadInstruction))?;
    *o += 8;
    Ok(u64::from_le_bytes(s.try_into().unwrap()))
}
fn rd_u16(d: &[u8], o: &mut usize) -> Result<u16, ProgramError> {
    let s = d.get(*o..*o + 2).ok_or(e(RErr::BadInstruction))?;
    *o += 2;
    Ok(u16::from_le_bytes(s.try_into().unwrap()))
}
fn rd_i32(d: &[u8], o: &mut usize) -> Result<i32, ProgramError> {
    let s = d.get(*o..*o + 4).ok_or(e(RErr::BadInstruction))?;
    *o += 4;
    Ok(i32::from_le_bytes(s.try_into().unwrap()))
}

fn process(pid: &Pubkey, accs: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let (tag, rest) = data.split_first().ok_or(e(RErr::BadInstruction))?;
    match *tag {
        0 => create_round(pid, accs, rest),
        1 => resolve(pid, accs),
        2 => record_print(pid, accs),
        3 => create_ladder(pid, accs, rest),
        4 => create_ticket(pid, accs, rest),
        5 => sweep_creator_fee(pid, accs, rest),
        _ => Err(e(RErr::BadInstruction)),
    }
}

/// accounts: 0 payer(s,w) 1 ladder(w) 2 sol_feed 3 system
/// data: ladder_id u64, end_ts i64
fn create_ladder(pid: &Pubkey, accs: &[AccountInfo], d: &[u8]) -> ProgramResult {
    let mut o = 0;
    let ladder_id = rd_u64(d, &mut o)?;
    let end_ts = rd_u64(d, &mut o)? as i64;
    let it = &mut accs.iter();
    let payer = next_account_info(it)?;
    let ladder = next_account_info(it)?;
    let sol_feed = next_account_info(it)?;
    if !payer.is_signer {
        return Err(e(RErr::BadAccount));
    }
    let lid = ladder_id.to_le_bytes();
    let (lpk, lbump) = Pubkey::find_program_address(&[b"ladder", &lid], pid);
    if *ladder.key != lpk || !ladder.data_is_empty() {
        return Err(e(RErr::BadAccount));
    }
    let now = Clock::get()?.unix_timestamp;
    if end_ts - now < MIN_DURATION {
        return Err(e(RErr::BadParams));
    }
    let s = read_pyth(sol_feed, &SOL_FEED_ID)?;
    if now - s.publish_time > MAX_PYTH_AGE {
        return Err(e(RErr::PythStale));
    }
    let rent = Rent::get()?;
    invoke_signed(
        &system_instruction::create_account(payer.key, ladder.key, rent.minimum_balance(LADDER_LEN), LADDER_LEN as u64, pid),
        &[payer.clone(), ladder.clone()],
        &[&[b"ladder", &lid, &[lbump]]],
    )?;
    let l = Ladder {
        tag: LADDER_TAG,
        bump: lbump,
        ladder_id,
        end_ts,
        expo: s.expo,
        base_sol: s.price,
        base_pub: s.publish_time,
        creator: payer.key.to_bytes(),
    };
    l.serialize(&mut &mut ladder.try_borrow_mut_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    msg!("ladder created id={} end={} base_sol={}", ladder_id, end_ts, s.price);
    Ok(())
}

/// accounts: 0 payer(s,w) 1 round(w) 2 auth(w) 3 ladder 4 pmamm 5 market(w)
///           6 collateral_mint(ro) 7 yes_mint(w) 8 no_mint(w) 9 vault(w) 10 yes_meta(w) 11 no_meta(w)
///           12 token_metadata_prog(ro) 13 system(ro) 14 token(ro) 15 rent(ro)
/// data: round_id u64, ladder_id u64, end_ts i64, fund_lamports u64, offset_bps i32, name_len u8, name,
///       init_price_bps u16 (optional trailing; the rung's opening probability in bps of $1,
///       absent means PARITY_DEFAULT_BPS 5000, so a client that predates the field still works)
fn create_round(pid: &Pubkey, accs: &[AccountInfo], d: &[u8]) -> ProgramResult {
    let mut o = 0;
    let round_id = rd_u64(d, &mut o)?;
    let ladder_id = rd_u64(d, &mut o)?;
    let end_ts = rd_u64(d, &mut o)? as i64;
    let fund = rd_u64(d, &mut o)?;
    let offset = rd_i32(d, &mut o)?;
    let nl = *d.get(o).ok_or(e(RErr::BadInstruction))? as usize;
    o += 1;
    let name = d.get(o..o + nl).ok_or(e(RErr::BadInstruction))?;
    o += nl;
    // Optional, backward compatible: the u16 is read only when the instruction actually carries
    // it. Absent means parity, which is exactly what this instruction passed before the field
    // existed, so the old client keeps working and nothing has to be redeployed in step with it.
    let init_price_bps = if d.len() >= o + 2 { rd_u16(d, &mut o)? } else { PARITY_DEFAULT_BPS };

    let it = &mut accs.iter();
    let payer = next_account_info(it)?;
    let round = next_account_info(it)?;
    let auth = next_account_info(it)?;
    let ladder = next_account_info(it)?;
    let pmamm = next_account_info(it)?;
    let market = next_account_info(it)?;
    if !payer.is_signer || *pmamm.key != PMAMM_PROGRAM {
        return Err(e(RErr::BadAccount));
    }
    let rid = round_id.to_le_bytes();
    let (round_pk, round_bump) = Pubkey::find_program_address(&[b"round", &rid], pid);
    let (auth_pk, auth_bump) = Pubkey::find_program_address(&[b"auth", &rid], pid);
    if *round.key != round_pk || *auth.key != auth_pk || !round.data_is_empty() {
        return Err(e(RErr::BadAccount));
    }

    // Shared base price from the ticket's Ladder PDA.
    let lid = ladder_id.to_le_bytes();
    let (ladder_pk, _) = Pubkey::find_program_address(&[b"ladder", &lid], pid);
    if *ladder.key != ladder_pk || *ladder.owner != *pid {
        return Err(e(RErr::BadAccount));
    }
    let l = Ladder::deserialize(&mut &ladder.try_borrow_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    if l.tag != LADDER_TAG || l.ladder_id != ladder_id {
        return Err(e(RErr::BadAccount));
    }
    // The ladder's creator must sign: the round seeds are the bare id, so without this
    // anyone could occupy a future round id before the ladder's operator does.
    if Pubkey::new_from_array(l.creator) != *payer.key {
        return Err(e(RErr::BadAccount));
    }
    if l.end_ts != end_ts {
        return Err(e(RErr::LadderMismatch));
    }
    let now = Clock::get()?.unix_timestamp;
    if end_ts - now < MIN_DURATION {
        return Err(e(RErr::BadParams));
    }
    if now - l.base_pub > MAX_LADDER_AGE {
        return Err(e(RErr::LadderStale));
    }
    let strike = strike_for(l.base_sol, offset)?;
    if init_price_bps < MIN_INIT_PRICE_BPS || init_price_bps > MAX_INIT_PRICE_BPS {
        return Err(e(RErr::BadParams));
    }
    // Direction guard: a strike above spot cannot open at or above 50c, and a strike below spot
    // cannot open at or below it. Catches a caller that passes a price unrelated to the rung.
    if (offset > 0 && init_price_bps > PARITY_DEFAULT_BPS) || (offset < 0 && init_price_bps < PARITY_DEFAULT_BPS) {
        return Err(e(RErr::BadParams));
    }

    // Round PDA (program-owned state)
    let rent = Rent::get()?;
    invoke_signed(
        &system_instruction::create_account(payer.key, round.key, rent.minimum_balance(ROUND_LEN), ROUND_LEN as u64, pid),
        &[payer.clone(), round.clone()],
        &[&[b"round", &rid, &[round_bump]]],
    )?;
    // Auth PDA stays system-owned with no data so it can sign and pay as the pm-AMM market authority.
    invoke(&system_instruction::transfer(payer.key, auth.key, fund), &[payer.clone(), auth.clone()])?;

    // CPI: pm-AMM initialize_market(market_id, end_ts, name, initial_price_bps=0) with authority = auth PDA
    let mut idata = Vec::with_capacity(8 + 8 + 8 + 4 + nl + 2);
    idata.extend_from_slice(&INIT_MARKET_DISC);
    idata.extend_from_slice(&rid); // market_id == round_id
    idata.extend_from_slice(&end_ts.to_le_bytes());
    idata.extend_from_slice(&(nl as u32).to_le_bytes());
    idata.extend_from_slice(name);
    idata.extend_from_slice(&init_price_bps.to_le_bytes());
    let mut metas = vec![AccountMeta::new(*auth.key, true), AccountMeta::new(*market.key, false)];
    let tail = &accs[6..16];
    let w = [false, true, true, true, true, true, false, false, false, false];
    for (a, wr) in tail.iter().zip(w) {
        metas.push(if wr { AccountMeta::new(*a.key, false) } else { AccountMeta::new_readonly(*a.key, false) });
    }
    invoke_signed(&Instruction { program_id: PMAMM_PROGRAM, accounts: metas, data: idata }, accs, &[&[b"auth", &rid, &[auth_bump]]])?;

    let r = Round {
        tag: ROUND_TAG,
        bump: round_bump,
        auth_bump,
        round_id,
        ladder_id,
        market: market.key.to_bytes(),
        creator: payer.key.to_bytes(),
        end_ts,
        expo: l.expo,
        base_sol: l.base_sol,
        offset_bps: offset,
        strike,
        state: 0,
        outcome: 0,
        print_price: 0,
        print_pub: 0,
        has_print: 0,
        resolver: [0; 32],
        resolved_at: 0,
    };
    r.serialize(&mut &mut round.try_borrow_mut_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    msg!("round created id={} ladder={} end={} offset_bps={} strike={} init_price_bps={}", round_id, ladder_id, end_ts, offset, strike, init_price_bps);
    Ok(())
}

/// accounts: 0 caller (permissionless) 1 round(w) 2 sol_feed
/// Stores the Pyth print ONLY if end <= publish_time <= end + MAX_SETTLE_LAG:
/// Custom 22 PriceBeforeEnd before end, Custom 31 PrintTooLate past the bound.
/// The price account may be the sponsored push account OR a keeper-posted ephemeral
/// PriceUpdateV2 account; either way it must pass owner / discriminator / Full /
/// feed_id validation in read_pyth. NO fallback: an out-of-window print is never stored.
/// Existing checks stay: expo match, confidence <= 1%,
/// write-once-earliest (24) as a second line of defence.
fn record_print(pid: &Pubkey, accs: &[AccountInfo]) -> ProgramResult {
    let it = &mut accs.iter();
    let _caller = next_account_info(it)?;
    let round = next_account_info(it)?;
    let sol_feed = next_account_info(it)?;
    if *round.owner != *pid {
        return Err(e(RErr::BadAccount));
    }
    let mut r = Round::deserialize(&mut &round.try_borrow_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    if r.tag != ROUND_TAG {
        return Err(e(RErr::BadAccount));
    }
    let rid = r.round_id.to_le_bytes();
    let (round_pk, _) = Pubkey::find_program_address(&[b"round", &rid], pid);
    if *round.key != round_pk {
        return Err(e(RErr::BadAccount));
    }
    if r.state != 0 {
        return Err(e(RErr::NotOpen));
    }
    let s = read_pyth(sol_feed, &SOL_FEED_ID)?;
    if s.expo != r.expo {
        return Err(e(RErr::BadPyth));
    }
    if s.publish_time < r.end_ts {
        return Err(e(RErr::PriceBeforeEnd));
    }
    // Print rule (no fallback): a print is accepted only if it was published inside
    // [end, end + MAX_SETTLE_LAG], which is what stops a caller picking a print from hours
    // later. Inside that window the stored print is the EARLIEST one seen so far, not the
    // first one recorded: a print published at or after the stored print is refused with
    // PrintNotEarlier, and a print published strictly earlier replaces it. So the outcome
    // is decided by whoever supplies the earliest in-window print, and a later caller who
    // holds an earlier print can still change it. That is the honest statement of what this
    // code does; making the first recorded print final would need a different rule.
    // Resolution lock: a stored print cannot change once the round is resolved, and resolve
    // refuses until end + MAX_SETTLE_LAG, so the window is closed before an outcome is written
    // and the earliest in-window print has had its chance to replace a later one.
    if !crossing_ok(s.publish_time, r.end_ts) {
        return Err(e(RErr::PrintNotCrossing));
    }
    if s.publish_time > r.end_ts + MAX_SETTLE_LAG {
        return Err(e(RErr::PrintTooLate));
    }
    if r.has_print == 1 && s.publish_time >= r.print_pub {
        return Err(e(RErr::PrintNotEarlier));
    }
    r.print_price = s.price;
    r.print_pub = s.publish_time;
    r.has_print = 1;
    r.serialize(&mut &mut round.try_borrow_mut_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    msg!("print recorded round={} price={} publish_time={} prev_publish_time={}", r.round_id, s.price, s.publish_time, s.prev_publish_time);
    Ok(())
}

/// accounts: 0 cranker(s) 1 round(w) 2 auth 3 market(w) 4 pmamm
/// Permissionless. Refuses with TooEarly (21) until now >= end + MAX_SETTLE_LAG, so the
/// recording window is closed before any print can be settled on.
fn resolve(pid: &Pubkey, accs: &[AccountInfo]) -> ProgramResult {
    let it = &mut accs.iter();
    let cranker = next_account_info(it)?;
    let round = next_account_info(it)?;
    let auth = next_account_info(it)?;
    let market = next_account_info(it)?;
    let pmamm = next_account_info(it)?;
    if !cranker.is_signer || *round.owner != *pid || *pmamm.key != PMAMM_PROGRAM {
        return Err(e(RErr::BadAccount));
    }
    let mut r = Round::deserialize(&mut &round.try_borrow_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    if r.tag != ROUND_TAG {
        return Err(e(RErr::BadAccount));
    }
    let rid = r.round_id.to_le_bytes();
    let (round_pk, _) = Pubkey::find_program_address(&[b"round", &rid], pid);
    let (auth_pk, auth_bump) = Pubkey::find_program_address(&[b"auth", &rid], pid);
    if *round.key != round_pk || *auth.key != auth_pk || market.key.to_bytes() != r.market {
        return Err(e(RErr::BadAccount));
    }
    if r.state != 0 {
        return Err(e(RErr::NotOpen));
    }
    // The recording window [end, end + MAX_SETTLE_LAG] must be closed first. Without this a
    // caller holding a late in-window print could record it and resolve on it at once, while an
    // earlier in-window print that record_print would accept, and that can sit on the other side
    // of the strike, had not reached the chain yet.
    let now = Clock::get()?.unix_timestamp;
    if now < r.end_ts + MAX_SETTLE_LAG {
        return Err(e(RErr::TooEarly));
    }
    if r.has_print != 1 {
        return Err(e(RErr::NoPrint));
    }
    // YES iff the stored print is strictly above the strike (ties -> NO)
    let yes = r.print_price > r.strike;
    r.state = 1;
    r.outcome = if yes { 1 } else { 2 };
    r.resolver = cranker.key.to_bytes();
    r.resolved_at = now;
    r.serialize(&mut &mut round.try_borrow_mut_data()?[..]).map_err(|_| e(RErr::BadAccount))?;

    let mut idata = Vec::with_capacity(9);
    idata.extend_from_slice(&RESOLVE_DISC);
    idata.push(if yes { 0 } else { 1 }); // Side::Yes = 0, Side::No = 1
    invoke_signed(
        &Instruction { program_id: PMAMM_PROGRAM, accounts: vec![AccountMeta::new_readonly(*auth.key, true), AccountMeta::new(*market.key, false)], data: idata },
        &[auth.clone(), market.clone()],
        &[&[b"auth", &rid, &[auth_bump]]],
    )?;
    msg!("resolved round={} outcome={} print={} strike={}", r.round_id, r.outcome, r.print_price, r.strike);
    Ok(())
}

/// accounts: 0 owner(s,w) 1 ticket(w) 2 ladder(ro) 3..6 round PDAs(ro)
///           7..10 buyer YES ATAs(ro, one per rung) 11 buyer USDC ATA(ro) 12 system(ro)
/// data: ticket_id u64, ladder_id u64, round_ids [u64;4], planned_amount u64,
///       tokens_per_rung [u64;4], pre_usdc_balance u64, max_cost u64
/// Intended as the LAST instruction of the second buy tx (after the swaps),
/// so the YES balances and the post-buy USDC balance are the post-swap ones.
/// Honest limit (documented in the submission): pre_usdc_balance is supplied by the
/// client, read just before buy tx 1. The program cannot verify it: too low makes the
/// measured spend larger than the truth and the guard revert, too high makes it smaller
/// and the cap looser. The cap protects a buyer who reports what it actually paid.
/// YES-only ticket; NO-side buys carry no ticket.
fn create_ticket(pid: &Pubkey, accs: &[AccountInfo], d: &[u8]) -> ProgramResult {
    let mut o = 0;
    let ticket_id = rd_u64(d, &mut o)?;
    let ladder_id = rd_u64(d, &mut o)?;
    let mut round_ids = [0u64; 4];
    for r in round_ids.iter_mut() {
        *r = rd_u64(d, &mut o)?;
    }
    let planned = rd_u64(d, &mut o)?;
    let mut tokens_per_rung = [0u64; 4];
    for t in tokens_per_rung.iter_mut() {
        *t = rd_u64(d, &mut o)?;
    }
    let pre_usdc = rd_u64(d, &mut o)?;
    let max_cost = rd_u64(d, &mut o)?;

    let it = &mut accs.iter();
    let owner = next_account_info(it)?;
    let ticket = next_account_info(it)?;
    let ladder = next_account_info(it)?;
    if !owner.is_signer {
        return Err(e(RErr::BadAccount));
    }
    let lid = ladder_id.to_le_bytes();
    let tid = ticket_id.to_le_bytes();
    let (ticket_pk, ticket_bump) = Pubkey::find_program_address(
        &[b"ticket", owner.key.as_ref(), &lid, &tid],
        pid,
    );
    if *ticket.key != ticket_pk || !ticket.data_is_empty() {
        return Err(e(RErr::BadAccount));
    }
    let (ladder_pk, _) = Pubkey::find_program_address(&[b"ladder", &lid], pid);
    if *ladder.key != ladder_pk || *ladder.owner != *pid {
        return Err(e(RErr::BadAccount));
    }
    let l = Ladder::deserialize(&mut &ladder.try_borrow_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    if l.tag != LADDER_TAG || l.ladder_id != ladder_id {
        return Err(e(RErr::BadAccount));
    }
    // Per rung: round PDA + YES ATA balance.
    let mut markets = [[0u8; 32]; 4];
    for k in 0..4 {
        let round = next_account_info(it)?;
        let rid = round_ids[k].to_le_bytes();
        let (round_pk, _) = Pubkey::find_program_address(&[b"round", &rid], pid);
        if *round.key != round_pk || *round.owner != *pid {
            return Err(e(RErr::BadAccount));
        }
        let r = Round::deserialize(&mut &round.try_borrow_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
        if r.tag != ROUND_TAG || r.round_id != round_ids[k] || r.ladder_id != ladder_id {
            return Err(e(RErr::BadAccount));
        }
        markets[k] = r.market;
    }
    // YES ATAs are accounts 7..10 in order; the iterator is positioned there now.
    let mut yes_balances = [0u64; 4];
    for k in 0..4 {
        let ata = next_account_info(it)?;
        let market = Pubkey::new_from_array(markets[k]);
        let (yes_mint, _) = Pubkey::find_program_address(&[b"yes_mint", market.as_ref()], &PMAMM_PROGRAM);
        let (mint, ata_owner, amount) = parse_token_account(&ata.try_borrow_data()?, ata.owner)?;
        if mint != yes_mint.to_bytes() || ata_owner != owner.key.to_bytes() {
            return Err(e(RErr::BadAccount));
        }
        if amount < tokens_per_rung[k] {
            return Err(e(RErr::TicketTokensMissing));
        }
        yes_balances[k] = amount;
    }
    let _ = yes_balances;
    let usdc_ata = next_account_info(it)?;
    let system = next_account_info(it)?;
    let (mint, ata_owner, post_usdc) = parse_token_account(&usdc_ata.try_borrow_data()?, usdc_ata.owner)?;
    if mint != USDC_MINT.to_bytes() || ata_owner != owner.key.to_bytes() {
        return Err(e(RErr::BadAccount));
    }
    let spent = pre_usdc.saturating_sub(post_usdc);
    if spend_exceeds(pre_usdc, post_usdc, max_cost) {
        return Err(e(RErr::MaxCostExceeded));
    }
    if *system.key != solana_program::system_program::id() {
        return Err(e(RErr::BadAccount));
    }
    let rent = Rent::get()?;
    invoke_signed(
        &system_instruction::create_account(owner.key, ticket.key, rent.minimum_balance(TICKET_LEN), TICKET_LEN as u64, pid),
        &[owner.clone(), ticket.clone()],
        &[&[b"ticket", owner.key.as_ref(), &lid, &tid, &[ticket_bump]]],
    )?;
    let t = Ticket {
        tag: TICKET_TAG,
        bump: ticket_bump,
        ticket_id,
        owner: owner.key.to_bytes(),
        ladder_id,
        planned_amount: planned,
        tokens_per_rung,
        markets,
        quote_paid: spent,
        max_cost,
        created_at: Clock::get()?.unix_timestamp,
    };
    t.serialize(&mut &mut ticket.try_borrow_mut_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    msg!("ticket created id={} ladder={} planned={} quote_paid={} max_cost={}", ticket_id, ladder_id, planned, spent, max_cost);
    Ok(())
}

/// accounts: 0 treasury_usdc_ata(w) 1 creator_usdc_ata(w) 2 auth(ro, PDA signer)
///           3 round(ro) 4 token_program(ro)
/// data: round_id u64. Transfers the FULL creator fee balance to the round
/// creator's USDC ATA. The destination is fixed by the Round PDA (creator),
/// so anyone may call this — the fee can only ever go to the creator.
fn sweep_creator_fee(pid: &Pubkey, accs: &[AccountInfo], d: &[u8]) -> ProgramResult {
    let mut o = 0;
    let round_id = rd_u64(d, &mut o)?;
    let it = &mut accs.iter();
    let treasury_ata = next_account_info(it)?;
    let creator_ata = next_account_info(it)?;
    let auth = next_account_info(it)?;
    let round = next_account_info(it)?;
    let token_prog = next_account_info(it)?;
    if *token_prog.key != TOKEN_PROGRAM {
        return Err(e(RErr::BadAccount));
    }
    let rid = round_id.to_le_bytes();
    let (round_pk, _) = Pubkey::find_program_address(&[b"round", &rid], pid);
    let (auth_pk, auth_bump) = Pubkey::find_program_address(&[b"auth", &rid], pid);
    if *round.key != round_pk || *round.owner != *pid || *auth.key != auth_pk {
        return Err(e(RErr::BadAccount));
    }
    let r = Round::deserialize(&mut &round.try_borrow_data()?[..]).map_err(|_| e(RErr::BadAccount))?;
    if r.tag != ROUND_TAG || r.round_id != round_id {
        return Err(e(RErr::BadAccount));
    }
    let (c_mint, c_owner, amount) = parse_token_account(&creator_ata.try_borrow_data()?, creator_ata.owner)?;
    if c_mint != USDC_MINT.to_bytes() || c_owner != auth.key.to_bytes() {
        return Err(e(RErr::BadAccount));
    }
    if amount == 0 {
        return Err(e(RErr::NoCreatorFee));
    }
    let (t_mint, t_owner, _) = parse_token_account(&treasury_ata.try_borrow_data()?, treasury_ata.owner)?;
    if t_mint != USDC_MINT.to_bytes() || t_owner != r.creator {
        return Err(e(RErr::BadAccount));
    }
    // SPL Token transfer ix, hand-built (no spl-token crate): [3, amount u64 LE].
    let mut data = Vec::with_capacity(9);
    data.push(3u8);
    data.extend_from_slice(&amount.to_le_bytes());
    let ix = Instruction {
        program_id: TOKEN_PROGRAM,
        accounts: vec![
            AccountMeta::new(*creator_ata.key, false),
            AccountMeta::new(*treasury_ata.key, false),
            AccountMeta::new_readonly(*auth.key, true),
        ],
        data,
    };
    invoke_signed(&ix, &[creator_ata.clone(), treasury_ata.clone(), auth.clone()], &[&[b"auth", &rid, &[auth_bump]]])?;
    msg!("creator fee swept round={} amount={} to_creator={}", round_id, amount, Pubkey::new_from_array(r.creator));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn serialized_sizes_match_constants() {
        let r = Round {
            tag: ROUND_TAG, bump: 0, auth_bump: 0, round_id: 0, ladder_id: 0, market: [0; 32], creator: [0; 32], end_ts: 0, expo: 0,
            base_sol: 0, offset_bps: 0, strike: 0, state: 0, outcome: 0, print_price: 0, print_pub: 0, has_print: 0, resolver: [0; 32], resolved_at: 0,
        };
        let mut v = Vec::new();
        r.serialize(&mut v).unwrap();
        assert_eq!(v.len(), ROUND_LEN);
        let l = Ladder { tag: LADDER_TAG, bump: 0, ladder_id: 0, end_ts: 0, expo: 0, base_sol: 0, base_pub: 0, creator: [0; 32] };
        let mut w = Vec::new();
        l.serialize(&mut w).unwrap();
        assert_eq!(w.len(), LADDER_LEN);
    }
    #[test]
    fn strike_math() {
        assert_eq!(strike_for(6_135_512_040, 300).unwrap(), 6_319_577_401);
        assert_eq!(strike_for(100_000, -10).unwrap(), 99_900);
        assert_eq!(strike_for(100_000, -20).unwrap(), 99_800);
        assert_eq!(strike_for(100_000, 10).unwrap(), 100_100);
        assert!(strike_for(100_000, 9001).is_err());
        assert!(strike_for(100_000, -9001).is_err());
    }

    /// Build a synthetic 134-byte PriceUpdateV2 buffer with the Full layout
    /// (same offsets as the live devnet SOL/USD account).
    fn v2_buf(price: i64, conf: u64, expo: i32, publish: i64, prev: i64, vl: u8, feed: &[u8; 32]) -> Vec<u8> {
        let mut d = vec![0u8; 134];
        d[0..8].copy_from_slice(&PRICE_UPDATE_V2_DISC);
        d[40] = vl;
        d[41..73].copy_from_slice(feed);
        d[73..81].copy_from_slice(&price.to_le_bytes());
        d[81..89].copy_from_slice(&conf.to_le_bytes());
        d[89..93].copy_from_slice(&expo.to_le_bytes());
        d[93..101].copy_from_slice(&publish.to_le_bytes());
        d[101..109].copy_from_slice(&prev.to_le_bytes());
        d
    }

    #[test]
    fn crossing_rule_accepts_the_first_print_at_or_after_end() {
        let end = 1_000i64;
        // A print stamped exactly at the end second is accepted.
        assert!(crossing_ok(1_000, end));
        // So is any print after it: the feed's own gap must not be able to make a
        // ladder unsettleable. Uniqueness comes from the MAX_SETTLE_LAG bound plus
        // write-once-earliest in record_print, not from the stamp matching the second.
        assert!(crossing_ok(1_005, end));
        assert!(crossing_ok(1_022, end));
        // A print published before the end is refused.
        assert!(!crossing_ok(999, end));
        assert!(!crossing_ok(990, end));
        assert!(!crossing_ok(0, end));
    }

    #[test]
    fn parse_full_update_reads_prev_publish_time() {
        // Values mirroring the live devnet decode (price $61.44242677, expo -8).
        let d = v2_buf(6_144_242_677, 1_732_374, -8, 1_796_615_899, 1_796_615_898, 1, &SOL_FEED_ID);
        let px = parse_price_update_v2(&d, &SOL_FEED_ID).unwrap();
        assert_eq!(px.price, 6_144_242_677);
        assert_eq!(px.expo, -8);
        assert_eq!(px.publish_time, 1_796_615_899);
        assert_eq!(px.prev_publish_time, 1_796_615_898);
        assert!(crossing_ok(px.publish_time, 1_796_615_899));
    }

    #[test]
    fn parse_rejects_partial_bad_disc_wrong_feed_and_wide_conf() {
        // Partial (verification_level 0) is rejected outright, even with valid fields.
        let d = v2_buf(6_144_242_677, 1_732_374, -8, 1_796_615_899, 1_796_615_898, 0, &SOL_FEED_ID);
        assert!(parse_price_update_v2(&d, &SOL_FEED_ID).is_err());
        // Bad discriminator.
        let mut d = v2_buf(6_144_242_677, 1_732_374, -8, 1_796_615_899, 1_796_615_898, 1, &SOL_FEED_ID);
        d[0] ^= 0xff;
        assert!(parse_price_update_v2(&d, &SOL_FEED_ID).is_err());
        // Wrong feed_id.
        let mut other_feed = SOL_FEED_ID;
        other_feed[0] ^= 0xff;
        let d = v2_buf(6_144_242_677, 1_732_374, -8, 1_796_615_899, 1_796_615_898, 1, &other_feed);
        assert!(parse_price_update_v2(&d, &SOL_FEED_ID).is_err());
        // Confidence > 1% of price.
        let d = v2_buf(100_000_000, 2_000_000, -8, 1_796_615_899, 1_796_615_898, 1, &SOL_FEED_ID);
        assert!(parse_price_update_v2(&d, &SOL_FEED_ID).is_err());
        // Truncated account.
        let d = vec![0u8; 100];
        assert!(parse_price_update_v2(&d, &SOL_FEED_ID).is_err());
    }

    #[test]
    fn ticket_serialized_size_matches_constant() {
        let t = Ticket {
            tag: TICKET_TAG, bump: 0, ticket_id: 0, owner: [0; 32], ladder_id: 0,
            planned_amount: 0, tokens_per_rung: [0; 4], markets: [[0; 32]; 4],
            quote_paid: 0, max_cost: 0, created_at: 0,
        };
        let mut v = Vec::new();
        t.serialize(&mut v).unwrap();
        assert_eq!(v.len(), TICKET_LEN);
    }

    #[test]
    fn spend_guard_boundaries() {
        // Exact max passes; one unit over reverts; balance growth means zero spend.
        assert!(!spend_exceeds(4_000_000, 0, 4_000_000));
        assert!(spend_exceeds(4_000_000, 0, 3_999_999));
        assert!(!spend_exceeds(4_000_000, 4_000_000, 0));
        assert!(!spend_exceeds(3_000_000, 4_000_000, 0));
        assert!(spend_exceeds(10_000_000, 6_000_000, 3_999_999));
    }

    #[test]
    fn token_account_parse_reads_mint_owner_amount() {
        let mut d = vec![0u8; 165];
        let mint = [7u8; 32];
        let owner = [9u8; 32];
        d[0..32].copy_from_slice(&mint);
        d[32..64].copy_from_slice(&owner);
        d[64..72].copy_from_slice(&1_707_863u64.to_le_bytes());
        let (m, o, amt) = parse_token_account(&d, &TOKEN_PROGRAM).unwrap();
        assert_eq!(m, mint);
        assert_eq!(o, owner);
        assert_eq!(amt, 1_707_863);
        assert!(parse_token_account(&vec![0u8; 100], &TOKEN_PROGRAM).is_err());
        // A 165-byte buffer owned by anything but the token program is refused: without
        // this, a crafted account satisfies the mint and owner fields and a ticket could
        // be minted with any tokens_per_rung and any quote_paid.
        let d165 = vec![0u8; 165];
        assert!(parse_token_account(&d165, &TOKEN_PROGRAM).is_ok());
        let not_token = Pubkey::new_from_array([3u8; 32]);
        assert!(parse_token_account(&d165, &not_token).is_err());
    }

    /// The bound that makes the choice unique: a print at end + 600 is inside the window,
    /// a print at end + 601 is refused. Without the bound, "any print at or after end"
    /// would leave the deciding print open to whoever records first.
    #[test]
    fn print_more_than_max_settle_lag_after_end_is_refused() {
        let end = 1_796_615_900i64;
        assert_eq!(MAX_SETTLE_LAG, 600);
        for publish in [end, end + 1, end + 599, end + 600] {
            assert!(crossing_ok(publish, end), "{} should pass the crossing test", publish);
            assert!(within_settle_lag(publish, end), "{} should be inside the lag bound", publish);
        }
        assert!(crossing_ok(end + 601, end));
        assert!(!within_settle_lag(end + 601, end), "end + 601 must be refused");
        assert!(!within_settle_lag(end + 3_600, end));
        assert!(!crossing_ok(end - 1, end));
    }

    /// Through the real parser: a print 20 s after end parses and sits inside the window,
    /// so the only thing that can refuse it later is write-once-earliest. A print 601 s
    /// after end parses fine and is then refused by the lag bound (Custom 31 PrintTooLate).
    #[test]
    fn late_print_is_refused_by_the_lag_bound_not_by_the_crossing_test() {
        let end = 1_796_615_900i64;
        let d_near = v2_buf(6_144_242_677, 1_732_374, -8, 1_796_615_920, 1_796_615_905, 1, &SOL_FEED_ID);
        let px_near = parse_price_update_v2(&d_near, &SOL_FEED_ID).unwrap();
        assert!(crossing_ok(px_near.publish_time, end));
        assert!(within_settle_lag(px_near.publish_time, end));
        let d_far = v2_buf(6_150_000_000, 1_700_000, -8, end + 601, end + 600, 1, &SOL_FEED_ID);
        let px_far = parse_price_update_v2(&d_far, &SOL_FEED_ID).unwrap();
        assert!(crossing_ok(px_far.publish_time, end));
        assert!(!within_settle_lag(px_far.publish_time, end));
    }
}
