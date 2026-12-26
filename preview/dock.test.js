// Logic checks for app/ui/dock.js, the edge dock's rules: node preview/dock.test.js (dev only, never shipped).
// dock.js loads like the page loads it, a plain script sharing globals, with goo.js's few globals stubbed here.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

function load() {
  const ctx = vm.createContext({ console, Float32Array, performance });
  vm.runInContext(`
    const ANCHOR = { x: 300, y: 270 }, habits = { locked: false, island: false }, pet = { on: false, lift: false }, island = { away: false }, islandCalls = () => false;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const clamp01 = (v) => clamp(v, 0, 1);
    const els = {}, $ = (id) => els[id] ||= { style: {}, classList: { toggle() {} } };
    const tauri = { window: { availableMonitors: async () => [] } };
    let placed = Promise.resolve();
    const gfx = { gooD: true }, media = {}, sent = [], logError = (e) => { throw e; }, hush = () => {}, gobbleStop = () => {};
    const ball = { ev: null, eat: {} }, st = { mode: 'ball', w: [1, 0, 0, 0, 0, 0], head: {}, body: {}, mouse: {}, pointer: null, busy: false };
    const go = (mode) => { st.mode = mode; }, invoke = async (cmd, args) => { sent.push([cmd, args]); }, window = { devicePixelRatio: 1.25 };
    const appWindow = { setPosition: async () => {} };
    tauri.window.PhysicalPosition = class { constructor(x, y) { this.x = x; this.y = y; } };
    const ballCenter = () => ({ x: 0, y: 0 }), smooth01 = (x) => x * x * (3 - 2 * x);
    const spring = (s, target, k, c, dt) => { s.v += (k * (target - s.x) - c * s.v) * dt; s.x += s.v * dt; };
  `, ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/ui/dock.js'), 'utf8'), ctx, { filename: 'dock.js' });
  return vm.runInContext('({ DOCK, screenOf, edgeAt, spotOn, windowAt, newDock, holdStep, dockStep, $, dock, dockIn, dockOver, dockPlace, dockDrag, dragFrame, dockMoved, dockFeed, dockRelease, dockSaved, looseFrame, dockTo, comeOut, dockTick, undock, slideFrame, movedSpot, edgeX, edgeY, outOf, alongOf, st, sent, tauri, readScreens, start: (p) => { placed = p; } })', ctx);
}
const g = load(), DT = 1 / 60;
const plain = (o) => JSON.parse(JSON.stringify(o)); // objects made inside the vm have other prototypes

const S = 1.25;
const SCREEN = { x: 0, y: 0, w: 1920, h: 1080, s: S, work: { x: 0, y: 0, w: 1920, h: 1020 } };
const SECOND = { x: 1920, y: 0, w: 1920, h: 1080, s: S, work: { x: 1920, y: 0, w: 1920, h: 1020 } };
const edge = (x, y, screens = [SCREEN]) => g.edgeAt(x, y, screens)?.edge ?? null;

/** A docked goo and the hand on it: run(secs, change) keeps the last input and returns everything dockStep said. */
function hand(over = {}) {
  const d = Object.assign(g.newDock(), { on: true, spot: { edge: 'top', x: 960, y: 0 }, byHand: true });
  const i = { out: 300, along: 0, over: false, pressed: false, down: false, t: 0, far: 0, ...over };
  const run = (secs, change = {}, each) => {
    Object.assign(i, change);
    const said = [];
    for (let n = Math.round(secs / DT); n > 0; n--) {
      i.t += DT;
      const s = g.dockStep(d, i, DT);
      if (s) said.push(s);
      if (each) each(d);
    }
    return said;
  };
  const frame = (change) => run(DT, change);
  return { d, i, run, frame };
}
/** The hand's usual moves: rest on the line, press it, pull until the goo is meant to be `to` px out, let go. */
const wake = (h) => h.run(0.8, { over: true, out: 2 });
const press = (h) => h.frame({ pressed: true, down: true });
const pullTo = (h, to, secs = 0.3) => {
  const from = h.i.out, start = h.d.press.pull, said = [];
  const steps = Math.round(secs / DT);
  for (let n = 1; n <= steps; n++) said.push(...h.frame({ out: from + ((to - start) * n) / steps }));
  return said;
};
const release = (h, over = false) => h.frame({ pressed: false, down: false, over });
const opened = () => { const h = hand(); wake(h); press(h); pullTo(h, 95); h.frame({ pressed: false, down: false, over: true }); h.run(1); return h; };

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('no two of the page\'s scripts use the same name', () => {
  const ui = path.join(__dirname, '../app/ui'), html = fs.readFileSync(path.join(ui, 'index.html'), 'utf8');
  const files = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => fs.readFileSync(path.join(ui, m[1]), 'utf8'));
  assert(files.length > 5);
  new vm.Script(files.join('\n')); // they share one scope: a name declared twice stops a whole file from loading
});

check('finds the edge', () => {
  assert.strictEqual(edge(900, 0), 'top');
  assert.strictEqual(edge(900, 2), 'top');
  assert.strictEqual(edge(900, 40), null);
  assert.strictEqual(edge(0, 500), 'left');
  assert.strictEqual(edge(1919, 500), 'right');
  assert.strictEqual(edge(900, 1019), null, 'not the taskbar: only the sides and the top');
  assert.strictEqual(edge(900, 1079), null);
});

check('the edge between two screens does not count', () => {
  assert.strictEqual(edge(1919, 500, [SCREEN, SECOND]), null);
  assert.strictEqual(edge(1921, 500, [SCREEN, SECOND]), null);
  assert.strictEqual(edge(3839, 500, [SCREEN, SECOND]), 'right');
  assert.strictEqual(edge(5000, 500, [SCREEN, SECOND]), null, 'on no screen');
});

check('stays inside the limits', () => {
  assert.strictEqual(g.spotOn('top', 0, 0, SCREEN).x, (24 + 170) * S);
  assert.strictEqual(g.spotOn('top', 1919, 0, SCREEN).x, 1920 - (150 + 170) * S);
  assert.deepStrictEqual(plain(g.spotOn('top', 900, 2, SCREEN)), { edge: 'top', x: 900, y: 0 });
  assert.deepStrictEqual(plain(g.spotOn('bottom', 1919, 1030, SCREEN)), { edge: 'bottom', x: 1920 - (24 + 170) * S, y: 1020 });
  assert.strictEqual(g.spotOn('left', 0, 0, SCREEN).y, (24 + 135 / 2) * S);
  const tiny = { ...SCREEN, w: 500, work: { ...SCREEN.work, w: 500 } };
  assert.strictEqual(g.spotOn('top', 10, 0, tiny).x, 250, 'too narrow for its limits: the middle');
});

check('centers the window on the edge', () => {
  assert.deepStrictEqual(plain(g.windowAt({ edge: 'top', x: 960, y: 0 }, S)), { x: 585, y: -337 });
});

check('on the sides the window hangs off less, so the wide drawer fits', () => {
  assert.deepStrictEqual(plain(g.windowAt({ edge: 'left', x: 0, y: 500 }, S)), { x: (140 - 300) * S, y: Math.round(500 - 270 * S) });
  assert.deepStrictEqual(plain(g.windowAt({ edge: 'right', x: 1920, y: 500 }, S)), { x: 1920 - (140 + 300) * S, y: Math.round(500 - 270 * S) });
});

check('out and along are the same place on every edge', () => {
  for (const [name, x, y] of [['top', 7, 30], ['bottom', 7, -30], ['left', 30, 7], ['right', -30, 7]]) {
    assert.deepStrictEqual([g.edgeX(name, 30, 7), g.edgeY(name, 30, 7)], [x, y], name);
    assert.deepStrictEqual([g.outOf(name, x, y), g.alongOf(name, x, y)], [30, 7], name);
  }
});

check('keeps its place when the screen changes', () => {
  const big = { ...SCREEN, w: 2560, h: 1440, work: { x: 0, y: 0, w: 2560, h: 1380 } };
  const spot = { edge: 'top', x: 1152, y: 0 }; // 60% along
  assert.deepStrictEqual(plain(g.movedSpot(spot, SCREEN, [big])), { edge: 'top', x: 1536, y: 0 });
  assert.deepStrictEqual(plain(g.movedSpot(spot, SCREEN, [SCREEN])), spot, 'nothing changed');
  const small = { ...SCREEN, w: 1000, work: { ...SCREEN.work, w: 1000 } };
  assert.strictEqual(g.movedSpot({ edge: 'top', x: 1520, y: 0 }, SCREEN, [small]).x, 1000 - (150 + 170) * S, 'inside the limits');
  assert.strictEqual(g.movedSpot(spot, { ...SCREEN, name: 'B' }, [{ ...SCREEN, name: 'A' }]), null, 'its screen is gone');
});

check('reads a screen from Tauri', () => {
  const m = { position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: S,
    workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1020 } } };
  assert.deepStrictEqual(plain(g.screenOf(m)), SCREEN);
});

const AT = { edge: 'top', screen: SCREEN };
const holding = (d, secs, at, down = true) => {
  const said = [];
  for (let n = Math.round(secs / DT); n > 0; n--) { const s = g.holdStep(d, at, down, DT); if (s) said.push(s); }
  return said;
};
check('docks after a one second hold, the button still down', () => {
  const early = g.newDock();
  assert.deepStrictEqual([...holding(early, 0.95, AT), ...holding(early, 0.5, AT, false)], []);
  const d = g.newDock();
  assert.strictEqual(holding(d, 1.05, AT)[0], 'dock');
});

check('leaving the edge resets the hold', () => {
  const d = g.newDock();
  assert.deepStrictEqual([...holding(d, 0.7, AT), ...holding(d, 0.1, null), ...holding(d, 0.7, AT), ...holding(d, 0.1, AT, false)], []);
  const corner = g.newDock();
  assert.deepStrictEqual([...holding(corner, 0.7, AT), ...holding(corner, 0.7, { edge: 'left', screen: SCREEN }), ...holding(corner, 0.1, AT, false)], [], 'another edge is a new hold');
});

check('a quick pass does not wake it', () => {
  const h = hand();
  h.run(0.15, { over: true, out: 2 });
  assert.strictEqual(h.d.pull.x, 0);
  h.run(0.3, { over: false });
  assert.strictEqual(h.d.pull.x, 0, 'gone again before it noticed');
  h.run(0.8, { over: true });
  assert(Math.abs(h.d.pull.x - 22) < 2, 'awake at ' + h.d.pull.x);
});

check('the taskbar wakes from 14 px', () => {
  const awake = (name, out) => {
    const h = hand();
    Object.assign(g.dock, { on: true, isOpen: false, awake: false, spot: { edge: name, x: 960, y: 0 } });
    Object.assign(g.dockIn, { out, along: 0 });
    h.run(0.4, { over: g.dockOver(), out });
    Object.assign(g.dock, { on: false, spot: null });
    return h.d.awake;
  };
  assert.strictEqual(awake('bottom', 12), true);
  assert.strictEqual(awake('top', 12), false);
  assert.strictEqual(awake('top', 2), true);
});

check('peeks out once after a trip of its own', () => {
  const h = hand();
  h.d.peek = 2;
  h.run(1.5, { over: false });
  assert(Math.abs(h.d.pull.x - 22) < 2, 'a drip at ' + h.d.pull.x);
  h.run(2);
  assert(Math.abs(h.d.pull.x) < 0.5, 'flat again at ' + h.d.pull.x);
  assert.strictEqual(h.d.awake, false);
});

check('does not wake while something else is dragged', () => {
  const h = hand();
  h.run(1, { over: true, out: 2, down: true });
  assert.strictEqual(h.d.pull.x, 0);
});

check('a click pokes, a pull opens', () => {
  const h = hand();
  wake(h); press(h);
  h.frame({ out: h.i.out + 3 });
  assert.deepStrictEqual(release(h, true), ['poke']);
  assert.strictEqual(h.d.isOpen, false);
  press(h);
  assert.deepStrictEqual(pullTo(h, 80), []);
  assert.deepStrictEqual(release(h), []);
  h.run(1.5);
  assert(Math.abs(h.d.pull.x) < 0.5, 'snapped back to ' + h.d.pull.x);
  h.i.out = 2; wake(h); press(h);
  assert.deepStrictEqual(pullTo(h, 95), ['open']);
  assert.strictEqual(h.d.isOpen, true);
});

check('sideways slides', () => {
  const h = hand();
  wake(h); press(h);
  assert.deepStrictEqual(h.frame({ along: 12, out: h.i.out + 4 }), ['slide']);
  const said = h.run(0.5, { out: 200 });
  assert(said.every((s) => s === 'slide'), 'a slide stays a slide: ' + [...new Set(said)]);
  assert.strictEqual(h.d.isOpen, false);
  assert.deepStrictEqual(release(h), []);
});

check('stays awake while held, even where the mouse runs past the end of the slide', () => {
  const h = hand();
  wake(h); press(h);
  h.run(0.5, { along: 90, over: false });
  assert.strictEqual(h.d.awake, true);
  release(h);
  h.run(0.1, { over: false });
  assert.strictEqual(h.d.awake, false);
});

check('closes three ways', () => {
  const push = opened();
  push.i.out = 100; press(push);
  assert.deepStrictEqual(push.frame({ out: 100 - 28 }), ['close']);
  assert.deepStrictEqual(push.run(0.3, { out: 30 }), [], 'the rest of that press does nothing more');
  const elsewhere = opened();
  assert.deepStrictEqual(elsewhere.frame({ down: true, over: false }), ['close']);
  const away = opened();
  assert.deepStrictEqual(away.run(4.8, { over: false }), []);
  assert.deepStrictEqual(away.run(0.3), ['close']);
});

check('a button press in the drawer is only a press', () => {
  const h = opened();
  assert.deepStrictEqual(h.run(0.3, { over: true, down: true, pressed: false, out: 100 }), []);
  assert.deepStrictEqual(h.run(0.3, { out: 40 }), []);
  assert.strictEqual(h.d.isOpen, true);
});

check('dragging off a button keeps the drawer open', () => {
  const h = opened();
  h.run(0.2, { over: true, down: true, pressed: false, out: 100 });
  assert.deepStrictEqual(h.run(0.5, { over: false, out: 190 }), []);
  assert.deepStrictEqual(h.run(0.1, { down: false }), []);
  assert.deepStrictEqual(h.frame({ down: true }), ['close']); // a fresh click out there still closes it
});

check('the press that opened it can push it shut again', () => {
  const h = hand();
  wake(h); press(h); pullTo(h, 120);
  assert.strictEqual(h.d.isOpen, true);
  assert.deepStrictEqual(h.frame({ out: 40 }), ['close']);
});

check('comes loose as soon as it is far out', () => {
  const h = hand();
  wake(h); press(h); pullTo(h, 120);
  assert.deepStrictEqual(h.run(0.2, { out: 170 }), ['undock']);
  const near = hand();
  wake(near); press(near); pullTo(near, 120);
  assert.deepStrictEqual(near.run(3, { out: 150 }), []);
  const back = hand();
  wake(back); press(back); pullTo(back, 120);
  assert.deepStrictEqual([...back.run(0.08, { out: 170 }), ...back.run(0.2, { out: 150 }), ...back.run(0.08, { out: 170 })], [], 'a touch past it and back does not');
});

check('on a side it comes loose past its deeper drawer', () => {
  const h = hand({ far: 205 }); // 340 px deep instead of 135
  wake(h); press(h); pullTo(h, 120);
  assert.deepStrictEqual(h.run(3, { out: 340 }), []);
  assert(h.d.pull.x > 330, 'the goo follows that far: ' + h.d.pull.x);
  assert.deepStrictEqual(h.run(0.2, { out: 370 }), ['undock']);
});

check('the goo never stretches past 230', () => {
  const h = hand();
  wake(h); press(h);
  let most = 0;
  h.run(0.9, { out: 600 }, (d) => { most = Math.max(most, d.pull.x); });
  assert(most > 200 && most <= 230, 'stretched to ' + most);
});

check('release seen only by the cursor feed ends the pull', () => {
  const h = hand();
  wake(h); press(h); pullTo(h, 60);
  h.run(1.5, { down: false, over: false }); // pressed is still set: the page never saw the release
  assert(Math.abs(h.d.pull.x) < 0.5, 'at ' + h.d.pull.x);
});

check('grabbing again starts from the current pull', () => {
  const h = hand();
  wake(h); press(h); pullTo(h, 80); h.run(0.3); release(h);
  let before = 0, last = h.d.pull.x;
  while (h.d.pull.x > 40) { last = h.d.pull.x; h.frame({}); before = Math.abs(h.d.pull.x - last); }
  last = h.d.pull.x;
  h.frame({ pressed: true, down: true, over: true });
  assert(Math.abs(h.d.pull.x - last) <= before, `${Math.abs(h.d.pull.x - last)} px after the press, ${before} before it`);
});

check('the song hides with the drawer it hangs in', () => {
  Object.assign(g.dock, { vis: 1, song: 1, spot: { edge: 'top', x: 960, y: 0 } });
  g.dockPlace();
  assert.strictEqual(g.$('drawer').style.visibility, 'visible');
  g.dock.vis = 0.5;
  g.dockPlace();
  assert.strictEqual(g.$('drawer').style.visibility, 'hidden');
  assert.notStrictEqual(g.$('d-song').style.visibility, 'visible', 'that would show it on its own');
});

check('a click over before main.rs tells of it does not count twice', () => {
  const now = performance.now();
  Object.assign(g.dock, { down: false, downAt: now - 40, upAt: now });
  g.dockFeed(true, 5, 5);
  assert.strictEqual(g.dock.down, false, 'the page already saw it end');
  g.dock.upAt = now - 500;
  g.dockFeed(true, 5, 5);
  assert.strictEqual(g.dock.down, true, 'a press somewhere else');
  Object.assign(g.dock, { down: false, sx: NaN, sy: NaN });
});

const MONITOR = { position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: S,
  workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1020 } } };
/** A fresh page with the ball at home on the one screen. */
const atHome = () => {
  const p = load();
  p.tauri.window.availableMonitors = async () => [MONITOR];
  Object.assign(p.dock.win, { x: 1000, y: 300 });
  p.saved = () => [...p.sent].filter(([cmd]) => cmd === 'dock_spot').map(([, a]) => a.docked);
  return p;
};

check('it knows no screen before it knows where its own window is', async () => {
  const p = atHome();
  let tell;
  p.start(new Promise((r) => { tell = r; }));
  p.readScreens();
  await new Promise(setImmediate);
  assert.strictEqual(p.dock.screens.length, 0, 'floating, it would glide to the side nearest to the top left corner');
  tell();
  await new Promise(setImmediate);
  assert.strictEqual(p.dock.screens.length, 1);
});

check('goes home when its screen is unplugged', async () => {
  const p = atHome();
  await p.dockTo({ edge: 'top', x: 900, y: 0 }, true);
  Object.assign(p.dock, { glide: null, screen: { ...p.dock.screen, name: 'gone' } });
  await p.dockTick();
  assert.strictEqual(p.dock.leaving, true);
});

check('restarted on an edge, it still knows its place on the desktop', async () => {
  const p = atHome();
  p.dockSaved({ edge: 'top', x: 900, y: 0, docked: true });
  await p.dockTick();
  await null;
  assert.strictEqual(p.dock.on, true);
  assert.deepStrictEqual(plain(p.dock.home), { x: 1000, y: 300 });
  assert.deepStrictEqual(plain([...p.sent].find(([cmd]) => cmd === 'dock_layer')[1].home), { x: 1000, y: 300 }, 'or main.rs would take the edge for home');
  Object.assign(p.dock, { glide: null, screen: { ...p.dock.screen, name: 'gone' } });
  await p.dockTick();
  for (let n = 0; n < 120 && p.dock.on; n++) p.looseFrame(DT, false);
  assert.strictEqual(p.st.mode, 'ball', 'home when that screen is gone');
});

check('put on an edge by hand, it forgets the spot it was to go back to', async () => {
  const p = atHome();
  p.dockSaved({ edge: 'top', x: 900, y: 0, docked: true });
  await p.dockTo({ edge: 'left', x: 0, y: 600 }, true);
  assert.strictEqual(p.dock.restore, false);
});

check('started under a fullscreen app, it goes back to its edge only after it', async () => {
  const p = atHome();
  p.st.busy = true;
  p.dockSaved({ edge: 'top', x: 900, y: 0, docked: true });
  await p.dockTick();
  await null;
  assert.strictEqual(p.dock.on, false);
  p.st.busy = false;
  await p.dockTick();
  await null;
  assert.strictEqual(p.dock.on, true);
});

check('lands right on a screen with another scale', async () => {
  const p = atHome();
  const second = { name: 'B', position: { x: 1920, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: 1,
    workArea: { position: { x: 1920, y: 0 }, size: { width: 1920, height: 1040 } } };
  p.tauri.window.availableMonitors = async () => [{ ...MONITOR, name: 'A' }, second];
  await p.readScreens();
  p.comeOut({ edge: 'top', x: 2900, y: 0 });
  assert.deepStrictEqual(plain(p.dock.win), { x: 2600, y: -270 });
});

check('the page losing the mouse to a window drag is no release', async () => {
  const p = atHome();
  p.dockFeed(true, 1375, 640);
  p.dockDrag();
  p.dockRelease();
  assert.strictEqual(p.dock.down, true);
});

check('slides down a side', async () => {
  const p = atHome();
  await p.dockTo({ edge: 'right', x: 1920, y: 500 }, true);
  Object.assign(p.dock, { sx: 1915, sy: 500, press: { along: 0 } });
  p.slideFrame(S);
  p.dock.sy = 620;
  p.slideFrame(S);
  assert.deepStrictEqual(plain(p.dock.spot), { edge: 'right', x: 1920, y: 620 });
  const at = plain(p.windowAt(p.dock.spot, S));
  assert.deepStrictEqual(plain(p.dock.win), at);
  p.dockMoved({ x: at.x, y: at.y - 40 });
  assert.deepStrictEqual(plain(p.dock.win), at, 'where the window was a moment ago does not count');
});

check('held at the edge it clings while the button is still down', async () => {
  const p = atHome();
  p.dockFeed(true, 900, 0);
  p.dockDrag();
  await new Promise((r) => setTimeout(r)); // the screens are read
  p.dockFeed(true, 900, 0);
  for (let n = Math.round(0.9 / DT); n > 0; n--) p.dragFrame(DT);
  assert.strictEqual(p.dock.on, false);
  for (let n = Math.round(0.2 / DT); n > 0 && p.dock.drag; n--) p.dragFrame(DT);
  await null;
  assert.strictEqual(p.dock.on, true);
  assert.strictEqual(p.dock.down, true, 'nobody let go');
  assert.strictEqual(p.dock.press, null, 'and that is no pull');
});

check('pulled off, the hand holds it by the middle of the ball', async () => {
  const p = atHome();
  await p.dockTo({ edge: 'top', x: 900, y: 0 }, true);
  p.undock({ x: 1200, y: 400 });
  assert.deepStrictEqual(plain([...p.sent].find(([cmd]) => cmd === 'carry')[1]), { x: 300 * S, y: 270 * S });
  assert.deepStrictEqual(plain(p.dock.win), { x: 1200 - 300 * S, y: Math.round(400 - 270 * S) });
});

check('a drag without a screen place starts nothing', () => {
  g.dockDrag();
  assert.strictEqual(g.dock.drag, null);
  assert.strictEqual(g.dock.down, false);
});

(async () => {
let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log('ok   ' + name); } catch (e) { failed += 1; console.log('FAIL ' + name + ': ' + e.message); }
}
console.log(failed ? failed + ' failed' : 'all ' + checks.length + ' passed');
process.exitCode = failed ? 1 : 0;
})();
