// Logic checks for app/ui/pet.js, the climbing on windows: node preview/pet.test.js (dev only, never shipped).
// settings.js and pet.js load like the page loads them, plain scripts sharing globals, with the other files' few globals stubbed.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ui = (name) => fs.readFileSync(path.join(__dirname, '../app/ui', name), 'utf8');
const { defaults } = JSON.parse(ui('settings.json'));
const plain = (o) => JSON.parse(JSON.stringify(o));

const S = 1.25;
const SCREEN = { name: 'one', x: 0, y: 0, w: 1920, h: 1080, s: S, work: { x: 0, y: 0, w: 1920, h: 1020 } };
const win = (id, x, y, w, h, perch = true) => ({ id, x, y, w, h, perch });
const NOTES = win(7, 700, 400, 700, 500); // room above it and on both sides

/** The page around the pet, on a clock the checks move by hand. windows is what the PC has open, front to back. */
function load(windows = [NOTES]) {
  const ctx = vm.createContext({ console, Float32Array, performance, windows });
  vm.runInContext(`
    Math.random = () => 0.5; // the same way up every time
    const ANCHOR = { x: 300, y: 270 }, EV_FIRST = 45, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), clamp01 = (v) => clamp(v, 0, 1), smooth01 = (x) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
    const st = { t: 500, mode: 'ball', w: [1, 0, 0, 0, 0, 0], head: { x: 0, y: 0 }, body: { x: 0, y: 0 }, face: {}, pointer: null, busy: false, wobble: 0 };
    const ball = { ev: null, eat: { on: false }, calm: true, breath: 0, nap: 0, gaze: { x: 0, y: 0, next: 0 }, nextEv: 0 }, clk = { eat: { on: false } }, voice = {}, reduce = { matches: false }, gfx = { gl: {} };
    const island = { away: false, leap: null }, dock = { on: false, drag: null, down: false, screens: [${JSON.stringify(SCREEN)}], win: { x: 1000, y: 200 }, ours: 0 };
    let now = 100, scale = ${S}; const seconds = () => now, dpr = () => scale, corner = () => ({ x: 11, y: 22 }), readScreens = async () => { dock.asked = (dock.asked || 0) + 1; }, hush = () => {}, gobbleStop = () => {}, eatStop = () => {};
    const inRect = (x, y, r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
    const homeScreen = (home) => dock.screens.find((q) => inRect(home.x + ANCHOR.x * q.s, home.y + ANCHOR.y * q.s, q));
    const jolt = () => {}, ripple = () => {}, ballCenter = () => ({ x: 0, y: 0 }), logError = (e) => { throw e; };
    const sent = [], invoke = async (cmd, args) => { if (cmd === 'windows') return windows; sent.push([cmd, args]); }, layer = invoke;
    const moveWindow = (to) => { Object.assign(dock.win, to); };
  `, ctx);
  for (const name of ['settings.js', 'pet.js']) vm.runInContext(ui(name), ctx, { filename: name });
  const g = vm.runInContext('({ PET, pet, perchOn, pickPerch, wayUp, legAt, heave, petGo, petTick, petFrame, petGrab, petHome, petCorner, applySettings, habits, st, ball, dock, sent, wait: (s) => { now += s; }, rescale: (s) => { scale = s; } })', ctx);
  g.windows = windows;
  g.applySettings(defaults);
  g.sent.length = 0;
  /** Plays secs of frames; what the pet asks the app for in between is answered. */
  g.run = async (secs, each) => { for (let i = 0; i < secs * 60; i++) { g.wait(1 / 60); g.st.t += 1 / 60; g.petFrame(1 / 60, false); if (each) each(); await null; await null; await null; } };
  g.up = async () => { await g.petGo(); await g.run(12); };
  g.last = (cmd) => g.sent.filter(([c]) => c === cmd).at(-1)?.[1];
  return g;
}

const checks = [], check = (name, fn) => checks.push([name, fn]);
const pick = (g, list, screens = [SCREEN]) => plain(g.pickPerch(list, screens, () => 0) || null);

check('sits on a normal window with room above it, not on a maximized one or a panel', () => {
  const g = load();
  assert.strictEqual(pick(g, [win(1, 0, 0, 1920, 1020, false), NOTES]), null, 'a maximized window in front covers it');
  assert.strictEqual(pick(g, [NOTES]).id, 7);
  assert.strictEqual(pick(g, [win(2, 100, 400, 700, 400, false)]), null);
  assert.strictEqual(pick(g, []), null);
});

check('a window too small to sit on is left alone', () => {
  assert.strictEqual(pick(load(), [win(1, 700, 400, 260, 500)]), null);
});

check('the ball stays on the screen: too high up it hangs on the side instead', () => {
  const g = load(), p = pick(g, [win(1, 700, 60, 700, 800)]);
  assert.ok(!p.seat && p.walls.length === 2);
  for (const { y } of g.wayUp(p, { x: 300, y: 600 }, () => 0.5).legs.slice(1).map((l) => l.to)) assert.ok(60 / S + y - g.PET.head >= 0, 'its head leaves the screen');
});

check('keeps clear of the part of the edge another window covers', () => {
  const g = load(), front = win(1, 1000, 300, 900, 500, false), { seat } = pick(g, [front, NOTES]);
  assert.ok(700 + (seat[1] + g.PET.side) * S <= 1000, 'under the front window: ' + seat);
  assert.strictEqual(pick(g, [win(1, 600, 300, 1000, 500, false), NOTES]), null);
});

check('keeps clear of the window\'s own buttons', () => {
  const { seat } = pick(load(), [NOTES]);
  assert.ok(seat[1] <= 700 / S - 150);
});

check('the way up is one line: side, corner, top', () => {
  const g = load(), { legs, side } = g.wayUp(pick(g, [NOTES]), { x: 100, y: 800 }, () => 0.5);
  assert.deepStrictEqual(plain(legs.map((l) => l.kind)), ['leap', 'climb', 'corner', 'stroll']);
  assert.strictEqual(side, -1);
  for (let i = 1; i < legs.length; i++) {
    const a = plain(i > 1 ? g.legAt(legs[i - 1], 1) : legs[0].to), b = plain(g.legAt(legs[i], 0));
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.01, `${legs[i - 1].kind} ends at ${JSON.stringify(a)}, ${legs[i].kind} starts at ${JSON.stringify(b)}`);
  }
  assert.strictEqual(plain(g.legAt(legs.at(-1), 1)).y, -g.PET.sit);
});

check('it never sinks into the window on the way', () => {
  const g = load(), { legs } = g.wayUp(pick(g, [NOTES]), { x: 100, y: 800 }, () => 0.5);
  for (const l of legs.slice(1)) for (let k = 0; k <= 1; k += 0.05) {
    const { x, y } = g.legAt(l, k), out = Math.hypot(Math.max(-x, x - 700 / S, 0), Math.max(-y, 0));
    assert.ok(out >= g.PET.sit - 0.01, `${l.kind} at ${k.toFixed(2)} is only ${out} off`);
  }
});

check('with no room beside it, it lands on the top from above', () => {
  const g = load(), wide = win(1, 40, 400, 1840, 500), { legs } = g.wayUp(pick(g, [wide]), { x: 960, y: 300 }, () => 0.5);
  assert.deepStrictEqual(plain(legs.map((l) => l.kind)), ['leap']);
  const L = { ...legs[0], from: { x: 700, y: 200 } };
  assert.ok(g.legAt(L, 0.97).y < g.legAt(L, 1).y);
});

check('heaves go forward only, and all the way', () => {
  const g = load();
  let last = 0;
  for (let k = 0; k <= 1.0001; k += 0.01) { const v = g.heave(Math.min(1, k), 4); assert.ok(v >= last - 1e-9); last = v; }
  assert.strictEqual(g.heave(1, 4), 1);
});

check('up there it holds on to the window, above the apps, home remembered', async () => {
  const g = load(), home = plain(g.dock.win);
  await g.up();
  assert.ok(g.pet.on && !g.pet.leg);
  assert.deepStrictEqual(plain(g.sent[0]), ['dock_layer', { on: true, home, focus: false }]);
  const { hold } = plain(g.last('perch_hold'));
  assert.strictEqual(hold.id, 7);
  assert.strictEqual(hold.y, Math.round((-g.PET.sit - 270) * S));
});

check('after a while it goes home and gives the layer back', async () => {
  const g = load(), home = plain(g.dock.win);
  await g.up();
  g.wait(5 * 60);
  await g.run(3);
  assert.ok(!g.pet.on);
  assert.deepStrictEqual(plain(g.dock.win), home);
  assert.deepStrictEqual(plain(g.last('perch_hold')), { hold: null });
  assert.deepStrictEqual(plain(g.last('dock_layer')), { on: false, home });
});

check('the window closes, is maximized or covered: it goes home', async () => {
  for (const change of [() => [], () => [{ ...NOTES, x: 0, y: 0, w: 1920, h: 1020, perch: false }], () => [win(1, 0, 0, 1920, 1020, false), NOTES]]) {
    const g = load();
    await g.up();
    g.windows.splice(0, 9, ...change());
    await g.run(3);
    assert.ok(!g.pet.on);
  }
});

check('it walks back onto an edge that got a little shorter', async () => {
  const g = load();
  await g.up();
  const x = g.pet.at.x;
  g.windows.splice(0, 1, { ...NOTES, w: Math.round((x + 130) * S) });
  await g.run(5);
  assert.ok(g.pet.on && g.pet.at.x < x - 5, `from ${x} to ${g.pet.at.x}`);
});

check('it waits with a menu or a form open, and does not leave while it is used', async () => {
  const g = load();
  await g.petGo();
  await g.run(2);
  g.st.mode = 'menu';
  await g.run(0.2);
  const at = plain(g.pet.at);
  g.wait(9 * 60);
  await g.run(3);
  assert.deepStrictEqual(plain(g.pet.at), at);
  assert.ok(g.pet.on);
});

check('a form opened up there never flies off: it goes home once it is a ball again', async () => {
  for (const why of [(g) => g.windows.splice(0, 9), (g) => g.petCorner([1296, 476]), (g) => { const s = plain(defaults); s.life.climb = false; g.applySettings(s); }]) {
    const g = load();
    await g.up();
    g.st.mode = 'music';
    const there = plain(g.dock.win);
    why(g);
    await g.run(3);
    assert.deepStrictEqual(plain(g.dock.win), there);
    assert.ok(g.pet.on);
    g.st.mode = 'ball';
    await g.run(3);
    assert.ok(!g.pet.on);
  }
});

const TWO = { name: 'two', x: 1920, y: 0, w: 1920, h: 1080, s: 1, work: { x: 1920, y: 0, w: 1920, h: 1040 } };

check('home from a screen with another scale, it lands exactly where it lived', async () => {
  const g = load([win(7, 2300, 500, 700, 500)]), home = plain(g.dock.win);
  g.dock.screens.push(TWO);
  const scales = () => g.rescale(g.dock.win.x + 375 > 1920 ? 1 : S); // Windows changes it on arrival
  await g.petGo();
  await g.run(12, scales);
  g.wait(5 * 60);
  await g.run(3, scales);
  assert.ok(!g.pet.on);
  assert.deepStrictEqual(plain(g.dock.win), home);
});

check('its window is dragged onto a screen with another scale: it still sits on the edge', async () => {
  const g = load();
  g.dock.screens.push(TWO);
  await g.up();
  g.windows.splice(0, 1, win(7, 2300, 500, 560, 400));
  g.rescale(1);
  await g.run(1);
  assert.strictEqual(plain(g.last('perch_hold')).hold.y, -g.PET.sit - 270);
});

check('the screen it lived on is gone: it gets a new home in the corner', async () => {
  const g = load();
  await g.up();
  g.pet.home = { x: -3000, y: 200 };
  g.petHome();
  await g.run(3);
  assert.deepStrictEqual(plain(g.dock.win), { x: 11, y: 22 });
  assert.deepStrictEqual(plain(g.last('dock_layer')).home, { x: 11, y: 22 });
});

check('hanging on a side, it moves along when the window gets narrower', async () => {
  const g = load([win(7, 700, 60, 700, 800)]);
  await g.up();
  const right = g.pet.side > 0;
  g.windows.splice(0, 1, win(7, right ? 700 : 900, 60, 500, 800));
  await g.run(1);
  assert.ok(g.pet.on);
  assert.strictEqual(g.pet.at.x, right ? 500 / S + g.PET.sit : -g.PET.sit);
});

check('something that only passes over the edge does not chase it away', async () => {
  const g = load();
  await g.up();
  const { x } = plain(g.pet.at);
  g.windows.unshift(win(1, 0, 0, 1920, 1020, false));
  await g.run(0.7);
  g.windows.shift();
  await g.run(2);
  assert.ok(g.pet.on && !g.pet.leg);
  assert.strictEqual(g.pet.at.x, x);
});

check('a form dragged off its window: that is its new home, and the tray can still fetch it', async () => {
  const g = load();
  await g.up();
  g.st.mode = 'music';
  g.dock.down = true;
  g.petGrab();
  Object.assign(g.dock.win, { x: 100, y: 300 });
  g.dock.down = false;
  await g.run(0.2);
  assert.deepStrictEqual(plain(g.last('dock_layer')), { on: true, home: { x: 100, y: 300 }, focus: false });
  assert.strictEqual(g.sent.filter(([c, a]) => c === 'dock_layer' && a.home.x === 100).length, 1);
  g.petCorner([1296, 476]);
  await g.run(0.2);
  assert.deepStrictEqual(plain(g.dock.win), { x: 1296, y: 476 });
  assert.deepStrictEqual(plain(g.last('dock_layer')), { on: false, home: { x: 1296, y: 476 } });
});

check('up there it can take the keyboard only for the search', async () => {
  const g = load();
  await g.up();
  const asked = () => plain(g.sent.filter(([c]) => c === 'dock_layer').map(([, a]) => a.focus));
  assert.deepStrictEqual(asked(), [false]); // or the next app that closes would hand it the keyboard
  g.st.mode = 'menu';
  await g.run(0.5);
  assert.deepStrictEqual(asked(), [false]);
  g.st.mode = 'search';
  await g.run(0.5);
  assert.deepStrictEqual(asked(), [false, true]);
  g.st.mode = 'ball';
  await g.run(0.5);
  assert.deepStrictEqual(asked(), [false, true, false]);
});

check('goes by itself only when it may', async () => {
  const goes = async (setup) => { const g = load(); g.wait(60 * 60); g.habits.floats = false; setup(g); g.petTick(); await g.run(0.1); return g.pet.on; };
  assert.ok(await goes(() => {}));
  assert.ok(!await goes((g) => { g.habits.floats = true; }), 'the small floating ball stays where you find it');
  assert.ok(!await goes((g) => { g.habits.climb = false; }));
  assert.ok(!await goes((g) => { g.habits.locked = true; }));
  assert.ok(!await goes((g) => { g.ball.calm = false; }));
  assert.ok(!await goes((g) => { g.st.mode = 'music'; }));
  assert.ok(!await goes((g) => { g.dock.on = true; }));
  assert.ok(!await goes((g) => { g.st.busy = true; }));
  const early = load();
  early.petTick();
  await early.run(0.1);
  assert.ok(!early.pet.on, 'right after the start');
});

check('switched off in the panel, it comes down', async () => {
  const g = load();
  await g.up();
  const s = plain(defaults);
  s.life.climb = false;
  g.applySettings(s);
  await g.run(3);
  assert.ok(!g.pet.on);
});

check('let go near a top edge it sits there; anywhere else is its new home', async () => {
  for (const [x, y, sits] of [[1000 - 300 * S, 400 - (90 + 270) * S, true], [100, 300, false]]) {
    const g = load(), home = plain(g.dock.win);
    await g.up();
    g.dock.down = true;
    g.petGrab();
    assert.deepStrictEqual(plain(g.last('perch_hold')), { hold: null });
    await g.run(0.5);
    Object.assign(g.dock.win, { x, y });
    g.dock.down = false;
    await g.run(2);
    assert.strictEqual(g.pet.on, sits);
    if (sits) assert.deepStrictEqual(plain(g.pet.home), home);
    else assert.deepStrictEqual(plain(g.last('dock_layer')), { on: false });
  }
});

check('grabbed again right after it was let go, it still finds a place afterwards', async () => {
  const g = load();
  await g.up();
  g.dock.down = true;
  g.petGrab();
  await g.run(0.2);
  g.dock.down = false;
  g.petFrame(1 / 60, false); // it asks for the windows, and before the answer it is in the hand again
  g.dock.drag = { home: {} };
  await g.run(0.2);
  assert.ok(g.pet.lift);
  g.dock.drag = null;
  Object.assign(g.dock.win, { x: 100, y: 300 });
  await g.run(0.5);
  assert.deepStrictEqual(plain(g.last('dock_layer')), { on: false });
});

check('called as the search bar on its way home, it stays in front until it is a ball again', async () => {
  const g = load();
  await g.up();
  g.petHome();
  await g.run(0.4);
  g.st.mode = 'search';
  await g.run(3);
  assert.strictEqual(g.last('dock_layer').on, true);
  g.st.mode = 'ball';
  await g.run(0.1);
  assert.strictEqual(g.last('dock_layer').on, false);
});

check('caught by an edge out of the hand, the edge has it', async () => {
  const g = load();
  await g.up();
  g.dock.down = true;
  g.petGrab();
  const asked = g.sent.length;
  g.dock.on = true;
  await g.run(0.2);
  g.dock.down = false;
  await g.run(1);
  assert.strictEqual(g.sent.length, asked);
});

check('the tray\'s corner is its new home', async () => {
  const g = load();
  await g.up();
  g.petCorner([1296, 476]);
  await g.run(3);
  assert.deepStrictEqual(plain(g.last('dock_layer')), { on: false, home: { x: 1296, y: 476 } });
});

check('under reduced motion it does not climb, and comes straight down', async () => {
  const g = load(), home = plain(g.dock.win);
  await g.up();
  g.petFrame(1 / 60, true);
  assert.ok(!g.pet.on);
  assert.deepStrictEqual(plain(g.dock.win), home);
  g.habits.motion = 'on';
  g.wait(60 * 60);
  g.petTick();
  await g.run(0.1);
  assert.ok(!g.pet.on);
});

check('off its place, or floating, it asks for the screens again: one may be gone', () => {
  for (const [on, floats, asks] of [[true, false, 1], [false, true, 1], [false, false, 0]]) {
    const g = load();
    g.pet.on = on; g.habits.floats = floats; g.dock.asked = 0;
    g.petTick();
    assert.strictEqual(g.dock.asked, asks, 'up: ' + on + ', floating: ' + floats);
  }
});

(async () => {
  let failed = 0;
  for (const [name, fn] of checks) {
    try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')); }
  }
  console.log(failed ? failed + ' failed' : 'all ' + checks.length + ' passed');
  process.exitCode = failed ? 1 : 0;
})();
