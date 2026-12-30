// Play Sui Games on Sui TESTNET: read the arcade, and send races + quest rewards to a pasted address.
// Built into ../chain.js (npm run build). The site loads it only when it needs it.
//
// The relayer key below is public on purpose (testnet only). The psg_arcade contract lets it do one thing:
// save races and pay quest rewards, capped per address and per day. The admin can replace it at any time.
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { bcs } from '@mysten/sui/bcs';
import { isValidSuiAddress, normalizeSuiAddress } from '@mysten/sui/utils';

export const CONFIG = {
  network: 'testnet',
  pkg: '0xa4dfa6d2278d5ddf9c7b88ae188676c87a2868dc6950ec20cd17e78dcf1b5bf2',
  arcade: '0x0810d6ecf2dca9e48cbd289c41eebc6d2c3e9a37a0f3fd306eccc1bd7deaaf01',
  relayerKey: 'suiprivkey1qrl3h06esxl3whcp9zup43ulg83zynd3the2t0yf5c9vcztyucsmu7uq8f9',
};
export const GAMES = { downhill: 0, ski: 1 };
export const MIN_MS = 60000, MAX_MS = 900000, MAX_RUNS_PER_DAY = 40, MAX_PER_CALL = 20, DAY_MS = 86400000;
export const QUESTS = [
  { id: 0, name: 'Finish 3 races', goal: 3 },
  { id: 1, name: 'Win a Lofi Downhill race', goal: 1 },
  { id: 2, name: 'Win a Lofi Ski race', goal: 1 },
  { id: 3, name: 'Beat your personal best', goal: 1 },
];

const client = new SuiGrpcClient({ network: 'testnet', baseUrl: 'https://fullnode.testnet.sui.io:443' });

const Entry = bcs.struct('Entry', { player: bcs.Address, time_ms: bcs.u64() });
const Arcade = bcs.struct('Arcade', {
  id: bcs.Address,
  pool: bcs.u64(),
  rewards: bcs.vector(bcs.u64()),
  relayer: bcs.Address,
  daily_cap: bcs.u64(),
  day: bcs.u64(),
  paid_today: bcs.u64(),
  refuels_today: bcs.u64(),
  players: bcs.struct('Table', { id: bcs.Address, size: bcs.u64() }),
  top_ski: bcs.vector(Entry),
  top_downhill: bcs.vector(Entry),
  player_count: bcs.u64(),
  total_runs: bcs.u64(),
  total_paid: bcs.u64(),
});
const Day = bcs.struct('Day', { day: bcs.u64(), runs: bcs.u64(), wins_downhill: bcs.u64(), wins_ski: bcs.u64(), new_bests: bcs.u64(), claimed: bcs.u64() });
const Player = bcs.struct('Player', {
  best_ski: bcs.u64(), best_downhill: bcs.u64(), total_runs: bcs.u64(), total_wins: bcs.u64(), total_claimed: bcs.u64(), today: Day,
});

const num = (v) => Number(v);
export const ready = () => !CONFIG.pkg.startsWith('__');
export const today = (now = Date.now()) => Math.floor(now / DAY_MS);

// ---------------- addresses ----------------
// Accepts a 0x address (with or without 0x) or a SuiNS name such as lofi.sui. Returns the normalized address.
export async function resolveAddress(input) {
  const s = String(input || '').trim();
  if (/\.sui$/i.test(s) || s.startsWith('@')) {
    const r = await client.core.resolveNameServiceAddress({ name: s.toLowerCase() }).catch(() => null);
    const a = r && (r.address || (r.data && r.data.address));
    if (!a) throw new Error('That SuiNS name was not found.');
    return normalizeSuiAddress(a);
  }
  const hex = s.startsWith('0x') ? s : '0x' + s;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex) || !isValidSuiAddress(hex)) throw new Error('That is not a Sui address. It starts with 0x and has 64 letters and numbers after it.');
  return normalizeSuiAddress(hex);
}

// ---------------- reads ----------------
let arcadeCache = null;
export async function readArcade() {
  const r = await client.core.getObject({ objectId: CONFIG.arcade, include: { content: true } });
  const a = Arcade.parse(r.object.content);
  const day = today();
  arcadeCache = {
    pool: num(a.pool), rewards: a.rewards.map(num), relayer: a.relayer, tableId: a.players.id,
    cap: num(a.daily_cap), paidToday: num(a.day) === day ? num(a.paid_today) : 0, refuelsToday: num(a.day) === day ? num(a.refuels_today) : 0,
    players: num(a.player_count), runs: num(a.total_runs), paid: num(a.total_paid),
    top: { ski: a.top_ski.map((e) => ({ player: e.player, ms: num(e.time_ms) })), downhill: a.top_downhill.map((e) => ({ player: e.player, ms: num(e.time_ms) })) },
  };
  return arcadeCache;
}

const emptyPlayer = () => ({ best: { ski: 0, downhill: 0 }, runs: 0, wins: 0, claimedTotal: 0, today: { day: 0, runs: 0, winsDownhill: 0, winsSki: 0, newBests: 0, claimed: 0 } });
export async function readPlayer(address) {
  const a = arcadeCache || await readArcade();
  let r;
  try {
    r = await client.core.getDynamicField({ parentId: a.tableId, name: { type: 'address', bcs: bcs.Address.serialize(address).toBytes() } });
  } catch (e) {
    if (/not.?found|does not exist|NotFound/i.test(String(e && (e.message || e)))) return emptyPlayer();
    throw e;
  }
  const f = r.dynamicField || r;
  const p = Player.parse(f.value.bcs);
  return {
    best: { ski: num(p.best_ski), downhill: num(p.best_downhill) },
    runs: num(p.total_runs), wins: num(p.total_wins), claimedTotal: num(p.total_claimed),
    today: { day: num(p.today.day), runs: num(p.today.runs), winsDownhill: num(p.today.wins_downhill), winsSki: num(p.today.wins_ski), newBests: num(p.today.new_bests), claimed: num(p.today.claimed) },
  };
}

export async function balance(address) {
  const r = await client.core.getBalance({ owner: address });
  return num((r.balance && r.balance.balance) ?? 0);
}

// ---------------- the contract's rules, replayed locally ----------------
// Starting from the address's on-chain state, apply the races not sent yet, so the page can show quest
// progress and the SUI the next send will pay. Mirrors `submit` in contracts/psg_arcade.
export function project(player, runs, arcade, now = Date.now()) {
  const day = today(now);
  const p = JSON.parse(JSON.stringify(player || emptyPlayer()));
  if (p.today.day !== day) p.today = { day, runs: 0, winsDownhill: 0, winsSki: 0, newBests: 0, claimed: 0 };
  let saved = 0;
  for (const r of runs.slice(0, MAX_PER_CALL)) {
    if (!(r.g in GAMES) || r.ms < MIN_MS || r.ms > MAX_MS || p.today.runs >= MAX_RUNS_PER_DAY) continue;
    saved++;
    p.today.runs++; p.runs++;
    if (r.won) { p.wins++; if (r.g === 'ski') p.today.winsSki++; else p.today.winsDownhill++; }
    const old = p.best[r.g];
    if (!old || r.ms < old) { p.best[r.g] = r.ms; p.today.newBests++; }
  }
  const t = p.today;
  let pool = arcade ? arcade.pool : 0, paidToday = arcade ? arcade.paidToday : 0, pay = 0;
  const quests = QUESTS.map((q) => {
    const n = [t.runs, t.winsDownhill, t.winsSki, t.newBests][q.id];
    const done = n >= q.goal, claimed = !!(t.claimed & (1 << q.id));
    const amount = arcade ? arcade.rewards[q.id] : 0;
    let paysNow = false;
    if (arcade && done && !claimed && pool >= pay + amount && paidToday + amount <= arcade.cap) { pay += amount; paidToday += amount; paysNow = true; }
    return { ...q, n: Math.min(n, q.goal), done, claimed, paysNow };
  });
  return { player: p, saved, pay, quests };
}

// ---------------- send ----------------
let relayer = null;
const signer = () => relayer || (relayer = Ed25519Keypair.fromSecretKey(CONFIG.relayerKey));

export function explain(e) {
  const m = String((e && (e.message || e)) || e);
  if (/MoveAbort[\s\S]*\b1\)?\s*in command|ENotRelayer/.test(m)) return 'Sending is paused right now. Try again later.';
  if (/insufficient|InsufficientGas|balance/i.test(m)) return 'The arcade is out of gas for now. Try again later.';
  if (/fetch|network|Failed to/i.test(m)) return 'Could not reach Sui testnet. Check your connection and try again.';
  return m.length > 160 ? m.slice(0, 160) + '…' : m;
}

// Save `runs` for `address` and pay its finished quests, in one transaction signed by the relayer.
export async function send(address, runs) {
  const kp = signer(), me = kp.toSuiAddress();
  const list = runs.slice(0, MAX_PER_CALL);
  const [a, gas] = await Promise.all([readArcade(), balance(me).catch(() => 0)]);
  const tx = new Transaction();
  tx.setSender(me);
  const arcade = tx.object(CONFIG.arcade), clock = tx.object.clock();
  // keep the relayer's gas topped up from the pool, within the contract's daily limit
  if (gas < 150_000_000 && a.refuelsToday < 3 && a.pool >= 100_000_000) tx.moveCall({ target: `${CONFIG.pkg}::arcade::refuel`, arguments: [arcade, clock] });
  tx.moveCall({
    target: `${CONFIG.pkg}::arcade::submit`,
    arguments: [arcade, tx.pure.address(address), tx.pure.vector('u8', list.map((r) => GAMES[r.g])), tx.pure.vector('u64', list.map((r) => Math.round(r.ms))), tx.pure.vector('bool', list.map((r) => !!r.won)), clock],
  });
  const res = await client.signAndExecuteTransaction({ signer: kp, transaction: tx, include: { effects: true } });
  const tr = res.Transaction || res.FailedTransaction || res;
  const st = tr && tr.effects && tr.effects.status;
  if (res.$kind === 'FailedTransaction' || (st && st.success === false)) throw new Error((st && st.error && (st.error.message || JSON.stringify(st.error))) || 'Transaction failed');
  await client.core.waitForTransaction({ digest: tr.digest }).catch(() => {});
  arcadeCache = null;
  return tr.digest;
}

export const explorer = (digest) => `https://suiscan.xyz/testnet/tx/${digest}`;
export const account = (address) => `https://suiscan.xyz/testnet/account/${address}`;
export const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
