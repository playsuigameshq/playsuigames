/// Play Sui Games arcade on Sui TESTNET.
///
/// Players record finished races (game, time, win) and claim small daily quest rewards in testnet SUI from a
/// shared pool. Race results are reported by the player's own wallet, so this is a playground for testnet only:
/// it has no anti-cheat and must not hold real value.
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
const TOP_N: u64 = 10;
const DAY_MS: u64 = 86_400_000;

// ---- errors ----
const EBadGame: u64 = 1;
const EBadTime: u64 = 2;
const ETooManyRuns: u64 = 3;
const EBadQuest: u64 = 4;
const ENotDone: u64 = 5;
const EAlreadyClaimed: u64 = 6;
const EPoolEmpty: u64 = 7;
const EBadName: u64 = 8;

public struct AdminCap has key, store { id: UID }

public struct Entry has copy, drop, store { player: address, time_ms: u64 }

public struct Day has copy, drop, store {
    day: u64,
    runs: u64,
    wins_downhill: u64,
    wins_ski: u64,
    new_bests: u64,
    claimed: u64,        // bit mask of quests claimed today
}

public struct Player has copy, drop, store {
    name: vector<u8>,
    best_ski: u64,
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
    players: Table<address, Player>,
    top_ski: vector<Entry>,         // fastest first
    top_downhill: vector<Entry>,
    player_count: u64,
    total_runs: u64,
    total_paid: u64,
}

public struct RunRecorded has copy, drop { player: address, game: u8, time_ms: u64, won: bool, best: bool }
public struct QuestClaimed has copy, drop { player: address, quest: u8, amount: u64 }

fun init(ctx: &mut TxContext) {
    let arcade = Arcade {
        id: object::new(ctx),
        pool: balance::zero(),
        // 0.01, 0.02, 0.02, 0.02 SUI
        rewards: vector[10_000_000, 20_000_000, 20_000_000, 20_000_000],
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

fun player_mut(a: &mut Arcade, who: address, day: u64): &mut Player {
    if (!a.players.contains(who)) {
        a.players.add(who, Player {
            name: b"", best_ski: 0, best_downhill: 0, total_runs: 0, total_wins: 0, total_claimed: 0, today: empty_day(day),
        });
        a.player_count = a.player_count + 1;
    };
    let p = a.players.borrow_mut(who);
    if (p.today.day != day) p.today = empty_day(day);
    p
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

/// Record one finished race. `game`: 0 = Lofi Downhill, 1 = Lofi Ski.
public fun record_run(a: &mut Arcade, game: u8, time_ms: u64, won: bool, clock: &Clock, ctx: &TxContext) {
    assert!(game == GAME_DOWNHILL || game == GAME_SKI, EBadGame);
    assert!(time_ms >= MIN_RACE_MS && time_ms <= MAX_RACE_MS, EBadTime);
    let who = ctx.sender();
    let day = clock.timestamp_ms() / DAY_MS;
    a.total_runs = a.total_runs + 1;
    let p = player_mut(a, who, day);
    assert!(p.today.runs < MAX_RUNS_PER_DAY, ETooManyRuns);
    p.today.runs = p.today.runs + 1;
    p.total_runs = p.total_runs + 1;
    if (won) {
        p.total_wins = p.total_wins + 1;
        if (game == GAME_SKI) p.today.wins_ski = p.today.wins_ski + 1
        else p.today.wins_downhill = p.today.wins_downhill + 1;
    };
    let mut best = false;
    if (game == GAME_SKI) {
        if (better(p.best_ski, time_ms)) { p.best_ski = time_ms; best = true; };
    } else {
        if (better(p.best_downhill, time_ms)) { p.best_downhill = time_ms; best = true; };
    };
    if (best) {
        p.today.new_bests = p.today.new_bests + 1;
        if (game == GAME_SKI) place(&mut a.top_ski, who, time_ms) else place(&mut a.top_downhill, who, time_ms);
    };
    event::emit(RunRecorded { player: who, game, time_ms, won, best });
}

fun quest_done(d: &Day, quest: u8): bool {
    if (quest == 0) d.runs >= 3
    else if (quest == 1) d.wins_downhill >= 1
    else if (quest == 2) d.wins_ski >= 1
    else d.new_bests >= 1
}

/// Claim today's reward for a finished quest.
public fun claim(a: &mut Arcade, quest: u8, clock: &Clock, ctx: &mut TxContext): Coin<SUI> {
    assert!((quest as u64) < QUEST_COUNT, EBadQuest);
    let who = ctx.sender();
    let day = clock.timestamp_ms() / DAY_MS;
    let amount = a.rewards[quest as u64];
    assert!(a.pool.value() >= amount, EPoolEmpty);
    let p = player_mut(a, who, day);
    assert!(quest_done(&p.today, quest), ENotDone);
    let bit = 1u64 << quest;
    assert!(p.today.claimed & bit == 0, EAlreadyClaimed);
    p.today.claimed = p.today.claimed | bit;
    p.total_claimed = p.total_claimed + amount;
    a.total_paid = a.total_paid + amount;
    event::emit(QuestClaimed { player: who, quest, amount });
    coin::take(&mut a.pool, amount, ctx)
}

/// Set a short display name for the leaderboard (1 to 16 bytes).
public fun set_name(a: &mut Arcade, name: vector<u8>, clock: &Clock, ctx: &TxContext) {
    let n = name.length();
    assert!(n >= 1 && n <= 16, EBadName);
    let day = clock.timestamp_ms() / DAY_MS;
    let p = player_mut(a, ctx.sender(), day);
    p.name = name;
}

/// Anyone can top up the reward pool.
public fun deposit(a: &mut Arcade, c: Coin<SUI>) { a.pool.join(c.into_balance()); }

public fun set_rewards(_: &AdminCap, a: &mut Arcade, rewards: vector<u64>) {
    assert!(rewards.length() == QUEST_COUNT, EBadQuest);
    a.rewards = rewards;
}

public fun withdraw(_: &AdminCap, a: &mut Arcade, amount: u64, ctx: &mut TxContext): Coin<SUI> {
    coin::take(&mut a.pool, amount, ctx)
}

// ---- reads (for devInspect) ----
public fun pool_value(a: &Arcade): u64 { a.pool.value() }
public fun player(a: &Arcade, who: address): Player {
    if (a.players.contains(who)) *a.players.borrow(who)
    else Player { name: b"", best_ski: 0, best_downhill: 0, total_runs: 0, total_wins: 0, total_claimed: 0, today: empty_day(0) }
}
