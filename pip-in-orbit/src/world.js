/* Everything you see in 3D: sky, tiny painted planets, Pip, the rocket, particles
   and the gravity rings. Knows nothing about rules; game.js tells it where things are. */
(function () {
  'use strict';
  const O = window.Orbit, T = window.THREE, TAU = Math.PI * 2, A = window.ASSETS;
  const FOV = 24, col = (h) => new T.Color(h);
  const rng = (seed) => { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 >>> 0) / 4294967296); };
  const hash = (str) => [...str].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);

  // Painted looks: base wash, blots, glow around the world, rock tint
  const LOOKS = {
    meadow: { base: '#8fc98b', blots: ['#a9d994', '#74b58a', '#c7e3a1', '#5fa587'], glow: '#c9f2c0', rock: '#8a7a63' },
    lakes: { base: '#8fc98b', blots: ['#7cc3e6', '#74b58a', '#6db6de', '#a9d994', '#8fd0ee'], glow: '#c9f2e0', rock: '#8a7a63' },
    sand: { base: '#e9c891', blots: ['#f3dcae', '#d9ab74', '#f0d09b', '#c99868'], glow: '#ffe6b8', rock: '#c08a5c' },
    plum: { base: '#a183b8', blots: ['#b99bcb', '#8468a3', '#c9acd2', '#74589a'], glow: '#dcc0f0', rock: '#7a5f95' },
    mint: { base: '#8ed0c0', blots: ['#aee3d0', '#6cb6ac', '#c6ecd9', '#589e9b'], glow: '#c6fbea', rock: '#5f918d' },
    rose: { base: '#eba39c', blots: ['#f5bdb0', '#d98288', '#f8d0bd', '#c86f7d'], glow: '#ffd0c4', rock: '#b8686f' },
    ocean: { base: '#6fb0d4', blots: ['#8fd0a0', '#a6dba0', '#5a98c4', '#8fc8e2', '#7cc495'], glow: '#bfe8ff', rock: '#8a8f7a' },
    giant: { base: '#e2b184', blots: ['#efcda0', '#cf8f6c', '#f5dcb8', '#b97962'], glow: '#ffdcb0', stripes: true, rock: '#a0705a' },
    rock: { base: '#a99a8e', blots: ['#bdae9f', '#8d7f78', '#cbbdab', '#7d716e'], glow: '#d8cfe8', rock: '#8a7d74' },
    redsun: { base: '#ff9a76', blots: ['#ffb48a', '#f27a5e', '#ffc9a0', '#ea6a55'], glow: '#ff6a4a', sun: true },
    sun: { base: '#ffd35c', blots: ['#ffe38a', '#ffb84a', '#fff0b0', '#ffc04f'], glow: '#ffb03a', sun: true },
    bluesun: { base: '#bfe6ff', blots: ['#e2f6ff', '#9ad2fb', '#ffffff', '#aadcff'], glow: '#6fbcff', sun: true },
  };

  let renderer, scene, cam, sky, clouds, stars, field, gradient, glowTex, group, bodies = [], band, items = [], gate, pts, rim = 0, rim2 = null, skies = [0, 0];
  const W = O.world = { FOV, bodies: null };

  /* ---------- textures & materials ---------- */
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  const toon = (color, extra = {}) => new T.MeshToonMaterial({ color, gradientMap: gradient, ...extra });

  function planetTex(look, seed) {
    const R = rng(seed);
    return canvasTex(1024, 512, (g, w, h) => {
      g.fillStyle = look.base; g.fillRect(0, 0, w, h);
      const blot = (x, y, r, c, a) => { // layered see-through polygons, like watercolour drying
        for (let l = 0; l < 4; l++) {
          g.globalAlpha = a; g.fillStyle = c; g.beginPath();
          for (let i = 0; i <= 14; i++) { const an = i / 14 * TAU, q = r * (.72 + R() * .42); g[i ? 'lineTo' : 'moveTo'](x + Math.cos(an) * q * 1.35, y + Math.sin(an) * q); }
          g.fill();
        }
      };
      if (look.stripes) for (let y = 0; y < h; y += 26 + R() * 34) { g.globalAlpha = .55; g.fillStyle = look.blots[R() * look.blots.length | 0]; g.beginPath(); const hh = 12 + R() * 30; g.moveTo(0, y); for (let x = 0; x <= w; x += 32) g.lineTo(x, y + Math.sin(x / w * TAU * 3 + y) * 5); for (let x = w; x >= 0; x -= 32) g.lineTo(x, y + hh + Math.sin(x / w * TAU * 2 + y) * 6); g.fill(); }
      else for (let i = 0; i < 34; i++) blot(R() * w, h * (.08 + R() * .84), 22 + R() * 74, look.blots[R() * look.blots.length | 0], .2);
      g.globalAlpha = .1; for (let i = 0; i < 900; i++) { g.fillStyle = R() < .5 ? '#fff' : '#30425e'; g.fillRect(R() * w, R() * h, 2 + R() * 3, 2); }
    });
  }

  /* ---------- models ---------- */
  const cache = {};
  function model(name, tint) {
    const key = name + (tint || '');
    if (!cache[key]) {
      const raw = A.obj[name], g = new T.OBJLoader().setMaterials(new T.MTLLoader().parse(raw.mtl, '')).parse(raw.obj);
      cache[key] = toonify(g, tint);
    }
    return cache[key].clone();
  }
  function toonify(g, tint) {
    g.traverse((m) => {
      if (!m.isMesh) return;
      const conv = (o) => toon(tint && /rock|_defaultMat|alienBone/i.test(o.name) ? col(tint) : o.color, { side: T.DoubleSide, name: o.name });
      m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
    });
    const box = new T.Box3().setFromObject(g), c = box.getCenter(new T.Vector3());
    g.position.set(-c.x, -box.min.y, -c.z); const wrap = new T.Group(); wrap.add(g); return wrap;
  }
  async function loadGlbs() {
    const L = new T.GLTFLoader();
    await Promise.all(Object.entries(A.glb).map(async ([n, b64]) => {
      const g = await L.parseAsync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer, '');
      cache[n] = toonify(g.scene);
    }));
  }
  const PROPS = {
    tree: [['tree_default', 1.25], ['tree_fat', 1.4], ['tree_oak', 1.35], ['tree_cone', 1.25], ['tree_pineRoundA', 1.3]],
    flower: [['flower_redA', 2.6], ['flower_yellowB', 3], ['flower_purpleC', 3]], mushroom: [['mushroom_redGroup', 3], ['mushroom_red', 3.4]],
    cactus: [['cactus_tall', 1.7], ['cactus_short', 1.9]], tent: [['tent_detailedOpen', 1.9]],
    rocks: [['rocks', .17, 1], ['rocksTallOre', .16, 1]], crater: [['craterLarge', .22, 1], ['crater', .22, 1]],
    dish: [['satelliteDish', .19]], station: [['station', .22]],
  };

  function glow(color, size, opacity) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, blending: T.AdditiveBlending, transparent: true, opacity, depthWrite: false }));
    s.scale.setScalar(size); return s;
  }

  /** Asteroids are lumpy, but nowhere far from the radius the flight uses. */
  const clampK = (k) => Math.max(.8, Math.min(1.05, k));
  function lumpy(r, R) {
    const g = new T.SphereGeometry(r, 40, 26), p = g.attributes.position, v = new T.Vector3(), dents = Array.from({ length: 11 }, () => ({ d: new T.Vector3(R() - .5, R() - .5, R() - .5).normalize(), w: .35 + R() * .4, h: (R() - .72) * .5 }));
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let k = 1; for (const o of dents) k += o.h * Math.max(0, 1 - v.distanceTo(o.d) / o.w); v.multiplyScalar(r * clampK(k)); p.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals(); return g;
  }
  function makeBody(b, avoid) {
    const look = LOOKS[b.look], g = new T.Group(), R = rng(hash(b.id));
    const mat = look.sun ? new T.MeshBasicMaterial({ map: planetTex(look, hash(b.id)) }) : toon('#ffffff', { map: planetTex(look, hash(b.id)) });
    const ball = new T.Mesh(b.rock ? lumpy(b.r, R) : new T.SphereGeometry(b.r, 64, 40), mat); ball.rotation.set(.2, R() * 6, .15); g.add(ball);
    const halo = glow(look.glow, b.r * (look.sun ? 7 : 3.1), look.sun ? .75 : .5); halo.position.z = -b.r * .6; g.add(halo);
    let rays = null;
    if (look.sun) {
      rays = new T.Group(); const m = new T.MeshBasicMaterial({ color: look.glow, transparent: true, opacity: .5, depthWrite: false });
      for (let i = 0; i < 14; i++) { const l = b.r * (i % 2 ? .28 : .46), s = new T.Shape(); s.moveTo(-b.r * .1, 0); s.quadraticCurveTo(0, l * .3, 0, l); s.quadraticCurveTo(0, l * .3, b.r * .1, 0); const q = new T.Mesh(new T.ShapeGeometry(s), m); const a = i / 14 * TAU; q.position.set(Math.cos(a) * b.r * 1.08, Math.sin(a) * b.r * 1.08, 0); q.rotation.z = a - Math.PI / 2; rays.add(q); }
      g.add(rays);
    }
    if (b.ring) { const q = new T.Mesh(new T.RingGeometry(b.r * 1.35, b.r * 2, 64), new T.MeshBasicMaterial({ color: '#f7dcb4', transparent: true, opacity: .55, side: T.DoubleSide, depthWrite: false })); q.rotation.set(-1.2, .25, 0); g.add(q); }
    const taken = [...avoid];
    for (const p of b.props || []) {
      let a = 0; for (let i = 0; i < 40; i++) { a = R() * TAU; if (taken.every((t) => Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) * b.r > 1.7)) break; }
      taken.push(a); const [n, s, rock] = PROPS[p][R() * PROPS[p].length | 0], m = rock ? model(n, look.rock) : cache[n] ? cache[n].clone() : model(n);
      const k = s * (.85 + R() * .3) * Math.min(1.1, Math.max(.6, b.r / 4)); m.scale.setScalar(k); const hold = new T.Group(); hold.add(m); m.rotation.y = R() * 6;
      hold.position.set(Math.cos(a) * b.r * .985, Math.sin(a) * b.r * .985, (R() - .5) * .8); hold.rotation.z = a - Math.PI / 2; g.add(hold);
    }
    group.add(g); return { b, g, ball, rays, squash: 0, look };
  }

  /* ---------- Pip, a small astronaut with a long scarf ---------- */
  function makePip() {
    const root = new T.Group(), body = new T.Group(); root.add(body);
    const suit = toon('#fff6e6'), trim = toon('#f0a04b'), skin = toon('#ffd9bd'), ink = new T.MeshBasicMaterial({ color: '#33304f' }), gold = toon('#ffcf4a', { side: T.DoubleSide }), hair = toon('#e8a33d');
    const add = (geo, m, x, y, z, p = body) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; };
    add(new T.CapsuleGeometry(.27, .25, 6, 16), suit, 0, .62, 0); add(new T.BoxGeometry(.4, .46, .22), trim, 0, .68, -.28);
    add(new T.BoxGeometry(.2, .12, .05), trim, 0, .6, .26);
    const legs = [-1, 1].map((s) => { const l = new T.Group(); l.position.set(s * .15, .38, 0); add(new T.CapsuleGeometry(.09, .16, 4, 10), suit, 0, -.14, 0, l); const b = add(new T.SphereGeometry(.13, 12, 10), trim, 0, -.3, .04, l); b.scale.set(1, .65, 1.25); body.add(l); return l; });
    const arms = [-1, 1].map((s) => { const l = new T.Group(); l.position.set(s * .28, .78, 0); add(new T.CapsuleGeometry(.075, .2, 4, 10), suit, 0, -.15, 0, l); add(new T.SphereGeometry(.095, 12, 10), trim, 0, -.32, 0, l); body.add(l); return l; });
    const head = new T.Group(); head.position.y = 1.2; body.add(head);
    add(new T.SphereGeometry(.34, 24, 18), skin, 0, 0, 0, head);
    for (let i = 0; i < 7; i++) { const c = add(new T.SphereGeometry(.12, 10, 8), hair, Math.sin(i * 2.4) * .2, .25 + (i % 3) * .035, Math.cos(i * 2.4) * .16, head); c.scale.set(1, 1.2, 1); }
    const eyes = [-1, 1].map((s) => { const e = add(new T.SphereGeometry(.045, 10, 8), ink, s * .12, .0, .315, head); e.scale.set(1, 1.4, .5); return e; });
    [-1, 1].forEach((s) => add(new T.CircleGeometry(.05, 14), new T.MeshBasicMaterial({ color: '#ff9d8f', transparent: true, opacity: .8 }), s * .2, -.09, .305, head));
    const mouth = add(new T.TorusGeometry(.05, .013, 6, 12, Math.PI), ink, 0, -.08, .33, head); mouth.rotation.z = Math.PI;
    const glass = add(new T.SphereGeometry(.47, 28, 20), new T.MeshPhongMaterial({ color: '#cfefff', transparent: true, opacity: .22, shininess: 120, specular: '#ffffff', depthWrite: false }), 0, .03, 0, head); glass.renderOrder = 5;
    const collar = add(new T.TorusGeometry(.27, .085, 8, 24), gold, 0, .87, 0); collar.rotation.x = Math.PI / 2;
    const scarf = []; let p = body; for (let i = 0; i < 6; i++) { const s = new T.Group(); s.position.set(i ? -.2 : -.2, i ? 0 : .87, i ? 0 : -.12); add(new T.BoxGeometry(.22, .15 - i * .008, .035), gold, -.1, 0, 0, s); p.add(s); scarf.push(s); p = s; }
    const pose = { squash: 0, sv: 0 };
    return { root, body, head, eyes, land() { pose.sv = -3.2; }, hop() { pose.sv = 6; },
      animate(name, t, dt, k = 0, dir = 1) {
        pose.sv += (-220 * pose.squash - 13 * pose.sv) * dt; pose.squash += pose.sv * dt;
        let sq = pose.squash; const [L, R2] = arms, [l, r] = legs; let la = .25, ra = -.25, ll = 0, rl = 0, wind = .4, by = 0, tilt = 0;
        const s = Math.sin;
        if (name === 'idle') { sq += s(t * 2.4) * .025; la = .3 + s(t * 2.4) * .06; ra = -la; head.rotation.z = s(t * .7) * .1; if (t % 9 > 7.4) ra = 2.5 + s(t * 16) * .35; }
        if (name === 'walk') { ll = s(t * 13) * .7; rl = -ll; la = .3; ra = -.3; by = Math.abs(s(t * 13)) * .08; wind = .8; }
        if (name === 'aim') { sq -= .05 + k * .24; la = -.5 - k * .4; ra = -la; wind = .5; tilt = s(t * 30) * .03 * k; }
        if (name === 'fly') { la = -2.2 + s(t * 7) * .3; ra = 2.2 + s(t * 7 + 1) * .3; ll = s(t * 6) * .4; rl = -ll; wind = 1.6; sq += .06; }
        if (name === 'glide') { la = -1.5 + s(t * 5) * .14; ra = 1.5 + s(t * 5 + .6) * .14; ll = .16; rl = -.1; wind = 1.1; }
        if (name === 'cheer') { la = -2.6 + s(t * 14) * .3; ra = 2.6 - s(t * 14) * .3; by = Math.abs(s(t * 7)) * .5; wind = 1; }
        if (name === 'dizzy') { la = -1.6; ra = 1.6; ll = .5; rl = -.5; wind = 1.6; head.rotation.z = s(t * 9) * .35; }
        L.rotation.z = -la; R2.rotation.z = -ra; l.rotation.x = ll; r.rotation.x = rl; if (name === 'walk') { l.rotation.z = ll * .5; r.rotation.z = rl * .5; } else { l.rotation.z = r.rotation.z = 0; }
        body.scale.set(1 - sq * .6, 1 + sq, 1 - sq * .6); body.position.y = by; body.rotation.z = tilt;
        body.rotation.y += ((name === 'walk' ? .8 * dir : .12) - body.rotation.y) * Math.min(1, dt * 10);
        scarf.forEach((g, i) => { g.rotation.z = (i ? 0 : .5 - wind * .35) + s(t * (3 + wind * 3) - i * .9) * (.12 + wind * .1); });
        const shut = t % 3.7 < .12 ? .15 : 1.4; eyes.forEach((e) => { e.scale.y = shut; });
      } };
  }

  function makeRocket() {
    const root = new T.Group(), g = new T.Group(); root.add(g);
    const prof = [[0, .25], [.42, .25], [.56, .7], [.6, 1.2], [.5, 1.75], [.28, 2.25], [0, 2.55]].map((p) => new T.Vector2(...p));
    const pts = new T.SplineCurve(prof.slice(1)).getPoints(24); g.add(new T.Mesh(new T.LatheGeometry([prof[0], ...pts], 32), toon('#fff3dd')));
    const coral = toon('#ef7d62', { side: T.DoubleSide }); const nose = new T.Mesh(new T.LatheGeometry(pts.filter((p) => p.y > 1.8).map((p) => new T.Vector2(p.x * 1.03, p.y * 1.01)), 32), coral); g.add(nose);
    const fs = new T.Shape(); fs.moveTo(0, 0); fs.quadraticCurveTo(.55, -.1, .55, -.75); fs.quadraticCurveTo(.3, -.4, 0, -.35);
    for (let i = 0; i < 4; i++) { const f = new T.Mesh(new T.ExtrudeGeometry(fs, { depth: .08, bevelEnabled: false }), coral); const h = new T.Group(); f.position.set(.42, .85, -.04); h.add(f); h.rotation.y = i * Math.PI / 2; g.add(h); }
    const rim = new T.Mesh(new T.TorusGeometry(.27, .06, 10, 28), toon('#ffcf4a')); rim.position.set(0, 1.35, .55); g.add(rim);
    const pane = new T.Mesh(new T.CircleGeometry(.27, 28), new T.MeshBasicMaterial({ color: '#8fd4e8' })); pane.position.set(0, 1.35, .56); g.add(pane);
    const mini = new T.Group(); mini.position.set(0, 1.31, .57); g.add(mini);
    const c = (r, m, x, y, z) => { const o = new T.Mesh(new T.CircleGeometry(r, 18), new T.MeshBasicMaterial({ color: m })); o.position.set(x, y, z); mini.add(o); };
    c(.17, '#ffd9bd', 0, 0, .01); c(.09, '#e8a33d', -.06, .15, .02); c(.09, '#e8a33d', .07, .15, .02); c(.025, '#33304f', -.06, .01, .03); c(.025, '#33304f', .06, .01, .03);
    const flame = new T.Group(); [['#ff9a3d', .3, 1.3], ['#ffe28a', .17, .8]].forEach(([m, r, h], i) => { const f = new T.Mesh(new T.ConeGeometry(r, h, 16), new T.MeshBasicMaterial({ color: m, transparent: true, opacity: .92 })); f.rotation.z = Math.PI; f.position.set(0, .25 - h / 2, i * .15); flame.add(f); });
    const fl = glow('#ffae4a', 3.4, .8); fl.position.y = -.3; flame.add(fl); flame.visible = false; g.add(flame);
    g.position.y = 0; return { root, g, flame, pilot: mini };
  }

  function starGeo(r) { const s = new T.Shape(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + Math.PI / 2, q = i % 2 ? r * .52 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } s.closePath(); return new T.ExtrudeGeometry(s, { depth: r * .3, bevelEnabled: true, bevelSize: r * .12, bevelThickness: r * .12, bevelSegments: 3 }).center(); }

  W.berryScale = (h) => Math.max(1, h / 60); // still easy to spot from far away
  function makeItem(it, w) {
    const g = new T.Group(), spin = new T.Group(); g.add(spin);
    if (it.kind === 'dust') { spin.add(new T.Mesh(starGeo(.62), toon('#ffd45e', { emissive: '#b87a10', emissiveIntensity: .6 }))); g.add(glow('#ffc94d', 4.6, .6)); }
    if (it.kind === 'photo') { const m = toon('#fff3dd'), b = new T.Mesh(new T.BoxGeometry(1.7, 1.1, .6), m), l = new T.Mesh(new T.CylinderGeometry(.36, .36, .5, 24), toon('#33405f')), f = new T.Mesh(new T.BoxGeometry(.5, .25, .4), toon('#ef7d62')); l.rotation.x = Math.PI / 2; l.position.z = .4; f.position.set(-.4, .65, 0); spin.add(b, l, f); g.add(glow('#ffc94d', 7, .7)); }
    if (it.kind === 'berry' && w.level.gem) { // a light crystal: three tall prisms
      it.berries = new T.Group(); g.add(it.berries); const m = toon('#a9f0ea', { emissive: '#4a8fd0', emissiveIntensity: .55 });
      for (const [x, h, a] of [[0, 1.7, 0], [-.42, 1.05, .4], [.42, 1.2, -.36]]) { const c = new T.Group(), b = new T.Mesh(new T.CylinderGeometry(.27, .22, h, 6), m), tip = new T.Mesh(new T.ConeGeometry(.27, .5, 6), m); b.position.y = h / 2; tip.position.y = h + .25; c.add(b, tip); c.position.set(x, -.1, .4); c.rotation.z = a; it.berries.add(c); }
      const h = glow('#8fe0ff', 5, .7); h.position.y = 1; it.berries.add(h);
      const body = bodies.find((o) => o.b.id === it.on); g.position.set(Math.cos(it.ang) * body.b.r * .95, Math.sin(it.ang) * body.b.r * .95, -.1); g.rotation.z = it.ang - Math.PI / 2; body.g.add(g); return { it, g, spin };
    }
    if (it.kind === 'berry') {
      const b = cache.plant_bushDetailed.clone(); b.scale.setScalar(1.5); g.add(b); it.berries = new T.Group(); it.berries.position.y = -.5; g.add(it.berries);
      const s = new T.Mesh(new T.SphereGeometry(.62, 24, 18), toon('#e5484d', { emissive: '#a01c2c', emissiveIntensity: .45 })); s.position.set(0, 1.25, .6); it.berries.add(s); // one big red berry
      const shine = new T.Mesh(new T.CircleGeometry(.13, 16), new T.MeshBasicMaterial({ color: '#ffd9d0' })); shine.position.set(-.2, 1.5, 1.24); it.berries.add(shine);
      for (const a of [-.9, 0, .9]) { const l = new T.Mesh(new T.SphereGeometry(.2, 12, 8), toon('#5fa35a')); l.scale.set(.55, 1.5, .5); l.position.set(-Math.sin(a) * .22, 1.85 + Math.cos(a) * .12, .7); l.rotation.z = a; it.berries.add(l); }
      const h = glow('#ff8a7a', 4.4, .6); h.position.y = 1.25; it.berries.add(h);
      const body = bodies.find((o) => o.b.id === it.on); g.position.set(Math.cos(it.ang) * body.b.r * .98, Math.sin(it.ang) * body.b.r * .98, -.2); g.rotation.z = it.ang - Math.PI / 2; body.g.add(g); return { it, g, spin };
    }
    group.add(g); return { it, g, spin, seed: Math.random() * 9 };
  }

  /* ---------- particles ---------- */
  const N = 1400, P = { i: 0, p: [] };
  function makeParticles() {
    const g = new T.BufferGeometry(); for (const [n, s] of [['position', 3], ['pcol', 4], ['psize', 2]]) g.setAttribute(n, new T.BufferAttribute(new Float32Array(N * s), s).setUsage(T.DynamicDrawUsage));
    pts = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { ppu: { value: 1 } },
      vertexShader: 'attribute vec4 pcol;attribute vec2 psize;uniform float ppu;varying vec4 c;varying float k;void main(){c=pcol;k=psize.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=psize.x*ppu;}',
      fragmentShader: `varying vec4 c;varying float k;void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p),a;
        if(k<.5)a=smoothstep(1.,0.,r);else if(k<1.5){float q=abs(fract((atan(p.y,p.x)+1.5708)/1.2566)-.5)*2.;a=1.-smoothstep(-.12,.02,r-mix(.4,.96,1.-q));}else a=smoothstep(1.,.86,r)*.9;
        gl_FragColor=vec4(c.rgb,c.a*a);if(gl_FragColor.a<.01)discard;}` }));
    pts.frustumCulled = false; pts.renderOrder = 20; scene.add(pts); for (let i = 0; i < N; i++) P.p.push({ life: 0 });
  }
  W.emit = (o) => { const p = P.p[P.i = (P.i + 1) % N]; Object.assign(p, { on: null, vx: 0, vy: 0, drag: 1.5, type: 0, size: .5, grow: 0, a: 1 }, o); p.max = p.life; p.c = col(o.color || '#fff'); };
  W.burst = (x, y, n, o) => { for (let i = 0; i < n; i++) { const a = o.dir !== undefined ? o.dir + (Math.random() - .5) * (o.spread || 1) : Math.random() * TAU, v = o.speed * (.35 + Math.random() * .9); W.emit({ ...o, x, y, vx: Math.cos(a) * v + (o.vx || 0), vy: Math.sin(a) * v + (o.vy || 0), life: o.life * (.6 + Math.random() * .7), size: o.size * (.6 + Math.random() * .8), color: Array.isArray(o.color) ? o.color[Math.random() * o.color.length | 0] : o.color }); } };
  const seen = {}, moved = {}; // particles with `on` travel along with that world
  function stepParticles(dt, pos) {
    for (const o of bodies) { const id = o.b.id, q = pos(id), l = seen[id] || q; moved[id] = { x: q.x - l.x, y: q.y - l.y }; seen[id] = q; }
    const g = pts.geometry.attributes;
    let i = 0; for (const p of P.p) if (p.life > 0) { p.life -= dt; const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt; const m = p.on && moved[p.on]; if (m) { p.x += m.x; p.y += m.y; } const k = Math.max(0, p.life / p.max); g.position.setXYZ(i, p.x, p.y, 1.5); g.pcol.setXYZW(i, p.c.r, p.c.g, p.c.b, p.a * Math.min(1, k * 1.8)); g.psize.setXY(i, p.size * (1 + p.grow * (1 - k)) * (p.type === 1 ? .4 + k * .6 : 1), p.type); i++; }
    pts.visible = i > 0; pts.geometry.setDrawRange(0, i); if (i) g.position.needsUpdate = g.pcol.needsUpdate = g.psize.needsUpdate = true;
  }

  /* ---------- gravity rings: lines of equal orbit speed ---------- */
  const MAXB = 9;
  function makeField() {
    field = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: {
      n: { value: 0 }, b: { value: Array.from({ length: MAXB }, () => new T.Vector4()) }, soi: { value: new Float32Array(MAXB) }, px: { value: 1 }, time: { value: 0 }, stp: { value: 1 }, on: { value: 1 } },
    vertexShader: 'varying vec2 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xy;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform int n;uniform vec4 b[${MAXB}];uniform float soi[${MAXB}],px,time,stp,on;varying vec2 p;
      void main(){float best=-1.,ir=1e9,edge=0.;int k=0;bool inner=false;
        for(int i=0;i<${MAXB};i++){if(i>=n)break;float d=distance(p,b[i].xy);
          if(soi[i]>0.){if(d<soi[i]&&soi[i]<ir){ir=soi[i];k=i;inner=true;}float o=abs(d-soi[i]);if(o<1.6*px)edge=max(edge,smoothstep(1.6*px,.4*px,o)*step_(atan(p.y-b[i].y,p.x-b[i].x),d));}
          else if(!inner){float g=b[i].z/(d*d);if(g>best){best=g;k=i;}}}
        vec4 q=vec4(0.);for(int i=0;i<${MAXB};i++)if(i==k)q=b[i];
        vec2 e=p-q.xy;float r=length(e);if(r<q.w)discard;
        float v=sqrt(q.z/r),u=v/stp,f=abs(u-floor(u+.5)),w=u/(2.*r)*px;
        float line=smoothstep(1.7,.5,f/w)*smoothstep(.09,.03,w*1.0);
        float dotl=0.;if(f<3.6*w&&w<.09){ // the little runners exist only on the lines
          float V=max(floor(u+.5),1.)*stp,R=q.z/(V*V),om=V/R,a=atan(e.y,e.x),c=0.;for(int j=0;j<3;j++){float h=fract((a-om*time)/6.28318+float(j)/3.+V*.17);c+=pow(h,16.);}
          dotl=smoothstep(3.6,1.2,f/w)*c*smoothstep(.09,.03,w);}
        float hot=clamp((v-1.)/9.,0.,1.);
        vec3 cl=mix(vec3(.45,.85,.9),vec3(1.,.62,.48),hot);
        float fade=smoothstep(q.w*22.,q.w*5.,r);
        float al=(line*.34+dotl*.95)*mix(.35,1.,fade)+edge*.3;
        float wash=.05*smoothstep(q.w*5.,q.w,r);
        gl_FragColor=vec4(mix(cl,vec3(1.,.96,.85),clamp(dotl,0.,.7)),(al+wash)*on);}`.replace('void main(){float best', 'float step_(float an,float d){return smoothstep(.45,.55,abs(fract(an*d/(px*14.))-.5)*2.);}\n      void main(){float best') }));
    field.frustumCulled = false; field.renderOrder = -5; scene.add(field);
  }

  /* ---------- sky ---------- */
  function makeSky() {
    // The clouds are costly to compute, so they are painted into a small picture, and only when the view has moved
    const NOISE = `float h(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
        float ns(vec2 a){vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
        float fb(vec2 a){float s=0.,m=.5;for(int i=0;i<5;i++){s+=ns(a)*m;a=a*2.03+7.1;m*=.5;}return s;}`;
    clouds = { rt: new T.WebGLRenderTarget(2, 2, { depthBuffer: false }), scene: new T.Scene(), x: NaN, y: NaN, dirty: true, mat: new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { off: { value: new T.Vector2() }, asp: { value: 1.6 } },
      vertexShader: 'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `varying vec2 p;uniform vec2 off;uniform float asp;${NOISE}
        void main(){vec2 q=vec2(p.x*asp,p.y)+off;float a=fb(q*1.6),b=fb(q*2.3+a*1.6+9.);gl_FragColor=vec4(smoothstep(.15,1.05,1.-p.y+a*.5-.2),smoothstep(.5,.85,b),smoothstep(.02,.0,abs(b-.55)),1.);}` }) };
    const paint = new T.Mesh(new T.PlaneGeometry(2, 2), clouds.mat); paint.frustumCulled = false; clouds.scene.add(paint);
    sky = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { map: { value: clouds.rt.texture }, asp: { value: 1.6 }, c1: { value: col('#14284b') }, c2: { value: col('#2c5a80') }, c3: { value: col('#8a6f9d') } },
      vertexShader: 'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,.9999,1.);}',
      fragmentShader: `varying vec2 p;uniform sampler2D map;uniform float asp;uniform vec3 c1,c2,c3;
        float h(vec2 a){return fract(sin(dot(a,vec2(127.1,311.7)))*43758.5453);}
        void main(){vec3 k=texture2D(map,p).rgb,c=mix(mix(c1,c2,k.r),c3,k.g*.38);c+=k.b*.022;c*=.93+.1*h(floor(p*vec2(900.*asp,900.)));float v=length(p-.5);c*=1.-v*v*.55;gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }` })); sky.frustumCulled = false; sky.renderOrder = -100; scene.add(sky);
    const n = 700, g = new T.BufferGeometry(), pos = new Float32Array(n * 3), s = new Float32Array(n * 2), R = rng(5);
    for (let i = 0; i < n; i++) { const z = -60 - R() * 500; pos.set([(R() - .5) * (500 - z * 1.3), (R() - .5) * (330 - z), z], i * 3); s.set([(R() ** 4 * 3.2 + .9) * (1 - z / 260), R() * 9], i * 2); }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('s', new T.BufferAttribute(s, 2));
    stars = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, dpr: { value: 1 }, asp: { value: 1 }, hole: { value: new T.Vector3() }, hole2: { value: new T.Vector3() } },
      vertexShader: 'attribute vec2 s;uniform float time,dpr,asp;uniform vec3 hole,hole2;varying float a,big;void main(){vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;float z=min(s.x*1.5,9.);big=step(4.2,z);gl_PointSize=max(2.,z)*dpr;a=.55+.45*sin(time*(.6+fract(s.y)*1.6)+s.y*7.);vec2 q=gl_Position.xy/gl_Position.w;a*=smoothstep(hole.z,hole.z*1.08+.001,length((q-hole.xy)*vec2(asp,1.)))*smoothstep(hole2.z,hole2.z*1.08+.001,length((q-hole2.xy)*vec2(asp,1.)));}',
      fragmentShader: 'varying float a,big;void main(){vec2 p=gl_PointCoord*2.-1.;float k=smoothstep(1.,.3,length(p));gl_FragColor=vec4(mix(vec3(1.,.97,.88),vec3(1.,.84,.45),big),k*a);}' }));
    stars.frustumCulled = false; stars.renderOrder = -90; scene.add(stars);
  }

  function paintClouds(x, y) {
    const c = clouds; if (!c.dirty && Math.abs(x - c.x) + Math.abs(y - c.y) < .0006) return; // less than a pixel of drift
    c.dirty = false; c.x = x; c.y = y; c.mat.uniforms.off.value.set(x, y); c.mat.uniforms.asp.value = cam.aspect; renderer.setRenderTarget(c.rt); renderer.render(c.scene, cam); renderer.setRenderTarget(null);
  }

  /* ---------- public ---------- */
  W.init = async (canvas) => {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
    scene = new T.Scene(); cam = new T.PerspectiveCamera(FOV, 1, 1, 4000);
    gradient = new T.DataTexture(new Uint8Array([150, 205, 240, 255]), 4, 1, T.RedFormat); gradient.minFilter = gradient.magFilter = T.LinearFilter; gradient.needsUpdate = true;
    glowTex = canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.42)'); r.addColorStop(.7, 'rgba(255,255,255,.1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
    scene.add(new T.HemisphereLight('#fff6e8', '#6d7fb8', 2)); const d = new T.DirectionalLight('#fff0d2', 2.3); d.position.set(-3, 4, 5); scene.add(d);
    makeSky(); makeField(); makeParticles(); await loadGlbs();
    W.pip = makePip(); W.rocket = makeRocket(); scene.add(W.pip.root, W.rocket.root);
    W.resize();
  };
  W.resize = () => { const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, 1.5); /* finer than this is hard to see but costs a lot of power */ clouds.rt.setSize(Math.ceil(w * .7), Math.ceil(h * .7)); clouds.dirty = true; renderer.setPixelRatio(d); renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); stars.material.uniforms.dpr.value = d; W.dpr = d; };

  const SKIES = [['#14284b', '#2c5a80', '#8a6f9d'], ['#1b2550', '#46548f', '#b07a96'], ['#10303f', '#2b6a78', '#7a87b0'], ['#2a1f4a', '#5a4a86', '#c0807f']];
  /** Blend from the sky of one solar system to the next. */
  W.mixSky = (k) => { SKIES[skies[0]].forEach((c, i) => sky.material.uniforms['c' + (i + 1)].value.set(c).lerp(col(SKIES[skies[1]][i]), k)); };
  W.load = (w, tint = 0, tint2 = tint) => {
    if (group) { scene.remove(group); group.traverse((o) => { if (o.isMesh && o.material.map && o.material.map.isTexture) { o.material.map.dispose(); o.geometry.dispose(); } }); }
    const reach = (b) => b.p ? b.a + reach(b.p) : 0, root = (b) => b.p ? root(b.p) : b, wide = (s) => Math.max(...w.sys.bodies.filter((b) => root(b) === s).map((b) => reach(b) + b.r + 2)), sun2 = w.sys.bodies.find((b, i) => i && !b.p); rim2 = sun2 ? { x: sun2.x, y: sun2.y, r: wide(sun2) } : null; rim = w.level.id === 'title' ? 0 : w.goal && w.goal.type === 'leave' ? w.goal.r : Math.max((w.goal && w.goal.max) || 0, wide(w.sys.bodies[0]));
    group = new T.Group(); scene.add(group); bodies = []; W.bodies = bodies;
    const L = w.level;
    for (const b of w.sys.bodies) { const av = (L.ground || []).filter((g) => g.on === b.id).map((g) => g.ang); if (L.start.on === b.id) av.push(L.start.ang); if (b.rocket) av.push(b.rocket); bodies.push(makeBody(b, av)); }
    items = w.items.map((it) => makeItem(it, w));
    band = gate = null;
    if (w.goal && w.goal.type === 'orbit') { band = new T.Mesh(new T.RingGeometry(w.goal.min, w.goal.max, 128), new T.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: .13, depthWrite: false })); band.renderOrder = -4; group.add(band); }
    if (w.goal && w.goal.type === 'gate') { gate = new T.Group(); const m = model('portal'); m.scale.setScalar(w.goal.r * 2.1 / 14); m.position.y = -w.goal.r; m.rotation.y = .5; gate.add(m, glow('#d9a8ff', w.goal.r * 5, .7)); gate.position.set(w.goal.x, w.goal.y, 0); group.add(gate); }
    skies = [tint, tint2]; W.mixSky(0);
    P.p.forEach((p) => { p.life = 0; }); for (const k in seen) delete seen[k];
  };

  /** s = { cam:{x,y,h}, pos(id)->{x,y}, off:{x,y}, got:Set, rings, step, t, viewT, sys } */
  W.render = (s, dt) => {
    const t = s.t, D = s.cam.h / 2 / Math.tan(FOV * Math.PI / 360);
    cam.position.set(s.cam.x, s.cam.y, D); cam.near = Math.max(1, D * .05); cam.far = D + 1200; cam.updateProjectionMatrix();
    const ppu = innerHeight / s.cam.h; pts.material.uniforms.ppu.value = ppu * W.dpr;
    paintClouds(s.cam.x * .0015, s.cam.y * .0015); sky.material.uniforms.asp.value = cam.aspect; stars.material.uniforms.time.value = t;
    // little background stars stay outside the solar system, so every star inside it is stardust
    const su = stars.material.uniforms; su.asp.value = cam.aspect; su.hole.value.set((s.off.x - s.cam.x) * 2 / s.cam.h / cam.aspect, (s.off.y - s.cam.y) * 2 / s.cam.h, rim * 2 / s.cam.h);
    const at = (x, y, r, v) => v.set((x + s.off.x - s.cam.x) * 2 / s.cam.h / cam.aspect, (y + s.off.y - s.cam.y) * 2 / s.cam.h, r * 2 / s.cam.h); if (rim2) at(rim2.x, rim2.y, rim2.r, su.hole2.value); else su.hole2.value.set(0, 0, 0);
    const u = field.material.uniforms; u.n.value = Math.min(MAXB, bodies.length); u.px.value = 1 / ppu; u.time.value = t; u.stp.value = s.step; u.on.value += ((s.rings ? 1 : 0) - u.on.value) * Math.min(1, dt * 6); field.visible = u.on.value > .01;
    field.position.set(s.cam.x, s.cam.y, 0); field.scale.set(s.cam.h * cam.aspect * 1.02, s.cam.h * 1.02, 1);
    bodies.forEach((o, i) => {
      const p = s.pos(o.b.id); o.g.position.set(p.x, p.y, 0); if (i < MAXB) { u.b.value[i].set(p.x, p.y, o.b.mu, o.b.r); u.soi.value[i] = o.b.p ? o.b.soi : -1; }
      o.squash *= Math.exp(-3 * dt); const q = Math.sin(t * 22) * o.squash * .08; o.g.scale.set(1 + q, 1 - q, 1);
      if (o.rays) { o.rays.rotation.z = t * .08; const k = 1 + Math.sin(t * 1.7) * .03; o.rays.scale.set(k, k, 1); }
    });
    items.forEach((o, i) => {
      const got = s.got.has(i);
      if (o.it.kind === 'berry') { o.it.berries.visible = !got; o.g.scale.setScalar(W.berryScale(s.cam.h)); return; }
      o.g.visible = !got; const p = O.physics.itemAt(s.sys, o.it, s.viewT); o.g.position.set(p.x + s.off.x, p.y + s.off.y + Math.sin(t * 2 + o.seed) * .15, 0); o.spin.rotation.y = Math.sin(t * 1.6 + o.seed) * .8; o.spin.rotation.z = Math.sin(t * 1.1 + o.seed) * .15; o.g.scale.setScalar(Math.max(1, s.cam.h / 70));
    });
    if (band) { const p = s.pos(s.goal.body); band.position.set(p.x, p.y, 0); band.material.opacity = .12 + Math.sin(t * 2) * .035; }
    if (gate) { gate.position.set(s.goal.x + s.off.x, s.goal.y + s.off.y, 0); gate.rotation.z = Math.sin(t * .8) * .04; }
    stepParticles(dt, s.pos); renderer.render(scene, cam);
  };
  W.wobble = (id) => { const o = bodies.find((q) => q.b.id === id); if (o) o.squash = 1; };
})();
