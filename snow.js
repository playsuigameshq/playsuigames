/* Falling snow behind the dashboard. Light on phones, stops when the tab is hidden or motion is reduced. */
(function () {
  "use strict";
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas");
  c.className = "snow";
  c.setAttribute("aria-hidden", "true");
  document.body.prepend(c);
  const ctx = c.getContext("2d");
  let w = 0, h = 0, dpr = 1, flakes = [], last = 0, raf = 0;

  // one soft flake sprite, drawn once and reused
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const s = sprite.getContext("2d"), g = s.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,.95)");
  g.addColorStop(0.6, "rgba(225,238,255,.45)");
  g.addColorStop(1, "rgba(225,238,255,0)");
  // faint shadow a little below the flake so it reads on the light page
  const sh = s.createRadialGradient(32, 35, 0, 32, 35, 30);
  sh.addColorStop(0, "rgba(70,90,170,.28)"); sh.addColorStop(1, "rgba(70,90,170,0)");
  s.fillStyle = sh; s.fillRect(0, 0, 64, 64);
  s.fillStyle = g; s.fillRect(0, 0, 64, 64);

  const flake = (top) => {
    const z = Math.random(); // depth: far flakes are small, faint and slow
    return { x: Math.random() * w, y: top ? -10 : Math.random() * h, r: 1.4 + z * 3.6, vy: 18 + z * 42, a: 0.45 + z * 0.55,
      sway: 8 + Math.random() * 22, ph: Math.random() * 6.28, f: 0.4 + Math.random() * 0.9 };
  };
  function size() {
    dpr = Math.min(2, devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const want = Math.round(Math.min(140, (w * h) / (w < 700 ? 12000 : 9000)));
    while (flakes.length < want) flakes.push(flake(false));
    flakes.length = want;
  }
  function frame(t) {
    const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
    ctx.clearRect(0, 0, w, h);
    for (const p of flakes) {
      p.y += p.vy * dt; p.ph += p.f * dt;
      const x = p.x + Math.sin(p.ph) * p.sway;
      if (p.y > h + 10) Object.assign(p, flake(true));
      ctx.globalAlpha = p.a;
      ctx.drawImage(sprite, x - p.r * 2, p.y - p.r * 2, p.r * 4, p.r * 4);
    }
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf) { last = 0; raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  addEventListener("resize", size);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));
  size(); start();
})();
