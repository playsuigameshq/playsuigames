/* Lofi Ski Run: a small downhill game on a canvas.
   Every number that shapes how it plays lives in M and is listed in MECHANICS.md. */
(function () {
  "use strict";

  const M = {
    pxPerMetre: 14,
    startSpeed: 16, maxSpeed: 34, speedGain: 0.35,   // m/s, m/s, m/s per second
    tuck: 1.3, brake: 0.6,                           // speed multipliers
    steerAccel: 100, steerMax: 26, steerFriction: 6, // m/s2, m/s, per second
    jumpTime: 0.65, rampTime: 1.1,                   // seconds in the air
    lives: 3, safeTime: 1.5, crashSpeed: 0.55,       // hearts, seconds, multiplier
    perMetre: 1, perDrop: 25, perRamp: 50,           // points
    slopeWidth: 60,                                  // metres
    rowGapStart: 9, rowGapEnd: 5.5, rowGapOver: 1500 // metres between rows of obstacles
  };

  const canvas = document.getElementById("slope");
  const ctx = canvas.getContext("2d");
  const stage = document.getElementById("stage");
  const S = { state: "ready", x: 0, vx: 0, dist: 0, speed: 0, air: 0, airMax: 1, safe: 0, lives: M.lives, drops: 0, ramps: 0, score: 0, jumps: 0 };
  const input = { left: false, right: false, up: false, down: false };
  let W = 0, H = 0, things = [], trail = [], bits = [], nextRow = 0, last = 0, raf = 0, clock = 0;
  const listeners = { change: [], end: [] };
  const emit = (name, data) => listeners[name].forEach((fn) => fn(data));

  function size() {
    const r = stage.getBoundingClientRect();
    if (!r.width) return;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    canvas.width = Math.round(W * d); canvas.height = Math.round(H * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (S.state !== "playing") draw();
  }

  const rand = (a, b) => a + Math.random() * (b - a);
  const playerY = () => H * 0.36;
  const halfView = () => Math.min(M.slopeWidth / 2, W / M.pxPerMetre / 2);

  function addRow(y) {
    const half = halfView() - 1.2;
    const roll = Math.random();
    const x = rand(-half, half);
    if (roll < 0.52) things.push({ t: "tree", x, y, s: rand(0.85, 1.25) });
    else if (roll < 0.72) things.push({ t: "rock", x, y, s: rand(0.85, 1.15) });
    else if (roll < 0.8) things.push({ t: "ramp", x, y, s: 1 });
    // Drops come in short lines, away from whatever is in this row
    if (Math.random() < 0.42) {
      let dx = rand(-half, half);
      if (Math.abs(dx - x) < 4) dx = x > 0 ? x - 5 : x + 5;
      for (let i = 0; i < 3; i++) things.push({ t: "drop", x: dx, y: y + i * 2.2, s: 1 });
    }
    // Trees along the edges on wide screens
    if (W / M.pxPerMetre > M.slopeWidth) {
      things.push({ t: "tree", x: -M.slopeWidth / 2 - rand(1, 5), y, s: 1.2, edge: true });
      things.push({ t: "tree", x: M.slopeWidth / 2 + rand(1, 5), y, s: 1.2, edge: true });
    }
  }

  function reset(clear) {
    Object.assign(S, { x: 0, vx: 0, dist: 0, speed: M.startSpeed, air: 0, safe: 0, lives: M.lives, drops: 0, ramps: 0, score: 0, jumps: 0 });
    things = []; trail = []; bits = [];
    nextRow = clear ? 26 : -6;
    fill();
    if (!clear) things = things.filter((o) => Math.hypot(o.x, o.y) > 6);
  }

  function fill() {
    const ahead = S.dist + (H || 600) / M.pxPerMetre + 6;
    while (nextRow < ahead) {
      addRow(nextRow);
      const k = Math.min(1, Math.max(0, nextRow) / M.rowGapOver);
      const wide = 38 / Math.max(20, halfView() * 2);
      nextRow += (M.rowGapStart + (M.rowGapEnd - M.rowGapStart) * k) * Math.min(1.35, Math.max(0.7, wide));
    }
  }

  function jump(time) {
    if (S.state !== "playing" || S.air > 0) return false;
    S.air = S.airMax = time || M.jumpTime;
    S.jumps++;
    return true;
  }

  function puff(n, colour) {
    for (let i = 0; i < n; i++) bits.push({ x: S.x, y: S.dist, vx: rand(-7, 7), vy: rand(-6, 6), life: rand(0.3, 0.7), c: colour });
  }

  function step(dt) {
    clock += dt;
    S.speed = Math.min(M.maxSpeed, S.speed + M.speedGain * dt + (S.speed < M.startSpeed ? 6 * dt : 0));
    const v = S.speed * (input.down ? M.tuck : input.up ? M.brake : 1);
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir) S.vx += dir * M.steerAccel * dt;
    else S.vx -= S.vx * Math.min(1, M.steerFriction * dt);
    S.vx = Math.max(-M.steerMax, Math.min(M.steerMax, S.vx));
    S.x += S.vx * dt;
    const edge = halfView() - 1;
    if (Math.abs(S.x) > edge) { S.x = Math.sign(S.x) * edge; S.vx = 0; }
    S.dist += v * dt;
    S.air = Math.max(0, S.air - dt);
    S.safe = Math.max(0, S.safe - dt);

    trail.push({ x: S.x, y: S.dist, gap: S.air > 0 });
    if (trail.length > 90) trail.shift();
    for (const b of bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
    bits = bits.filter((b) => b.life > 0);

    for (const o of things) {
      if (o.gone || o.edge) continue;
      const dx = Math.abs(o.x - S.x), dy = Math.abs(o.y - S.dist);
      if (o.t === "drop" && dx < 1.7 && dy < 1.7) {
        o.gone = true; S.drops++; puff(4, "#3f9de6");
      } else if (o.t === "ramp" && dx < 2 && dy < 0.9 && S.air <= 0) {
        o.gone = "used"; S.ramps++; jump(M.rampTime);
      } else if ((o.t === "tree" || o.t === "rock") && S.safe <= 0) {
        const reach = o.t === "tree" ? 1.15 : 1.35;
        const high = o.t === "tree" ? S.air > 0 && S.airMax === M.rampTime : S.air > 0; // only a ramp clears trees
        if (dx < reach * o.s && dy < 0.8 && !high) {
          S.lives--; S.safe = M.safeTime; S.speed *= M.crashSpeed; puff(16, "#ffffff");
          if (S.lives <= 0) { finish(); break; }
        }
      }
    }
    things = things.filter((o) => o.gone !== true && o.y > S.dist - 24);
    fill();
    S.score = Math.floor(S.dist * M.perMetre) + S.drops * M.perDrop + S.ramps * M.perRamp;
  }

  function finish() {
    S.score = Math.floor(S.dist * M.perMetre) + S.drops * M.perDrop + S.ramps * M.perRamp;
    S.state = "over";
    release();
    emit("change", S);
    emit("end", { score: S.score, dist: Math.floor(S.dist), drops: S.drops });
  }

  /* Drawing */
  const sx = (x) => W / 2 + x * M.pxPerMetre;
  const sy = (y) => playerY() + (y - S.dist) * M.pxPerMetre;
  function shape(points, fill) {
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }
  function oval(x, y, rx, ry, fill) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fillStyle = fill; ctx.fill();
  }

  function drawThing(o) {
    ctx.save();
    ctx.translate(sx(o.x), sy(o.y)); ctx.scale(o.s, o.s);
    if (o.t === "tree") {
      oval(5, 2, 20, 6, "rgba(90,78,160,.16)");
      ctx.fillStyle = "#6d5a78"; ctx.fillRect(-3.500, -8, 7, 11);
      [[20, -6, -34], [16, -22, -48], [11, -38, -62]].forEach(([w, b, t]) => {
        shape([[-w, b], [0, t], [w, b]], "#57b796");
        shape([[0, t], [w, b], [w * 0.15, b]], "#439f81");
      });
      shape([[-6, -51], [0, -62], [6, -51], [2, -53], [-2, -50]], "#fff");
    } else if (o.t === "rock") {
      oval(3, 3, 22, 6, "rgba(90,78,160,.16)");
      shape([[-20, 3], [-14, -11], [-2, -17], [11, -12], [20, 3]], "#8f8ba9");
      shape([[-2, -17], [11, -12], [20, 3], [5, 3]], "#77738f");
      shape([[-14, -11], [-2, -17], [11, -12], [3, -9], [-5, -11]], "#fff");
    } else if (o.t === "ramp") {
      oval(0, 5, 31, 6, "rgba(90,78,160,.16)");
      shape([[-28, -10], [28, -10], [32, 5], [-32, 5]], "#8371e6");
      shape([[-32, 5], [32, 5], [30, 10], [-30, 10]], "#5f4fc0");
      shape([[-7, -1], [0, 4], [7, -1], [7, -5], [0, 0], [-7, -5]], "#fff");
    } else {
      const bob = Math.sin(clock * 5 + o.y) * 2;
      oval(0, 9, 7, 2.500, "rgba(90,78,160,.16)");
      ctx.translate(0, bob);
      ctx.beginPath(); ctx.moveTo(0, -15);
      ctx.bezierCurveTo(7, -7, 10, -2, 10, 2); ctx.arc(0, 2, 10, 0, Math.PI); ctx.bezierCurveTo(-10, -2, -7, -7, 0, -15);
      ctx.fillStyle = "#3f9de6"; ctx.fill();
      oval(-3.500, 2, 2, 4, "rgba(255,255,255,.7)");
    }
    ctx.restore();
  }

  function drawLofi() {
    const t = S.air > 0 ? 1 - S.air / S.airMax : 0;
    const lift = S.air > 0 ? Math.sin(t * Math.PI) * (S.airMax > 1 ? 52 : 30) : 0;
    const x = sx(S.x), y = playerY();
    oval(x, y + 5, 19 - lift * 0.1, 6, "rgba(70,58,130,.22)");
    if (S.safe > 0 && Math.floor(S.safe * 10) % 2 && S.state === "playing") return;
    ctx.save();
    ctx.translate(x, y - lift);
    ctx.rotate((-S.vx / M.steerMax) * 0.32);
    // skis
    ctx.lineCap = "round"; ctx.lineWidth = 4.500; ctx.strokeStyle = "#0c0c0f";
    ctx.beginPath(); ctx.moveTo(-8, -9); ctx.lineTo(-8, 16); ctx.moveTo(8, -9); ctx.lineTo(8, 16); ctx.stroke();
    // arms, body, head
    const crouch = input.down ? 4 : 0;
    ctx.translate(0, crouch);
    ctx.strokeStyle = "#a9cdf2"; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(-12, -20); ctx.lineTo(-20, -11); ctx.moveTo(12, -20); ctx.lineTo(20, -11); ctx.stroke();
    oval(0, -13, 15.500, 16, "#bfdcf8");
    oval(0, -8, 9, 9, "#e6f2fe");
    ctx.fillStyle = "#f0578a"; ctx.beginPath(); ctx.roundRect(-13, -27, 26, 7, 3.500); ctx.fill();
    ctx.save(); ctx.translate(10, -24); ctx.rotate(0.5 + Math.sin(clock * 12) * 0.2 - S.vx * 0.02); ctx.beginPath(); ctx.roundRect(0, -3, 16, 6, 3); ctx.fill(); ctx.restore();
    oval(0, -38, 16, 14.500, "#bfdcf8");
    oval(0, -35, 11, 9, "#fff");
    oval(-4.500, -37, 2, 2.600, "#0c0c0f"); oval(4.500, -37, 2, 2.600, "#0c0c0f");
    ctx.strokeStyle = "#0c0c0f"; ctx.lineWidth = 1.700; ctx.beginPath(); ctx.arc(0, -33.500, 3, 0.3, Math.PI - 0.3); ctx.stroke();
    // headphones
    ctx.lineWidth = 3.500; ctx.beginPath(); ctx.arc(0, -39, 16, Math.PI * 1.03, Math.PI * 1.97); ctx.stroke();
    ctx.fillStyle = "#0c0c0f";
    ctx.beginPath(); ctx.roundRect(-20, -43, 7, 12, 3.500); ctx.roundRect(13, -43, 7, 12, 3.500); ctx.fill();
    ctx.restore();
  }

  function draw() {
    if (!W) return;
    ctx.fillStyle = "#f3f2fc"; ctx.fillRect(0, 0, W, H);
    // soft snow drifts that scroll with the hill
    const gap = 190, off = (S.dist * M.pxPerMetre) % gap, first = Math.floor((S.dist * M.pxPerMetre) / gap);
    for (let i = -1; i < H / gap + 2; i++) {
      const n = first + i, yy = i * gap - off;
      const px = ((Math.sin(n * 12.9) * 0.5 + 0.5) * W);
      oval(px, yy, 170, 26, "#e9e7f7"); oval((px + W * 0.55) % W, yy + 90, 120, 18, "#fbfaff");
    }
    // tracks
    ctx.strokeStyle = "#d5d1ee"; ctx.lineWidth = 3.500; ctx.lineCap = "butt";
    for (const side of [-8, 8]) {
      ctx.beginPath();
      trail.forEach((p, i) => (i && !p.gap ? ctx.lineTo(sx(p.x) + side, sy(p.y)) : ctx.moveTo(sx(p.x) + side, sy(p.y))));
      ctx.stroke();
    }
    const list = things.slice().sort((a, b) => a.y - b.y);
    for (const o of list) if (o.y <= S.dist) drawThing(o);
    if (S.air <= 0) drawLofi();
    for (const o of list) if (o.y > S.dist) drawThing(o);
    if (S.air > 0) drawLofi();
    for (const b of bits) { ctx.globalAlpha = Math.min(1, b.life * 2); oval(sx(b.x), sy(b.y) - 10, 4, 4, b.c); }
    ctx.globalAlpha = 1;
  }

  function loop(now) {
    raf = 0;
    if (S.state !== "playing") return;
    let dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    while (dt > 0 && S.state === "playing") { const s = Math.min(dt, 1 / 120); step(s); dt -= s; }
    draw();
    if (S.state === "playing") { emit("change", S); raf = requestAnimationFrame(loop); }
  }
  function run() { last = performance.now(); if (!raf) raf = requestAnimationFrame(loop); }
  function release() { input.left = input.right = input.up = input.down = false; }

  function start() { size(); reset(true); S.state = "playing"; emit("change", S); canvas.focus({ preventScroll: true }); run(); }
  function pause() { if (S.state === "playing") { S.state = "paused"; release(); emit("change", S); } }
  function resume() { if (S.state === "paused") { S.state = "playing"; emit("change", S); canvas.focus({ preventScroll: true }); run(); } }

  /* Controls */
  const keys = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down" };
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
    if (S.state === "paused" && e.code === "KeyP") return resume();
    if (S.state !== "playing") return;
    if (keys[e.code]) { input[keys[e.code]] = true; e.preventDefault(); }
    else if (e.code === "Space") { e.preventDefault(); if (!e.repeat) jump(); }
    else if (e.code === "KeyP" || e.code === "Escape") pause();
  });
  addEventListener("keyup", (e) => { if (keys[e.code]) input[keys[e.code]] = false; });
  addEventListener("blur", pause);
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

  const steer = (e) => {
    if (S.state !== "playing") return;
    const r = canvas.getBoundingClientRect(), right = e.clientX - r.left > r.width / 2;
    input.right = right; input.left = !right;
  };
  canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); steer(e); });
  canvas.addEventListener("pointermove", (e) => { if (e.buttons) steer(e); });
  ["pointerup", "pointercancel"].forEach((n) => canvas.addEventListener(n, () => { input.left = input.right = false; }));
  document.getElementById("ski-jump").addEventListener("pointerdown", (e) => { e.preventDefault(); jump(); });

  new ResizeObserver(size).observe(stage);
  reset(false);

  window.SkiRun = { state: S, ahead: () => things.filter((o) => !o.gone && !o.edge && o.y > S.dist), values: M, start, pause, resume, on: (name, fn) => listeners[name].push(fn) };
})();
