/* Play Sui Games dashboard. Change the sample content in this first block. */
(function () {
  "use strict";

  const LAUNCH = Date.UTC(2026, 11, 27, 0, 0, 0); // 27 December 2026, 00:00 UTC

  const GAMES = [
    { id: "ski", live: true, thumb: "/lofi-downhill/thumb.jpg", best: "lofiDownhillBest", name: "Lofi Downhill", tint: "lav", line: "#8371e6", text: "Race Lofi down a snowy mountain trail against five riders.", date: "27 Dec 2026", crew: ["miko", "tala", "juno"],
      score: [2140, 1480, 1620, 1390, 1910, 2320, 2610], runs: [21, 12, 14, 11, 17, 24, 28] },
    { id: "snow", live: true, thumb: "/lofi-ski/thumb.jpg", best: "lofiSkiBest", name: "Lofi Ski", tint: "sky", line: "#3f9de6", text: "Ski Lofi down Yeti Peak against five rival skiers.", date: "30 Dec 2026", crew: ["pema", "oskar", "noor"],
      score: [1240, 1110, 870, 1290, 1180, 1420, 1760], runs: [14, 11, 8, 13, 12, 16, 20] },
    { id: "stack", name: "Glacier Stack", tint: "mint", line: "#2fb286", text: "Drop each ice block and build the tallest glacier.", date: "27 Dec 2026", crew: ["juno", "noor", "miko"],
      score: [690, 520, 740, 610, 480, 830, 1020], runs: [8, 5, 9, 7, 5, 10, 13] }
  ];
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  // Daily quests, the same rules as the psg_arcade contract on Sui testnet (contracts/psg_arcade).
  // Shown until the quests are read from the contract (they live on chain and the admin can change them).
  const QUESTS = [
    { id: 0, name: "Finish a Lofi Downhill race", game: 0, kind: 0, goal: 1, reward: 500000000 },
    { id: 1, name: "Finish a Lofi Ski race", game: 1, kind: 0, goal: 1, reward: 500000000 }
  ];
  const QUEST_ICON = [["ski", "ski", "ski"], ["star", "star", "star"], ["road", "road", "road"]];

  /* Drawn yeti avatars: fur, background, accessory */
  const LOOKS = {
    you: ["#bfdcf8", "#8371e6", "phones"], miko: ["#fff4e2", "#f7a86c", "beanie"], tala: ["#d9cffb", "#2d2a4a", "goggles"],
    juno: ["#c4f0db", "#1f7d62", "phones"], pema: ["#ffd3e0", "#c94f7c", "beanie"], oskar: ["#dfe3ea", "#4b6b94", "goggles"], noor: ["#ffe6a8", "#7a5bd0", "scarf"]
  };
  const EXTRAS = {
    phones: '<path d="M15 30a17 17 0 0 1 34 0" fill="none" stroke="#0c0c0f" stroke-width="4"/><rect x="10" y="27" width="8" height="14" rx="4" fill="#0c0c0f"/><rect x="46" y="27" width="8" height="14" rx="4" fill="#0c0c0f"/>',
    beanie: '<path d="M16 25c0-10 7-15 16-15s16 5 16 15z" fill="#0c0c0f"/><rect x="14" y="22" width="36" height="7" rx="3.500" fill="#fff"/><circle cx="32" cy="9" r="4.500" fill="#fff"/>',
    goggles: '<path d="M14 21h36" stroke="#0c0c0f" stroke-width="4"/><rect x="18" y="14" width="28" height="12" rx="6" fill="#0c0c0f"/><rect x="21" y="17" width="22" height="6" rx="3" fill="#7cc4f8"/>',
    scarf: '<path d="M16 50c9 6 23 6 32 0v7c-9 5-23 5-32 0z" fill="#f0578a"/>'
  };
  function avatar(id) {
    const [fur, bg, extra] = LOOKS[id];
    return `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" fill="${bg}"/><path d="M8 66c0-14 10-20 24-20s24 6 24 20z" fill="${fur}"/><path d="M32 12c11 0 19 8 19 20 0 13-8 21-19 21s-19-8-19-21c0-12 8-20 19-20z" fill="${fur}"/><path d="M26 14l3-6 3 5 4-5 2 6z" fill="${fur}"/><ellipse cx="32" cy="37" rx="13" ry="11.500" fill="#fff"/><circle cx="27" cy="35" r="2.300" fill="#0c0c0f"/><circle cx="37" cy="35" r="2.300" fill="#0c0c0f"/><path d="M28 41c2 2.600 6 2.600 8 0" fill="none" stroke="#0c0c0f" stroke-width="2" stroke-linecap="round"/>${EXTRAS[extra]}</svg>`;
  }

  /* Helpers */
  const $ = (id) => document.getElementById(id);
  const all = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const sui = (n) => n.toFixed(2);
  const icon = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const pad = (n) => String(n).padStart(2, "0");
  const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  /* Races from the games (this browser), and what is saved on Sui testnet */
  const KEY = "playsuigames-dashboard";
  let save = { read: false, syncedAt: 0 };
  try { const old = JSON.parse(localStorage.getItem(KEY)); if (old) save = Object.assign(save, { read: !!old.read, syncedAt: +old.syncedAt || 0 }); } catch (e) { /* storage is blocked or empty */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* keep going without saving */ } };
  const DAY = 86400000, utcDay = (t) => Math.floor(t / DAY);
  let runsCache = null;
  const allRuns = () => {
    if (runsCache) return runsCache;
    try { const r = JSON.parse(localStorage.getItem("psgRuns") || "[]"); runsCache = Array.isArray(r) ? r.filter((x) => x && (x.g === "downhill" || x.g === "ski") && x.ms > 0) : []; }
    catch (e) { runsCache = []; }
    return runsCache;
  };
  addEventListener("storage", (e) => { if (e.key === "psgRuns") { runsCache = null; progress(); } });
  addEventListener("focus", () => { runsCache = null; progress(); });
  const unsaved = () => allRuns().filter((r) => r.at > save.syncedAt);
  let dayShown = utcDay(Date.now());
  function rollDay() { const d = utcDay(Date.now()); if (d === dayShown) return false; dayShown = d; return true; }

  // Quest progress for today. With an address: the chain's numbers plus the races not sent yet (same rules as the contract).
  // Without one: every race finished in this browser today.
  let savedAddr = ""; try { savedAddr = localStorage.getItem("psgAddress") || ""; } catch (e) { /* ignore */ }
  const chainState = { lib: null, arcade: null, player: null, who: savedAddr || null, balance: null, busy: false };
  function questStates() {
    const L = chainState.lib, now = Date.now(), d = utcDay(now);
    const todays = allRuns().filter((r) => utcDay(r.at) === d);
    let list;
    if (L) list = L.project(chainState.player, chainState.player ? unsaved() : todays, chainState.arcade, now).quests;
    else list = QUESTS.map((q) => { const n = todays.filter((r) => r.g === (q.game ? "ski" : "downhill") && r.ms >= 60000).length; return Object.assign({}, q, { n: Math.min(n, q.goal), done: n >= q.goal, claimed: false }); });
    return list.map((q) => Object.assign({}, q, { icon: QUEST_ICON[q.kind][q.game] || "star", unit: q.kind === 1 ? "wins" : q.kind === 2 ? "records" : "races", sui: q.reward / 1e9, pct: Math.floor((q.n / q.goal) * 100) }));
  }


  /* Feature cards */
  let game = "ski", metric = "score", hidden = new Set(), day = new Date().getDay();
  // personal best from the games themselves (same origin, saved in localStorage when a race is finished)
  const bestOf = (g) => { try { const v = parseFloat(localStorage.getItem(g.best) || ""); return v > 0 ? v : 0; } catch (e) { return 0; } };
  const clock = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? "0" : ""}${s.toFixed(2)}`; };
  const meta = (g) => `<span class="meta"><span class="chip">${g.live ? '<i class="live-dot"></i>Live now' : "Coming soon"}</span><span class="stack">${g.crew.map((c) => `<span class="av">${avatar(c)}</span>`).join("")}</span></span>`;
  $("features").innerHTML = GAMES.map((g) => `<button type="button" class="feature ${g.tint}" data-game="${g.id}" aria-pressed="${g.id === game}"><h3>${g.name}</h3><p>${g.text}</p>${g.best && bestOf(g) ? `<span class="best">Your best ${clock(bestOf(g))}</span>` : ""}<span class="go">${icon("arrow")}</span>${meta(g)}</button>`).join("");
  all("#features .feature").forEach((el) => { const g = GAMES.find((x) => x.id === el.dataset.game); if (g.thumb) { el.classList.add("has-thumb"); el.style.setProperty("--thumb", `url("${g.thumb}")`); } });
  GAMES.forEach((g) => { const el = document.querySelector(`[data-best="${g.id}"]`); if (el && bestOf(g)) el.textContent = ` · Your best ${clock(bestOf(g))}`; });
  $("coming").innerHTML = GAMES.filter((g) => !g.live).map((g) => `<div class="feature ${g.tint}"><h3>${g.name}</h3><p>${g.text}</p>${meta(g)}</div>`).join("");

  function pickGame(id) {
    game = id; hidden.delete(id);
    all("#features .feature").forEach((b) => b.setAttribute("aria-pressed", b.dataset.game === id));
    legend(); chart();
  }
  $("features").addEventListener("click", (e) => { const b = e.target.closest("[data-game]"); if (b) pickGame(b.dataset.game); });
  $("game-filter").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase(); let n = 0;
    all("#features .feature").forEach((b) => { const hit = b.textContent.toLowerCase().includes(q); b.hidden = !hit; n += hit; });
    $("features-empty").hidden = n > 0; $("features").hidden = n === 0;
  });

  /* Chart */
  const box = $("chart"), bubble = $("bubble");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true"); box.prepend(svg);
  let geo = null;

  // Smooth curve that never overshoots the data (monotone cubic)
  function curve(p) {
    const n = p.length, m = [], t = [];
    for (let i = 0; i < n - 1; i++) m[i] = (p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]);
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (2 * m[i - 1] * m[i]) / (m[i - 1] + m[i]);
    let d = `M${p[0][0]},${p[0][1]}`;
    for (let i = 0; i < n - 1; i++) {
      const h = (p[i + 1][0] - p[i][0]) / 3;
      d += `C${p[i][0] + h},${p[i][1] + t[i] * h} ${p[i + 1][0] - h},${p[i + 1][1] - t[i + 1] * h} ${p[i + 1][0]},${p[i + 1][1]}`;
    }
    return d;
  }

  function chart() {
    const W = box.clientWidth, H = box.clientHeight;
    if (!W) return;
    const top = metric === "score" ? 3000 : 30, L = 46, R = 22, T = 34, B = 34;
    const x = (i) => L + ((W - L - R) * i) / 6, y = (v) => T + (H - T - B) * (1 - v / top);
    const shown = GAMES.filter((g) => !hidden.has(g.id)).sort((a, b) => (a.id === game) - (b.id === game));
    let s = "<defs>" + GAMES.map((g) => `<linearGradient id="g-${g.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${g.line}" stop-opacity=".34"/><stop offset="1" stop-color="${g.line}" stop-opacity="0"/></linearGradient>`).join("") + "</defs>";
    for (let k = 0; k <= 3; k++) {
      const v = (top / 3) * k;
      s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#eceaf5" stroke-width="1.500"/><text x="0" y="${y(v) + 4}">${fmt(v)}</text>`;
    }
    DAYS.forEach((d, i) => { s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle" data-day="${i}">${d}</text>`; });
    s += `<line id="guide" y1="${T - 10}" y2="${H - B}" stroke="#0c0c0f" stroke-width="1.500" stroke-dasharray="3 5"/>`;
    shown.forEach((g) => {
      const pts = g[metric].map((v, i) => [x(i), y(v)]), d = curve(pts), on = g.id === game;
      s += `<path d="${d}L${x(6)},${y(0)}L${x(0)},${y(0)}Z" fill="url(#g-${g.id})" opacity="${on ? 1 : 0.5}"/><path class="ln" d="${d}" stroke="${g.line}" stroke-width="${on ? 4 : 2.5}"/>`;
    });
    shown.forEach((g) => { s += `<circle data-dot="${g.id}" r="${g.id === game ? 7 : 5}" fill="${g.id === game ? "#0c0c0f" : g.line}" stroke="#fff" stroke-width="3"/>`; });
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    geo = { x, y, W, L, R, shown };
    setText($("chart-sub"), metric === "score" ? "Average score by weekday" : "Average plays by weekday");
    box.setAttribute("aria-label", `${$("chart-sub").textContent}. ` + shown.map((g) => `${g.name}: ` + g[metric].map((v, i) => `${DAYS[i]} ${fmt(v)}`).join(", ")).join(". ") + ". Use the left and right arrow keys to change day.");
    point(day);
  }

  function point(i) {
    day = i;
    legendValues();
    if (!geo) return;
    const px = geo.x(i), guide = svg.querySelector("#guide");
    guide.setAttribute("x1", px); guide.setAttribute("x2", px);
    all("[data-day]", svg).forEach((t) => t.classList.toggle("now", +t.dataset.day === i));
    geo.shown.forEach((g) => { const c = svg.querySelector(`[data-dot="${g.id}"]`); c.setAttribute("cx", px); c.setAttribute("cy", geo.y(g[metric][i])); });
    const g = geo.shown.find((q) => q.id === game) || geo.shown[geo.shown.length - 1];
    bubble.hidden = !g;
    guide.style.display = g ? "" : "none";
    if (!g) return;
    bubble.innerHTML = `<b>${fmt(g[metric][i])}</b><span>${LONG[i]}</span>`;
    const w = bubble.offsetWidth, h = bubble.offsetHeight;
    bubble.style.transform = `translate(${px - w / 2}px, ${geo.y(g[metric][i]) - h - 17}px)`;
  }
  function legend() {
    $("legend").innerHTML = GAMES.map((g) => `<button type="button" style="--c:${g.line}" data-line="${g.id}" aria-pressed="${!hidden.has(g.id)}"><i></i>${g.name}<b></b></button>`).join("");
    legendValues();
  }
  function legendValues() { all("#legend button").forEach((b) => setText(b.lastElementChild, fmt(GAMES.find((g) => g.id === b.dataset.line)[metric][day]))); }

  $("legend").addEventListener("click", (e) => {
    const b = e.target.closest("[data-line]"); if (!b) return;
    const id = b.dataset.line;
    hidden.has(id) ? hidden.delete(id) : hidden.add(id);
    b.setAttribute("aria-pressed", !hidden.has(id)); chart();
  });
  const follow = (e) => {
    if (!geo) return;
    const r = box.getBoundingClientRect(), i = Math.round(((e.clientX - r.left - geo.L) / (geo.W - geo.L - geo.R)) * 6);
    const d = Math.max(0, Math.min(6, i)); if (d !== day) point(d);
  };
  box.addEventListener("pointermove", follow);
  box.addEventListener("pointerdown", follow);
  box.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") point(new Date().getDay()); });
  box.addEventListener("keydown", (e) => {
    const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!s) return;
    e.preventDefault(); point((day + s + 7) % 7);
  });
  all("[data-metric]").forEach((b) => b.addEventListener("click", () => {
    metric = b.dataset.metric;
    all("[data-metric]").forEach((o) => o.setAttribute("aria-pressed", o === b));
    chart();
  }));
  new ResizeObserver(chart).observe(box);

  /* Sui testnet: loaded on demand from /web3/chain.js */
  const LOOK_IDS = Object.keys(LOOKS);
  const lookFor = (addr) => LOOK_IDS[parseInt(addr.slice(-6), 16) % LOOK_IDS.length];
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const suiAmt = (mist) => { const v = mist / 1e9; return v >= 100 ? fmt(v) : v.toFixed(v >= 1 ? 2 : 3).replace(/0+$/, "").replace(/\.$/, ""); };
  let libPromise = null;
  function loadChain() {
    if (!libPromise) libPromise = new Promise((ok, fail) => {
      const el = document.createElement("script"); el.src = "/web3/chain.js?v=20261230x"; el.async = true;
      el.onload = () => (window.PSGChainLib ? ok(window.PSGChainLib) : fail(new Error("chain library missing")));
      el.onerror = () => { libPromise = null; fail(new Error("Could not load the Sui library")); };
      document.head.appendChild(el);
    }).then((L) => { chainState.lib = L; return L; });
    return libPromise;
  }
  async function refreshChain() {
    const L = await loadChain();
    if (!L.ready()) { chainState.arcade = null; render(); return; }
    try {
      chainState.arcade = await L.readArcade();
      const w = chainState.who;
      if (w) [chainState.player, chainState.balance] = await Promise.all([L.readPlayer(w), L.balance(w).catch(() => null)]);
      chainState.error = null;
    } catch (e) { chainState.error = "Could not reach Sui testnet. Try again in a moment."; }
    render();
  }

  let boardBy = "downhill";
  $("board-seg").innerHTML = [["downhill", "Lofi Downhill"], ["ski", "Lofi Ski"]].map(([id, n]) => `<button type="button" data-by="${id}" aria-pressed="${id === boardBy}">${n}</button>`).join("");
  $("board-seg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-by]"); if (!b) return;
    boardBy = b.dataset.by; all("[data-by]").forEach((o) => o.setAttribute("aria-pressed", o === b)); board();
  });
  const meAddr = () => chainState.who;
  const who = (e) => `<span class="av">${avatar(lookFor(e.player))}</span><span class="mono">${chainState.lib.short(e.player)}</span>${e.player === meAddr() ? '<span class="you-tag">You</span>' : ""}`;
  function board() {
    const a = chainState.arcade, list = a ? a.top[boardBy] : [];
    $("podium").innerHTML = list.slice(0, 3).map((e, i) => `<div class="pod ${["lav", "sky", "mint"][i]}"><span class="av">${avatar(lookFor(e.player))}</span><div><p>${["1st", "2nd", "3rd"][i]}, <span class="mono">${chainState.lib.short(e.player)}</span>${e.player === meAddr() ? " (you)" : ""}</p><span class="big num">${clock(e.ms / 1000)}</span></div></div>`).join("");
    $("podium").hidden = !list.length;
    $("board").innerHTML = list.map((e, i) => `<tr class="${e.player === meAddr() ? "me" : ""}"><td class="rank">${i + 1}</td><td><span class="who">${who(e)}</span></td><td class="r"><span class="big num">${clock(e.ms / 1000)}</span></td></tr>`).join("");
    const empty = !list.length;
    $("board-empty").hidden = !empty;
    $("board-empty").textContent = chainState.error || (!chainState.lib ? "Loading the testnet leaderboard…" : !chainState.lib.ready() ? "The testnet leaderboard opens soon." : "No races saved yet. Finish a race, then save it from the Rewards tab to take the first spot.");
    setText($("board-sub"), a ? `${fmt(a.players)} ${a.players === 1 ? "player" : "players"}, ${fmt(a.runs)} races saved` : "");
    // dashboard card: fastest Lofi Downhill riders
    const top = a ? a.top.downhill.slice(0, 4) : [];
    $("friends").innerHTML = top.length ? top.map((e, i) => `<li class="row hov ${e.player === meAddr() ? "me" : ""}"><span class="av">${avatar(lookFor(e.player))}</span><span class="txt"><b class="mono">${chainState.lib.short(e.player)}${e.player === meAddr() ? " (you)" : ""}</b><span>No. ${i + 1}, Lofi Downhill</span></span><span class="big num">${clock(e.ms / 1000)}</span></li>`).join("")
      : `<li class="empty">${a ? "No saved races yet. Be the first on the board." : chainState.lib && !chainState.lib.ready() ? "The testnet board opens soon." : "Loading the testnet board…"}</li>`;
  }

  let cardKey = "";
  function walletCard() {
    const L = chainState.lib, body = $("wallet-body"), w = chainState.who;
    const key = [w, !!L, chainState.balance].join("|");
    if (key === cardKey) return; // keep the input (and its focus) while the player types
    cardKey = key;
    if (!w) {
      $("h-wallet").textContent = "Where should we send your SUI?";
      body.innerHTML = `<p>Paste your Sui address. Your races are saved under it and the testnet SUI for every finished quest is sent to it. No wallet connection and no gas needed.</p>
        <form class="addr-form" id="addr-form"><label class="sr" for="addr-in">Sui address</label>
        <input id="addr-in" autocomplete="off" spellcheck="false" placeholder="0x… or name.sui" value="${esc(($("addr-in") || {}).value || "")}">
        <button class="btn light" type="submit">Use this address</button></form>
        <p class="hint err-line" id="addr-err" role="alert"></p><p class="hint">Find it in your wallet (Slush, Suiet, Phantom…) under Receive. Testnet and mainnet use the same address.</p>`;
      return;
    }
    $("h-wallet").textContent = "Your rewards go to";
    const bal = chainState.balance;
    body.innerHTML = `<p><span class="addr">${L ? L.short(w) : w.slice(0, 10) + "…"}</span> <button type="button" class="linkish" id="addr-change">Change</button></p>
      <p class="bal">${bal == null ? "–" : suiAmt(bal)}<small>testnet SUI in this address</small></p>
      <div class="acts"><a class="btn ghost" href="https://suiscan.xyz/testnet/account/${w}" target="_blank" rel="noopener">See it on Suiscan</a></div>`;
  }

  function progress() {
    const states = questStates();
    $("quests").innerHTML = states.map((q) => `<li><a class="row" href="${q.done ? "#rewards" : "#games"}"><span class="sq">${icon(q.done ? "check" : q.icon)}</span><span class="txt"><b>${q.name}</b><span>${q.claimed ? "Reward paid" : q.done ? "Done. Get your SUI on Rewards" : `${fmt(q.n)} of ${fmt(q.goal)} ${q.unit} today`}</span></span><span class="big num">${q.pct}<small>%</small></span></a></li>`).join("");
    $("quest-rewards").innerHTML = states.map((q) => `<li class="row hov"><span class="sq">${icon(q.done ? "check" : q.icon)}</span><span class="txt"><b>${q.name}</b><i class="bar"><i style="width:${q.pct}%"></i></i></span><span class="amt num ${q.claimed ? "got" : q.done ? "ready" : ""}">${sui(q.sui)} SUI<span>${q.claimed ? "Paid" : q.done ? "Ready to send" : `${q.n} of ${q.goal}`}</span></span></li>`).join("");

    const L = chainState.lib, c = chainState.who, pend = unsaved();
    const plan = savePlan();
    let txt;
    if (!L || !L.ready()) txt = pend.length ? `${pend.length} ${pend.length === 1 ? "race" : "races"} waiting. Sending opens when the testnet contract is live.` : "Finish a race in Lofi Downhill or Lofi Ski to start.";
    else if (!c) txt = pend.length ? `${pend.length} ${pend.length === 1 ? "race" : "races"} not sent yet. Paste your address above to send them.` : "Finish a race, then paste your address to get paid.";
    else if (!plan.runs.length) txt = allRuns().length ? "All your races are sent. Finish another race to keep going." : "Finish a race first, then come back here to get paid.";
    else txt = `${plan.runs.length} ${plan.runs.length === 1 ? "race" : "races"} to send${plan.pay ? `, ${suiAmt(plan.pay)} SUI to you` : ""}.`;
    setText($("save-text"), txt);
    const btn = $("save-btn");
    btn.disabled = !(L && L.ready() && c && plan.runs.length) || chainState.busy;
    btn.textContent = chainState.busy ? "Sending…" : plan.pay ? `Send me ${suiAmt(plan.pay)} SUI` : "Save my races";

    const a = chainState.arcade;
    poolCount(a ? a.pool / 1e9 : null); setText($("pool-players"), a ? fmt(a.players) : "–");
    setText($("pool-runs"), a ? fmt(a.runs) : "–"); setText($("pool-paid"), a ? `${suiAmt(a.paid)} SUI` : "–");
    if (a) { const per = a.quests.reduce((t, q) => t + q.reward, 0); setText($("pool-sub"), `Finish a race, paste your address, get paid. Up to ${suiAmt(per)} SUI per player every day.`); }
    if (L && L.ready()) $("pool-link").href = `https://suiscan.xyz/testnet/object/${L.CONFIG.arcade}`; else $("pool-link").hidden = true;

    const pb = (k) => { const v = Math.min(...allRuns().filter((r) => r.g === k).map((r) => r.ms)); return Number.isFinite(v) ? clock(v / 1000) : "–"; };
    setText($("me-wallet"), c ? (L ? L.short(c) : c.slice(0, 8) + "…") : "Not set"); setText($("me-dh"), pb("downhill")); setText($("me-ski"), pb("ski")); setText($("me-unsaved"), String(pend.length));
    walletCard(); board();
  }
  const render = () => progress();
  // the pool number counts up the first time it appears
  let poolShown = null;
  function poolCount(v) {
    const el = $("pool-left");
    if (v == null) { setText(el, "–"); return; }
    const show = (x) => setText(el, x >= 100 ? fmt(x) : x.toFixed(2));
    if (poolShown === v) return;
    const from = poolShown == null ? 0 : poolShown; poolShown = v;
    if (calm.matches) { show(v); return; }
    const t0 = performance.now(), dur = 900;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); show(from + (v - from) * e); if (k < 1 && poolShown === v) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // What the next send will do: the races to save (20 per send) and the SUI the contract will pay.
  function savePlan() {
    const L = chainState.lib;
    if (!L || !chainState.player || !chainState.arcade) return { runs: [], pay: 0, last: 0 };
    const pend = unsaved().slice(0, L.MAX_PER_CALL), pr = L.project(chainState.player, pend, chainState.arcade);
    return { runs: pend, pay: pr.pay, last: pend.length ? pend[pend.length - 1].at : 0 };
  }

  const status = (t, kind) => { const el = $("save-status"); el.className = "status " + (kind || ""); el.innerHTML = t; };
  document.addEventListener("submit", async (e) => {
    if (e.target.id !== "addr-form") return;
    e.preventDefault();
    const raw = $("addr-in").value;
    try {
      const L = await loadChain();
      const addr = await L.resolveAddress(raw);
      chainState.who = addr; chainState.player = null; chainState.balance = null;
      try { localStorage.setItem("psgAddress", addr); } catch (err) { /* ignore */ }
      status("", ""); render(); await refreshChain();
    } catch (err) { const el = $("addr-err"); if (el) el.textContent = err.message || String(err); }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#addr-change")) return;
    chainState.who = null; chainState.player = null; chainState.balance = null;
    try { localStorage.removeItem("psgAddress"); } catch (err) { /* ignore */ }
    render(); const i = $("addr-in"); if (i) i.focus();
  });
  $("save-btn").addEventListener("click", async () => {
    const L = chainState.lib, plan = savePlan();
    if (!plan.runs.length || chainState.busy) return;
    chainState.busy = true; render(); status("Sending to Sui testnet…");
    try {
      const digest = await L.send(chainState.who, plan.runs);
      save.syncedAt = Math.max(save.syncedAt, plan.last); store();
      await refreshChain();
      const got = chainState.player ? chainState.player.claimedTotal : 0;
      status(`Done.${plan.pay ? ` ${suiAmt(plan.pay)} testnet SUI is on its way to your address.` : " Your races are saved."} <a href="${L.explorer(digest)}" target="_blank" rel="noopener">See the transaction</a>`, "ok");
      toast(plan.pay ? `Sent ${suiAmt(plan.pay)} testnet SUI` : "Races saved on chain");
    } catch (err) { status(esc(L.explain(err)), "err"); }
    chainState.busy = false; render();
  });

  /* Countdown and quest reset */
  all("[data-countdown]").forEach((el) => {
    el.innerHTML = `<p>Arcade launch<span>27 December 2026</span></p><div class="units" role="timer" aria-label="Time until launch">${["days", "hrs", "min", "sec"].map((u) => `<div><b data-u="${u}">00</b><span>${u}</span></div>`).join("")}</div>`;
  });
  let live = false;
  function tick() {
    const now = Date.now(), left = Math.max(0, Math.ceil((LAUNCH - now) / 1000));
    if (left > 0) {
      const v = { days: Math.floor(left / 86400), hrs: Math.floor(left / 3600) % 24, min: Math.floor(left / 60) % 60, sec: left % 60 };
      all("[data-u]").forEach((b) => setText(b, pad(v[b.dataset.u])));
    } else if (!live) {
      live = true;
      all("[data-countdown]").forEach((el) => { el.innerHTML = `<p>The arcade is open<span>Launched 27 December 2026</span></p><a class="btn dark" href="https://playsuigames.com">Play now</a>`; });
    }
    const r = Math.floor(((utcDay(now) + 1) * DAY - now) / 1000);
    const t = `${pad(Math.floor(r / 3600))}:${pad(Math.floor(r / 60) % 60)}:${pad(r % 60)}`;
    all("[data-reset]").forEach((el) => setText(el, t));
    if (rollDay()) progress();
  }

  /* Marketplace: official Lofi the Yeti merch (same items as the Look Book) */
  const SHOP = "https://shop.lofitheyeti.com/products/";
  const MERCH = [
    ["classic-hoodie", "Lofi Classic Oversized Hoodie", 75, "tops", "heavyweight-pure-cotton-handcrafted-monkey-wash-drop-shoulder-oversized-hoodie"],
    ["cropped-hoodie", "Yeti Cropped Hoodie", 65, "tops", "essential-cropped-hoodie"],
    ["fleece-jacket", "Lofi Full-Zip Fleece Jacket", 130, "tops", "lofi-fleece-full-zip-jacket"],
    ["collegiate-sweatshirt", "Lofi Collegiate Sweatshirt", 75, "tops", "contrast-striped-lapel-collar-sweatshirt"],
    ["soccer-jersey", "Lofi League Soccer Jersey", 90, "tops", "lofi-league-soccer-jersey", true],
    ["yeti-beanie", "Lofi Yeti Mode Beanie", 36, "hats", "lofi-yeti-mode-beanie"],
    ["rope-cap", "Lofi Classic Rope Cap", 39, "hats", "lofi-classic-rope-cap"],
    ["five-panel-cap", "Lofi Five Panel Cap", 37.5, "hats", "five-panel-cap"],
    ["mesh-shorts", "Yeti Mesh Shorts", 35, "bottoms", "yeti-mesh-shorts"],
    ["slides", "Men's Slides", 60, "bottoms", "men-s-slides"],
    ["sherpa-bag", "Lofi Sherpa Crossbody Bag", 29.95, "bags", "lofi-sherpa-bag"]
  ].map(([k, name, price, cat, handle, limited]) => ({ k, name, price, cat, handle, limited }));
  const CATS = [["all", "All"], ["tops", "Tops"], ["hats", "Hats"], ["bottoms", "Shorts & slides"], ["bags", "Bags"]];
  const usd = (n) => "$" + n.toFixed(2);
  $("look-strip").innerHTML = [1, 2, 3, 4, 5].map((i) => `<img src="/lofi/assets/looks/look${i}.webp" alt="" loading="lazy">`).join("");
  $("shop-seg").innerHTML = CATS.map(([id, n]) => `<button type="button" data-cat="${id}" aria-pressed="${id === "all"}">${n}</button>`).join("");
  function renderShop(cat) {
    const list = MERCH.filter((m) => cat === "all" || m.cat === cat);
    $("shop-sub").textContent = `${list.length} item${list.length === 1 ? "" : "s"} from the official shop`;
    $("shop-grid").innerHTML = list.map((m) => `<li><a class="item" href="${SHOP + m.handle}" target="_blank" rel="noopener">
      <span class="item-img"><img src="/lofi/assets/products/${m.k}.webp" alt="${m.name}" loading="lazy">${m.limited ? '<em class="tag">Limited</em>' : ""}</span>
      <span class="item-name">${m.name}</span><span class="item-row"><b>${usd(m.price)}</b><span class="item-go">Shop ${icon("arrow")}</span></span></a></li>`).join("");
  }
  renderShop("all");
  $("shop-seg").addEventListener("click", (e) => { const b = e.target.closest("[data-cat]"); if (!b) return;
    all("#shop-seg button").forEach((x) => x.setAttribute("aria-pressed", x === b)); renderShop(b.dataset.cat); });

  /* Pages */
  const VIEWS = ["dashboard", "games", "leaderboard", "rewards", "marketplace"];
  let jumpTo = null;
  function show() {
    const id = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "dashboard";
    VIEWS.forEach((v) => { $("view-" + v).hidden = v !== id; });
    all("[data-tab]").forEach((a) => (a.dataset.tab === id ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
    all(".rail [data-jump]").forEach((b) => b.classList.toggle("on", b.dataset.jump === (jumpTo ? `${id}:${jumpTo}` : id)));
    document.title = `${id[0].toUpperCase() + id.slice(1)} | Play Sui Games`;
    closeMenus();
    if (jumpTo) { const el = $(jumpTo); el.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "center" }); el.focus({ preventScroll: true }); }
    else scrollTo({ top: 0, behavior: "instant" });
    jumpTo = null;
  }
  addEventListener("hashchange", show);
  all("[data-jump]").forEach((b) => b.addEventListener("click", () => {
    const [view, target] = b.dataset.jump.split(":"); jumpTo = target || null;
    if (location.hash === "#" + view || (!location.hash && view === "dashboard")) show(); else location.hash = view;
  }));

  /* Menus and dialogs */
  const MENUS = [["bell", "bell-menu"], ["me", "me-menu"]];
  function closeMenus() { MENUS.forEach(([b, m]) => { $(m).hidden = true; $(b).setAttribute("aria-expanded", "false"); }); }
  MENUS.forEach(([b, m]) => $(b).addEventListener("click", () => {
    const open = $(m).hidden; closeMenus();
    if (!open) return;
    $(m).hidden = false; $(b).setAttribute("aria-expanded", "true");
    if (b === "bell") { notes(); save.read = true; store(); $("unread").classList.add("read"); }
  }));
  document.addEventListener("click", (e) => { if (!e.target.closest(".menu-wrap")) closeMenus(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = MENUS.find(([, m]) => !$(m).hidden); if (open) { closeMenus(); $(open[0]).focus(); }
  });
  function notes() {
    const left = questStates().filter((q) => !q.done).length;
    $("notes").innerHTML = [
      ["#rewards", "Rewards are live on Sui testnet", "Save races and claim free testnet SUI"],
      ["#games", "Lofi Ski is open", "Ski Yeti Peak against five rivals"],
      ["#dashboard", left ? `${left} daily ${left === 1 ? "quest" : "quests"} left` : "All daily quests done", "New quests at 00:00 UTC"]
    ].map(([h, t, s]) => `<li><a href="${h}"><b>${t}</b><span>${s}</span></a></li>`).join("");
  }
  $("notes").addEventListener("click", closeMenus);
  $("unread").classList.toggle("read", save.read);

  const searchBox = $("search"), help = $("help");
  const INDEX = GAMES.map((g) => ({ n: g.name, k: "Game", go() { location.hash = g.live ? "games" : "dashboard"; pickGame(g.id); } }))
    .concat(QUESTS.map((q) => ({ n: q.name, k: "Quest", go() { jumpTo = "quests-card"; if (location.hash === "#dashboard" || !location.hash) show(); else location.hash = "dashboard"; } })))
    .concat(MERCH.map((m) => ({ n: m.name, k: "Merch", go() { location.hash = "marketplace"; } })));
  function results() {
    const q = $("search-input").value.trim().toLowerCase();
    const hits = INDEX.filter((r) => (r.n + " " + r.k).toLowerCase().includes(q)).slice(0, q ? 8 : 5);
    $("results").innerHTML = hits.length ? hits.map((r) => `<li><a href="#" data-r="${INDEX.indexOf(r)}">${r.n}<span>${r.k}</span></a></li>`).join("") : '<li class="empty">Nothing found. Try a game, a quest or a merch item.</li>';
  }
  $("search-open").addEventListener("click", () => { closeMenus(); $("search-input").value = ""; results(); searchBox.showModal(); $("search-input").focus(); });
  $("search-input").addEventListener("input", results);
  const go = (a) => { searchBox.close(); INDEX[+a.dataset.r].go(); };
  $("results").addEventListener("click", (e) => { const a = e.target.closest("[data-r]"); if (a) { e.preventDefault(); go(a); } });
  $("search-input").addEventListener("keydown", (e) => { const a = $("results").querySelector("[data-r]"); if (e.key === "Enter" && a) { e.preventDefault(); go(a); } });
  $("help-open").addEventListener("click", () => { help.showModal(); });
  [searchBox, help].forEach((d) => {
    d.addEventListener("click", (e) => {
      const r = d.getBoundingClientRect(), out = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      if (e.target.closest("[data-close]") || (e.target === d && out)) d.close();
    });
  });
  $("reset").addEventListener("click", () => { try { localStorage.setItem("psgRuns", JSON.stringify(unsaved().length ? allRuns().filter((r) => r.at <= save.syncedAt) : allRuns())); } catch (e) { /* ignore */ } runsCache = null; progress(); help.close(); toast("Races not sent yet are cleared"); });

  let toastTimer;
  function toast(t) { $("toast").textContent = t; $("toast").classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3200); }

  /* Go */
  all("[data-avatar]").forEach((el) => { el.innerHTML = avatar(el.dataset.avatar); });
  legend(); progress(); tick(); show();
  // Sui testnet data: right away on Rewards / Leaderboard, otherwise once the page is idle.
  const wantChain = () => ["#rewards", "#leaderboard"].includes(location.hash);
  if (wantChain()) refreshChain().catch(() => {});
  else setTimeout(() => refreshChain().catch(() => {}), 1500);
  addEventListener("hashchange", () => { if (wantChain()) refreshChain().catch(() => {}); });
  setInterval(tick, 1000);
  if (document.fonts) document.fonts.ready.then(() => point(day));
})();
