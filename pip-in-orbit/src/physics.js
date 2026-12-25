/* Orbit physics: gravity from every body, bodies ride on circular rails.
   The planner and the flight share this code: the flight simply plays back the
   simulated path, so what you plan is exactly what you get. */
(function (root) {
  'use strict';
  const O = root.Orbit = root.Orbit || {};
  const DT = 1 / 60;
  const LIFT = 0.35;        // launch height above the ground
  const TOUCH = 0.2;        // distance above the ground that counts as contact
  const PICKUP = 1.25;      // how close you must fly to collect stardust

  /** Turn a level's body list into something we can query quickly. */
  function makeSystem(defs) {
    const bodies = defs.map((d) => ({ x: 0, y: 0, phase: 0, ...d }));
    const byId = {};
    bodies.forEach((b, i) => { b.i = i; byId[b.id] = b; });
    for (const b of bodies) {
      b.p = b.parent ? byId[b.parent] : null;
      if (b.p) {
        // Same formula the rings use: circular orbit speed v = sqrt(mu / r)
        b.w = Math.sqrt(b.p.mu / b.a ** 3) * (b.dir || 1);
        b.soi = b.near || b.a * Math.min(.45, Math.pow(b.mu / b.p.mu, 0.4));
      } else { b.w = 0; b.soi = Infinity; }
    }
    return { bodies, byId };
  }

  /** Position and velocity of a body at time t. Parents must come first in the list. */
  function bodyAt(b, t, out = {}) {
    if (!b.p) { out.x = b.x; out.y = b.y; out.vx = 0; out.vy = 0; return out; }
    bodyAt(b.p, t, out);
    const a = b.phase + b.w * t, c = Math.cos(a) * b.a, s = Math.sin(a) * b.a;
    out.x += c; out.y += s; out.vx -= s * b.w; out.vy += c * b.w;
    return out;
  }

  /** Which body's gravity matters most here? (children win inside their neighbourhood) */
  function dominant(sys, x, y, t) {
    let best = null, bestScore = -1, inner = null, innerR = Infinity;
    const q = {};
    for (const b of sys.bodies) {
      bodyAt(b, t, q);
      const d = Math.hypot(x - q.x, y - q.y);
      if (b.p) { if (d < b.soi && b.soi < innerR) { inner = b; innerR = b.soi; } }
      else { const g = b.mu / (d * d + 1e-6); if (g > bestScore) { bestScore = g; best = b; } }
    }
    return inner || best;
  }

  /** Items can hang still, hover over the far side of a moon, or travel along with a body (`rot`). */
  function itemAt(sys, it, t) {
    if (it.rot) {
      const b = sys.byId[it.rot], p = bodyAt(b.p, t), a = b.phase + b.w * t, c = Math.cos(a), s = Math.sin(a);
      return { x: p.x + it.x * c - it.y * s, y: p.y + it.x * s + it.y * c };
    }
    if (!it.with) return { x: it.x, y: it.y };
    const b = sys.byId[it.with], q = bodyAt(b, t), p = bodyAt(b.p, t), d = Math.hypot(q.x - p.x, q.y - p.y);
    return { x: q.x + (q.x - p.x) / d * it.dist, y: q.y + (q.y - p.y) / d * it.dist };
  }

  /** The photo zone: a wide fan behind a moon, on the side its planet never sees. */
  function inPhotoZone(sys, it, x, y, t) {
    const b = sys.byId[it.with], q = bodyAt(b, t), p = bodyAt(b.p, t), dx = x - q.x, dy = y - q.y, ox = q.x - p.x, oy = q.y - p.y, d = Math.hypot(dx, dy);
    return d < it.reach && dx * ox + dy * oy > d * Math.hypot(ox, oy) * Math.cos(it.half);
  }

  const circular = (b, r) => Math.sqrt(b.mu / r);
  const escape = (b, r) => Math.sqrt(2 * b.mu / r);

  /** Where does a flight begin? On the ground you inherit the motion of the world below you. */
  function startState(sys, start, t, speed) {
    if (!start.on) return { x: start.x, y: start.y, vx: start.vx, vy: start.vy };
    const b = sys.byId[start.on], q = bodyAt(b, t), c = Math.cos(start.ang), s = Math.sin(start.ang), r = b.r + LIFT, v = speed || 0;
    return { x: q.x + c * r, y: q.y + s * r, vx: q.vx + c * v, vy: q.vy + s * v };
  }

  /** A small correction in open space: turn the direction of flight, and slow down or speed up a little. */
  function steered(s, turn, boost) {
    const c = Math.cos(turn) * boost, n = Math.sin(turn) * boost;
    return { x: s.x, y: s.y, vx: s.vx * c - s.vy * n, vy: s.vx * n + s.vy * c };
  }
  /** Where a finished flight stopped, ready to fly on from there. */
  const lastState = (s) => { const k = s.n - 1; return { x: s.X[k], y: s.Y[k], vx: s.VX[k], vy: s.VY[k] }; };

  /**
   * Fly one launch.
   * o = { sys, start:{on,ang}|{x,y,vx,vy}, t0, speed, horizon, goal, items, got, bound }
   *   speed: launch speed, always straight up from the ground
   *   drift: { to, at, cone } ends a launch between two suns, `at` away from the sun `to` and roughly heading for it
   */
  function simulate(o) {
    const { sys, goal } = o, bodies = sys.bodies, nb = bodies.length;
    const steps = Math.ceil((o.horizon || 60) / DT);
    const X = new Float64Array(steps + 1), Y = new Float64Array(steps + 1);
    const VX = new Float64Array(steps + 1), VY = new Float64Array(steps + 1);
    const t0 = o.t0 || 0, s = startState(sys, o.start, t0, o.speed);
    let { x, y, vx, vy } = s;
    const events = [], got = new Set(o.got || []), q = {};
    const items = (o.items || []).map((it, i) => ({ ...it, i })).filter((it) => !it.ground && !got.has(it.i));
    const target = goal && goal.body ? sys.byId[goal.body] : null;
    let far = o.drift && o.start.on ? { ...o.drift, sun: sys.byId[o.drift.to] } : null; if (far && Math.hypot(far.sun.x - x, far.sun.y - y) < far.at) far = null; // already over there
    let near = { d: Infinity, k: 0 }, end = 'time', endBody = null, n = 0;
    let turn = 0, lastA = null, bestTurn = 0;
    let ax = 0, ay = 0, hit = null;
    const accel = (t) => {
      ax = 0; ay = 0; hit = null;
      for (let i = 0; i < nb; i++) {
        const b = bodies[i]; bodyAt(b, t, q);
        const dx = q.x - x, dy = q.y - y, d2 = dx * dx + dy * dy, d = Math.sqrt(d2), g = b.mu / (d2 * d);
        ax += dx * g; ay += dy * g;
        if (d < b.r + TOUCH) hit = b;
        if (b === target) {
          if (d < near.d) near = { d, k: n };
          if (goal.type === 'orbit') {
            const an = Math.atan2(-dy, -dx);
            if (d >= goal.min && d <= goal.max) {
              if (lastA !== null) {
                let da = an - lastA; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
                turn += da; bestTurn = Math.max(bestTurn, Math.abs(turn));
              }
              lastA = an;
            } else { turn = 0; lastA = null; }
          }
        }
      }
    };
    accel(t0);
    const ready = () => !(goal && goal.need) || goal.need.every((i) => got.has(i));
    for (n = 0; n <= steps; n++) {
      const t = t0 + n * DT;
      X[n] = x; Y[n] = y; VX[n] = vx; VY[n] = vy;
      for (const it of items) if (!got.has(it.i)) {
        let hit = false;
        if (it.kind === 'photo') hit = inPhotoZone(sys, it, x, y, t);
        else { const w = it.rot ? itemAt(sys, it, t) : it; hit = (w.x - x) ** 2 + (w.y - y) ** 2 < (it.grab || PICKUP) ** 2; }
        if (hit) { got.add(it.i); events.push({ type: 'item', k: n, i: it.i }); }
      }
      if (goal && ready()) {
        if (goal.type === 'orbit' && Math.abs(turn) >= 2 * Math.PI) { end = 'goal'; break; }
        if (goal.type === 'gate' && Math.hypot(x - goal.x, y - goal.y) < goal.r) { end = 'goal'; break; }
        if (goal.type === 'leave' && Math.hypot(x, y) > goal.r) { end = 'goal'; break; }
      }
      if (hit && n > 0) {
        endBody = hit.id;
        if (goal && (goal.type === 'land' || goal.type === 'home') && hit === target && ready()) end = 'goal';
        else end = hit.hot || hit.gas ? 'bonk' : 'land'; // too hot, or nothing to stand on
        break;
      }
      if (far) {
        const dx = far.sun.x - x, dy = far.sun.y - y, d = Math.hypot(dx, dy);
        if (d < far.at && vx * dx + vy * dy > d * Math.hypot(vx, vy) * Math.cos(far.cone)) { end = 'drift'; break; }
      }
      if (Math.hypot(x, y) > (o.bound || 200)) { end = 'lost'; break; }
      if (n === steps) break;
      vx += ax * DT / 2; vy += ay * DT / 2; x += vx * DT; y += vy * DT;
      n++; accel(t + DT); n--;
      vx += ax * DT / 2; vy += ay * DT / 2;
    }
    n = Math.min(n, steps);
    return { X, Y, VX, VY, n: n + 1, t0, dt: DT, events, end, endBody, got, near, turn: bestTurn, start: s, speed: o.speed || 0 };
  }

  O.physics = { DT, LIFT, TOUCH, PICKUP, makeSystem, bodyAt, itemAt, inPhotoZone, dominant, circular, escape, startState, steered, lastState, simulate };
})(typeof window !== 'undefined' ? window : globalThis);
