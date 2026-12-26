// Checks that every habit obeys its switch: node preview/settings.test.js (dev only, never shipped).
// settings.js, ball.js and controls.js load like the pages load them, plain scripts sharing globals; goo.js's few globals are
// stubbed, and its audio() and pointer code are cut out and run on their own.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

const ui = (name) => fs.readFileSync(path.join(__dirname, '../app/ui', name), 'utf8');
const { defaults, choices } = JSON.parse(ui('settings.json'));
const copy = (v) => JSON.parse(JSON.stringify(v));
/** The defaults with some settings changed: { 'life.lively': 'calm' }. */
function made(changes = {}) {
  const s = copy(defaults);
  for (const [key, value] of Object.entries(changes)) {
    const parts = key.split('.'), last = parts.pop();
    parts.reduce((o, k) => o[k], s)[last] = value;
  }
  return s;
}
function piece(from, to) {
  const src = ui('goo.js'), a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, 'goo.js no longer has the piece from "' + from + '" to "' + to + '"');
  return src.slice(a, b);
}

function load() {
  const ctx = vm.createContext({ console, Float32Array, performance });
  vm.runInContext(`
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), clamp01 = (v) => clamp(v, 0, 1);
    const ANCHOR = { x: 300, y: 270 }, BALL_R = 84, BANDS = 12, BANDS_STALE = 300, KICK_GAP = 0.22;
    const st = { t: 0, mode: 'ball', w: [1, 0, 0, 0, 0, 0], tend: { x: 0, v: 0 }, dent: { x: 0 }, mouse: { x: 9999, y: 0 }, mouseV: { x: 0, y: 0 }, speed: 0,
      body: { x: 0, y: 0, vx: 0, vy: 0 }, head: { x: 0, y: 0, vx: 0, vy: 0 }, look: {}, press: { x: 0 }, face: {}, bass: 0, prevBass: 0, lastKick: -9, pointer: null, menus: 0,
      bars: new Float32Array(12), bandsIn: new Float32Array(12), bandsAt: 0 };
    const media = { playing: true }, gfx = { gooM: {} }, clk = { eat: { on: false } }, update = { on: null }, voice = { line: null, out: { gain: { value: 1 } } }, reduce = { matches: false };
    const rip = [], jolts = [], ripple = (x, y, amp) => rip.push(amp), jolt = (a, amp) => jolts.push(amp);
    const ballCenter = () => ({ x: 0, y: 0 }), telling = () => false, document = { getElementById: () => null };
    const spring2 = () => {}, setCursorHidden = () => {}, EAT_COOL = 30, showFake = () => {}, dance = () => 0;
    const dock = { on: false }, pet = { on: false, leg: null, next: 0 }, petHome = () => { pet.on = false; }, circleSwitch = () => {}, islandSwitch = () => {}, seconds = () => 0;
    let stopped = 0; const eatStop = () => { stopped++; clk.eat.on = false; };
  `, ctx);
  for (const name of ['settings.js', 'acts.js', 'ball.js']) vm.runInContext(ui(name), ctx, { filename: name });
  vm.runInContext(piece('function audio(reduced)', '// ---------- drawing'), ctx);
  const g = vm.runInContext('({ applySettings, habits, actOn, lessMotion, st, ball, clk, voice, reduce, rip, jolts, media, audio, pickEvent, eventIdle, ballFrame, startEvent, stops: () => stopped })', ctx);
  g.run = (secs) => { for (let i = 0; i < secs * 60; i++) { g.st.t += 1 / 60; g.ballFrame(1 / 60, false); } };
  return g;
}
const { mixed, SECTIONS } = (() => {
  const ctx = vm.createContext({ window: { __TAURI__: null } });
  vm.runInContext(ui('controls.js'), ctx, { filename: 'controls.js' });
  return vm.runInContext('({ mixed, SECTIONS })', ctx);
})();

let passed = 0;
function check(name, run) { run(); passed++; console.log('ok   ' + name); }
const ACTS = Object.keys(defaults.life.acts), off = (names) => Object.fromEntries(names.map((n) => ['life.acts.' + n, false]));

check('out of the box nothing changes: 1 to 2 minutes, every act, full bass, a third of the moments', () => {
  const g = load(), was = copy(g.habits);
  g.applySettings(made());
  assert.deepStrictEqual(copy(g.habits), { ...was, acts: defaults.life.acts });
  assert.deepStrictEqual([...g.habits.gap], [60, 120]);
  assert.ok(ACTS.every((n) => g.actOn(n)));
});

check('calm and lively change the wait for the next act', () => {
  for (const [lively, lo, hi] of [['calm', 180, 300], ['lively', 30, 60]]) {
    const g = load();
    g.st.t = 500;
    g.applySettings(made({ 'life.lively': lively }));
    const wait = g.ball.nextEv - 500;
    assert.ok(wait >= lo && wait <= hi, lively + ' waits ' + wait);
  }
});

check('the first act after a start still waits 45 s, however lively', () => {
  const g = load();
  g.st.t = 1;
  g.applySettings(made({ 'life.lively': 'lively' }));
  assert.strictEqual(g.ball.nextEv, 45);
});

check('an act switched off is never picked', () => {
  const g = load();
  g.applySettings(made(off(ACTS.filter((n) => n !== 'frog'))));
  for (let i = 0; i < 200; i++) assert.strictEqual(g.pickEvent(), 'frog');
});

check('with every act off, none ever starts', () => {
  const g = load();
  g.applySettings(made(off(ACTS)));
  for (let i = 0; i < 50; i++) assert.ok(!g.pickEvent());
  g.st.t = 1000;
  g.run(5);
  assert.ok(!g.ball.ev && g.ball.chase.i < 0 && !g.ball.drip.on);
});

check('chases and drips stop with their own switch', () => {
  const g = load();
  g.applySettings(made(off(ACTS.filter((n) => n !== 'drip'))));
  g.st.t = 1000;
  g.run(1);
  assert.ok(g.ball.drip.on && g.ball.chase.i < 0);
});

check('a right-click still starts the disguise when it is switched off', () => {
  const g = load();
  g.applySettings(made(off(['mimic'])));
  g.startEvent('mimic');
  assert.strictEqual(g.ball.ev.name, 'mimic');
});

check('switched off mid-meal, it gives the cursor back at once, on the ball and the clock', () => {
  const g = load();
  g.ball.eat.on = true; g.clk.eat.on = true;
  g.applySettings(made({ 'life.eatCursor': false }));
  assert.ok(!g.ball.eat.on && !g.clk.eat.on);
  assert.strictEqual(g.stops(), 1);
});

check('it does not start eating while that is off, or while it floats', () => {
  for (const [on, floats] of [[true, false], [false, false], [true, true]]) {
    const g = load();
    g.applySettings(made({ 'life.eatCursor': on, 'touch.island': false, 'touch.floats': floats, ...off(ACTS) }));
    g.st.mouse = { x: 160, y: 0 };
    for (let i = 0; i < 60 * 6; i++) { g.st.t += 1 / 60; g.st.tend.x = 0.9; g.ballFrame(1 / 60, false); if (g.ball.eat.on) break; }
    assert.strictEqual(g.ball.eat.on, on && !floats);
  }
});

check('soft bass is half of full, off is none, and a kick is still a kick', () => {
  const swell = (bass) => {
    const g = load();
    g.applySettings(made({ 'music.bass': bass }));
    g.st.t = 5; g.st.bandsIn.fill(0.9); g.st.bandsAt = performance.now();
    g.audio(false);
    return [g.st.bass, g.rip.length ? g.rip[0] : 0, g.jolts.length ? -g.jolts[0] : 0].map((v) => Math.round(v * 1000) / 1000);
  };
  const full = swell('full');
  assert.ok(full.every((v) => v > 0));
  assert.deepStrictEqual(swell('soft'), full.map((v) => v / 2));
  assert.deepStrictEqual(swell('off'), [0, 0, 0]);
});

check('reduced motion follows Windows, or is on or off', () => {
  const g = load(), says = (motion) => { g.applySettings(made({ 'system.reducedMotion': motion })); return [false, true].map((w) => { g.reduce.matches = w; return g.lessMotion(); }); };
  assert.deepStrictEqual(says('system'), [false, true]);
  assert.deepStrictEqual(says('on'), [true, true]);
  assert.deepStrictEqual(says('off'), [false, false]);
});

check('the voice gets its volume and how often', () => {
  const g = load();
  g.applySettings(made({ 'voice.volume': 'soft', 'voice.often': 'rarely' }));
  assert.ok(g.voice.out.gain.value > 0.1 && g.voice.out.gain.value < 0.5);
  assert.ok(g.habits.often.chance < 1 / 3 && g.habits.often.every[0] > 40 * 60);
});

check('one switch for seven fidgets: all on, all off, some', () => {
  assert.deepStrictEqual([[true, true], [false, false], [true, false]].map(mixed), [true, false, null]);
});

check('the panel has a row for every setting, with every choice, and no row for one that does not exist', () => {
  const rows = SECTIONS.flatMap(([, list]) => list), keys = rows.flatMap((r) => r.keys || (r.key ? [r.key] : []));
  const all = [], walk = (o, at) => Object.entries(o).forEach(([k, v]) => (typeof v === 'object' ? walk(v, at + k + '.') : all.push(at + k)));
  walk(defaults, '');
  assert.deepStrictEqual([...keys].sort(), all.filter((k) => k !== 'version').sort());
  for (const r of rows.filter((x) => x.choices)) assert.deepStrictEqual([...r.choices].map(([v]) => v), choices[r.key], r.key);
  assert.deepStrictEqual(Object.keys(choices).sort(), [...rows].filter((x) => x.choices).map((r) => r.key).sort());
});

check('game mode is the first thing in the panel, a button that asks the app for it', () => {
  const [name, [row, ...more]] = SECTIONS[0];
  assert.deepStrictEqual([name, row.label, row.button, more.length], ['Game mode', 'Game mode', 'Turn on', 0]);
  assert.ok(String(row.run).includes("'game_mode'") && fs.readFileSync(path.join(__dirname, '../app/src/main.rs'), 'utf8').includes('asleep::game_mode,'));
});

(async () => { // the one row that waits for an answer
  const says = async (answer) => {
    const asked = [], said = [], ctx = vm.createContext({ window: { __TAURI__: { core: { invoke: async (cmd) => { asked.push(cmd); return answer(); } } } }, start() {} });
    vm.runInContext(ui('controls.js').replace('if (app) start();', ''), ctx, { filename: 'controls.js' });
    const row = vm.runInContext("SECTIONS.flatMap(([, list]) => list).find((r) => r.label === 'Updates')", ctx);
    await row.run((text) => said.push(text));
    assert.deepStrictEqual(asked, ['update_look']);
    return said;
  };
  const LOOK = 'Looking...';
  assert.deepStrictEqual(await says(() => null), [LOOK, 'This is the newest one.']);
  assert.deepStrictEqual(await says(() => '0.2.0'), [LOOK, 'Version 0.2.0 is here, and Blackdrop wants to eat it.']);
  assert.deepStrictEqual(await says(() => { throw new Error('dns'); }), [LOOK, 'It could not look. Is there internet?']);
  check('"Look now" says what it found, or that it could not look', () => {});
  console.log('all ' + passed + ' passed');
})().catch((e) => { console.error(e); process.exit(1); });
