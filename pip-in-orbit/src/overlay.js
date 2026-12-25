/* The storybook ink on top of the world: paths, handles, speeds, names. */
(function () {
  'use strict';
  const O = window.Orbit, Ph = O.physics, t_ = O.t, name = O.name, TAU = Math.PI * 2, C = { cream: '#fff4dc', gold: '#ffd166', coral: '#ff9378', teal: '#8fe0dc', ink: '#22304f' };
  let cv, g, W, H, G;
  const D = O.draw = { C };
  D.init = (canvas, game) => { cv = canvas; g = cv.getContext('2d'); G = game; D.resize(); };
  D.resize = () => { const d = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); };
  const ppu = () => H / G.cam.h;
  const S = D.toScreen = (x, y) => [(x - G.cam.x) * ppu() + W / 2, H / 2 - (y - G.cam.y) * ppu()];
  D.toWorld = (sx, sy) => ({ x: (sx - W / 2) / ppu() + G.cam.x, y: (H / 2 - sy) / ppu() + G.cam.y });

  function text(s, x, y, o = {}) {
    g.font = `${o.weight || 600} ${o.size || 13}px Grandstander, sans-serif`; g.textAlign = o.align || 'center'; g.textBaseline = 'middle';
    if (o.pill) { const w = g.measureText(s).width + 18, h = (o.size || 13) + 11, x0 = o.align === 'left' ? x - 9 : x - w / 2; g.fillStyle = o.pill; g.beginPath(); g.roundRect(x0, y - h / 2 - 1, w, h, h / 2); g.fill(); }
    else { g.strokeStyle = 'rgba(20,30,60,.6)'; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeText(s, x, y); }
    g.fillStyle = o.color || C.cream; g.fillText(s, x, y);
  }
  const circle = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
  function arrow(x, y, a, len, color, w = 5) {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len; g.strokeStyle = g.fillStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.setLineDash([]);
    g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey); g.stroke(); g.beginPath(); const h = w * 2.6;
    g.moveTo(ex + Math.cos(a) * h, ey + Math.sin(a) * h); g.lineTo(ex + Math.cos(a + 2.2) * h, ey + Math.sin(a + 2.2) * h); g.lineTo(ex + Math.cos(a - 2.2) * h, ey + Math.sin(a - 2.2) * h); g.closePath(); g.lineJoin = 'round'; g.fill(); g.stroke();
  }
  /** A point of a simulated path, in the frame we are looking from. */
  const at = D.at = (s, k) => S(s.X[k] + s.FX[k], s.Y[k] + s.FY[k]);

  function path(s, from, to, o) {
    if (to <= from) return; g.beginPath(); let [lx, ly] = at(s, from); g.moveTo(lx, ly);
    for (let k = from + 1; k <= to; k++) { const p = at(s, k); if (k === to || Math.abs(p[0] - lx) + Math.abs(p[1] - ly) > 4) { g.lineTo(p[0], p[1]); lx = p[0]; ly = p[1]; } }
    g.strokeStyle = o.color; g.lineWidth = o.w; g.globalAlpha = o.a || 1; g.setLineDash(o.dash || []); g.lineDashOffset = o.off || 0; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
  }

  D.frame = (t) => {
    g.clearRect(0, 0, W, H); if (!G.w || G.mode === 'title') return;
    const u = ppu(), s = G.sim, sys = G.w.sys;
    // where planets and moons really go
    for (const b of sys.bodies) if (b.p && b.id !== G.frame) { const p = G.pos(b.p.id), [x, y] = S(p.x, p.y); if (G.frame && G.frame !== b.p.id) continue; circle(x, y, b.a * u); g.strokeStyle = 'rgba(255,244,220,.38)'; g.lineWidth = 1.5; g.setLineDash([2, 7]); g.stroke(); g.setLineDash([]); }
    // speeds written on the rings
    if (G.rings) for (const b of sys.bodies) {
      const p = G.pos(b.id); let last = 0;
      for (let v = Math.floor(Ph.circular(b, b.r) / G.step) * G.step; v > 0; v -= G.step) {
        const r = b.mu / (v * v); if (r < b.r * 1.08) continue; if ((r - last) * u < 34) continue; if (r * u > H * .75 || (b.p && r > b.soi)) break;
        const a = b.p ? .5 : 2.35, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r; if (Ph.dominant(sys, x - G.off.x, y - G.off.y, G.viewT) !== b) continue;
        last = r; const [sx, sy] = S(x, y); text(O.num(v, v % 1 ? 1 : 0), sx, sy, { size: 12, color: '#dff6f2' });
      }
    }
    if (G.w.goal && G.w.goal.type === 'leave') { const [x, y] = S(G.off.x, G.off.y), r = G.w.goal.r * u; circle(x, y, r); g.strokeStyle = 'rgba(255,209,102,.75)'; g.lineWidth = 3; g.setLineDash([12, 12]); g.lineDashOffset = -t * 8; g.stroke(); g.setLineDash([]); for (const a of [0, Math.PI]) { const lx = x + Math.cos(a) * r; if (lx > 60 && lx < W - 60) text(t_('edge'), lx, y, { size: 13, color: C.gold }); } }
    if (G.w.goal && G.w.goal.type === 'orbit') { const p = G.pos(G.w.goal.body), [x, y] = S(p.x, p.y); for (const r of [G.w.goal.min, G.w.goal.max]) { circle(x, y, r * u); g.strokeStyle = 'rgba(255,209,102,.6)'; g.lineWidth = 2; g.stroke(); } }
    const pi = G.w.items.findIndex((it) => it.kind === 'photo');
    if (pi >= 0 && !G.got.has(pi) && G.mode !== 'after') photoZone(G.w.items[pi], s && s.events.find((e) => e.i === pi), t);
    // names
    for (const b of sys.bodies) { const p = G.pos(b.id), [x, y] = S(p.x, p.y); if (G.farSun() && (x < -60 || x > W + 60 || y < -60 || y > H + 60)) continue; const goal = G.wanted(b.id); const side = G.busySide(b.id), flip = side !== null && Math.sin(side) < -.35; text(name(b.id), x, y + (b.r * u + 17) * (flip ? -1 : 1), { size: goal ? 15 : 13, color: goal ? C.gold : C.cream }); }

    labels(u); farAway(t);
    if (G.hint && G.mode === 'steer') path(G.hint, 0, G.hint.n - 1, { color: C.gold, w: 9, a: .3 });
    if (G.hint && G.mode === 'stand') { const h = G.hint, [x, y] = at(h, 0); path(h, 0, h.n - 1, { color: C.gold, w: 9, a: .3 }); circle(x, y, 15); g.strokeStyle = C.gold; g.lineWidth = 3; g.stroke(); }
    if (s && (G.mode === 'fly' || G.mode === 'stand' || G.mode === 'steer')) {
      const space = G.mode === 'steer', stand = G.mode === 'stand' || space, now = stand ? 0 : Math.min(s.n - 1, Math.floor(G.fly.k)), end = s.n - 1, win = G.good(s);
      path(s, now, end, { color: C.ink, w: 7, a: .3 });
      path(s, now, end, { color: win ? C.gold : C.cream, w: win ? 4 : 3, dash: [2, 9], off: -t * 34, a: stand ? 1 : .6 });
      if (now) path(s, Math.max(0, now - 260), now, { color: C.gold, w: 3, a: .5 });
      for (const q of G.ghosts) if (q.k > now && !(G.fly && G.fly.turn > .1 && G.fly.land.b === q.b)) { // where worlds will be when we get there
        const [x, y] = S(q.x, q.y), r = q.b.r * u; circle(x, y, r); g.fillStyle = 'rgba(255,244,220,.22)'; g.fill(); g.strokeStyle = C.cream; g.lineWidth = 2; g.setLineDash([5, 6]); g.stroke(); g.setLineDash([]); text(t_('byThen', { b: name(q.b.id) }), x, y + r + 15, { size: 12 });
      }
      if (stand) {
        const [x, y] = at(s, end), msg = s.end === 'goal' ? t_('there') : s.end === 'drift' ? t_('toSun', { b: name(G.level.drift.to) }) : s.end === 'land' ? t_('landsOn', { b: name(s.endBody) }) : s.end === 'bonk' ? t_(sys.byId[s.endBody].gas ? 'fallsInto' : 'bumps', { b: name(s.endBody) }) : s.end === 'lost' ? t_('drifts') : '', home = s.endBody === G.start.on && s.end === 'land';
        const early = G.level.photo && !win && s.end === 'land' && s.endBody === G.w.goal.body && Math.max(...G.ghosts.map((q) => q.k), 0) > 0 && !s.events.some((e) => e.i === pi) && !G.got.has(pi);
        if (early) { circle(x, y, 9); g.strokeStyle = C.coral; g.lineWidth = 3; g.stroke(); text(t_('noPhoto'), x, y - 26, { pill: C.cream, color: C.ink }); }
        if (msg && !home) { const q = space ? { x: 1e9, y: 1e9 } : G.shipPos(), [px, py] = S(q.x, q.y), L = 74 + 62 * G.v / G.level.max, below = !space && !G.walking && Math.abs(px + Math.cos(G.start.ang) * L - x) < 120 && Math.abs(py - Math.sin(G.start.ang) * L - y + 26) < 48; // make room for the force bubble
          circle(x, y, 8 + Math.sin(t * 5) * 2); g.strokeStyle = win ? C.gold : s.end === 'land' ? C.teal : C.coral; g.lineWidth = 3; g.stroke(); text(msg, Math.max(80, Math.min(W - 80, x)), Math.max(30, Math.min(H - 130, y + (below ? 30 : -26))), { pill: win ? C.gold : C.cream, color: C.ink }); }
      }
    }
    if (G.mode === 'stand' && !G.walking) { // which way is up, and how hard we push
      const p = G.shipPos(), [x, y] = S(p.x, p.y), a = -G.start.ang, k = G.v / G.level.max, L = 14 + 62 * k, d = 26, tx = x + Math.cos(a) * (d + L + 34), ty = y + Math.sin(a) * (d + L + 24);
      if (G.level.showUp) { const c = G.pos(G.start.on), [cx, cy] = S(c.x, c.y); circle(cx, cy, 5); g.fillStyle = C.gold; g.fill(); g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.strokeStyle = C.gold; g.lineWidth = 3; g.setLineDash([1, 8]); g.lineCap = 'round'; g.stroke(); g.setLineDash([]); } // up = away from the middle
      arrow(x + Math.cos(a) * d, y + Math.sin(a) * d, a, L, C.gold); text(G.force(G.v), tx, ty, { pill: C.cream, color: C.ink, size: 14 });
    }
    if (G.mode === 'steer') { // the wheel: which way the nose points and how much faster we go
      const [x, y] = at(s, 0), a = -Math.atan2(s.VY[0], s.VX[0]), L = 30 + 70 * (G.boost - .7); arrow(x + Math.cos(a) * 40, y + Math.sin(a) * 40, a, L, C.gold); text(G.boostText(), x + Math.cos(a) * (L + 84), y + Math.sin(a) * (L + 74), { pill: C.cream, color: C.ink, size: 14 }); text(t_('timeWaits'), W / 2, H - 116, { size: 14, color: C.teal });
    }
    if (G.mode === 'stand') { if (G.skipTo) text(t_('waiting'), W / 2, H - 116, { size: 14, color: C.gold }); else if (G.paused) text(t_('timeWaits'), W / 2, H - 116, { size: 14, color: C.teal }); }
  };
  /** Say what things are: berries, the waiting rocket and, on the first journey, stardust. */
  function labels(u) {
    if (G.mode === 'after') return;
    const above = (id, ang, up, s, color) => { const p = G.pos(id), r = G.w.sys.byId[id].r + up, [x, y] = S(p.x + Math.cos(ang) * r, p.y + Math.sin(ang) * r); text(s, x + Math.cos(ang) * 22, y - Math.sin(ang) * 14, { size: 13, color }); };
    const first = G.w.items.findIndex((it, i) => it.kind === 'dust' && !G.got.has(i));
    G.w.items.forEach((it, i) => {
      if (G.got.has(i)) return;
      if (it.kind === 'berry') above(it.on, it.ang, 1.9 * O.world.berryScale(G.cam.h), t_(G.level.gem ? 'crystal' : 'berry'), G.level.gem ? '#c4f3ee' : '#ffb3a6');
      if (i === first && G.level.id === 'hop') { const p = Ph.itemAt(G.w.sys, it, G.viewT), [x, y] = S(p.x + G.off.x, p.y + G.off.y); text(t_('dust'), x, y + u + 14, { size: 12, color: C.gold }); }
    });
    for (const b of G.w.sys.bodies) if (b.rocket) above(b.id, b.rocket, 2.8, t_('yourRocket'), C.cream);
  }
  /** An arrow at the edge of the picture that points to the sun we want to reach. */
  function farAway(t) {
    const f = G.farSun(); if (!f || G.mode === 'after') return; const [x, y] = S(f.x, f.y); if (x > 0 && x < W && y > 0 && y < H) return;
    const wide = W > 1000, x0 = 70, x1 = W - 70, y0 = wide ? 90 : 260, y1 = H - (wide ? 150 : 270), cx = W / 2, cy = (y0 + y1) / 2, k = Math.min((x1 - cx) / Math.max(1, Math.abs(x - cx)), (y1 - cy) / Math.max(1, Math.abs(y - cy))), px = cx + (x - cx) * k, py = cy + (y - cy) * k, a = Math.atan2(y - cy, x - cx), n = 4 * Math.sin(t * 3);
    arrow(px + Math.cos(a) * (n - 14), py + Math.sin(a) * (n - 14), a, 26, C.gold); text(name(f.id), px - Math.cos(a) * 20, py + 30, { size: 15, color: C.gold });
  }
  function photoZone(it, click, t) {
    const b = G.w.sys.byId[it.with], q = G.pos(b.id), p = G.pos(b.p.id), a = Math.atan2(p.y - q.y, q.x - p.x), [x, y] = S(q.x, q.y), r = it.reach * ppu(), ok = !!click;
    g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a - it.half, a + it.half); g.closePath(); g.fillStyle = `rgba(255,209,102,${(ok ? .3 : .15) + Math.sin(t * 3) * .04})`; g.fill(); g.strokeStyle = C.gold; g.lineWidth = 2.5; g.setLineDash([7, 8]); g.stroke(); g.setLineDash([]);
    const lx = x + Math.cos(a) * (r + 24), ly = y + Math.sin(a) * (r + 24); text(t_('photoZone'), Math.max(56, Math.min(W - 56, lx)), Math.max(24, Math.min(H - 130, ly)), { size: 14, color: C.gold });
    if (ok && G.mode === 'stand') { const [cx, cy] = at(G.sim, click.k); g.fillStyle = C.cream; g.beginPath(); g.roundRect(cx - 12, cy - 8, 24, 17, 4); g.roundRect(cx - 5, cy - 12, 10, 6, 2); g.fill(); circle(cx, cy, 5); g.fillStyle = C.ink; g.fill(); text(t_('click'), cx, cy - 24, { pill: C.gold, color: C.ink }); }
  }
})();
