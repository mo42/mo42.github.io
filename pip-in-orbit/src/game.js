/* Rules, flight and all input. Four arrows and space do everything:
   left/right walk, up/down set the launch force, space launches away from the ground.
   Between two suns time waits once, and the same keys steer: turn, slower/faster, fire.
   The worlds never stop moving, and the forecast is redrawn all the time. */
(function () {
  'use strict';
  const O = window.Orbit, Ph = O.physics, W = O.world, D = O.draw, snd = O.sound, DT = Ph.DT, t_ = O.t, name = O.name, text = O.text;
  const $ = (id) => document.getElementById(id), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const G = O.game = { mode: 'title', cam: { x: 0, y: 0, h: 20 }, off: { x: 0, y: 0 }, rings: false, step: 1, viewT: 0, got: new Set(), ghosts: [], time: 0, shake: 0, zoom: 1, speed: 1, v: 0, paused: false };
  let save = {}; try { save = JSON.parse(localStorage.getItem('orbit.save') || '{}'); } catch (e) { /* private mode */ }
  const store = () => { try { localStorage.setItem('orbit.save', JSON.stringify(save)); } catch (e) { /* private mode */ } };
  const TITLE = { id: 'title', pilot: 'pip', bodies: [{ id: 'Pebble', r: 4.2, mu: 90, look: 'meadow', props: ['tent', 'tree', 'flower', 'tree', 'mushroom', 'flower'] }, { id: 'Nib', r: 1, mu: 8, parent: 'Pebble', a: 8.6, phase: 1, look: 'sand' }], start: { on: 'Pebble', ang: 1.75 }, goal: null, solution: [] };

  /* ---------- where things are ---------- */
  // Seen "from" a body, everything shifts so that body stands still.
  const shift = (t) => { if (!G.frame) return { x: 0, y: 0 }; const b = G.w.sys.byId[G.frame], a = Ph.bodyAt(b, 0), q = Ph.bodyAt(b, t); return { x: a.x - q.x, y: a.y - q.y }; };
  const setTime = (t) => { G.viewT = t; G.off = shift(t); };
  G.pos = (id) => { const q = Ph.bodyAt(G.w.sys.byId[id], G.viewT); return { x: q.x + G.off.x, y: q.y + G.off.y }; };
  G.shipPos = () => { const b = G.pos(G.start.on), r = G.w.sys.byId[G.start.on].r + .9; return { x: b.x + Math.cos(G.start.ang) * r, y: b.y + Math.sin(G.start.ang) * r }; };
  const reframe = (s) => { if (!s) return; s.FX = new Float64Array(s.n); s.FY = new Float64Array(s.n); if (G.frame) for (let k = 0; k < s.n; k++) { const o = shift(s.t0 + k * DT); s.FX[k] = o.x; s.FY[k] = o.y; } };
  const now = () => Math.floor(G.fly.k);
  /** Is the player planning: on the ground, or between two suns with a hand on the wheel? */
  const planning = () => G.mode === 'stand' || G.mode === 'steer';
  const steered = () => Ph.steered(G.start, G.turn, G.boost);
  G.boostText = () => { const n = Math.round((G.boost - 1) * 100); return (n > 0 ? '+' : n < 0 ? '−' : '') + O.percent(Math.abs(n) / 100); };
  /** Does this flight get us further? (reach the goal, or land where something is still to be gathered) */
  const needs = () => ((G.w.goal && G.w.goal.need) || []).filter((i) => !G.got.has(i));
  G.good = (s) => s.end === 'goal' || s.end === 'drift' || (s.end === 'land' && needs().some((i) => G.w.items[i].on === s.endBody));

  /** Is a rocket waiting somewhere in this journey? */
  const parked = () => G.level.bodies.find((o) => o.rocket);
  /** What to visit next: worlds with a berry left, then the goal. */
  G.wanted = (id) => { const left = needs().filter((i) => G.w.items[i].kind === 'berry'); return left.length ? left.some((i) => G.w.items[i].on === id) : !!G.w.goal && G.w.goal.body === id; };
  /** The launch force as players see it: a share of the strongest push. (Physics: it sets the speed at liftoff.) */
  const force = G.force = (v) => O.percent(v / G.level.max);

  /* ---------- levels ---------- */
  function open(i) {
    const L = O.levels[i]; G.i = i; G.level = L; G.w = O.setup(L); W.load(G.w, L.sky || 0, L.sky2);
    Object.assign(G, { frame: L.frame || null, hops: 0, hint: null, zoom: 1, walking: null, after: null, hover: null, paused: false, speed: 1, v: L.max * (L.force || .6), quiet: false, atStart: { start: { ...L.start }, got: new Set() } });
    G.step = L.view > 100 ? 2 : 1;
    $('title').hidden = $('map').hidden = true; $('hud').hidden = false; $('result').hidden = true;
    story(); fold(innerWidth < 700);
    sayT = 0; $('say').classList.remove('on'); confetti.reset(); begin(0); home(); G.cam.h = G.view.h * 1.7; G.cam.x = G.view.x; G.cam.y = G.view.y; snd.tune('sky'); speedUI(); hud();
  }
  function story() { const L = G.level; if (L) { $('lname').textContent = text(L, 'name'); $('story').textContent = text(L, 'story'); $('teach').textContent = text(L, 'teach'); } }
  function home() { // frame the whole problem
    const L = G.level, b = [1e9, 1e9, -1e9, -1e9], add = (x, y, r) => { b[0] = Math.min(b[0], x - r); b[1] = Math.min(b[1], y - r); b[2] = Math.max(b[2], x + r); b[3] = Math.max(b[3], y + r); };
    for (const o of G.w.sys.bodies) { if (rootOf(o) !== G.w.sys.bodies[0]) continue; if (o.p && !L.frame && !o.p.p) add(0, 0, o.a + o.r + 2); else { const p = Ph.bodyAt(o, 0); add(p.x, p.y, o.r + 3); } }
    if (L.start.x !== undefined) add(L.start.x, L.start.y, 4); if (L.goal && L.goal.type === 'gate') add(L.goal.x, L.goal.y, 12); if (L.goal && L.goal.type === 'orbit' && !L.frame) add(0, 0, L.goal.max + 1);
    const far = L.frame || (L.goal && L.goal.type === 'gate'), wide = innerWidth > 1000;
    if (far) for (const s of G.w.legs) { reframe(s); for (let k = 0; k < s.n; k += 30) add(s.X[k] + s.FX[k], s.Y[k] + s.FY[k], 3); }
    // keep clear of the card (only where things sit in that corner), the buttons and the dock
    const beside = wide && (far || (b[2] - b[0]) / (innerWidth - 405) < (b[3] - b[1]) / (innerHeight - 140)), l = beside ? 385 : 20, top = !wide ? 140 : far ? 75 : 20, bot = wide ? 120 : 230, w = innerWidth - l - 20, v = innerHeight - top - bot;
    const u = Math.max((b[3] - b[1]) / v, (b[2] - b[0]) / w, L.view * .6 / v) * (far ? 1.02 : 1.08);
    G.view = { x: (b[0] + b[2]) / 2 - (l - 20) / 2 * u, y: (b[1] + b[3]) / 2 - (bot - top) / 2 * u, h: innerHeight * u };
  }
  const rootOf = (b) => b.p ? rootOf(b.p) : b;
  const farSun = G.farSun = () => G.level && G.level.drift ? G.w.sys.byId[G.level.drift.to] : null;
  /** Between two suns: show the ship and the whole system it is heading for. */
  function steerView() {
    const s = farSun(), p = G.start, wide = innerWidth > 1000; let r = 0; for (const b of G.w.sys.bodies) if (b.p === s) r = Math.max(r, b.a + b.r + 4);
    const x0 = Math.min(p.x - 14, s.x - r), x1 = Math.max(p.x + 14, s.x + r), y0 = Math.min(p.y - 14, s.y - r), y1 = Math.max(p.y + 14, s.y + r), top = wide ? 70 : 230, bot = wide ? 130 : 250;
    const u = Math.max((x1 - x0) / (innerWidth - 40), (y1 - y0) / Math.max(120, innerHeight - top - bot)); G.view = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 - (bot - top) / 2 * u, h: innerHeight * u };
  }
  /** Stand ready at world time t. Worlds keep moving between attempts. */
  function begin(t) {
    const a = G.atStart, space = !a.start.on; if (space) { t = a.t; if (G.frame) G.frame = null; } Object.assign(G, { start: { ...a.start }, got: new Set(a.got), fly: null, mode: space ? 'steer' : 'stand', turn: 0, boost: 1, paused: space, hint: null, skipTo: 0, zoom: 1, linger: 0 }); setTime(t); if (space) steerView(); else if (farSun()) snd.tune('sky'); forecast(); hud();
  }
  function forecast() { G.sim = Ph.simulate(O.leg(G.w, G.mode === 'steer' ? steered() : G.start, G.viewT, G.v, G.got)); reframe(G.sim); findGhosts(); }
  function findGhosts() { // where will the worlds be when we pass them?
    G.ghosts = []; const s = G.sim; if (!s) return; const from = G.fly ? now() : 0;
    for (const b of G.w.sys.bodies) if (b.p && b.id !== G.frame && !(b.id === G.start.on)) {
      let m = Infinity, mk = 0; for (let k = from; k < s.n; k += 5) { const q = Ph.bodyAt(b, s.t0 + k * DT), d = Math.hypot(q.x - s.X[k], q.y - s.Y[k]); if (d < m) { m = d; mk = k; } }
      if (m < b.soi && mk > from + 5) { const q = Ph.bodyAt(b, s.t0 + mk * DT); G.ghosts.push({ b, k: mk, x: q.x + s.FX[mk], y: q.y + s.FY[mk] }); }
    }
  }

  /* ---------- HUD ---------- */
  function fold(shut) { $('fold').setAttribute('aria-expanded', !shut); }
  function hud() {
    const L = G.level, on = G.mode === 'fly' || planning(), space = G.mode === 'steer'; if (!L || !G.w) return;
    let goal = text(L, 'goalText'); const count = (kind) => { const all = G.w.items.map((it, i) => it.kind === kind ? i : -1).filter((i) => i >= 0); return [all.filter((i) => G.got.has(i)).length, all.length]; };
    const row = (cls, sign, [n, of], what, note) => of ? `<p class="${cls}"><b aria-hidden="true">${sign.repeat(n)}<i>${sign.repeat(of - n)}</i></b> ${t_('count', { what, n, of })}${note}</p>` : '';
    $('tally').innerHTML = row(L.gem ? 'berries gems' : 'berries', L.gem ? '◆' : '●', count('berry'), t_(L.gem ? 'crystals' : 'berries'), '') + row('dust', '★', count('dust'), t_('stardust'), `<small>${t_('dustNote')}</small>`);
    if (count('berry')[1] && !needs().length) goal = t_((L.gem ? 'gems' : 'all') + (parked() ? 'ToRocket' : 'To'), { b: name(L.goal.body) }); if (L.photo && !needs().length) goal = t_('photoDone', { b: name(L.goal.body) }); if (space) goal = t_('steerGoal', { s: name(L.drift.to), b: name(L.goal.body) }); $('goal').textContent = goal;
    $('dock').hidden = !on; $('tools').hidden = $('card').hidden = G.mode === 'after'; $('walk').hidden = !planning(); $('walkWord').textContent = t_(space ? 'turn' : 'walk'); $('forceWord').textContent = t_(space ? 'pace' : 'force'); $('speeds').hidden = space;
    $('go').textContent = t_(G.mode === 'fly' ? 'bringBack' : space ? 'steer' : 'launch');
    $('bRings').setAttribute('aria-pressed', G.rings); $('bSound').setAttribute('aria-pressed', snd.on); $('bHint').hidden = !L.solution.length; if (G.hint) $('bHint').setAttribute('aria-pressed', 'true'); else $('bHint').removeAttribute('aria-pressed');
    $('frame').hidden = !G.frame || G.mode === 'after'; $('frame').textContent = G.frame ? t_('riding', { b: name(G.frame) }) : ''; gauge();
  }
  /** Write a text only if it changed, so the browser need not lay out the page again. */
  const put = (id, s) => { const e = $(id); if (e.textContent !== s) e.textContent = s; };
  function gauge() {
    const s = G.sim, space = G.mode === 'steer'; $('gauge').hidden = !s; if (!s) return; $('gauge').classList.toggle('plain', space || !!(G.fly && G.fly.quiet));
    if (space) { put('gText', t_('steering', { v: G.boostText() })); return; }
    if (G.fly && G.fly.quiet) { const f = farSun(), q = G.fly.ship; put('gText', t_('cruising', { b: name(f.id), v: Math.round(Math.hypot(f.x - q.x, f.y - q.y)) })); return; }
    const k = G.fly ? Math.min(s.n - 1, now()) : 0, t = s.t0 + k * DT, dom = G.fly ? Ph.dominant(G.w.sys, s.X[k], s.Y[k], t) : G.w.sys.byId[G.start.on]; let v, r; const q = Ph.bodyAt(dom, t); r = Math.hypot(s.X[k] - q.x, s.Y[k] - q.y); v = Math.hypot(s.VX[k] - q.vx, s.VY[k] - q.vy);
    const c = Ph.circular(dom, r), e = Ph.escape(dom, r); put('gText', G.fly ? t_('flying', { v: O.num(v), b: name(dom.id) }) : t_('launchForce', { v: force(G.v) })); put('z1', t_(G.fly ? 'sink' : 'fallBack')); put('z2', G.fly ? t_('climb') : ''); put('gCirc', G.fly ? t_('orbit', { v: O.num(c) }) : ''); put('gEsc', G.fly ? t_('escape', { v: O.num(e) }) : ''); const l = clamp(v / e / 1.4 * 100, 0, 100).toFixed(1) + '%', nd = $('needle').style; if (nd.left !== l) nd.left = l;
  }
  const speedUI = () => document.querySelectorAll('[data-s]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.s === G.speed));
  let sayT = 0, sayTop = false; function say(msg, secs = 2.6, top = false) { const e = $('say'); sayTop = top; e.classList.toggle('top', top); e.textContent = msg; e.classList.add('on'); sayT = secs; }

  /* ---------- flight ---------- */
  function shipAt(k) { const s = G.sim, i = clamp(Math.floor(k), 0, s.n - 1), j = Math.min(i + 1, s.n - 1), f = clamp(k - i, 0, 1), x = s.X[i] + s.FX[i], y = s.Y[i] + s.FY[i], x2 = s.X[j] + s.FX[j], y2 = s.Y[j] + s.FY[j]; return { x: x + (x2 - x) * f, y: y + (y2 - y) * f, vx: (x2 - x) / DT || s.VX[i], vy: (y2 - y) / DT || s.VY[i], i }; }

  const smooth = (v) => { v = clamp(v, 0, 1); return v * v * (3 - 2 * v); };
  /** Plan the touchdown: how much path is left above the ground, seen from the world we land on. */
  function planLanding() {
    const s = G.sim, F = G.fly, n = s.n - 1; F.land = null; if (!s.endBody || s.end === 'bonk') return;
    const b = G.w.sys.byId[s.endBody], q = {}, left = new Float32Array(s.n).fill(1e9); left[n] = 0; let px, py, high = 0, k = n;
    for (; k >= 0; k--) { // walk back from the ground until far away, or until the ship was still climbing
      Ph.bodyAt(b, s.t0 + k * DT, q); const x = s.X[k] - q.x, y = s.Y[k] - q.y, d = Math.hypot(x, y); if (k === n) F.ang = Math.atan2(y, x); else { left[k] = left[k + 1] + Math.hypot(x - px, y - py); if (d < high || left[k] > 60) break; } high = d; px = x; py = y;
    }
    F.land = { b, left, from: k + 1 }; F.turn = 0;
  }
  /** Distance still to go, or Infinity while the landing has not begun. */
  const toGround = () => { const F = G.fly, k = now(); if (!F.land || k < F.land.from) return Infinity; const l = F.land.left, a = l[k], b = l[Math.min(k + 1, l.length - 1)]; return a + (b - a) * (F.k - k); };
  /** The side of a world where the ship is or will touch down (keeps labels out of the way). */
  G.busySide = (id) => G.fly ? (G.fly.land && G.fly.land.b.id === id && G.fly.turn > .02 ? G.fly.ang : null) : G.start.on === id ? G.start.ang : null;
  const shipScale = () => Math.max(1, G.cam.h / 60);

  const CALM = .64; // everything in the sky moves this much slower than its natural clock
  /** How fast time runs: slowly on the ground, faster on long trips, gently near worlds. */
  function pace() {
    if (G.paused) return 0; if (G.skipTo) return 7; let r = G.speed * CALM; if (G.mode === 'stand') return r * .5;
    r *= G.level.drift ? 1.5 : clamp(G.sim.n * DT / 14, 1, 3); if (G.fly.d < G.fly.dom.r * 4) r *= .6;
    const d = toGround(); if (d < 60) { // brake: the closer to the ground, the slower the approach
      const l = G.fly.land.left, k = Math.min(now(), l.length - 2), v = Math.max(.1, (l[k] - l[k + 1]) / DT), sc = shipScale(); r = Math.min(r, Math.sqrt(sc * sc * .5 + 7 * sc * d) * Math.sqrt(G.speed) / v);
    }
    return r;
  }
  function launch() {
    if (G.mode === 'fly') { if (G.time - G.launchedAt > 1) { snd.fire(false); snd.play('remove'); begin(G.viewT); } return; } // a second press of space must not cancel by accident
    if (!planning() || G.walking) return; const space = G.mode === 'steer'; forecast(); const pip = G.level.pilot === 'pip', a = space ? Math.atan2(G.sim.VY[0], G.sim.VX[0]) : G.start.ang;
    G.paused = false; G.hint = null; G.skipTo = 0; G.mode = 'fly'; G.zoom = 1; G.launchedAt = G.time; G.fly = { k: 0, ev: 0, burn: pip ? 0 : 1, dust: 0, trail: 0, d: 1, dom: space ? farSun() : G.w.sys.byId[G.start.on], turn: 0, second: space, quiet: space }; planLanding(); fold(true);
    const p = G.fly.ship = shipAt(0); if (space) { snd.play('power'); return hud(); } W.pip.hop(); W.wobble(G.start.on); G.shake = .5; W.burst(p.x, p.y, 26, { on: G.start.on, dir: a + Math.PI, spread: 2, speed: 7, life: .8, size: 1.1, grow: 1.4, color: ['#fff4dc', '#ffe0b0', '#ffffff'], type: 2, a: .7 });
    snd.play(pip ? 'hop' : 'power'); hud();
  }
  function stepFlight(dt) {
    const F = G.fly, s = G.sim, at = shipAt(F.k); F.dom = Ph.dominant(G.w.sys, s.X[at.i], s.Y[at.i], s.t0 + at.i * DT); const p = G.pos(F.dom.id); F.d = Math.hypot(at.x - p.x, at.y - p.y);
    F.k = Math.min(s.n - 1, F.k + dt * pace() / DT); setTime(s.t0 + F.k * DT); const q = F.ship = shipAt(F.k);
    if (G.mode !== 'fly') return;
    while (F.ev < s.events.length && s.events[F.ev].k <= F.k) collect(s.events[F.ev++].i, q);
    if (farSun()) quiet(F, q);
    F.burn -= dt; F.trail += dt; const sc = shipScale(), left = toGround(), zone = 5 * sc + 3; F.turn += (smooth((zone - left) / (zone * .65)) - F.turn) * Math.min(1, dt * 7); F.brake = left < zone * .75 && F.turn > .45;
    snd.fire((F.burn > 0 || (F.brake && G.level.pilot !== 'pip')) && dt > 0); if (F.brake) touchdownDust(F, left, sc, dt);
    const a = Math.atan2(q.vy, q.vx);
    if (F.burn > 0 && dt) W.burst(q.x - Math.cos(a) * sc, q.y - Math.sin(a) * sc, 3, { dir: a + Math.PI, spread: .5, speed: 8 * sc, life: .7, size: 1.3 * sc, grow: 1.2, color: ['#ffb14a', '#ff8a5c', '#ffe9a8'], type: 0 });
    if (F.trail > .07 && F.turn < .15) { F.trail = 0; W.emit({ x: q.x, y: q.y, vx: (Math.random() - .5), vy: (Math.random() - .5), life: 1.4, size: .55 * sc, color: Math.random() < .5 ? '#ffd166' : '#fff4dc', type: 0 }); }
    if (F.k >= s.n - 1) return arrive();
    gauge();
  }
  /** Between the suns: the sky changes colour, the music calms down, and Pip notices the silence. */
  function quiet(F, q) {
    const a = G.w.sys.bodies[0], b = farSun(), reach = (s) => Math.max(...G.w.sys.bodies.filter((o) => o.p === s).map((o) => o.a)) + 12, da = Math.hypot(q.x - a.x, q.y - a.y), db = Math.hypot(q.x - b.x, q.y - b.y), was = F.quiet;
    F.quiet = da > reach(a) && db > reach(b); if (F.quiet === was) return; hud();
    if (F.quiet && !F.second) { snd.tune('calm'); say(t_('sayQuiet'), 4); } if (!F.quiet && F.second) { snd.tune('sky'); say(t_('sayArrive', { b: name(b.id) }), 3); }
  }
  /** Engine glow under the ship, and dust that slides away along the ground. */
  function touchdownDust(F, left, sc, dt) {
    const pip = G.level.pilot === 'pip', c = G.pos(F.land.b.id), ux = Math.cos(F.ang), uy = Math.sin(F.ang), r = F.land.b.r, gx = c.x + ux * r, gy = c.y + uy * r, close = clamp(1 - left / (3 * sc), 0, 1);
    if (Math.random() < dt * 26) W.emit({ on: F.land.b.id, x: F.ship.x - ux * .3 * sc, y: F.ship.y - uy * .3 * sc, vx: -ux * 4 * sc + (Math.random() - .5) * sc, vy: -uy * 4 * sc + (Math.random() - .5) * sc, life: .35, size: (pip ? .5 : 1) * sc, grow: .8, color: pip ? '#ffffff' : '#ffc37a', type: pip ? 2 : 0, a: .6 });
    if (Math.random() < dt * 34 * close) { const side = Math.random() < .5 ? -1 : 1, v = (1.5 + Math.random() * 2.5) * sc; W.emit({ on: F.land.b.id, x: gx - uy * side * .4 * sc, y: gy + ux * side * .4 * sc, vx: (-uy * side + ux * .22) * v, vy: (ux * side + uy * .22) * v, life: 1.1, size: .55 * sc, grow: 1.8, drag: 2.2, color: '#fff0d8', type: 2, a: .3 }); }
  }
  function collect(i, q) {
    const it = G.w.items[i]; G.got.add(i); snd.play(it.kind === 'photo' ? 'photo' : 'dust', 1 + G.fly.dust++ * .16); W.burst(q.x, q.y, 24, { speed: 8, life: 1.1, size: 1, color: ['#ffd166', '#ffe9a8', '#fff'], type: 1 });
    hud(); if (it.kind === 'photo') { flash(.12); say(t_('sayClick', { b: name(it.with) })); }
  }

  function arrive() {
    const s = G.sim, q = G.fly.ship; snd.fire(false);
    if (s.endBody) {
      const b = G.pos(s.endBody), a = G.landAng = Math.atan2(q.y - b.y, q.x - b.x);
      if (s.end === 'bonk') { W.wobble(s.endBody); G.shake = .8; W.burst(q.x, q.y, 26, { dir: a, spread: 2.6, speed: 6, life: .9, size: 1.3, grow: 1.3, color: ['#fff4dc', '#ffe0b0', '#fff'], type: 2, a: .75 }); }
      else { G.settle = 1; for (const side of [-1, 1]) W.burst(q.x, q.y, 6, { on: s.endBody, dir: a + side * 1.35, spread: .4, speed: 3, life: 1, size: .8, grow: 1.8, color: ['#fff4dc', '#ffe8c4'], type: 2, a: .3 }); }
    }
    if (s.end === 'drift') { G.atStart = { start: Ph.lastState(s), t: s.t0 + (s.n - 1) * DT, got: new Set(G.got) }; snd.play('add'); begin(0); return say(t_('saySteer', { b: name(G.level.goal.body) }), 9, true); }
    if (s.end === 'goal') { if (s.endBody) { snd.play('land', .8); W.pip.land(); } return win(); }
    if (s.end === 'land') {
      snd.play('land', .8); W.pip.land(); G.hops++; G.atStart = { start: { on: s.endBody, ang: G.landAng }, got: new Set(G.got) }; begin(s.t0 + s.n * DT);
      const it = G.w.items.findIndex((o, i) => o.kind === 'berry' && o.on === s.endBody && !G.got.has(i));
      if (it >= 0) G.walking = { to: G.w.items[it].ang, item: it }; G.linger = 1.1; if (it < 0) say(G.level.photo && !needs().length ? t_('sayPhoto') : G.level.photo && s.endBody === G.w.goal.body ? t_('sayNoPhoto') : t_('sayLand' + G.hops % 3, { b: name(s.endBody) }));
      return hud();
    }
    // Something funny went wrong. Show it, say why, and let them try again.
    const goal = G.w.goal, miss = goal && goal.type === 'land' && !needs().length && s.near.d < 1e6 ? s.near.d - G.w.sys.byId[goal.body].r : 0; let msg;
    if (s.end === 'bonk') { const hit = G.w.sys.byId[s.endBody]; snd.play('bonk'); snd.play('boing'); W.burst(q.x, q.y, 14, { speed: 7, life: 1, size: 1.2, color: ['#ffd166', '#ff9378'], type: 1 }); msg = t_(hit.hot ? 'sayHot' : hit.gas ? 'sayGas' : 'sayBump', { b: name(s.endBody) }); }
    else { snd.play('lost'); msg = t_(s.end === 'lost' ? 'sayLost' : 'sayRound'); }
    if (G.level.free) msg = t_('sayAgain'); else if (miss > .5 && miss < 12 && s.end !== 'bonk') msg += ' ' + t_('sayMissed', { b: name(goal.body), v: O.num(miss) });
    G.mode = 'oops'; G.oops = 1.5; say(msg, 4.5); hud();
  }

  function win() {
    const L = G.level, w = G.w, s = G.sim; G.mode = 'after'; G.hops++; G.hint = null; G.after = 0; snd.play('win');
    const dust = w.items.filter((it, i) => it.kind === 'dust' && G.got.has(i)).length, par = L.solution.filter((o) => o.on).length, thrift = G.hops <= par;
    const stars = () => [[true, text(L, 'goalText')], [dust === w.dust, w.dust ? t_('count', { what: t_('stardust'), n: dust, of: w.dust }) : t_('fun')], [thrift, t_('launches', { n: G.hops, of: par })]];
    const n = stars().filter((x) => x[0]).length; save[L.id] = Math.max(save[L.id] || 0, n); store();
    if (L.goal.type === 'orbit' || L.goal.type === 'leave') { // keep flying behind the card
      const e = s.n - 1; G.sim = Ph.simulate({ sys: w.sys, start: { x: s.X[e], y: s.Y[e], vx: s.VX[e], vy: s.VY[e] }, t0: s.t0 + e * DT, horizon: 120, bound: 400 }); reframe(G.sim); G.fly = { ...G.fly, k: 0, burn: 0 }; G.start = {};
    } else if (s.endBody) { G.start = { on: s.endBody, ang: G.landAng }; G.fly = null; }
    if (L.goal.type === 'gate') { flash(.3); snd.play('wind'); }
    G.say2 = L.after ? text(L, 'after') : null; snd.tune('sky'); hud();
    if (!calm) { const o = { particleCount: 70, spread: 75, startVelocity: 45, colors: ['#ffd166', '#ef7d62', '#8fe0dc', '#fff4dc'], shapes: ['star', 'circle'], scalar: 1.2 }; confetti({ ...o, origin: { x: .1, y: .9 }, angle: 60 }); confetti({ ...o, origin: { x: .9, y: .9 }, angle: 120 }); }
    setTimeout(() => {
      if (G.mode !== 'after' || G.level !== L) return; const last = G.i >= O.levels.length - 2;
      G.card = () => { $('rTitle').textContent = t_('won' + n); $('rFact').textContent = text(L, 'fact'); $('next').textContent = t_(last ? 'toPlayground' : 'next'); stars().forEach(([, txt], i) => { $('rStars').children[i].textContent = txt; }); };
      $('rStars').innerHTML = '<li></li>'.repeat(3); G.card(); $('result').hidden = false; $('next').focus({ preventScroll: true });
      stars().forEach(([ok], i) => { const li = $('rStars').children[i]; setTimeout(() => { if (ok) { li.className = 'won'; snd.play('star', 1 + i * .2); } }, 350 + i * 320); });
    }, 1500);
  }
  function flash(sec) { if (calm) return; $('flash').classList.add('on'); setTimeout(() => $('flash').classList.remove('on'), sec * 1000); }

  /* ---------- looking around ---------- */
  function pick(x, y) {
    const w = D.toWorld(x, y); for (const b of G.w.sys.bodies) { const q = G.pos(b.id); if (Math.hypot(w.x - q.x, w.y - q.y) < Math.max(b.r, G.cam.h * .015)) return { type: 'body', id: b.id }; }
    return { type: 'space', ...w };
  }
  const ink = $('ink'), fingers = new Map(); let pan = null, moved = 0;
  ink.addEventListener('pointerdown', (e) => {
    if (G.mode === 'title') return; ink.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; if (fingers.size > 1) { pan = null; return; }
    G.hit = pick(e.clientX, e.clientY); pan = { x: e.clientX, y: e.clientY };
  });
  ink.addEventListener('pointermove', (e) => {
    const x = e.clientX, y = e.clientY;
    if (fingers.has(e.pointerId)) {
      const old = fingers.get(e.pointerId); if (fingers.size === 2) { const o = [...fingers].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(old[0] - o[0], old[1] - o[1]), b = Math.hypot(x - o[0], y - o[1]); zoomBy(a / Math.max(20, b)); }
      fingers.set(e.pointerId, [x, y]); moved += Math.abs(x - old[0]) + Math.abs(y - old[1]); if (fingers.size > 1) return;
      if (pan) { const u = G.cam.h / innerHeight; G.view.x -= (x - pan.x) * u; G.view.y += (y - pan.y) * u; if (wideView()) { G.cam.x -= (x - pan.x) * u; G.cam.y += (y - pan.y) * u; } pan = { x, y }; }
    } else if (e.pointerType === 'mouse') { G.mouse = [x, y]; sense(); }
  });
  function sense() { // what is under the pointer? (things move, so ask again every frame)
    if (!G.mouse || pan || !G.level || farSun() || (G.mode !== 'stand' && G.mode !== 'fly')) { G.hover = null; return; }
    G.hover = pick(...G.mouse); ink.className = G.hover.type === 'body' ? 'point' : '';
  }
  const up = (e) => { fingers.delete(e.pointerId); if (G.hit && G.hit.type === 'body' && moved < 6 && !farSun() && (G.mode === 'stand' || G.mode === 'fly')) ride(G.hit.id); G.hit = null; pan = null; };
  ink.addEventListener('pointerup', up); ink.addEventListener('pointercancel', up); ink.addEventListener('pointerleave', () => { G.mouse = null; }); ink.addEventListener('contextmenu', (e) => e.preventDefault());
  const wideView = planning;
  const zoomBy = (k) => { if (wideView()) G.view.h = clamp(G.view.h * k, 14, 420); else G.zoom = clamp(G.zoom * k, .35, 4); };
  ink.addEventListener('wheel', (e) => { e.preventDefault(); if (G.mode === 'title') return; const k = Math.exp(clamp(e.deltaY, -120, 120) * .0014); if (wideView()) { const w = D.toWorld(e.clientX, e.clientY); G.view.x += (w.x - G.view.x) * (1 - k); G.view.y += (w.y - G.view.y) * (1 - k); } zoomBy(k); }, { passive: false });
  function ride(id) { // only makes sense for things that move
    const b = G.w.sys.byId[id]; if (!b.p) { if (G.frame) ride(G.frame); return; } G.frame = G.frame === id ? null : id; setTime(G.viewT); reframe(G.sim); reframe(G.hint); if (G.fly) G.fly.ship = shipAt(G.fly.k); findGhosts(); snd.play('open'); hud(); if (G.frame) say(t_('sayRide', { b: name(id) }), 3.6);
  }
  function restart() { if (!planning() && G.mode !== 'fly') return; const far = farSun(); snd.tune('sky'); snd.fire(false); snd.play('remove'); G.hops = 0; G.walking = null; G.atStart = { start: { ...G.level.start }, got: new Set() }; begin(G.viewT); if (far) home(); }

  /** Look for a forgiving launch in the next while, let time run up to it, then hold time still. */
  function hint() {
    if (G.mode === 'fly' || G.walking) return say(t_('sayAskLater')); if (G.mode === 'steer') return steerHint(); if (G.mode !== 'stand') return;
    if (G.hint || G.skipTo) { G.hint = null; G.skipTo = 0; G.paused = false; return hud(); }
    const L = G.level, R = Math.random, t0 = G.viewT, begun = performance.now(); let best = null, score = -1;
    const fly = (o) => Ph.simulate(O.leg(G.w, { on: G.start.on, ang: o.ang }, o.at, o.speed, G.got));
    for (let ms = 0; ms < (best ? 450 : 1500); ms = performance.now() - begun) { // hard to find? look longer and further ahead
      const o = { at: t0 + R() * (ms < 450 ? 18 : 40), ang: G.start.ang + (R() - .5) * 6.28, speed: L.max * (.2 + R() * .8) }, s = fly(o); if (!G.good(s)) continue;
      let c = R(); for (let i = 0; i < 8; i++) if (G.good(fly({ at: o.at, ang: o.ang + (R() - .5) * .12, speed: Math.min(L.max, o.speed + (R() - .5) * .3) }))) c++; if (c > score) { score = c; best = o; }
    }
    if (!best) { // nothing soon: go back to the first moment, where we know a good one
      const f = L.solution[0]; if (G.start.on !== f.on || G.hops) return say(t_('sayNoHint'), 4); restart(); setTime(0); best = f;
    }
    G.advice = best; G.skipTo = Math.max(best.at, G.viewT + .01); snd.play('open'); hud();
  }
  /** Between two suns time is already waiting: only look for a good correction. */
  function steerHint() {
    if (G.hint) { G.hint = null; return hud(); } const D = G.level.drift, R = Math.random, begun = performance.now(), fly = (o) => Ph.simulate(O.leg(G.w, Ph.steered(G.start, o.turn, o.boost), G.viewT, 0, G.got)); let best = null, score = -1;
    for (let ms = 0; ms < (best ? 450 : 1500); ms = performance.now() - begun) {
      const o = { turn: (R() * 2 - 1) * D.turn, boost: 1 + (R() * 2 - 1) * D.boost }; if (!G.good(fly(o))) continue;
      let c = R(); for (let i = 0; i < 8; i++) if (G.good(fly({ turn: clamp(o.turn + (R() - .5) * .06, -D.turn, D.turn), boost: o.boost + (R() - .5) * .05 }))) c++; if (c > score) { score = c; best = o; }
    }
    if (!best) return say(t_('sayNoSteer'), 4); G.advice = best; G.hint = fly(best); reframe(G.hint); snd.play('open'); const keep = G.boost; G.boost = best.boost; say(t_('saySteerHint', { v: G.boostText() }), 9, true); G.boost = keep; hud();
  }
  function showHint() {
    const o = G.advice; setTime(G.skipTo); G.skipTo = 0; G.paused = true; G.hint = Ph.simulate(O.leg(G.w, { on: G.start.on, ang: o.ang }, G.viewT, o.speed, G.got)); reframe(G.hint); snd.play('add');
    say(t_('sayHint', { v: force(o.speed) }), 9, true); hud();
  }

  /* ---------- buttons & keys ---------- */
  const keys = {};
  document.querySelectorAll('[data-k]').forEach((b) => { const set = (on) => { keys[b.dataset.k] = on; b.classList.toggle('down', on); }; b.addEventListener('pointerdown', () => set(true)); for (const e of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(e, () => set(false)); b.addEventListener('contextmenu', (e) => e.preventDefault()); });
  $('go').onclick = launch; $('clear').onclick = restart; $('bHint').onclick = hint; $('bRings').onclick = () => { G.rings = !G.rings; snd.play('click'); hud(); }; $('bSound').onclick = () => { snd.toggle(); hud(); }; $('bMap').onclick = () => map(true); $('fold').onclick = () => fold($('fold').getAttribute('aria-expanded') === 'true');
  $('frame').onclick = () => ride(G.frame);
  $('speeds').onclick = (e) => { const s = e.target.dataset.s; if (!s) return; G.speed = +s; speedUI(); };
  $('play').onclick = () => { snd.play('click'); const i = O.levels.findIndex((l) => !l.free && !save[l.id]); open(i < 0 ? 0 : i); }; $('toMap').onclick = () => { snd.tune('calm'); map(true); }; $('closeMap').onclick = () => map(false);
  $('again').onclick = () => { snd.play('click'); open(G.i); }; $('next').onclick = () => { snd.play('click'); open(Math.min(G.i + 1, O.levels.length - 1)); };
  const COL = { meadow: '#a9d994', lakes: '#9fd6b8', sand: '#f0d09b', plum: '#b99bcb', mint: '#aee3d0', rose: '#f5bdb0', ocean: '#8fc8e2', giant: '#efcda0', rock: '#b9a99a' };
  function map(on) {
    snd.play('open'); $('map').hidden = !on; snd.fire(false); if (!on) return; journeys();
    $('levels').querySelector('button').focus({ preventScroll: true });
  }
  function journeys() {
    $('levels').innerHTML = '';
    O.levels.forEach((l, i) => { const li = document.createElement('li'), b = document.createElement('button'), n = save[l.id] || 0; const goal = l.bodies.find((o) => o.id === (l.goal && l.goal.body || l.start.on)); if (l.chapter) { const h = document.createElement('li'); h.className = 'chapter'; h.innerHTML = `<h3>${t_(l.chapter)}</h3>`; $('levels').append(h); } b.innerHTML = `<span class="orb" style="background:${COL[goal.look]}">${l.free ? '∞' : i + 1}</span><span>${text(l, 'name')}<small${l.free ? '' : ` role="img" aria-label="${t_('ofStars', { n })}"`}>${l.free ? t_('freeFlight') : '★'.repeat(n) + '☆'.repeat(3 - n)}</small></span>`; b.onclick = () => { snd.play('click'); open(i); }; li.append(b); $('levels').append(li); });
  }
  /** Switch every text on the page, at any moment. */
  function setLang(l) {
    O.lang = l; document.documentElement.lang = O.words[l].code;
    document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t_(e.dataset.t); });
    document.querySelectorAll('[data-tip]').forEach((e) => { const s = t_(e.dataset.tip); e.setAttribute('aria-label', s); if (e.id === 'gauge') e.title = s; });
    document.querySelectorAll('.langs button').forEach((b) => b.setAttribute('aria-pressed', b.lang === O.words[l].code));
    if (!$('map').hidden) journeys(); story(); if (G.level) hud(); if (!$('result').hidden) G.card(); sayT = 0; $('say').classList.remove('on');
  }
  document.querySelectorAll('.langs').forEach((box) => { for (const [l, w] of Object.entries(O.words)) { const b = document.createElement('button'); b.textContent = w.label; b.lang = w.code; b.onclick = () => { snd.play('click'); setLang(l); save.lang = l; store(); }; box.append(b); } });
  setLang(O.words[save.lang] ? save.lang : O.guessLang(navigator.languages));
  // after a mouse click the keyboard belongs to the game again, so space launches
  $('hud').addEventListener('click', (e) => { if (e.detail && document.activeElement) document.activeElement.blur(); });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const onUI = e.target.closest && e.target.closest('button,input');
    if (e.key === 'Escape') return map($('map').hidden && G.mode !== 'title'); if (!$('map').hidden || G.mode === 'title' || G.mode === 'after') return;
    if (e.key.startsWith('Arrow')) { e.preventDefault(); keys[e.key] = true; }
    if (e.key === ' ' && !(onUI && e.target.id !== 'go')) { e.preventDefault(); if (!e.repeat) launch(); } const k = e.key.toLowerCase();
    if (k === 'g') $('bRings').click(); if (k === 'h') hint(); if (k === 'r') restart(); if (k === 'm') $('bSound').click();
  });
  addEventListener('keyup', (e) => { keys[e.key] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  addEventListener('resize', () => { still = 0; W.resize(); D.resize(); if (G.level && G.mode !== 'title') home(); }); document.addEventListener('pointerdown', () => { if (!snd.song) snd.tune(G.mode === 'title' ? 'calm' : 'sky'); }, { once: true });

  /* ---------- every frame ---------- */
  function walk(dt) {
    let dir = 0; const b = G.w.sys.byId[G.start.on]; if (G.settle > .1) return 0; // finish landing first
    if (G.walking) { const d = Math.atan2(Math.sin(G.walking.to - G.start.ang), Math.cos(G.walking.to - G.start.ang)), st = 3.4 / b.r * dt; dir = Math.sign(d); if (Math.abs(d) <= st) { G.start.ang = G.walking.to; G.got.add(G.walking.item); const p = G.shipPos(); W.burst(p.x, p.y, 34, { speed: 7, life: 1.2, size: 1, color: G.level.gem ? ['#8fe0dc', '#c9b8ff', '#fff'] : ['#e5484d', '#ff9378', '#fff'], type: 0 }); snd.play('berry'); W.pip.hop(); G.cheer = 1.4; const n = G.w.goal.need.filter((i) => !G.got.has(i)).length; say(n ? t_(G.level.gem ? 'sayCrystal' : 'sayBerry', { n }) : t_(parked() ? 'sayAllRocket' : 'sayAll', { b: name(G.w.goal.body) })); G.walking = null; G.atStart = { start: { ...G.start }, got: new Set(G.got) }; hud(); } else G.start.ang += dir * st; }
    else { // a tap nudges, holding speeds up
      dir = (keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0); const lift = (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0);
      G.heldW = dir ? Math.min(1, (G.heldW || 0) + dt * 1.6) : 0; G.heldV = lift ? Math.min(1, (G.heldV || 0) + dt * 1.6) : 0;
      G.start.ang += dir * (.25 + G.heldW) * 2.6 / b.r * dt; const was = G.v, top = G.level.max; G.v = clamp(G.v + lift * (.08 + .4 * G.heldV) * top * dt, top * .1, top); 
      if (G.hint && !dir && !lift) { // close to the advice? settle exactly on it
        const o = G.advice, da = Math.atan2(Math.sin(o.ang - G.start.ang), Math.cos(o.ang - G.start.ang)); if (Math.abs(da) * b.r < .8) G.start.ang += da * Math.min(1, dt * 12); if (Math.abs(o.speed - G.v) < top * .035) G.v += (o.speed - G.v) * Math.min(1, dt * 12);
      }
      if (Math.floor(was / top * 24) !== Math.floor(G.v / top * 24)) snd.play('aim', .7 + G.v / top * .8);
    }
    G.atStart.start.ang = G.start.ang;
    if (dir && (G.stepT = (G.stepT || 0) + dt) > .22) { G.stepT = 0; snd.play('tick', .6); } return dir;
  }
  /** Steering in open space: the walking keys turn the ship, the force keys make it slower or faster. */
  function steer(dt) {
    const D = G.level.drift, dir = (keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0), lift = (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0), was = G.turn * 30 + G.boost * 40;
    G.heldW = dir ? Math.min(1, (G.heldW || 0) + dt * 1.2) : 0; G.heldV = lift ? Math.min(1, (G.heldV || 0) + dt * 1.2) : 0;
    G.turn = clamp(G.turn + dir * (.06 + .3 * G.heldW) * dt, -D.turn, D.turn); G.boost = clamp(G.boost + lift * (.05 + .2 * G.heldV) * dt, 1 - D.boost, 1 + D.boost);
    if (G.hint && !dir && !lift) { const o = G.advice, k = Math.min(1, dt * 12); if (Math.abs(o.turn - G.turn) < .04) G.turn += (o.turn - G.turn) * k; if (Math.abs(o.boost - G.boost) < .03) G.boost += (o.boost - G.boost) * k; }
    if (Math.floor(was) !== Math.floor(G.turn * 30 + G.boost * 40)) snd.play('aim', .8 + G.boost * .4); return dir || lift;
  }
  let lastT = 0;
  let still = 0;
  /** Is something moving quickly, or is the player doing something? Then draw smoothly, else save power. */
  const lively = () => G.mode === 'fly' || G.mode === 'oops' || (G.mode === 'after' && G.after < 6) || (planning() && (keys.ArrowLeft || keys.ArrowRight || keys.ArrowUp || keys.ArrowDown || G.walking || G.skipTo || G.settle > 0 || G.cheer > 0 || G.linger > 0 || pan || Math.abs(G.cam.h / G.view.h - 1) > .01));
  function tick(ms) {
    requestAnimationFrame(tick); if (G.manual || ms - lastT < (lively() ? 10.5 : 27)) return; // at most 60 to 90 pictures a second, half of that while little happens
    const dt = Math.min(.05, (ms - lastT) / 1000 || .016); lastT = ms;
    if ($('map').hidden) still = 0; else if (still++ > 2) return; // the journey list covers the game: leave the last picture standing
    sense(); advance(dt);
  }
  const hopping = () => G.level && G.level.pilot === 'pip';
  function advance(dt, draw = true) {
    const t = G.time += dt, pip = W.pip, rk = W.rocket; let ship = null, dir = 0, target = G.view;
    if (G.mode === 'title') { G.viewT = t * .4; const a = innerWidth > innerHeight; target = { x: a ? -5.2 : 0, y: a ? .6 : 5.4, h: a ? 17 : 27 }; }
    const busy = !$('map').hidden; if (busy && G.mode !== 'title' && !G.manual) dt = 0;
    if (G.mode === 'stand') { const h = dt * pace(); if (G.skipTo && G.viewT + h >= G.skipTo) showHint(); else setTime(G.viewT + h); dir = walk(dt); if (dt) forecast(); gauge(); }
    if (G.mode === 'steer') { if (steer(dt)) forecast(); else if (G.hint) forecast(); gauge(); }
    if ((G.mode === 'fly' || G.mode === 'after') && G.fly) stepFlight(dt);
    if (G.mode === 'oops') { G.oops -= dt; if (G.oops < 0) begin(G.viewT); }
    if (G.fly && G.fly.ship && !planning()) ship = G.fly.ship; if (G.mode === 'steer') ship = shipAt(0);
    if (ship && !wideView()) { const F = G.fly, goal = G.w.goal; let h = clamp(F.d * 3.1, Math.min(hopping() ? 30 : 36, G.view.h), G.view.h * .85); if (goal && goal.type === 'orbit' && F.dom.id === goal.body) h = Math.max(h, goal.max * 2.7); if (G.mode === 'after') h *= 1.1; if (F.land && F.turn) h += (Math.max(15, F.land.b.r * 6.5) - h) * F.turn; // come close for the touchdown
      const k = goal && goal.type === 'orbit' ? .55 : .2, c = G.pos(F.dom.id), asp = innerWidth / innerHeight; target = { x: ship.x + (c.x - ship.x) * k * clamp(h / F.d / 2, 0, 1), y: ship.y + (c.y - ship.y) * k * clamp(h / F.d / 2, 0, 1) - h * .03, h: h * G.zoom }; if (G.mode === 'after' && asp > 1) target.x += h * asp * .16;
    } else if (G.mode === 'after' && G.start.on && !ship) { const p = G.pos(G.start.on), r = G.w.sys.byId[G.start.on].r; target = { x: p.x + (innerWidth > innerHeight ? r * 2.2 : 0), y: p.y, h: r * 6.5 }; }
    if (G.mode === 'stand' && (G.linger > 0 || G.walking)) { G.linger -= dt; const b = G.w.sys.byId[G.start.on], p = G.pos(b.id); target = { x: p.x, y: p.y, h: Math.max(15, b.r * 6.5) }; } // stay for the landing and the berries
    const e = 1 - Math.exp(-dt * (G.mode === 'fly' ? 2.6 : pan ? 30 : 4)); G.cam.x += (target.x - G.cam.x) * e; G.cam.y += (target.y - G.cam.y) * e; G.cam.h += (target.h - G.cam.h) * e;
    G.shake = calm ? 0 : G.shake * Math.exp(-6 * dt); const sh = G.shake * G.cam.h * .012, base = { x: G.cam.x, y: G.cam.y }; G.cam.x += Math.sin(t * 71) * sh; G.cam.y += Math.cos(t * 83) * sh;

    // Pip and the rocket
    const L = G.mode === 'title' ? TITLE : G.level, hop = L.pilot === 'pip', sc = shipScale(), settle = G.settle = Math.max(0, (G.settle || 0) - dt * 1.6), sink = .3 * smooth(settle); G.cheer = Math.max(0, (G.cheer || 0) - dt); pip.root.visible = hop || (G.mode === 'after' && !G.fly && !L.free); rk.root.visible = !hop || !!(L.bodies.some((o) => o.rocket)); rk.flame.visible = false; rk.root.scale.setScalar(sc); pip.root.scale.setScalar(1);
    const stand = (o, on, ang, lift = 0) => { const b = G.pos(on), r = G.w.sys.byId[on].r + lift; o.position.set(b.x + Math.cos(ang) * r, b.y + Math.sin(ang) * r, .25); o.rotation.z = ang - Math.PI / 2; };
    if (hop && rk.root.visible) { const b = L.bodies.find((o) => o.rocket); stand(rk.root, b.id, b.rocket, -.1); rk.root.scale.setScalar(1); }
    if (farSun() && ship) { const f = farSun(), o = G.w.sys.bodies[0], a = Math.hypot(ship.x - o.x, ship.y - o.y), b = Math.hypot(ship.x - f.x, ship.y - f.y); W.mixSky(smooth((a / (a + b) - .25) / .5)); } else if (farSun() && G.mode === 'stand') W.mixSky(farSun() === rootOf(G.w.sys.byId[G.start.on]) ? 1 : 0);
    if (ship && (G.mode !== 'after' || G.fly)) {
      const a = Math.atan2(ship.vy, ship.vx); const o = hop ? pip.root : rk.root, spin = G.mode === 'oops' ? (1.5 - G.oops) : 0, turn = G.fly ? G.fly.turn || 0 : 0;
      const heading = (from) => { if (!turn) return from; const up = G.fly.ang - Math.PI / 2; return from + Math.atan2(Math.sin(up - from), Math.cos(up - from)) * turn; }; // swing round until the feet point down
      if (hop) { o.position.set(ship.x, ship.y, .3); o.rotation.z = heading(a - Math.PI / 2 + Math.sin(t * 3) * .15) + spin * 9; pip.body.position.y = 0; o.translateY(-.8 * (1 - turn)); pip.animate(spin ? 'dizzy' : turn > .4 ? 'glide' : 'fly', t, dt); }
      else { o.position.set(ship.x, ship.y, .3); o.rotation.z = heading(a - Math.PI / 2) + Math.sin(t * 2.3) * .05 * turn * (1 - turn) * 4 + spin * 9; const big = sc + (Math.max(1, sc * .8) - sc) * turn; o.scale.setScalar(big); o.translateY(-1.2 * sc * (1 - turn)); rk.flame.visible = !!G.fly && (G.fly.burn > 0 || (G.mode === 'fly' && G.fly.brake)); const f = (G.fly && G.fly.burn > 0 ? 1 : .35 + .3 * clamp((G.fly ? toGround() : 0) / (4 * sc), 0, 1)) + Math.sin(t * 60) * .15 + Math.sin(t * 37) * .1; rk.flame.scale.set(f, f, f); if (spin && G.sim.endBody) { const b = Math.sin(spin * 2.1) * 3 * sc; o.position.x += Math.cos(G.landAng) * b; o.position.y += Math.sin(G.landAng) * b; } }
    } else if (G.start || L === TITLE) {
      const st = L === TITLE ? L.start : G.start, k = G.mode === 'stand' && (keys.ArrowUp || keys.ArrowDown) ? G.v / L.max : 0;
      if (hop && st.on) { stand(pip.root, st.on, st.ang, sink); pip.animate(settle > .35 ? 'glide' : G.mode === 'after' || G.cheer > 0 ? 'cheer' : dir ? 'walk' : k ? 'aim' : 'idle', t, dt, k, dir > 0 ? -1 : 1); }
      else if (st.on) {
        stand(rk.root, st.on, st.ang, -.1 + sink); rk.root.scale.setScalar(Math.max(1, sc * .8)); const give = Math.sin(settle * 9) * settle * .07, q = 1 - k * .16 + Math.sin(t * 40) * .012 * k - give; rk.g.scale.set(2 - q, q, 2 - q); // the legs give a little
        if (G.mode === 'after') { // Pip climbs out and hops down beside the rocket
          const out = clamp((G.after - .55) / .7, 0, 1), r = G.w.sys.byId[st.on].r; pip.root.visible = out > 0; stand(pip.root, st.on, st.ang - 1.9 / r * smooth(out), .9 * (1 - out) + Math.sin(out * Math.PI) * .9); pip.root.scale.setScalar(.4 + .6 * smooth(out * 2)); pip.animate(out < 1 ? 'glide' : 'cheer', t, dt);
        }
      }
    }
    if (ship || !G.start || !G.start.on) rk.g.scale.set(1, 1, 1);
    rk.pilot.visible = !pip.root.visible; // Pip is either in the window or outside, never both
    if (G.mode === 'after' && G.after !== null) { G.after += dt; if (G.say2 && G.after > .7) { say(G.say2, 4); G.say2 = null; } if (Math.random() < dt * 5) W.emit({ x: G.cam.x + (Math.random() - .5) * G.cam.h * 1.5, y: G.cam.y + (Math.random() - .5) * G.cam.h, vy: .5, life: 1.6, size: G.cam.h * .025, color: '#ffd166', type: 1 }); }
    if (draw) W.render({ cam: G.cam, pos: G.pos, off: G.off, got: G.got, rings: G.rings && G.mode !== 'title', step: G.step, t, viewT: G.viewT, sys: G.w.sys, goal: G.w.goal, flying: G.mode === 'fly' }, dt);
    if (draw) D.frame(t); G.cam.x = base.x; G.cam.y = base.y;
    const sayEl = $('say'); if (sayT > 0) { sayT -= dt; const o = (pip.root.visible ? pip : rk).root.position, [x, y] = D.toScreen(o.x, o.y), w = sayEl.offsetWidth, h = sayEl.offsetHeight; sayEl.style.transform = sayTop ? `translate(${(innerWidth - w) / 2}px,${innerWidth > 1000 ? 76 : $('card').getBoundingClientRect().bottom + 10}px)` : `translate(${clamp(x + 34, 10, innerWidth - w - 10)}px,${clamp(y - h - 62, 80, innerHeight - h - 150)}px)`; if (sayT <= 0) sayEl.classList.remove('on'); }
  }
  // Tests set Orbit.game.manual = true and call advance(dt, draw) themselves
  Object.assign(G, { open, advance, launch, forecast, restart, keys });

  (async () => {
    snd.init(); await Promise.all([W.init($('world')), document.fonts.load('700 16px Grandstander').catch(() => {}), document.fonts.load('16px Andika').catch(() => {})]);
    G.w = O.setup(TITLE); W.load(G.w, 0); D.init(ink, G); G.cam.h = 26; document.body.classList.remove('loading'); G.ready = true; requestAnimationFrame(tick);
  })().catch((e) => { console.error(e); document.body.classList.remove('loading'); say(t_('say3d'), 1e9); });
})();
