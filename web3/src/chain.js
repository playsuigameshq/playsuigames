// Play Sui Games on Sui TESTNET: wallet connection, reading the arcade and saving races / claiming quest rewards.
// Built into ../chain.js (npm run build). The site loads it only when the Rewards or Leaderboard tab needs it.
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { Transaction } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { getWallets } from '@mysten/wallet-standard';

// Filled in after the package is published (contracts/psg_arcade).
export const CONFIG = {
  network: 'testnet',
  chain: 'sui:testnet',
  pkg: '__PKG__',
  arcade: '__ARCADE__',
};
export const GAMES = { downhill: 0, ski: 1 };
export const MIN_MS = 60000, MAX_MS = 900000, MAX_RUNS_PER_DAY = 40, DAY_MS = 86400000;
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
  players: bcs.struct('Table', { id: bcs.Address, size: bcs.u64() }),
  top_ski: bcs.vector(Entry),
  top_downhill: bcs.vector(Entry),
  player_count: bcs.u64(),
  total_runs: bcs.u64(),
  total_paid: bcs.u64(),
});
const Day = bcs.struct('Day', { day: bcs.u64(), runs: bcs.u64(), wins_downhill: bcs.u64(), wins_ski: bcs.u64(), new_bests: bcs.u64(), claimed: bcs.u64() });
const Player = bcs.struct('Player', {
  name: bcs.vector(bcs.u8()), best_ski: bcs.u64(), best_downhill: bcs.u64(), total_runs: bcs.u64(), total_wins: bcs.u64(), total_claimed: bcs.u64(), today: Day,
});

const num = (v) => Number(v);
export const ready = () => !CONFIG.pkg.startsWith('__');
export const today = (now = Date.now()) => Math.floor(now / DAY_MS);

// ---------------- reads ----------------
let arcadeCache = null;
export async function readArcade() {
  const r = await client.core.getObject({ objectId: CONFIG.arcade, include: { content: true } });
  const a = Arcade.parse(r.object.content);
  arcadeCache = {
    pool: num(a.pool), rewards: a.rewards.map(num), tableId: a.players.id, players: num(a.player_count), runs: num(a.total_runs), paid: num(a.total_paid),
    top: { ski: a.top_ski.map((e) => ({ player: e.player, ms: num(e.time_ms) })), downhill: a.top_downhill.map((e) => ({ player: e.player, ms: num(e.time_ms) })) },
  };
  return arcadeCache;
}

const emptyPlayer = () => ({ name: '', best: { ski: 0, downhill: 0 }, runs: 0, wins: 0, claimedTotal: 0, today: { day: 0, runs: 0, winsDownhill: 0, winsSki: 0, newBests: 0, claimed: 0 } });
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
    name: new TextDecoder().decode(new Uint8Array(p.name)),
    best: { ski: num(p.best_ski), downhill: num(p.best_downhill) },
    runs: num(p.total_runs), wins: num(p.total_wins), claimedTotal: num(p.total_claimed),
    today: { day: num(p.today.day), runs: num(p.today.runs), winsDownhill: num(p.today.wins_downhill), winsSki: num(p.today.wins_ski), newBests: num(p.today.new_bests), claimed: num(p.today.claimed) },
  };
}

export async function balance(address) {
  const r = await client.core.getBalance({ owner: address });
  return num((r.balance && r.balance.balance) ?? r.totalBalance ?? 0);
}

// ---------------- the contract's rules, replayed locally ----------------
// Starting from the player's on-chain state, apply the runs that are not saved yet, so the page can show
// quest progress before saving and include only claims the chain will accept.
export function project(player, runs, now = Date.now()) {
  const day = today(now);
  const p = JSON.parse(JSON.stringify(player || emptyPlayer()));
  if (p.today.day !== day) p.today = { day, runs: 0, winsDownhill: 0, winsSki: 0, newBests: 0, claimed: 0 };
  const accepted = [];
  for (const r of runs) {
    if (!(r.g in GAMES) || r.ms < MIN_MS || r.ms > MAX_MS) continue;
    if (p.today.runs >= MAX_RUNS_PER_DAY) break;
    accepted.push(r);
    p.today.runs++; p.runs++;
    if (r.won) { p.wins++; if (r.g === 'ski') p.today.winsSki++; else p.today.winsDownhill++; }
    const old = p.best[r.g];
    if (!old || r.ms < old) { p.best[r.g] = r.ms; p.today.newBests++; }
  }
  const t = p.today;
  const quests = QUESTS.map((q) => {
    const n = [t.runs, t.winsDownhill, t.winsSki, t.newBests][q.id];
    return { ...q, n: Math.min(n, q.goal), done: n >= q.goal, claimed: !!(t.claimed & (1 << q.id)) };
  });
  return { player: p, accepted, quests };
}

// ---------------- wallets ----------------
const SIGN = 'sui:signAndExecuteTransaction';
let api = null;
export function wallets() {
  if (!api) api = getWallets();
  return api.get().filter((w) => w.features[SIGN] && w.features['standard:connect'] && (!w.chains.length || w.chains.some((c) => c.startsWith('sui:'))));
}
export function onWallets(cb) { if (!api) api = getWallets(); return api.on('register', cb); }

let current = null; // { wallet, account }
export const connected = () => current && { name: current.wallet.name, icon: current.wallet.icon, address: current.account.address };

export async function connect(name, silent = false) {
  const w = wallets().find((x) => x.name === name);
  if (!w) throw new Error('Wallet not found');
  const res = await w.features['standard:connect'].connect(silent ? { silent: true } : undefined);
  const accounts = (res && res.accounts && res.accounts.length ? res.accounts : w.accounts).filter((a) => !a.chains || !a.chains.length || a.chains.includes(CONFIG.chain) || a.chains.some((c) => c.startsWith('sui:')));
  if (!accounts.length) throw new Error('No Sui account in this wallet');
  current = { wallet: w, account: accounts[0] };
  return connected();
}
export async function disconnect() {
  if (current && current.wallet.features['standard:disconnect']) { try { await current.wallet.features['standard:disconnect'].disconnect(); } catch (e) { /* ignore */ } }
  current = null;
}

// ---------------- writes ----------------
const ABORTS = {
  1: 'Unknown game.', 2: 'That race time looks wrong.', 3: 'Daily limit of 40 races reached.', 4: 'Unknown quest.',
  5: 'Quest not finished yet.', 6: 'Reward already claimed today.', 7: 'The reward pool is empty right now.', 8: 'Name must be 1 to 16 characters.',
};
export function explain(e) {
  const m = String((e && (e.message || e)) || e);
  const code = m.match(/MoveAbort[^\d]*(?:\d+[^\d]+)*?(\d+)\)?\s*(?:in command|$)/) || m.match(/abort code:?\s*(\d+)/i) || m.match(/, (\d+)\) in command/);
  if (code && ABORTS[code[1]]) return ABORTS[code[1]];
  if (/reject|denied|cancel/i.test(m)) return 'You cancelled in your wallet.';
  if (/insufficient|gas|balance/i.test(m)) return 'Not enough testnet SUI for gas. Get some free from the faucet.';
  return m.length > 160 ? m.slice(0, 160) + '…' : m;
}

// Save the given runs and claim the listed quests in one transaction (one wallet approval).
export async function saveAndClaim(runs, claims, name) {
  if (!current) throw new Error('Connect a wallet first');
  const sender = current.account.address;
  const tx = new Transaction();
  tx.setSender(sender);
  const arcade = tx.object(CONFIG.arcade), clock = tx.object.clock();
  if (name) tx.moveCall({ target: `${CONFIG.pkg}::arcade::set_name`, arguments: [arcade, tx.pure.vector('u8', Array.from(new TextEncoder().encode(name))), clock] });
  for (const r of runs) {
    tx.moveCall({ target: `${CONFIG.pkg}::arcade::record_run`, arguments: [arcade, tx.pure.u8(GAMES[r.g]), tx.pure.u64(Math.round(r.ms)), tx.pure.bool(!!r.won), clock] });
  }
  const coins = claims.map((q) => tx.moveCall({ target: `${CONFIG.pkg}::arcade::claim`, arguments: [arcade, tx.pure.u8(q), clock] }));
  if (coins.length) tx.transferObjects(coins, sender);
  const out = await current.wallet.features[SIGN].signAndExecuteTransaction({ transaction: tx, account: current.account, chain: CONFIG.chain });
  const digest = out.digest;
  const res = await client.core.waitForTransaction({ digest, include: { effects: true } });
  const tr = res.Transaction || res.transaction || res;
  const st = tr && tr.effects && tr.effects.status;
  if (st && st.success === false) throw new Error(st.error && (st.error.message || JSON.stringify(st.error)) || 'Transaction failed');
  arcadeCache = null;
  return digest;
}

export const explorer = (digest) => `https://suiscan.xyz/testnet/tx/${digest}`;
export const faucet = (address) => `https://faucet.sui.io/?address=${address}`;
export const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
