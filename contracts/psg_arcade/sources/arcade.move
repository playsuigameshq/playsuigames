/// Play Sui Games arcade on Sui TESTNET.
///
/// A player pastes a Sui address on playsuigames.com. The site's relayer saves the races finished in that browser
/// for that address and, in the same call, sends the testnet SUI of every daily quest the address finished.
/// The relayer key lives in the public site, so it can do nothing but this: payouts are capped per address and
/// per day, and the admin can swap the relayer at any time. Testnet only: results are not checked by a server.
module psg_arcade::arcade;

use sui::balance::{Self, Balance};
use sui::clock::Clock;
use sui::coin::{Self, Coin};
use sui::event;
use sui::sui::SUI;
use sui::table::{Self, Table};

// ---- games and quests ----
const GAME_DOWNHILL: u8 = 0;
const GAME_SKI: u8 = 1;
const QUEST_COUNT: u64 = 4;
// quest 0: finish 3 races today         quest 1: win a Lofi Downhill race today
// quest 2: win a Lofi Ski race today     quest 3: beat your personal best today
const MIN_RACE_MS: u64 = 60_000;        // a full run cannot be faster than this
const MAX_RACE_MS: u64 = 900_000;
const MAX_RUNS_PER_DAY: u64 = 40;
const MAX_RUNS_PER_CALL: u64 = 20;
const TOP_N: u64 = 10;
const DAY_MS: u64 = 86_400_000;
const REFUEL_AMOUNT: u64 = 100_000_000;     // 0.1 SUI of gas for the relayer
const REFUEL_PER_DAY: u64 = 3;

// ---- errors ----
const ENotRelayer: u64 = 1;
const EBadInput: u64 = 2;
const EBadQuest: u64 = 4;
const ERefuelLimit: u64 = 9;

public struct AdminCap has key, store { id: UID }

public struct Entry has copy, drop, store { player: address, time_ms: u64 }

public struct Day has copy, drop, store {
    day: u64,
    runs: u64,
    wins_downhill: u64,
    wins_ski: u64,
    new_bests: u64,
    claimed: u64,        // bit mask of quests paid today
}

public struct Player has copy, drop, store {
    best_ski: u64,       // 0 = no race yet
    best_downhill: u64,
    total_runs: u64,
    total_wins: u64,
    total_claimed: u64,  // MIST
    today: Day,
}

public struct Arcade has key {
    id: UID,
    pool: Balance<SUI>,
    rewards: vector<u64>,           // MIST per quest
    relayer: address,
    daily_cap: u64,                 // MIST paid out per UTC day at most (quests and relayer gas)
    day: u64,
    paid_today: u64,
    refuels_today: u64,
    players: Table<address, Player>,
    top_ski: vector<Entry>,         // fastest first
    top_downhill: vector<Entry>,
    player_count: u64,
    total_runs: u64,
    total_paid: u64,
}

public struct RunRecorded has copy, drop { player: address, game: u8, time_ms: u64, won: bool, best: bool }
public struct QuestPaid has copy, drop { player: address, quest: u8, amount: u64 }

fun init(ctx: &mut TxContext) {
    let arcade = Arcade {
        id: object::new(ctx),
        pool: balance::zero(),
        // 0.01, 0.02, 0.02, 0.02 SUI
        rewards: vector[10_000_000, 20_000_000, 20_000_000, 20_000_000],
        relayer: ctx.sender(),
        daily_cap: 3_000_000_000,
        day: 0,
        paid_today: 0,
        refuels_today: 0,
        players: table::new(ctx),
        top_ski: vector[],
        top_downhill: vector[],
        player_count: 0,
        total_runs: 0,
        total_paid: 0,
    };
    transfer::share_object(arcade);
    transfer::transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
}

fun empty_day(day: u64): Day { Day { day, runs: 0, wins_downhill: 0, wins_ski: 0, new_bests: 0, claimed: 0 } }

fun roll(a: &mut Arcade, day: u64) {
    if (a.day != day) { a.day = day; a.paid_today = 0; a.refuels_today = 0; };
}

fun better(old: u64, t: u64): bool { old == 0 || t < old }

/// Insert or improve `who` in a fastest-first top list of at most TOP_N entries.
fun place(list: &mut vector<Entry>, who: address, t: u64) {
    let mut i = 0;
    let n = list.length();
    while (i < n) {
        if (list[i].player == who) {
            if (t >= list[i].time_ms) return;
            list.remove(i);
            break
        };
        i = i + 1;
    };
    let n = list.length();
    let mut at = 0;
    while (at < n && list[at].time_ms <= t) at = at + 1;
    if (at >= TOP_N) return;
    list.insert(Entry { player: who, time_ms: t }, at);
    if (list.length() > TOP_N) { list.pop_back(); };
}

fun quest_done(d: &Day, quest: u64): bool {
    if (quest == 0) d.runs >= 3
    else if (quest == 1) d.wins_downhill >= 1
    else if (quest == 2) d.wins_ski >= 1
    else d.new_bests >= 1
}

/// Save races for `player` (game 0 = Lofi Downhill, 1 = Lofi Ski) and send the rewards of every quest it finished
/// today and has not been paid for. Races outside the allowed times or over the daily limit are skipped.
/// Returns the MIST sent to the player.
public fun submit(
    a: &mut Arcade,
    player: address,
    games: vector<u8>,
    times: vector<u64>,
    wins: vector<bool>,
    clock: &Clock,
    ctx: &mut TxContext,
): u64 {
    assert!(ctx.sender() == a.relayer, ENotRelayer);
    let n = games.length();
    assert!(n == times.length() && n == wins.length() && n <= MAX_RUNS_PER_CALL, EBadInput);
    let day = clock.timestamp_ms() / DAY_MS;
    roll(a, day);

    if (!a.players.contains(player)) {
        a.players.add(player, Player { best_ski: 0, best_downhill: 0, total_runs: 0, total_wins: 0, total_claimed: 0, today: empty_day(day) });
        a.player_count = a.player_count + 1;
    };
    let mut new_ski = 0;
    let mut new_dh = 0;
    let mut saved = 0;
    {
        let p = a.players.borrow_mut(player);
        if (p.today.day != day) p.today = empty_day(day);
        let mut i = 0;
        while (i < n) {
            let g = games[i];
            let t = times[i];
            let won = wins[i];
            if ((g == GAME_DOWNHILL || g == GAME_SKI) && t >= MIN_RACE_MS && t <= MAX_RACE_MS && p.today.runs < MAX_RUNS_PER_DAY) {
                saved = saved + 1;
                p.today.runs = p.today.runs + 1;
                p.total_runs = p.total_runs + 1;
                if (won) {
                    p.total_wins = p.total_wins + 1;
                    if (g == GAME_SKI) p.today.wins_ski = p.today.wins_ski + 1
                    else p.today.wins_downhill = p.today.wins_downhill + 1;
                };
                let mut best = false;
                if (g == GAME_SKI) {
                    if (better(p.best_ski, t)) { p.best_ski = t; best = true; new_ski = t; };
                } else {
                    if (better(p.best_downhill, t)) { p.best_downhill = t; best = true; new_dh = t; };
                };
                if (best) p.today.new_bests = p.today.new_bests + 1;
                event::emit(RunRecorded { player, game: g, time_ms: t, won, best });
            };
            i = i + 1;
        };
    };
    a.total_runs = a.total_runs + saved;
    if (new_ski != 0) place(&mut a.top_ski, player, new_ski);
    if (new_dh != 0) place(&mut a.top_downhill, player, new_dh);

    // pay every finished quest that is still unpaid today, while the pool and the daily cap allow
    let mut pay = 0;
    let mut q = 0;
    while (q < QUEST_COUNT) {
        let amount = a.rewards[q];
        let bit = 1u64 << (q as u8);
        let p = a.players.borrow(player);
        if (quest_done(&p.today, q) && p.today.claimed & bit == 0
            && a.pool.value() >= pay + amount && a.paid_today + amount <= a.daily_cap) {
            let p = a.players.borrow_mut(player);
            p.today.claimed = p.today.claimed | bit;
            p.total_claimed = p.total_claimed + amount;
            a.paid_today = a.paid_today + amount;
            pay = pay + amount;
            event::emit(QuestPaid { player, quest: q as u8, amount });
        };
        q = q + 1;
    };
    if (pay > 0) {
        a.total_paid = a.total_paid + pay;
        transfer::public_transfer(coin::take(&mut a.pool, pay, ctx), player);
    };
    pay
}

/// Top up the relayer's gas from the pool: 0.1 SUI at a time, three times a day at most.
public fun refuel(a: &mut Arcade, clock: &Clock, ctx: &TxContext) {
    assert!(ctx.sender() == a.relayer, ENotRelayer);
    roll(a, clock.timestamp_ms() / DAY_MS);
    assert!(a.refuels_today < REFUEL_PER_DAY && a.pool.value() >= REFUEL_AMOUNT, ERefuelLimit);
    a.refuels_today = a.refuels_today + 1;
    balance::send_funds(a.pool.split(REFUEL_AMOUNT), a.relayer);
}

/// Anyone can top the reward pool up.
public fun deposit(a: &mut Arcade, c: Coin<SUI>) { a.pool.join(c.into_balance()); }

// ---- admin ----
public fun set_relayer(_: &AdminCap, a: &mut Arcade, relayer: address) { a.relayer = relayer; }
public fun set_daily_cap(_: &AdminCap, a: &mut Arcade, cap: u64) { a.daily_cap = cap; }
public fun set_rewards(_: &AdminCap, a: &mut Arcade, rewards: vector<u64>) {
    assert!(rewards.length() == QUEST_COUNT, EBadQuest);
    a.rewards = rewards;
}
public fun withdraw(_: &AdminCap, a: &mut Arcade, amount: u64, ctx: &mut TxContext): Coin<SUI> {
    coin::take(&mut a.pool, amount, ctx)
}
