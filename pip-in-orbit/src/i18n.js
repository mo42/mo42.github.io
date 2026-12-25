/* Languages. English lives here and in levels.js; every other language is one lang-xx.js file.
   O.t('key', { x: 1 }) gives a sentence, O.text(level, 'story') a level text, O.name('Marble') a world's name. */
(function (root) {
  'use strict';
  const O = root.Orbit = root.Orbit || {};
  O.words = {
    en: { label: 'English', code: 'en', point: '.', percent: '%', names: {}, levels: {}, ui: {
      tagline: 'Plan a path. Let gravity carry you.', play: 'Play', choose: 'Choose a journey', journeys: 'Journeys', back: 'Back', language: 'Language',
      hint: 'Hint', rings: 'Gravity rings', sound: 'Sound', gaugeTip: 'Your push or speed compared with what gravity asks for',
      mapTip: 'Space map. Left and right arrows walk, up and down arrows set the launch force, space launches.',
      sink: 'sink', climb: 'climb', leave: 'leave', fallBack: 'fall back', orbit: 'orbit {v}', escape: 'escape {v}',
      time: 'time', timeTip: 'How fast time runs', restart: 'Start over', launch: 'Launch', bringBack: 'Bring back',
      walk: 'walk', force: 'force', walkLeft: 'Walk left', walkRight: 'Walk right', less: 'Push less', more: 'Push harder',
      complete: 'Journey complete', next: 'Next journey', again: 'Fly it again', toPlayground: 'To the playground', freeFlight: 'free flight', ofStars: '{n} of 3 stars',
      berries: 'Berries', stardust: 'Stardust', count: '{what}: {n} of {of}', dustNote: 'Optional. Fly through all of it for an extra star.',
      allToRocket: 'All berries collected ✓ Now fly to your rocket on {b}', allTo: 'All berries collected ✓ Now fly to {b}', photoDone: 'Photo taken ✓ Now land on {b}',
      riding: 'Riding along with {b} ✕', flying: 'Flying at {v} around {b}', launchForce: 'Launch force {v}', launches: 'Launches: {n} (try for {of})',
      won1: 'You made it!', won2: 'Lovely flying!', won3: 'Perfect flight!',
      sayClick: 'Click! The back of {b}. Now, home!', sayPhoto: 'I have the photo! Now home.', sayNoPhoto: 'Home already, but no photo yet! Fly through the golden fan first.',
      sayLand0: 'Oof! Nice rock.', sayLand1: 'Landed on both feet. Almost.', sayLand2: 'Hello, {b}!',
      sayHot: 'Hot, hot, hot! {b} is for looking at.', sayBump: 'Boing! {b} was in the way.', sayLost: 'So far out! A kind comet gave me a lift back.', sayRound: 'Round and round! A kind comet gave me a lift back.',
      sayAgain: 'Wheee! Again?', sayMissed: 'We missed {b} by only {v}.',
      sayBerry: 'Got a berry! {n} more to find.', sayAllRocket: 'That’s all of them. Back to the rocket on {b}!', sayAll: 'That’s all of them. Now to {b}!',
      sayRide: 'Now {b} stands still and everything else moves. Same flight, new view!', sayAskLater: 'Ask me again when I’m standing!', sayNoHint: 'No good launch from here soon. Fly somewhere else, or start over.',
      sayHint: 'Time waits for you. Walk to the golden circle, set the force to {v} and press space.', say3d: 'Pip in Orbit could not start 3D graphics in this browser.',
      ch1: 'Small Worlds', ch2: 'The Little Rocket', ch3: 'Slingshots', ch4: 'Asteroids', ch5: 'Between the Suns', ch6: 'Light for Everyone',
      crystals: 'Crystals', crystal: 'crystal', gemsToRocket: 'All crystals collected ✓ Now fly to your rocket on {b}', gemsTo: 'All crystals collected ✓ Now fly to {b}', steerGoal: 'Steer towards {s} and land on {b}', turn: 'turn',
      pace: 'pace', steer: 'Steer', steering: 'Change of pace {v}', cruising: 'Great quiet. {b} is {v} away', sayQuiet: 'So quiet out here. And so many stars.', sayArrive: 'I can feel the warmth of {b}!',
      saySteer: 'Halfway! Time waits for you. Turn with ← and →, go slower or faster with ↓ and ↑, until the line touches {b}. Then press space.', sayNoSteer: 'No good way from here. Bring the rocket home with R and leave in another direction.', saySteerHint: 'Turn until your line covers the golden one, set the pace to {v} and press space.', sayCrystal: 'Got a crystal! {n} more to find.', toSun: 'Sets off for {b}',
      fun: 'Pip had fun',
      sayGas: 'Whoosh! {b} is all gas and clouds. There is nothing to stand on!', fallsInto: 'Falls into {b}',
      edge: 'edge of the solar system', byThen: '{b} by then', noPhoto: 'Home, but no photo', there: 'There!', landsOn: 'Lands on {b}', bumps: 'Bumps into {b}', drifts: 'Drifts away',
      waiting: 'waiting for a good moment…', timeWaits: 'time waits for you', berry: 'berry', dust: 'stardust', yourRocket: 'your rocket', photoZone: 'photo zone', click: 'click!',
    } },
  };
  O.lang = 'en';
  const now = () => O.words[O.lang];
  O.t = (key, vars) => (now().ui[key] || O.words.en.ui[key]).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  O.text = (level, key) => (now().levels[level.id] || level)[key] || level[key];
  O.name = (id) => now().names[id] || id;
  O.num = (v, digits = 1) => v.toFixed(digits).replace('.', now().point);
  O.percent = (v) => Math.round(v * 100) + now().percent;
  /** The first language the browser asks for that we speak. */
  O.guessLang = (wanted) => (wanted || []).map((l) => l.slice(0, 2).toLowerCase()).find((l) => O.words[l]) || 'en';
})(typeof window !== 'undefined' ? window : globalThis);
