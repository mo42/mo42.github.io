/* Sound: Howler with packed Kenney effects and two CC0 tunes. */
(function () {
  'use strict';
  const O = window.Orbit, bank = {}, music = {};
  const MAP = { // name: [file, volume, pitch]
    click: ['click_003', .5, 1], tick: ['tick_002', .3, 1], aim: ['pluck_001', .3, 1], add: ['pluck_002', .5, 1], remove: ['close_002', .4, 1.2],
    open: ['open_002', .4, 1], dust: ['confirmation_001', .55, 1], berry: ['powerUp2', .4, 1], photo: ['confirmation_002', .6, 1.2],
    hop: ['phaseJump3', .4, 1], land: ['drop_004', .7, .9], bonk: ['bong_001', .9, .8], thud: ['impactMetal_002', .35, .8], boing: ['slime_000', .5, 1.2],
    lost: ['error_004', .4, .7], win: ['threeTone1', .4, 1], star: ['glass_005', .6, 1], power: ['powerUp8', .4, 1], wind: ['forceField_001', .3, .8], no: ['error_004', .3, 1],
  };
  const S = O.sound = { on: true, song: null,
    init() {
      if (!window.Howl) return;
      for (const [k, [f, volume, rate]] of Object.entries(MAP)) bank[k] = new Howl({ src: [window.ASSETS.sfx[f]], volume, rate });
      S.thrust = new Howl({ src: [window.ASSETS.sfx.thrusterFire_000], volume: 0, loop: true });
      // html5 mode streams the file and also works when the page is opened from disk
      music.calm = new Howl({ src: ['vendor/music/lullaby-stories.mp3'], html5: true, loop: true, volume: .3 });
      music.sky = new Howl({ src: ['vendor/music/sparkling-cosmic-dust.mp3'], html5: true, loop: true, volume: .28 });
      try { S.on = localStorage.getItem('orbit.sound') !== 'off'; } catch (e) { /* private mode */ }
      Howler.mute(!S.on);
    },
    play(n, rate = 1) { const h = bank[n]; if (h && S.on) { const id = h.play(); h.rate((MAP[n][2] || 1) * rate, id); } },
    fire(on) { if (!S.thrust) return; if (on) { if (!S.thrust.playing()) S.thrust.play(); S.thrust.volume(.35); } else if (S.thrust.playing()) { S.thrust.fade(S.thrust.volume(), 0, 250); setTimeout(() => S.thrust.stop(), 260); } },
    tune(n) { if (S.song === n || !music[n]) return; const old = music[S.song]; if (old) { old.stop(); } S.song = n; music[n].play(); },
    toggle() { S.on = !S.on; if (window.Howler) Howler.mute(!S.on); try { localStorage.setItem('orbit.sound', S.on ? 'on' : 'off'); } catch (e) { /* private mode */ } return S.on; },
  };
})();
