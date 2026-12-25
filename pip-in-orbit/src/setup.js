/* Turns a level definition into a playable system: bodies, items, goal. */
(function (root) {
  'use strict';
  const O = root.Orbit, Ph = O.physics;

  /** Simulation options for one launch. */
  O.leg = (w, start, t0, speed, got) => ({ sys: w.sys, start, t0, speed, got, items: w.items, goal: w.goal, drift: w.level.drift, horizon: w.level.horizon, bound: w.level.bound });

  /** Fly a level's reference solution. Steering in open space continues where the launch before it stopped. */
  O.flySolution = (w, got = null, landed) => {
    let last = null;
    return w.level.solution.map((s) => {
      const start = s.on ? { on: s.on, ang: s.ang } : Ph.steered(Ph.lastState(last), s.turn, s.boost), t0 = s.on ? s.at : last.t0 + (last.n - 1) * Ph.DT;
      last = Ph.simulate(O.leg(w, start, t0, s.speed, got)); if (got) { got = last.got; if (landed) landed(last, got); } return last;
    });
  };

  O.setup = (level) => {
    const w = { level, sys: Ph.makeSystem(level.bodies), items: [], goal: level.goal && { ...level.goal } };
    // Fly the reference solution first, then sprinkle stardust along it.
    const legs = O.flySolution(w);
    if (level.dust === false) { /* the very first steps have enough to look at */ }
    else if (level.drift && legs.length) { push(legs[0], .06, level.solution[0].on); push(legs[1], .92, legs[1].endBody); for (const it of w.items) it.grab = 2.6; }
    else if (legs.length > 1) legs.slice(0, 3).forEach((l) => push(l, .5, l.endBody));
    else if (legs.length) [.3, .55, .8].forEach((f) => push(legs[0], f, level.dustWith));
    // Stardust may travel along with a world, so it stays reachable however long you wait.
    function push(l, f, rot) {
      const k = Math.floor((l.n - 1) * f), x = l.X[k], y = l.Y[k], b = rot && w.sys.byId[rot];
      if (!b || !b.p) { w.items.push({ kind: 'dust', x, y }); return; }
      const t = l.t0 + k * Ph.DT, p = Ph.bodyAt(b.p, t), a = -(b.phase + b.w * t), c = Math.cos(a), s = Math.sin(a);
      w.items.push({ kind: 'dust', rot, x: (x - p.x) * c - (y - p.y) * s, y: (x - p.x) * s + (y - p.y) * c });
    }
    w.dust = w.items.length;
    const need = [];
    for (const g of level.ground || []) { need.push(w.items.length); w.items.push({ kind: 'berry', ground: true, ...g }); }
    if (level.photo) { need.push(w.items.length); w.items.push({ kind: 'photo', ...level.photo }); }
    if (w.goal && need.length) w.goal.need = need;
    w.legs = legs;
    return w;
  };
})(typeof window !== 'undefined' ? window : globalThis);
