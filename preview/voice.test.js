// Logic checks for app/ui/voice.js and lines.js: node preview/voice.test.js (dev only, never shipped).
// Both load like the page loads them, plain scripts sharing globals, with goo.js's and ball.js's few globals stubbed here.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const UI = path.join(__dirname, '../app/ui');

/** A fresh voice.js on a clock the checks move by hand; chance 0 makes it react every time; met: it has introduced itself since it was opened; kept: the page's storage from an earlier run. */
function load({ chance = 0, at = '2026-12-23T15:00:00', met = true, kept = {}, woken = false } = {}) {
  let now = new Date(at).getTime();
  const ctx = vm.createContext({ console, Float32Array, kept, woken });
  ctx.Date = class extends Date { constructor() { super(now); } static now() { return now; } };
  ctx.Math = Object.create(Math);
  ctx.Math.random = () => chance;
  vm.runInContext(`
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const BALL_R = 88, PUDDLE = { y: 100 }, SHOCK = { rise: 5.8 }, SNACK = { caught: 2.15 };
    const st = { t: 0, mode: 'ball', modeAt: 0, w: [1, 0, 0, 0, 0], busy: false, bass: 0, lastKick: -9, pointer: null,
      tend: { x: 0 }, dent: { x: 0 }, head: { vy: 0 }, face: { surprise: 0 }, mouse: { x: 0, y: 0 } };
    const media = { playing: false, track: null }, gfx = { gl: {} }, dock = {}, update = { on: null }, muffled = [];
    const localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
    const ball = { ev: null, eat: { on: false, fired: {} }, shock: new Float32Array(2), squint: 0, breath: 0, gaze: {} };
    const jolt = () => {}, ripple = () => {}, ballCenter = () => ({ x: 0, y: 0 }), logError = (e) => { throw e; };
  `, ctx);
  for (const f of ['settings.js', 'lines.js', 'voice.js']) vm.runInContext(fs.readFileSync(path.join(UI, f), 'utf8'), ctx, { filename: f });
  vm.runInContext('class AudioContext { createAnalyser() { return { connect: (to) => to }; } async suspend() {} } class GainNode { connect() {} } voiceInit();', ctx);
  // No sound here: a clip "plays" until the check ends the line itself.
  vm.runInContext('voice.ctx = { currentTime: 0, suspend: async () => {} }; voice.meter = { getFloatTimeDomainData: (b) => b.fill(0.2) }; playClip = () => { voice.playing = true; voice.src = { stop() {} }; voice.mouth = { detune: { setTargetAtTime: (to) => muffled.push(to) } }; };', ctx);
  if (met) vm.runInContext('voice.met = true', ctx);
  const g = vm.runInContext('({ st, media, ball, gfx, dock, kept, muffled, voice, LINES, skipIntro, pickLine, say, hush, react, voiceFrame, voiceDrag, voiceTap, telling, voicePress, voiceBack, TALK_MAX, TALK_GAP, TALK_EVERY: habits.often.every, AWAY_AFTER, BASS_KICKS })', ctx);
  g.wait = (s) => { now += s * 1000; };
  g.run = (s) => { for (let i = 0; i < s * 60; i++) { now += 1000 / 60; g.st.t += 1 / 60; g.voiceFrame(1 / 60, false); } };
  g.move = () => { g.st.mouse = { x: g.st.mouse.x + 5, y: 0 }; };
  g.run(0.1); // the first frames only take in how things stand
  return g;
}

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('every line has its clips, a unique id and a known mood', () => {
  const { LINES } = load();
  assert.strictEqual(LINES.length, 283);
  assert.strictEqual(new Set(LINES.map((l) => l.id)).size, 283);
  for (const l of LINES) {
    assert(['plain', 'threat', 'fright', 'look'].includes(l.mood), l.id);
    for (const [clip] of l.beats || [[l.id]]) assert(fs.existsSync(path.join(UI, 'voice', clip + '.ogg')), clip + '.ogg is missing');
  }
});

check('stays silent on an edge', () => {
  const g = load();
  g.st.mode = 'dock';
  g.react('skip');
  assert.strictEqual(g.voice.line, null);
  g.st.mode = 'ball';
  g.react('skip');
  assert(g.voice.line, 'talks again off it');
});
check('stays silent while the search is open', () => {
  const g = load();
  g.st.mode = 'search';
  g.react('skip');
  assert.strictEqual(g.voice.line, null);
  g.st.mode = 'ball';
  g.react('skip');
  assert(g.voice.line, 'talks again off it');
});

check('every moment in lines.js is one voice.js or update.js talks about', () => {
  const code = ['voice.js', 'update.js'].map((f) => fs.readFileSync(path.join(UI, f), 'utf8')).join('');
  for (const on of new Set(load().LINES.map((l) => l.on))) assert(code.includes(`'${on}'`), on);
});

check('no line comes twice until all of its moment are said', () => {
  const g = load(), said = new Set(), idle = g.LINES.filter((l) => l.on === 'idle').length;
  for (let i = 0; i < idle; i++) { const l = g.pickLine(['idle']); said.add(l.id); g.voice.used.add(l.id); }
  assert.strictEqual(said.size, idle);
  assert(g.pickLine(['idle']), 'starts over once they are used up');
});

check('after a line it keeps quiet for the gap, then may react again', () => {
  const g = load();
  g.react('drag');
  assert(g.voice.line);
  g.hush(); g.wait(g.TALK_GAP - 1); g.react('drag');
  assert.strictEqual(g.voice.line, null);
  g.wait(2); g.react('drag');
  assert(g.voice.line);
});

check('it lets most moments pass', () => {
  const g = load({ chance: 0.34 });
  g.react('drag');
  assert.strictEqual(g.voice.line, null);
});

check('quiet in a call, in fullscreen and while it passes for an icon', () => {
  for (const hold of [(g) => { g.voice.quiet = true; }, (g) => { g.st.busy = true; }, (g) => { g.ball.ev = { name: 'mimic', end: -1, t0: 0, fired: {} }; }]) {
    const g = load();
    hold(g); g.react('drag');
    assert.strictEqual(g.voice.line, null);
  }
});

check('a random line comes on time, but not over a song or to an empty room', () => {
  const due = (setup) => { const g = load(); g.wait(g.TALK_EVERY[0] + 5); g.move(); g.run(0.1); g.hush(); g.wait(g.TALK_EVERY[0] + 5); setup(g); g.run(0.1); return g.voice.line; };
  assert.strictEqual(due((g) => { g.voice.movedAt = Infinity; }).on, 'idle'); // Infinity: you moved just now
  assert.strictEqual(due((g) => { g.voice.movedAt = 0; }), null);
  assert.strictEqual(due((g) => { g.voice.movedAt = Infinity; g.media.playing = true; }), null);
});

check('it notices you coming back, and greets you in the morning', () => {
  for (const [at, on] of [['2026-12-23T15:00:00', 'back'], ['2026-12-23T07:00:00', 'morning']]) {
    const g = load({ at });
    g.wait(g.AWAY_AFTER + 60); g.move(); g.run(0.05);
    assert.strictEqual(g.voice.line.on, on);
  }
});

check('the acts, a poke, a drag, the bass and the buttons each get their own lines', () => {
  const ev = (name, more) => (g) => { g.ball.ev = { name, t0: g.st.t, end: -1, fired: {}, ...more }; g.run(6.5); };
  const cases = {
    hit: ev('shake'), melt: ev('nap'), snack: ev('snack'), split: ev('split'), caught: ev('mimic', { end: 0, fired: { plop: true } }),
    ate: (g) => { g.ball.eat.fired.spit = true; g.run(0.05); },
    near: (g) => { g.st.tend.x = 1; g.run(1.5); },
    clock: (g) => { g.st.mode = 'clock'; g.st.modeAt = g.st.t; g.run(3); },
    poke: (g) => { for (let i = 0; i < 3; i++) { g.st.dent.x = 1; g.run(0.1); g.st.dent.x = 0; g.run(0.1); } },
    drag: (g) => g.voiceDrag(), tap: (g) => g.voiceTap(),
    skip: (g) => g.voicePress('next'), pause: (g) => g.voicePress('toggle'),
    bass: (g) => { for (let i = 0; i < g.BASS_KICKS; i++) { g.st.lastKick = g.st.t; g.run(0.1); } },
  };
  for (const [on, act] of Object.entries(cases)) { const g = load(); act(g); assert.strictEqual(g.voice.line?.on, on, on); }
});

check('a cursor hanging about does not take the turn of a sound hit', () => {
  const g = load();
  g.st.tend.x = 1;
  g.ball.ev = { name: 'shake', t0: g.st.t, end: -1, fired: {} };
  g.run(6.5);
  assert.strictEqual(g.voice.line?.on, 'hit');
});

check('a long fullscreen game does not count as being away', () => {
  const g = load();
  g.wait(3 * g.AWAY_AFTER); g.move(); g.voiceBack(); g.run(0.1);
  assert.strictEqual(g.voice.line, null);
});

check('a clip that stalls is given up on, so it can talk again', () => {
  const g = load();
  g.say(g.LINES[0]); g.wait(g.TALK_MAX + 1); g.run(0.1);
  assert.strictEqual(g.voice.line, null);
});

check('the clock line also comes under reduced motion', () => {
  const g = load();
  g.st.mode = 'clock';
  for (let i = 0; i < 180; i++) { g.wait(1 / 60); g.voiceFrame(1 / 60, true); } // st.t stands still
  assert.strictEqual(g.voice.line?.on, 'clock');
});

check('it shivers while it speaks and is still again after', () => {
  const g = load();
  g.say(g.LINES[0]); g.run(0.5);
  assert(g.ball.shock[0] > 20, 'shiver ' + g.ball.shock[0]);
  g.hush(); g.run(2); g.ball.shock.fill(0); g.run(0.1);
  assert.strictEqual(g.ball.shock[0], 0);
});

check("the split's drops are said one after another", () => {
  const g = load(), split = g.LINES.find((l) => l.beats);
  g.say(split);
  assert.strictEqual(g.voice.queue.length, 4);
  g.run(1); assert.strictEqual(g.voice.queue.length, 3);
  g.voice.playing = false; g.run(0.3); assert.strictEqual(g.voice.queue.length, 3);
  g.run(0.5); assert.strictEqual(g.voice.queue.length, 2);
});

check('every time it is opened it introduces itself, once', () => {
  const g = load({ met: false, kept: { 'blackdrop-met': 'yes' } }); // the version before kept that, and then stayed silent
  g.run(1); assert.strictEqual(g.voice.line, null, 'not before you have seen it');
  g.run(3); assert.strictEqual(g.voice.line?.on, 'first');
  g.voice.playing = false; g.run(0.1); // the clip is over
  assert.strictEqual(g.voice.line, null);
  g.wait(g.TALK_GAP + 1); g.run(5);
  assert.notStrictEqual(g.voice.line?.on, 'first', 'not twice in one run');
  const again = load({ met: false, kept: g.kept }); // closed and opened again
  again.run(4);
  assert.strictEqual(again.voice.line?.on, 'first');
});

check('woken from game mode it does not introduce itself, but talks as always', () => {
  const g = load({ met: false, woken: true });
  g.run(5); assert.strictEqual(g.voice.line, null);
  g.react('drag'); assert.strictEqual(g.voice.line?.on, 'drag');
});

check('opened behind a maximized window it introduces itself all the same', () => {
  const g = load({ met: false });
  g.st.unseen = true; g.run(4);
  assert.strictEqual(g.voice.line?.on, 'first');
});

check('the introduction waits until it can be heard, and nothing is said before it', () => {
  const holds = { 'the goo is not drawn yet': [(g) => { g.gfx.gl = null; }, (g) => { g.gfx.gl = {}; }], muted: [(g) => { g.voice.quiet = true; }, (g) => { g.voice.quiet = false; }],
    'about to go back to its edge': [(g) => { g.dock.restore = true; }, (g) => { g.dock.restore = false; }], 'on another form': [(g) => { g.st.mode = 'music'; }, (g) => { g.st.mode = 'ball'; }] };
  for (const [why, [hold, release]] of Object.entries(holds)) {
    const g = load({ met: false });
    hold(g); g.run(5); g.react('skip'); g.wait(g.TALK_EVERY[1] + 5); g.move(); g.run(0.1);
    assert.strictEqual(g.voice.line, null, why);
    release(g); g.run(4);
    assert.strictEqual(g.voice.line?.on, 'first', why);
  }
});

check('cut off by a call or a game, the introduction does not start over after it', () => {
  const g = load({ met: false });
  g.run(3); g.hush(); g.run(5);
  assert.strictEqual(g.voice.line, null, 'not at once');
  g.wait(g.TALK_GAP); g.run(3);
  assert.strictEqual(g.voice.line, null, 'nor later');
});

check('the introduction is not given up on halfway, but a stalled one is', () => {
  const g = load(), first = g.LINES.find((l) => l.on === 'first');
  g.say(first); g.wait(66); g.run(0.1);
  assert.strictEqual(g.voice.line, first);
  g.wait(30); g.run(0.1);
  assert.strictEqual(g.voice.line, null);
});

check('clicked, it mumbles on for a moment, gives up its introduction, sulks, and does not start over', () => {
  const g = load({ met: false });
  g.run(3); assert.strictEqual(g.skipIntro(), true);
  g.run(0.4); assert.strictEqual(g.voice.line?.on, 'first', 'still mumbling');
  assert.strictEqual(g.skipIntro(), true, 'a second click changes nothing');
  assert.strictEqual(g.muffled.length, 1); assert(g.muffled[0] < 0);
  g.run(0.6); assert.strictEqual(g.voice.line?.on, 'gagged');
  assert.strictEqual(g.skipIntro(), true, 'nor does one in the silence before it sulks');
  g.run(0.7); assert.strictEqual(g.skipIntro(), false, 'from here on a click opens the menu');
  g.run(1); g.voice.playing = false; g.run(0.1); g.wait(g.TALK_GAP + 1); g.run(5);
  assert.strictEqual(g.voice.line, null);
});

check('cut off while it mumbles, it neither sulks nor starts over later', () => {
  const g = load({ met: false });
  g.run(3); g.skipIntro(); g.hush(); g.run(2);
  assert.strictEqual(g.voice.line, null);
  g.wait(g.TALK_GAP); g.run(5);
  assert.strictEqual(g.voice.line, null);
});

check('clicked just before its introduction ends, it still sulks', () => {
  const g = load({ met: false });
  g.run(3); g.skipIntro(); g.voice.playing = false; g.run(1);
  assert.strictEqual(g.voice.line?.on, 'gagged');
});

check('a click stops a talk like the introduction, and nothing else goes on during one', () => {
  const g = load(), talk = g.LINES.find((l) => l.long);
  g.say(talk); g.run(0.5);
  assert.strictEqual(g.telling(), true);
  assert.strictEqual(g.skipIntro(), true);
  g.run(1); assert.strictEqual(g.voice.line?.on, 'gagged');
  assert.strictEqual(g.telling(), false);
});

check('a talk is not given up on halfway', () => {
  const g = load(), talk = g.LINES.find((l) => l.long);
  g.say(talk); g.wait(35); g.run(0.1);
  assert.strictEqual(g.voice.line, talk);
});

check('a click skips no other line', () => {
  const g = load();
  assert.strictEqual(g.skipIntro(), false);
  g.say(g.LINES[0]); assert.strictEqual(g.skipIntro(), false); g.run(2);
  assert.strictEqual(g.voice.line, g.LINES[0]);
});

check('its eyes follow the introduction: menacing, flat for the clock, frightened at the end', () => {
  const eyes = (at, clicked) => {
    const g = load(); g.say(g.LINES.find((l) => l.on === 'first')); g.run(1); g.wait(at - 1); if (clicked) g.skipIntro();
    g.ball.squint = g.st.face.surprise = 0; g.run(0.05);
    return [g.ball.squint > 0.2, g.st.face.surprise > 0.2].join();
  };
  assert.deepStrictEqual([10, 50, 60, 64].map((at) => eyes(at)), ['true,false', 'false,false', 'true,false', 'false,true']);
  assert.strictEqual(eyes(10, true), 'false,true', 'frightened when it is gagged');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + e.message); }
}
console.log(`${checks.length - failed} of ${checks.length} passed`);
process.exitCode = failed ? 1 : 0;
