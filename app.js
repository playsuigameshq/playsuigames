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

  const PLAYERS = [
    { id: "miko", name: "Miko", ski: 3240, snow: 1610, stack: 1180, streak: 9 },
    { id: "tala", name: "Tala", ski: 2890, snow: 1720, stack: 940, streak: 6 },
    { id: "juno", name: "Juno", ski: 2510, snow: 1340, stack: 1290, streak: 4 },
    { id: "you", name: "You", ski: 1640, snow: 1280, stack: 870, streak: 3 },
    { id: "pema", name: "Pema", ski: 1420, snow: 1450, stack: 760, streak: 5 },
    { id: "oskar", name: "Oskar", ski: 1310, snow: 980, stack: 690, streak: 2 },
    { id: "noor", name: "Noor", ski: 1050, snow: 890, stack: 910, streak: 1 }
  ];
  const QUESTS = [
    { id: "runs", name: "Finish 3 downhill races", icon: "ski", goal: 3, start: 1, unit: "races", sui: 0.05 },
    { id: "drops", name: "Collect 40 drops", icon: "drop", goal: 40, start: 26, unit: "drops", sui: 0.1 },
    { id: "dist", name: "Ride 3,000 metres", icon: "road", goal: 3000, start: 1350, unit: "m", sui: 0.1 },
    { id: "best", name: "Score 2,000 in one run", icon: "star", goal: 2000, start: 1640, unit: "points", sui: 0.2 }
  ];
  const PRIZES = [["1st place", 25], ["2nd place", 15], ["3rd place", 10], ["4th to 10th", 2]];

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

  /* Saved progress (this browser only) */
  const KEY = "playsuigames-dashboard";
  const dayKey = () => new Date().toDateString();
  const freshDay = () => ({ day: dayKey(), runs: 0, drops: 0, dist: 0, best: 0 });
  let save = { best: 0, read: false, today: freshDay() };
  try {
    const old = JSON.parse(localStorage.getItem(KEY));
    if (old && old.today && Number.isFinite(old.best)) save = Object.assign(save, old);
  } catch (e) { /* storage is blocked or empty: start fresh */ }
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* keep going without saving */ } };
  function rollDay() {
    if (save.today.day === dayKey()) return false;
    save.today = freshDay(); store(); return true;
  }
  rollDay();

  /* Scores */
  const youSki = () => Math.max(PLAYERS.find((p) => p.id === "you").ski, save.best);
  const record = (id) => Math.max(...PLAYERS.map((p) => p[id])); // so games with different scales compare fairly
  function ranked(by) {
    return PLAYERS.map((p) => {
      const q = Object.assign({}, p, p.id === "you" ? { ski: youSki() } : null);
      q.total = q.ski + q.snow + q.stack;
      q.value = by === "total" ? q.total : q[by];
      q.top = GAMES.slice().sort((a, b) => q[b.id] / record(b.id) - q[a.id] / record(a.id))[0].name;
      return q;
    }).sort((a, b) => b.value - a.value);
  }
  function questState(q) {
    const got = q.id === "best" ? Math.max(q.start, save.today.best) : q.start + save.today[q.id];
    const n = Math.min(q.goal, got);
    return { n, pct: Math.floor((n / q.goal) * 100), done: n >= q.goal };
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

  /* Lists that depend on progress */
  let boardBy = "total";
  $("board-seg").innerHTML = [["total", "Total"], ["ski", "Downhill"], ["snow", "Ski"], ["stack", "Stack"]].map(([id, n]) => `<button type="button" data-by="${id}" aria-pressed="${id === "total"}">${n}</button>`).join("");
  $("board-seg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-by]"); if (!b) return;
    boardBy = b.dataset.by; all("[data-by]").forEach((o) => o.setAttribute("aria-pressed", o === b)); board();
  });
  function board() {
    const list = ranked(boardBy);
    $("podium").innerHTML = list.slice(0, 3).map((p, i) => `<div class="pod ${["lav", "sky", "mint"][i]}"><span class="av">${avatar(p.id)}</span><div><p>${["1st", "2nd", "3rd"][i]}, ${p.name}</p><span class="big num">${fmt(p.value)}</span></div></div>`).join("");
    $("board").innerHTML = list.map((p, i) => `<tr class="${p.id === "you" ? "me" : ""}"><td class="rank">${i + 1}</td><td><span class="who"><span class="av">${avatar(p.id)}</span>${p.name}</span></td><td class="opt">${p.top}</td><td class="opt">${p.streak} ${p.streak === 1 ? "day" : "days"}</td><td class="r"><span class="big">${fmt(p.value)}</span></td></tr>`).join("");
  }

  function progress() {
    const list = ranked("total"), rank = list.findIndex((p) => p.id === "you"), me = list[rank];
    const rows = rank < 4 ? list.slice(0, 4) : [list[0]].concat(list.slice(rank - 2, rank + 1));
    $("friends").innerHTML = rows.map((p) => `<li class="row hov ${p.id === "you" ? "me" : ""}"><span class="av">${avatar(p.id)}</span><span class="txt"><b>${p.name}</b><span>No. ${list.indexOf(p) + 1}, ${p.streak}-day streak</span></span><span class="big num">${fmt(p.total)}</span></li>`).join("");

    const states = QUESTS.map((q) => Object.assign({}, q, questState(q)));
    $("quests").innerHTML = states.map((q) => `<li><a class="row" href="#games"><span class="sq">${icon(q.done ? "check" : q.icon)}</span><span class="txt"><b>${q.name}</b><span>${q.done ? "Done for today" : `${fmt(q.n)} of ${fmt(q.goal)} ${q.unit}`}</span></span><span class="big num">${q.pct}<small>%</small></span></a></li>`).join("");
    $("quest-rewards").innerHTML = states.map((q) => `<li class="row hov"><span class="sq">${icon(q.done ? "check" : q.icon)}</span><span class="txt"><b>${q.name}</b><i class="bar"><i style="width:${q.pct}%"></i></i></span><span class="amt num">${sui(q.sui)} SUI<span>${q.done ? "Earned" : q.pct + "%"}</span></span></li>`).join("");

    const won = states.filter((q) => q.done), left = states.length - won.length;
    setText($("pot"), sui(won.reduce((a, q) => a + q.sui, 0)));
    setText($("pot-text"), left ? `${left} ${left === 1 ? "quest" : "quests"} left today, worth ${sui(states.reduce((a, q) => a + (q.done ? 0 : q.sui), 0))} SUI.` : "Every quest is done. New ones arrive at midnight.");
    $("prizes").innerHTML = PRIZES.map(([n, v]) => `<li>${n}<b class="num">${v} SUI</b></li>`).join("");
    setText($("prize-rank"), `You are no. ${rank + 1} now`);
    setText($("me-total"), fmt(me.total)); setText($("me-rank"), `${rank + 1} of ${list.length}`); setText($("me-best"), fmt(me.ski));
    board();
  }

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
    const d = new Date(), r = Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) - d) / 1000);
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
    const d = Math.ceil((LAUNCH - Date.now()) / 86400000), left = QUESTS.filter((q) => !questState(q).done).length;
    $("notes").innerHTML = [
      ["#games", "Lofi Downhill is open", "Race five riders down Yeti Peak"],
      ["#dashboard", left ? `${left} daily ${left === 1 ? "quest" : "quests"} left` : "All daily quests done", "New quests arrive at midnight"],
      ["#rewards", d > 0 ? `Launch in ${d} ${d === 1 ? "day" : "days"}` : "The arcade is open", "27 December 2026"]
    ].map(([h, t, s]) => `<li><a href="${h}"><b>${t}</b><span>${s}</span></a></li>`).join("");
  }
  $("notes").addEventListener("click", closeMenus);
  $("unread").classList.toggle("read", save.read);

  const searchBox = $("search"), help = $("help");
  const INDEX = GAMES.map((g) => ({ n: g.name, k: "Game", go() { location.hash = g.live ? "games" : "dashboard"; pickGame(g.id); } }))
    .concat(QUESTS.map((q) => ({ n: q.name, k: "Quest", go() { jumpTo = "quests-card"; if (location.hash === "#dashboard" || !location.hash) show(); else location.hash = "dashboard"; } })))
    .concat(PLAYERS.map((p) => ({ n: p.name, k: "Player", go() { location.hash = "leaderboard"; } })))
    .concat(MERCH.map((m) => ({ n: m.name, k: "Merch", go() { location.hash = "marketplace"; } })));
  function results() {
    const q = $("search-input").value.trim().toLowerCase();
    const hits = INDEX.filter((r) => (r.n + " " + r.k).toLowerCase().includes(q)).slice(0, q ? 8 : 5);
    $("results").innerHTML = hits.length ? hits.map((r) => `<li><a href="#" data-r="${INDEX.indexOf(r)}">${r.n}<span>${r.k}</span></a></li>`).join("") : '<li class="empty">Nothing found. Try a game or a player name.</li>';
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
  $("reset").addEventListener("click", () => { save = { best: 0, read: false, today: freshDay() }; store(); $("unread").classList.remove("read"); progress(); help.close(); toast("Your progress is cleared"); });

  let toastTimer;
  function toast(t) { $("toast").textContent = t; $("toast").classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3200); }

  /* Go */
  all("[data-avatar]").forEach((el) => { el.innerHTML = avatar(el.dataset.avatar); });
  legend(); progress(); tick(); show();
  setInterval(tick, 1000);
  if (document.fonts) document.fonts.ready.then(() => point(day));
})();
