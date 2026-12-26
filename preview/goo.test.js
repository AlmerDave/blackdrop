// Checks that goo.js does nothing for nobody: no picture that can't be seen, no title that is already there.
// node preview/goo.test.js (dev only, never shipped). goo.js starts the whole page when it loads, so each piece is
// cut out of it and run on its own, with what it calls counted here.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

const src = fs.readFileSync(path.join(__dirname, '../app/ui/goo.js'), 'utf8');
function piece(from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, 'goo.js no longer has the piece from "' + from + '" to "' + to + '"');
  return src.slice(a, b);
}
let passed = 0;
function check(name, run) { run(); passed++; console.log('ok   ' + name); }

/** The frame loop on a screen of so many Hz. run(secs) plays it and answers how often each part was called. */
function loop(hz = 60) {
  const calls = {}, count = (name, answer) => () => { calls[name] = (calls[name] || 0) + 1; return answer; };
  const st = { t: 0, last: 0, busy: false, unseen: false, dozes: false };
  const ctx = vm.createContext({ st, lessMotion: () => false, circleDozes: () => st.dozes, requestAnimationFrame() {}, step: count('step'), showProgress() {},
    dockResting: count('rest', false), draw: count('draw'), place: count('place') });
  vm.runInContext(piece('// Frame pacing', '// ---------- music card') + '\nthis.frame = frame;', ctx);
  let now = 1000;
  const run = (secs, hiccup = 0) => { // hiccup: ms the first gap is shorter
    Object.keys(calls).forEach((k) => delete calls[k]);
    for (let i = 0; i < Math.round(secs * hz); i++) { now += 1000 / hz - (i ? 0 : hiccup); ctx.frame(now); }
    return { step: 0, rest: 0, draw: 0, place: 0, ...calls };
  };
  run(1);
  return { st, run };
}

check('in view, every frame is drawn', () => {
  const { step, draw, place } = loop().run(2);
  assert.deepStrictEqual([step, draw, place], [120, 120, 120]);
});

check('on a 144 Hz screen it draws every other refresh', () => {
  assert.strictEqual(loop(144).run(2).draw, 144);
});

check('one gap between refreshes that comes out short does not make it draw twice as often', () => {
  const { draw } = loop(144).run(2, 4);
  assert.ok(draw <= 146, 'drew ' + draw + ' in 2 s');
});

check('dozing, it lives on at full speed and draws half as often', () => {
  for (const [hz, steps] of [[144, 144], [60, 120]]) {
    const g = loop(hz);
    g.st.dozes = true;
    const { step, draw, place } = g.run(2);
    assert.strictEqual(step, steps);
    assert.ok(Math.abs(draw - steps / 2) <= 1 && place === draw, hz + ' Hz: drew ' + draw);
    g.st.dozes = false;
    assert.strictEqual(g.run(1).draw, steps / 2, hz + ' Hz: awake again');
  }
});

check('unseen, it lives on but draws one picture a second', () => {
  const g = loop();
  g.st.unseen = true;
  const { step, draw, place } = g.run(10);
  assert.strictEqual(step, 600);
  assert.ok(draw >= 9 && draw <= 10, 'drew ' + draw + ' in 10 s');
  assert.strictEqual(place, draw);
});

check('seen again, the very next frame is drawn', () => {
  const g = loop();
  g.st.unseen = true;
  g.run(1.5);
  g.st.unseen = false;
  assert.strictEqual(g.run(1 / 60).draw, 1);
});

check('unseen time does not count as rest on the edge', () => {
  const g = loop();
  g.st.unseen = true;
  const { rest, draw } = g.run(5);
  assert.strictEqual(rest, draw);
});

check('behind a fullscreen app nothing runs at all', () => {
  const g = loop();
  g.st.busy = true;
  assert.deepStrictEqual(g.run(2), { step: 0, rest: 0, draw: 0, place: 0 });
});

/** The song card: report(track) is one message from main.rs, titles is every title written so far. */
function card() {
  const titles = [], media = { track: null, at: 0, playing: false, seekAt: -Infinity };
  const ctx = vm.createContext({ media, st: { mode: 'music' }, SEEK_HOLD: 1500, performance, position: () => 0, fmt: String, setPlaying(on) { media.playing = on; },
    $: () => ({}), dockTrack() {}, durRoll() {}, polish: { reveal: (el, text) => titles.push(text) } });
  vm.runInContext(piece('/** Writes the title', 'const position =') + '\nthis.report = showTrack;', ctx);
  return { titles, report: (t) => ctx.report(t) };
}
const song = { title: 'Moss Hour', artist: 'Velvet Static', playing: true, position: 1, duration: 188 };

check('with nothing playing, the title does not rise in again every second', () => {
  const c = card();
  for (let i = 0; i < 5; i++) c.report(null);
  assert.deepStrictEqual(c.titles, []); // index.html already says it
});

check('a song writes its title once, and so does its end', () => {
  const c = card();
  [null, song, { ...song, position: 2 }, null, null, null].forEach(c.report);
  assert.deepStrictEqual(c.titles, ['Moss Hour', 'Nothing playing']);
});

console.log('all ' + passed + ' passed');
