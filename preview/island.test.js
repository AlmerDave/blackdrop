// Logic checks for app/ui/island.js, the one blob that is the widget at the desktop and an island in an app: node preview/island.test.js
// (dev only, never shipped). The edge, the pet, the circle, the search and the island load like the page loads them and run together; goo.js is stubbed.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const ui = (name) => fs.readFileSync(path.join(__dirname, '../app/ui', name), 'utf8');
const { defaults } = JSON.parse(ui('settings.json'));
const plain = (o) => JSON.parse(JSON.stringify(o));

const S = 1.25, HOME = { x: 1000, y: 300 };
const MONITOR = { name: 'one', position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: S, workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1020 } } };
const TOP = { edge: 'top', x: 960, y: 0 }; // the middle of the top

/** The page at the desktop, big, on a clock the checks move by hand. kept: the form an earlier run left in the page's storage. */
async function load({ kept = 'ball', touch = {}, met = true, windows = [], ran = null } = {}) { // ran: the version it was the last time
  const ctx = vm.createContext({ console, Float32Array, performance, MONITOR, windows, kept });
  vm.runInContext(`
    Math.random = () => 0.5;
    let now = 100; const clock = { now: () => now * 1000 }; performance = clock; Date.now = clock.now;
    const ANCHOR = { x: 300, y: 270 }, W = 600, H = 540, POD_DIST = 172, EV_FIRST = 45, BALL_R = 84, DIRS = [[0, -1], [-0.866, 0.5], [0.866, 0.5]];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), clamp01 = (v) => clamp(v, 0, 1), smooth01 = (x) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
    const vec = () => ({ x: 0, y: 0, vx: 0, vy: 0 }), SHAPES = ['ball', 'menu', 'music', 'clock', 'search', 'dock'];
    const st = { t: 500, mode: 'ball', modeAt: 0, zoom: 1, w: [1, 0, 0, 0, 0, 0], pods: [0, 1, 2].map(() => ({ x: 0, v: 0, hv: 0 })), head: vec(), body: vec(), look: vec(),
      mouse: { x: -9999, y: -9999 }, face: {}, tend: { x: 0, v: 0 }, menus: 0, pointer: null, busy: false, unseen: false, wobble: 0, bass: 0 };
    const ball = { ev: null, eat: { on: false }, calm: true, breath: 0, nap: 0, tuck: 0, gaze: { x: 0, y: 0, next: 0 }, nextEv: 600, split: new Float32Array(3), fling: new Float32Array(16), lump: new Float32Array(4), squint: 0 }, clk = { eat: { on: false } };
    const voice = { line: null, met: ${met}, quiet: false }, reduce = { matches: false }, gfx = { gl: {}, gooD: {}, gooQ: {} }, media = { track: null, playing: false }, music = {};
    const el = () => ({ style: {}, value: '', classList: { toggle(name, on) { this[name] = on; } }, addEventListener() {}, setAttribute() {}, removeAttribute() {}, replaceChildren() {}, focus() {}, animate() {} });
    const els = {}, $ = (id) => els[id] ||= el(), document = { createElement: el }, root = el(), canvas = el(), window = { devicePixelRatio: ${S}, addEventListener() {} };
    const store = new Map(kept === null ? [] : [['blackdrop-form', kept], ...(${JSON.stringify(ran)} ? [['blackdrop-version', ${JSON.stringify(ran)}]] : [])]), localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    const places = [], echo = [], appWindow = { setPosition: async (p) => { places.push({ x: p.x, y: p.y, form: st.mode, zoom: st.zoom }); echo.push({ x: p.x, y: p.y, at: now + 0.1 }); } }; // Windows tells of a move a few frames later
    const tauri = { app: { getVersion: async () => '0.1.0' }, window: { availableMonitors: async () => [MONITOR], PhysicalPosition: class { constructor(x, y) { this.x = x; this.y = y; } } } }, placed = Promise.resolve();
    const spring = (s, target, k, c, dt) => { s.v += (k * (target - s.x) - c * s.v) * dt; s.x += s.v * dt; };
    const spring2 = (s, x, y, k, c, dt) => { s.vx += ((x - s.x) * k - s.vx * c) * dt; s.vy += ((y - s.y) * k - s.vy * c) * dt; s.x += s.vx * dt; s.y += s.vy * dt; };
    const jolt = () => {}, ripple = () => {}, hush = () => {}, gobbleStop = () => {}, eatStop = () => {}, looked = [], updateClickThrough = (x, y) => { looked.push([x, y]); }, ringPaint = () => {}, setTimeout = (fn) => { fn(); };
    const s01 = smooth01, ramp = (a, t0, len) => s01((a - t0) / len), SPLIT_OUT = 74, LUMP = 1.3, LUMP_OUT = 11, skin = (x, y, z, d) => [x * d, y * d, z * d], grip = (c, x, y, r, amt) => { st.tend.x = amt; }, once = (E, k, due) => due && !E.fired[k] && (E.fired[k] = true);
    const said = [], LINES = ['absorbed', 'better'].map((id) => ({ id, on: 'fed' })), pickLine = ([on]) => ({ id: on }), say = (line) => { said.push(line.id); }, chalk = () => '';
    const errors = [], ballCenter = () => ({ x: 0, y: 0 }), logError = (e) => { if (!/no internet/.test(e.message)) throw e; errors.push(e); };
    const sent = [], went = [], slow = { answer: null }, invoke = async (cmd, args) => { sent.push([cmd, args]); if (slow.answer) return slow.answer(cmd); return cmd === 'windows' ? windows : cmd === 'items' ? [] : undefined; };
    const go = (mode) => { if (mode === st.mode) return; went.push(mode); st.prevMode = st.mode; st.mode = mode; st.modeAt = st.t; if (mode === 'menu') ringOpen(); if (mode === 'search') searchEnter(); };
  `, ctx);
  for (const name of ['settings.js', 'dock.js', 'pet.js', 'circle.js', 'search.js', 'island.js', 'update.js']) vm.runInContext(ui(name), ctx, { filename: name });
  vm.runInContext(`
    function step(dt, reduced) { // goo.js's, as far as these files feel it
      const falling = st.mode === 'clock' && !reduced && st.t - st.modeAt < 0.3, si = falling ? 0 : SHAPES.indexOf(st.mode); // picked, the clock drops in as the ball
      st.w.forEach((w, i) => { st.w[i] += ((i === si ? 1 : 0) - w) * (reduced ? 1 : 1 - Math.exp(-dt * 6)); });
      for (const p of st.pods) p.x += ((st.mode === 'menu' && !circle.turn ? 1 : 0) - p.x) * 0.2;
      spring2(st.head, dock.shift, 0, 120, 10, dt); spring2(st.body, st.head.x, st.head.y, 70, 9, dt);
      ball.breath = 0; ball.tuck = 0; ball.nap = ball.squint = 0; for (const a of [ball.split, ball.fling, ball.lump]) a.fill(0); // ballFrame's
      petFrame(dt, reduced); updateFrame(dt, reduced); islandFrame(dt, reduced); dockFrame(dt, reduced); searchFrame(dt, reduced); circleFrame(dt, reduced); updatePlace(() => {});
      st.wobble *= Math.exp(-dt * 1.3);
    }
    Object.assign(dock.win, ${JSON.stringify(HOME)});
    islandInit();
  `, ctx);
  const g = vm.runInContext('({ looked, update, updateFound, updateShare, updatePick, updateWaits, updateInit, updateTick, said, errors, slow, root, echo, dockMoved, ISLAND, ISLAND_SETS, CIRCLE, DOCK, PET, island, dock, pet, circle, search, habits, st, ball, voice, gfx, media, reduce, store, places, sent, went, els, applySettings, islandTick, dockTick, dockTo, undock, dockTrack, dockDrawn: () => dockDrawn(), layer, slow, dockCatches, dockOver, dockCorner, dockPlace, dockBusy, petGrab, ringPick, ringTap, summon, go, petGo, petPlace, step, podDir, seconds, pass: (s) => { now += s; } })', ctx);
  g.set = (more) => g.applySettings({ ...defaults, touch: { ...defaults.touch, fade, ...more } });
  g.set(touch);
  g.where = 'desk';
  /** Plays secs of frames; the app tells where you are four times a second. */
  g.run = async (secs, each) => {
    for (let i = 0; i < Math.round(secs * 60); i++) {
      g.pass(1 / 60);
      while (g.echo[0]?.at <= g.seconds()) g.dockMoved(g.echo.shift());
      if (!g.st.busy) { if (!g.reduce.matches) g.st.t += 1 / 60; g.step(1 / 60, g.reduce.matches); }
      if ((g.beat = (g.beat || 0) + 1) % 15 === 0) { g.islandTick(g.where); g.updateTick(); }
      if (g.beat % 120 === 0) g.dockTick();
      each?.();
      await null; await null; await null;
    }
  };
  g.to = async (where, secs = 3.5) => { g.where = where; await g.run(secs); };
  g.last = (cmd) => plain(g.sent.filter(([c]) => c === cmd).at(-1)?.[1] ?? null);
  /** The mouse on the screen: rests at (x, y), then clicks there or drags by (dx, dy). */
  g.mouse = async (x, y, { click = false, drag = null } = {}) => {
    Object.assign(g.dock, { sx: x, sy: y }); await g.run(0.6);
    if (!click && !drag) return;
    g.dock.down = g.dock.pressed = true; await g.run(0.05);
    if (drag) for (let i = 1; i <= 20; i++) { Object.assign(g.dock, { sx: x + (drag[0] * i) / 20, sy: y + (drag[1] * i) / 20 }); await g.run(1 / 60); }
    g.dock.down = false; await g.run(0.05);
  };
  await g.dockTick();
  return g;
}

let fade = false; // the switch in the panel: every check runs both ways, but one that is about the flight or the fade itself
const checks = [], check = (name, fn, only) => checks.push([name, fn, only]);
const onEdge = (g) => g.dock.on && !g.dock.glide && g.st.mode === 'dock';
/** Until it has come this far on its way, 0 to 1. */
const midway = async (g, share) => {
  const far = () => (g.island.leap?.fade ? 1 - (g.root.style.opacity || 1) : g.island.leap?.k || 0);
  for (let i = 0; far() <= share; i++) { assert.ok(i < 600, 'it never sets off'); await g.run(1 / 60); }
};
const atHome = (g) => !g.dock.on && g.dock.win.x === HOME.x && g.dock.win.y === HOME.y;

check('in an app it goes to the middle of the top, at the desktop back to its old place', async () => {
  const g = await load();
  await g.run(2);
  assert.ok(atHome(g) && g.st.mode === 'ball', 'nothing happens at the desktop');
  await g.to('app');
  assert.ok(onEdge(g), g.st.mode);
  assert.deepStrictEqual(plain(g.dock.spot), TOP);
  assert.deepStrictEqual(g.last('dock_layer'), { on: true, home: HOME });
  await g.to('desk');
  assert.ok(atHome(g) && g.st.mode === 'ball', JSON.stringify(g.dock.win));
  assert.deepStrictEqual(g.last('dock_layer'), { on: false, home: HOME });
});

check('it comes back as what it was: Spotify, the clock or the ball', async () => {
  for (const form of ['music', 'clock', 'ball']) {
    const g = await load();
    g.go(form); await g.run(1);
    await g.to('app');
    assert.ok(onEdge(g), form);
    await g.to('desk');
    assert.strictEqual(g.st.mode, form);
    assert.ok(atHome(g), form);
  }
});

check('it is a ball all the way, up and down, and never leaves the screen', async () => {
  const g = await load();
  g.go('music'); await g.run(1);
  g.places.length = 0;
  await g.to('app');
  const leap = g.places.filter((p) => p.form === 'ball'), ys = leap.map((p) => p.y + 270 * S);
  assert.ok(leap.length > 20, 'it moved ' + leap.length + ' times');
  assert.ok(ys.every((y, i) => !i || y <= ys[i - 1]), 'up only');
  assert.ok(ys.at(-1) >= 0 && ys.at(-1) <= g.ISLAND.touch * S + 1, 'the splash is at ' + ys.at(-1));
  g.places.length = 0;
  await g.to('desk');
  const fall = g.places.filter((p) => p.form === 'ball').map((p) => p.y + 270 * S);
  assert.ok(fall.every((y, i) => !i || y >= fall[i - 1]) && fall[0] >= 0, 'down only');
}, 'flight');

check('it goes above the apps when it leaps, not while it still melts', async () => {
  const g = await load();
  g.go('music'); await g.run(1);
  g.where = 'app';
  await g.run(5, () => { if (g.last('dock_layer')?.on && !g.told) g.told = g.st.w[2]; });
  assert.ok(g.told < 0.1, 'the player would pop up over the app: ' + g.told);
});

check('covered by the app it is simply there, without a frame drawn', async () => {
  const g = await load();
  g.go('clock'); await g.run(1);
  g.st.unseen = true;
  g.islandTick('app');
  assert.ok(g.dock.on && g.st.mode === 'dock');
  assert.deepStrictEqual(plain(g.dock.home), HOME);
  g.st.unseen = false;
  await g.to('desk');
  assert.strictEqual(g.st.mode, 'clock');
});

check('back at the desktop in the middle of the leap: it finishes it, then comes home; the same the other way', async () => {
  const g = await load();
  g.go('music'); await g.run(1);
  g.where = 'app'; await midway(g, 0.3);
  await g.to('desk', 5);
  assert.ok(atHome(g) && g.st.mode === 'music');
  await g.to('app');
  g.where = 'desk'; await midway(g, 0.3);
  await g.to('app', 5);
  assert.ok(onEdge(g));
  assert.deepStrictEqual(plain(g.dock.home), HOME);
  await g.to('desk', 5);
  assert.ok(atHome(g) && g.st.mode === 'music', 'the form got lost on the way');
});

check('an app opens the moment it lands: its home stays where it was', async () => {
  for (let late = 0; late < 0.3; late += 0.03) {
    const g = await load();
    await g.to('app');
    g.where = 'desk'; await midway(g, 0.9);
    while (g.island.leap) await g.run(1 / 60);
    await g.run(late);
    g.where = 'app'; g.islandTick('app');
    await g.to('app'); await g.to('desk');
    assert.ok(atHome(g), late.toFixed(2) + ' s later: ' + JSON.stringify(g.dock.win));
  }
});

check('restarted, it is what it was; restarted in an app, it still knows', async () => {
  const g = await load({ kept: 'clock' });
  await g.run(1);
  assert.strictEqual(g.st.mode, 'clock');
  const h = await load({ kept: 'music' });
  await h.to('app');
  assert.ok(onEdge(h));
  await h.to('desk');
  assert.strictEqual(h.st.mode, 'music');
  assert.strictEqual((await load({ kept: '<b>' })).island.form, 'ball', 'something else in the storage');
});

check('the first start with it: the place the small ball left at the side is moved in, once', async () => {
  const g = await load({ kept: null });
  g.dock.win.x = 65 - 300 * S;
  await g.to('app'); await g.to('desk');
  assert.ok(g.petPlace().x >= g.CIRCLE.reach * S - 1, 'its pods open off the screen');
  assert.deepStrictEqual(plain(g.sent.filter(([c]) => c === 'dock_spot').map(([, a]) => a.spot)), [null], 'an old spot on the side would take the island there');
  const h = await load({ kept: 'ball' });
  h.dock.win.x = 65 - 300 * S;
  await h.to('app'); await h.to('desk');
  assert.strictEqual(h.dock.win.x, 65 - 300 * S, 'put there by hand, it stays');
  assert.ok(!h.sent.some(([c]) => c === 'dock_spot'));
});

check('held in the hand, it waits until it is let go', async () => {
  const g = await load();
  g.st.pointer = { x: 0, y: 0 };
  await g.to('app');
  assert.ok(atHome(g));
  g.st.pointer = null;
  await g.run(3);
  assert.ok(onEdge(g));
});

check('with a search open it waits, and goes once the bar has folded', async () => {
  const g = await load();
  g.summon(); await g.run(1.5);
  assert.strictEqual(g.st.mode, 'search');
  await g.to('app');
  assert.strictEqual(g.st.mode, 'search');
  g.go('ball'); await g.run(4);
  assert.ok(onEdge(g));
});

check('called in the middle of a leap, the search opens there; after it, it goes on', async () => {
  for (const [first, then, there] of [['desk', 'app', onEdge], ['app', 'desk', atHome]]) {
    const g = await load();
    await g.to(first);
    g.where = then; await midway(g, 0.4);
    g.summon(); await g.run(2);
    assert.strictEqual(g.st.mode, 'search', then);
    g.go('ball'); await g.run(5);
    assert.ok(there(g), then + ': ' + g.st.mode);
  }
});

check('called from the island, the search goes back to it', async () => {
  const g = await load();
  await g.to('app');
  g.summon(); await g.run(3);
  assert.strictEqual(g.st.mode, 'search');
  g.go('ball'); await g.run(5);
  assert.ok(onEdge(g));
  await g.to('desk');
  assert.ok(atHome(g));
});

check('called while it leaps back up at the desktop: it goes home after the search, not where it hung', async () => {
  const g = await load();
  await g.run(1);
  g.dock.home = { ...HOME };
  await g.dockTo({ edge: 'left', x: 0, y: 500 }, true);
  await g.run(4);
  await g.mouse(2, 500, { click: true }); await g.run(1.5);
  g.go('ball');
  await midway(g, 0.4);
  g.summon(); await g.run(2);
  g.go('ball'); await g.run(5);
  assert.ok(atHome(g), JSON.stringify(g.dock.win));
  assert.strictEqual(g.last('dock_layer').on, false);
  await g.to('app');
  assert.deepStrictEqual(plain(g.dock.home), HOME);
});

check('after a search it is on the same spot of the edge again, and that is not taken for your choice', async () => {
  const g = await load();
  g.dock.win.x = HOME.x = 300;
  await g.to('app');
  g.summon(); await g.run(3);
  g.go('ball'); await g.run(5);
  HOME.x = 1000;
  assert.deepStrictEqual(plain(g.dock.spot), TOP);
  assert.ok(!g.sent.some(([cmd]) => cmd === 'dock_spot'));
});

check('a form pulled off a window it climbed goes to the edge too', async () => {
  const g = await load({ windows: [{ id: 7, x: 700, y: 400, w: 700, h: 500, perch: true }] });
  await g.run(1);
  await g.petGo(); await g.run(8);
  g.go('music'); await g.run(1);
  g.petGrab(); Object.assign(g.dock.win, { x: 200, y: 300 }); await g.run(1);
  assert.ok(g.pet.lift && g.last('dock_layer').focus === false);
  await g.to('app');
  assert.ok(onEdge(g) && !g.pet.lift);
  await g.to('desk');
  assert.ok(g.dock.win.x === 200 && g.st.mode === 'music');
});

check('when the page is not drawing, the leap does not hang: it is simply there', async () => {
  const g = await load();
  g.go('music'); await g.run(1);
  for (const [where, there] of [['app', () => g.dock.on], ['desk', () => atHome(g)]]) {
    g.islandTick(where);
    for (let i = 0; i < 6; i++) { g.pass(0.25); g.islandTick(where); await null; }
    assert.ok(there(), where);
    await g.run(1);
  }
});

check('in fullscreen nothing moves', async () => {
  const g = await load();
  g.st.busy = true;
  await g.to('app');
  assert.ok(atHome(g));
});

check('no word yet, or the edge not ready: it stays', async () => {
  const g = await load();
  await g.to(null);
  assert.ok(atHome(g));
  g.gfx.gooD = null;
  await g.to('app');
  assert.ok(atHome(g));
});

check('just opened, it introduces itself before it goes, also behind a maximized window', async () => {
  for (const unseen of [false, true]) {
    const g = await load({ met: false });
    g.st.unseen = unseen;
    await g.to('app');
    assert.ok(atHome(g), 'unseen: ' + unseen);
    g.voice.met = true; await g.run(3);
    assert.ok(onEdge(g), 'unseen: ' + unseen);
  }
});

check('just opened as Spotify, it introduces itself as the ball first', async () => {
  const g = await load({ met: false, kept: 'music' });
  await g.to('desk');
  assert.strictEqual(g.st.mode, 'ball');
  g.voice.met = true; await g.run(1);
  assert.strictEqual(g.st.mode, 'music');
});

check('gagged, it sulks before it goes', async () => {
  const g = await load();
  for (const on of ['first', 'gagged']) { g.voice.line = { on }; await g.to('app', 2); assert.ok(atHome(g), on); }
  g.voice.line = null; await g.run(3);
  assert.ok(onEdge(g));
});

check('up on a window it leaps from there, and its home is still its home', async () => {
  const g = await load({ windows: [{ id: 7, x: 700, y: 400, w: 700, h: 500, perch: true }] });
  await g.run(1);
  await g.petGo(); await g.run(8);
  assert.ok(g.pet.on);
  await g.to('app');
  assert.ok(onEdge(g) && !g.pet.on && !g.pet.lift);
  assert.strictEqual(g.last('perch_hold').hold, null);
  await g.to('desk');
  assert.ok(atHome(g));
});

// ---------- on the edge ----------

check('pulled off in an app and dropped, it jumps back up; its home stays', async () => {
  const g = await load();
  await g.to('app');
  await g.mouse(960, 2, { drag: [0, 500] });
  assert.ok(!g.dock.on, 'it came off');
  await g.run(4);
  assert.ok(onEdge(g));
  assert.ok(!g.sent.some(([cmd, a]) => cmd === 'dock_layer' && !a.on), 'it fell behind the app');
  await g.to('desk');
  assert.ok(atHome(g));
});

check('slid along by hand it stays there, comes home all the same, and goes there the next time', async () => {
  const g = await load();
  await g.to('app');
  await g.mouse(960, 2, { drag: [-300, 0] });
  await g.run(1);
  const at = g.dock.spot.x;
  assert.ok(at < 700, 'it slid to ' + at);
  await g.to('desk');
  assert.ok(atHome(g));
  await g.to('app');
  assert.strictEqual(g.dock.spot.x, at);
});

check('put on an edge by hand at the desktop it stays there, until you come back from an app', async () => {
  const g = await load();
  await g.run(1);
  g.dock.home = { ...HOME };
  await g.dockTo({ edge: 'left', x: 0, y: 500 }, true);
  await g.run(4);
  assert.ok(onEdge(g));
  await g.to('app');
  assert.strictEqual(g.dock.spot.edge, 'left');
  await g.to('desk');
  assert.ok(atHome(g));
});

check('"Move back to the corner" in an app moves its home', async () => {
  const g = await load();
  await g.to('app');
  g.dockCorner([1140, 335]);
  await g.run(5);
  assert.ok(onEdge(g));
  await g.to('desk');
  assert.deepStrictEqual(plain(g.dock.win), { x: 1140, y: 335 });
});

check('its screen is unplugged meanwhile: it comes home to the corner of the one that is left', async () => {
  const g = await load();
  await g.to('app');
  g.dock.home = { x: 5000, y: 300 };
  await g.to('desk');
  const { x } = g.petPlace();
  assert.ok(x > 0 && x < 1920, 'it is at ' + x);
});

// ---------- its drops ----------

check('a click on the line: small, off the edge, with Search, Screenshot and Desktop; closed, it goes back up', async () => {
  const g = await load();
  await g.to('app');
  await g.mouse(960, 2, { click: true });
  await g.run(1.5);
  assert.strictEqual(g.st.mode, 'menu');
  assert.deepStrictEqual(plain(g.ISLAND_SETS[g.circle.set].map((d) => d.id)), ['search', 'screenshot', 'desktop']);
  assert.ok(g.petPlace().y - g.CIRCLE.reach * g.CIRCLE.ring * S >= -1, 'the top drop is off the screen');
  assert.strictEqual(g.last('take_keys').on, false);
  assert.ok(!g.sent.some(([cmd]) => cmd === 'keep_place'), 'the edge would be its home after a restart');
  g.go('ball');
  await g.run(4);
  assert.ok(onEdge(g));
  assert.ok(!g.sent.some(([cmd, a]) => cmd === 'dock_layer' && !a.on), 'it stays above the apps');
  assert.deepStrictEqual(plain(g.dock.home), HOME);
});

check('three sets of three, and after the last it closes', async () => {
  const g = await load();
  await g.to('app');
  await g.mouse(960, 2, { click: true }); await g.run(1.5);
  const seen = [];
  for (let i = 0; i < 3; i++) { seen.push(...g.ISLAND_SETS[g.circle.set].map((d) => d.id)); g.ringTap(); await g.run(1); }
  assert.deepStrictEqual(plain(seen).sort(), ['alerts', 'apps', 'controls', 'desktop', 'louder', 'mute', 'quieter', 'screenshot', 'search']);
  await g.run(3);
  assert.ok(onEdge(g));
});

check('its Desktop drop: it waits where it is and falls home from there', async () => {
  const g = await load();
  await g.to('app');
  await g.mouse(960, 2, { click: true }); await g.run(1.5);
  g.ringPick('desktop');
  assert.deepStrictEqual(g.last('act'), { name: 'desktop' });
  g.went.length = 0;
  await g.run(1);
  await g.to('desk', 4);
  assert.ok(!g.went.includes('dock'), 'up and right down again');
  assert.ok(atHome(g));
});

check('its Search drop opens the bar there, whole on the screen, and it goes back up after it', async () => {
  const g = await load();
  await g.to('app');
  await g.mouse(960, 2, { click: true }); await g.run(1.5);
  g.ringPick('search'); await g.run(2);
  assert.strictEqual(g.st.mode, 'search');
  assert.ok(g.petPlace().y >= 270 * S - 1);
  g.go('ball'); await g.run(4);
  assert.ok(onEdge(g));
});

// ---------- a new song ----------

const SONG = { title: 'Arcane Tide', artist: 'Ryn Taubert', playing: true };
const plays = (g, track = SONG) => { g.media.track = track; g.media.playing = track.playing; g.dockTrack(track); };

check('a new song swells out small, stays about three seconds, and is a line again', async () => {
  const g = await load();
  await g.to('app'); await g.run(3);
  plays(g);
  await g.run(1, () => { g.widest = Math.max(g.widest || 0, 2 * g.dock.half); });
  assert.ok(g.widest < g.DOCK.news[0] + 2, 'it came out large first: ' + g.widest);
  assert.ok(g.dock.isOpen && g.dock.vis > 0.9);
  assert.ok(Math.abs(2 * g.dock.half - g.DOCK.news[0]) < 2 && Math.abs(g.dock.depth - g.DOCK.news[1]) < 2, 2 * g.dock.half + ' x ' + g.dock.depth);
  await g.run(1.8);
  assert.ok(g.dock.isOpen, 'gone too soon');
  await g.run(1.6);
  assert.ok(!g.dock.isOpen && !g.dock.news && g.dock.vis < 0.02);
});

check('it takes no clicks meant for the app, and a click there does not close it', async () => {
  const g = await load();
  await g.to('app'); await g.run(3);
  plays(g); await g.run(0.6);
  Object.assign(g.dock, { sx: 1000, sy: 20 }); await g.run(0.1);
  assert.ok(g.dockOver() && !g.dockCatches(), 'a browser tab lies there');
  Object.assign(g.dock, { sx: 400, sy: 500, down: true }); await g.run(0.1); g.dock.down = false; await g.run(0.1);
  assert.ok(g.dock.isOpen);
  await g.mouse(1000, 20);
  assert.ok(g.dockCatches(), 'the mouse rests on it');
});

check('pulled on, it is the whole drawer; clicked, its drops come', async () => {
  const g = await load();
  await g.to('app'); await g.run(3);
  plays(g); await g.run(0.5);
  await g.mouse(960, 30, { drag: [0, 60] }); await g.run(1);
  assert.ok(g.dock.isOpen && !g.dock.news && Math.abs(2 * g.dock.half - g.DOCK.song[0]) < 2, 'it is ' + 2 * g.dock.half);
  const h = await load();
  await h.to('app'); await h.run(3);
  plays(h); await h.run(0.5);
  await h.mouse(960, 30, { click: true }); await h.run(1.5);
  assert.strictEqual(h.st.mode, 'menu');
});

check('the copy of the shader for the edge draws only the ball and the line: nothing else comes while it is in use', async () => {
  for (const act of [(g) => g.mouse(960, 2, { click: true }), (g) => g.summon()]) {
    const g = await load();
    await g.to('app'); await g.run(3);
    await act(g);
    let lost = 0, form = 0;
    await g.run(1.2, () => { const [, menu, music, clock, search] = g.st.w; if (g.dockDrawn()) lost = Math.max(lost, menu + music + clock + search); else if (!form && g.st.mode !== 'ball') form = g.seconds(); });
    assert.ok(form, 'it is still a ' + g.st.mode);
    assert.ok(lost < 0.02, 'gone from the picture: ' + lost.toFixed(2) + ' of the ' + g.st.mode);
  }
});

check('called off the line it keeps the keyboard until it is the search', async () => {
  const g = await load();
  await g.to('app'); await g.run(3);
  g.sent.length = 0;
  g.summon();
  await g.run(2, () => { if (g.st.mode === 'search') g.open = true; });
  assert.ok(g.open);
  assert.deepStrictEqual(plain(g.sent.filter(([c, a]) => c === 'take_keys' && !a.on)), [], 'taken away on the way: it would shut at once');
});

check('the commands for its layer go one after another, also when one fails', async () => {
  const g = await load(), order = [];
  g.slow.answer = (cmd) => new Promise((ok, no) => { order.push('> ' + cmd); setTimeout(() => { order.push('< ' + cmd); (cmd === 'come_forward' ? no : ok)(new Error('no')); }, 5); });
  const asked = [g.layer('dock_layer', {}), g.layer('come_forward').catch(() => order.push('told')), g.layer('step_back', {})];
  await Promise.all(asked);
  assert.strictEqual(order.join(' '), '> dock_layer < dock_layer > come_forward < come_forward told > step_back < step_back');
});

check('Win+D with the search open: it folds and is at home', async () => {
  const g = await load();
  await g.to('app'); await g.run(3);
  g.summon(); await g.run(2);
  assert.strictEqual(g.st.mode, 'search');
  let detour = false;
  g.where = 'desk'; await g.run(3.5, () => { detour ||= g.dock.on; });
  assert.ok(g.st.mode === 'ball' && atHome(g), g.st.mode + JSON.stringify(g.dock.win));
  assert.ok(!detour, 'over the edge first');
});

check('Win+D with the drops out and the mouse on them: they go in and it is at home', async () => {
  const g = await load();
  await g.to('app'); await g.run(3);
  await g.mouse(960, 2, { click: true }); await g.run(1.5);
  assert.strictEqual(g.st.mode, 'menu');
  Object.assign(g.st.mouse, { x: 0, y: -40 }); await g.to('desk');
  assert.ok(g.st.mode === 'ball' && !g.island.out && atHome(g), g.st.mode + JSON.stringify(g.dock.win));
});

check('looking out after it has landed, it takes no click beside itself', async () => {
  const g = await load();
  await g.to('app');
  g.dock.peek = 2; await g.run(0.1);
  assert.ok(g.dock.awake, 'it looks out');
  for (const [x, y] of [[250, 60], [-250, 60], [150, 20]]) {
    g.dock.sx = g.dock.spot.x + x; g.dock.sy = g.dock.spot.y + y;
    await g.run(0.1);
    assert.ok(g.dock.peek > 0 && !g.dockCatches(), x + ',' + y + ' is the app\'s: its tabs lie there');
  }
});

check('no swell at the desktop, while it is paused, or with the drawer open; the whole drawer opens as ever', async () => {
  const g = await load();
  await g.run(1); plays(g);
  assert.ok(!g.dock.isOpen);
  await g.to('app'); await g.run(3);
  plays(g, { ...SONG, playing: false });
  assert.ok(!g.dock.isOpen);
  await g.mouse(960, 2, { drag: [0, 110] }); await g.run(1);
  assert.ok(g.dock.isOpen);
  plays(g, { ...SONG, title: 'Moss Hour' });
  assert.ok(!g.dock.news && Math.abs(2 * g.dock.half - g.DOCK.song[0]) < 2);
});

// ---------- settings ----------

check('under reduced motion it is simply there, both ways', async () => {
  const g = await load({ kept: 'music' });
  g.reduce.matches = true;
  await g.to('app', 1);
  assert.ok(onEdge(g));
  await g.to('desk', 1);
  assert.ok(atHome(g) && g.st.mode === 'music');
});

check('switched off in an app, at any moment, it comes home and is the circle again', async () => {
  for (const when of [(g) => g.to('app'), async (g) => { g.where = 'app'; await midway(g, 0.4); }, async (g) => { await g.to('app'); await g.mouse(960, 2, { click: true }); await g.run(1); }]) {
    const g = await load();
    await when(g);
    g.set({ island: false });
    await g.run(4);
    assert.ok(!g.dock.on && g.st.mode === 'ball' && !g.island.leap && !g.island.out);
    assert.ok(Math.abs(g.st.zoom - g.CIRCLE.small) < 0.01 && Math.abs(g.petPlace().x - (1920 - g.CIRCLE.rest * S)) < 2, 'it floats at the side');
    assert.strictEqual(g.last('dock_layer').on, false);
  }
});

check('switched on while the small ball is up on a window: its place at the side is moved in too', async () => {
  const g = await load({ touch: { island: false }, windows: [{ id: 7, x: 700, y: 400, w: 700, h: 500, perch: true }] });
  await g.run(3);
  await g.petGo(); await g.run(5);
  assert.ok(g.pet.on);
  g.set({ island: true });
  await g.to('app', 5); await g.to('desk', 5);
  assert.ok(g.petPlace().x <= 1920 - g.CIRCLE.reach * S + 1, 'it hangs off the screen at ' + g.petPlace().x);
});

/** What there was to see on the way: every frame's form, place and how visible it was. */
const film = async (g, where, secs = 3) => {
  const seen = [];
  g.where = where;
  await g.run(secs, () => seen.push({ form: g.st.mode, w: [...g.st.w], x: g.dock.win.x, y: g.dock.win.y, see: g.root.style.opacity === '' || g.root.style.opacity === undefined ? 1 : +g.root.style.opacity }));
  return seen;
};

check('it fades out where it is and in on the edge, as it is: no ball, no flight', async () => {
  const g = await load({ kept: 'clock' });
  g.go('clock'); await g.run(2);
  g.places.length = g.went.length = 0;
  const seen = await film(g, 'app'), shown = seen.filter((f) => f.see > 0);
  assert.ok(onEdge(g) && seen.at(-1).see === 1);
  assert.deepStrictEqual(plain(g.went), ['dock']);
  assert.strictEqual(new Set(g.places.map((p) => p.x + ',' + p.y)).size, 1, 'the window moves once');
  assert.ok(shown.some((f) => f.see < 0.6 && f.form === 'clock') && shown.some((f) => f.see < 0.6 && f.form === 'dock'), 'both are seen half');
  assert.ok(shown.filter((f) => f.form === 'clock').every((f) => f.x === HOME.x && f.y === HOME.y), 'the clock is only ever seen at home');
  assert.ok(seen.filter((f) => f.see < 1).length < 60, 'over within a second');
}, 'fade');

check('home again it fades in as the finished form', async () => {
  for (const [form, i] of [['clock', 3], ['music', 2], ['ball', 0]]) {
    const g = await load({ kept: form });
    g.go(form); await g.run(2); await g.to('app');
    const seen = await film(g, 'desk'), home = seen.filter((f) => f.see > 0 && f.form !== 'dock');
    assert.ok(atHome(g) && seen.at(-1).see === 1, form);
    assert.ok(home.length && home.every((f) => f.form === form && f.w[i] > 0.99 && f.x === HOME.x && f.y === HOME.y), form + ' is seen as something else, or on its way');
    assert.ok(seen.some((f) => f.see < 0.6 && f.form === 'dock'), 'the line fades out');
  }
}, 'fade');

check('covered by the app nobody sees it go, but it fades in on the edge', async () => {
  const g = await load({ kept: 'clock' });
  g.go('clock'); await g.run(2);
  g.st.unseen = true;
  const seen = await film(g, 'app'), line = seen.filter((f) => f.form === 'dock');
  assert.ok(line[0].see === 0 && line.some((f) => f.see > 0.2 && f.see < 0.8) && line.at(-1).see === 1, 'it pops up');
  assert.ok(!g.st.unseen, 'covered it draws once a second: the edge would show the old picture');
}, 'fade');

check('a screenshot never has it in it, also while it fades', async () => {
  const g = await load();
  g.where = 'app'; await midway(g, 0.3);
  g.circle.hidden = true; g.root.style.opacity = '0'; // shoot() in circle.js
  await g.run(0.5, () => assert.strictEqual(g.root.style.opacity, '0'));
  g.circle.hidden = false; g.root.style.opacity = '';
  await g.run(2);
  assert.ok(onEdge(g) && !g.root.style.opacity);
}, 'fade');

check('nothing is seen until Windows has moved the window', async () => {
  const g = await load();
  let moved = 0, first = 0;
  g.where = 'app';
  await g.run(3, () => { if (g.places.length && !moved) moved = g.seconds(); if (moved && !first && +g.root.style.opacity > 0) first = g.seconds(); });
  assert.ok(first - moved >= 0.1, 'seen after ' + (first - moved));
}, 'fade');

check('called or switched off while it fades, it is all there again', async () => {
  for (const [from, to] of [['desk', 'app'], ['app', 'desk']]) for (const act of [(g) => g.summon(), (g) => g.set({ island: false })]) {
    const g = await load();
    await g.to(from);
    g.where = to; await midway(g, 0.5);
    act(g); await g.run(4);
    assert.ok(!g.root.style.opacity && !g.island.leap, to + ': ' + g.root.style.opacity);
    if (!g.habits.island) assert.ok(!g.dock.on && g.st.mode === 'ball');
  }
}, 'fade');

check('pulled off the edge while it fades, it is seen in your hand', async () => {
  const g = await load();
  await g.to('app');
  g.where = 'desk'; await midway(g, 0.5);
  g.dock.down = true; g.undock({ x: 960, y: 200 }); await g.run(1);
  assert.ok(!g.root.style.opacity && !g.island.leap && g.dock.drag, 'opacity ' + g.root.style.opacity);
  g.dock.down = false; await g.run(3);
  assert.ok(!g.root.style.opacity && !g.dock.on && g.st.mode === 'ball', 'let go at the desktop it stays there');
}, 'fade');

check('off from the start, it never goes anywhere by itself', async () => {
  const g = await load({ touch: { island: false, floats: false } });
  await g.to('app');
  assert.ok(atHome(g));
  await g.to('desk');
  assert.ok(atHome(g) && !g.went.length);
});

// ---------- it eats an update (update.js) ----------

const NEW = { version: '0.2.0' }, DAY = 24 * 3600;
const asked = (g) => g.update.on === 'ask';
/** At the desktop as a form, a new version found and asked about. */
const offered = async (form = 'clock', more = {}) => {
  const g = await load({ kept: form, ...more });
  g.go(form); await g.run(2);
  g.updateFound(NEW); await g.run(9);
  return g;
};

check('update: without a new version nothing happens', async () => {
  const g = await load();
  for (const bad of [null, undefined, {}, { version: '' }, { version: 3 }, 'x']) g.updateFound(bad);
  await g.run(10);
  assert.ok(!g.update.on && !g.said.length && !g.went.length && g.st.mode === 'ball');
}, 'fade');

check('update: at the desktop the clock turns into the ball and asks, for as long as you take', async () => {
  const g = await offered();
  assert.ok(asked(g) && g.st.mode === 'ball', g.st.mode);
  assert.ok(g.ball.fling[3] < -10, 'the new drop hangs there'); assert.ok(g.ball.fling[1] < -120, 'above it');
  assert.ok(g.ball.split[0] > 0.99, 'Yes and No bud off');
  assert.deepStrictEqual(plain(g.said), ['offer']);
  const moved = g.places.length;
  await g.run(120);
  assert.ok(asked(g) && g.places.length === moved && g.said.length === 1);
  assert.strictEqual(g.island.form, 'clock', 'what it is at home does not change');
});

check('update: No is a day of quiet, and it is the clock again', async () => {
  const g = await offered();
  g.updatePick('no'); await g.run(4);
  assert.ok(!g.update.on && g.st.mode === 'clock', g.st.mode);
  assert.deepStrictEqual(plain(g.said), ['offer', 'refused']);
  assert.ok(!g.sent.some(([c]) => c === 'update_fetch'));
  g.updateFound(NEW); await g.run(10);
  assert.ok(!g.update.on && !g.updateWaits());
  g.pass(DAY - 60); await g.run(6); assert.ok(!g.update.on, 'not before a day is over');
  g.pass(60); await g.run(6); assert.ok(asked(g));
});

check('update: Yes and No catch a mouse that already rests where they come out, and let it go again', async () => {
  const g = await load(); g.st.mouse = { x: -109, y: 61 }; const at = [300 - 109, 270 + 61];
  g.updateFound(NEW); await g.run(5); assert.deepStrictEqual(plain(g.looked), []);
  await g.run(4); assert.deepStrictEqual(plain(g.looked), [at]);
  g.updatePick('no'); await g.run(4); assert.deepStrictEqual(plain(g.looked), [at, at]);
}, 'fade');

check('update: close to the top of the screen the drop hangs below the ball, where you can see it', async () => {
  for (const [y, below] of [[-200, true], [-60, false], [300, false]]) { // the window's: its ball is 270 px lower
    const g = await load(); Object.assign(g.dock.win, { y });
    g.updateFound(NEW); await g.run(9); assert.ok(asked(g));
    assert.ok(below ? g.ball.fling[1] > 120 : g.ball.fling[1] < -120, y + ': ' + g.ball.fling[1]);
    g.updatePick('yes'); await g.run(1.55); assert.ok(Math.abs(g.ball.fling[1]) < 110, 'reeled in ' + g.ball.fling[1]);
  }
}, 'fade');

check('update: Yes fetches it, chews on it, then installs it, each once', async () => {
  const g = await offered();
  let done; g.slow.answer = (cmd) => (cmd === 'update_fetch' ? new Promise((ok) => { done = ok; }) : undefined);
  g.updatePick('yes'); g.updatePick('yes'); g.updatePick('no'); await g.run(4);
  assert.strictEqual(g.update.on, 'eat');
  assert.ok(g.ball.split[0] < 0.01 && Math.abs(g.ball.fling[3]) < 0.5, 'Yes and No are back in, the new drop is swallowed');
  const small = g.update.glow.r; g.updateShare(0.9); await g.run(2);
  assert.ok(g.update.glow.r > small + 20, 'the glow spreads as it comes in');
  assert.ok(!g.sent.some(([c]) => c === 'update_install'));
  done(); await g.run(3);
  const cmds = plain(g.sent.map(([c]) => c).filter((c) => c.startsWith('update_')));
  assert.deepStrictEqual(cmds, ['update_fetch', 'update_install']);
  assert.ok(g.said.includes('chew') && !g.said.includes('refused'));
});

check('update: one that goes wrong is spat out and tried again tomorrow', async () => {
  for (const step of ['update_fetch', 'update_install']) {
    const g = await offered();
    g.slow.answer = (cmd) => (cmd === step ? Promise.reject(new Error('no internet')) : undefined);
    g.updatePick('yes'); await g.run(6);
    assert.ok(!g.update.on && g.st.mode === 'clock', step + ' ' + g.update.on + ' ' + g.st.mode);
    assert.strictEqual(g.said.at(-1), 'bad'); assert.strictEqual(g.errors.length, 1);
    assert.ok(!g.updateWaits()); g.pass(DAY); assert.ok(g.updateWaits());
  }
});

check('update: in an app the line only glows; a click asks there, and after a No it goes back up', async () => {
  const g = await load({ kept: 'clock' });
  await g.to('app'); const moved = g.places.length;
  g.updateFound(NEW); await g.run(20);
  assert.ok(onEdge(g) && !g.update.on && !g.said.length && g.places.length === moved);
  assert.ok(g.update.glow.k > 0.5, 'it glows');
  await g.mouse(960, 2, { click: true }); await g.run(4);
  assert.ok(asked(g) && g.island.out && !g.went.includes('menu'), 'instead of its three drops');
  assert.ok(Math.abs(g.st.zoom - g.CIRCLE.ring) < 0.01);
  await g.run(30); assert.ok(asked(g), 'it stays out until you answer');
  g.updatePick('no'); await g.run(6);
  assert.ok(onEdge(g) && !g.update.on && g.update.glow.k < 0.05, g.st.mode);
  await g.mouse(960, 2, { click: true }); await g.run(3);
  assert.strictEqual(g.st.mode, 'menu', 'the next click is an ordinary one');
});

check('update: in an app a click elsewhere puts the question off, not away', async () => {
  const g = await load();
  await g.to('app'); g.updateFound(NEW); await g.run(1);
  await g.mouse(960, 2, { click: true }); await g.run(4); assert.ok(asked(g));
  g.st.mouse = { x: 900, y: 900 }; await g.mouse(100, 900, { click: true }); await g.run(5);
  assert.ok(onEdge(g) && !g.update.on && g.updateWaits() && g.update.glow.k > 0.5);
});

check('update: an app opened over the question takes it to the edge; at the desktop it asks again and is still the clock', async () => {
  const g = await offered();
  await g.to('app'); assert.ok(onEdge(g) && !g.update.on, g.st.mode + g.update.on);
  await g.to('desk', 9); assert.ok(asked(g) && atHome(g));
  g.updatePick('no'); await g.run(4);
  assert.strictEqual(g.st.mode, 'clock');
});

check('update: it waits for a good moment', async () => {
  const bad = { game: (g, on) => { g.st.busy = on; }, talking: (g, on) => { g.voice.line = on ? { id: 'intro' } : null; }, 'not introduced': (g, on) => { g.voice.met = !on; },
    'in your hand': (g, on) => { g.st.pointer = on ? { x: 0, y: 0 } : null; }, 'an act': (g, on) => { g.ball.ev = on ? { name: 'nap' } : null; }, 'on a window': (g, on) => { g.pet.on = on; g.pet.home = { ...HOME }; },
    'out of sight': (g, on) => { g.st.unseen = on; }, 'a menu': (g, on) => { g.st.menus = on ? 1 : 0; } };
  for (const [name, turn] of Object.entries(bad)) {
    const g = await load();
    turn(g, true); g.updateFound(NEW); await g.run(6, () => turn(g, true)); assert.ok(!g.update.on, name);
    turn(g, false); await g.run(6); assert.ok(asked(g), 'after ' + name);
  }
}, 'fade');

check('update: muted or with music on, it asks without its voice', async () => {
  for (const turn of [(g) => { g.voice.quiet = true; }, (g) => { g.media.playing = true; }]) {
    const g = await load(); turn(g);
    g.updateFound(NEW); await g.run(6);
    assert.ok(asked(g) && !g.said.length);
    g.updatePick('no'); await g.run(4);
    assert.strictEqual(g.said.length, g.voice.quiet ? 0 : 1, 'your No it answers over a song, never when muted');
  }
}, 'fade');

check('update: it also asks when it may not talk, and so never introduced itself', async () => {
  const g = await load({ met: false }); g.voice.quiet = true;
  g.updateFound(NEW); await g.run(6);
  assert.ok(asked(g) && !g.said.length);
}, 'fade');

check('update: with the island off it asks big enough and on the screen, also as the small floating ball', async () => {
  for (const floats of [false, true]) {
    const g = await load({ touch: { island: false, floats } });
    await g.run(2); g.updateFound(NEW); await g.run(7);
    assert.ok(asked(g), 'floats ' + floats);
    const x = g.dock.win.x + 300 * S, y = g.dock.win.y + 270 * S, half = 160 * g.st.zoom * S;
    assert.ok(g.st.zoom >= g.CIRCLE.ring - 0.01, 'zoom ' + g.st.zoom);
    assert.ok(x > half && x < 1920 - half && y > half && y < 1020, x + ' ' + y);
    g.updatePick('no'); await g.run(5);
    if (floats) assert.ok(Math.abs(g.st.zoom - g.CIRCLE.small) < 0.01, 'small again');
  }
}, 'fade');

check('update: under reduced motion the drop, Yes and No are simply there', async () => {
  const g = await load(); g.reduce.matches = true;
  g.updateFound(NEW); await g.run(4.5);
  assert.ok(asked(g));
  const was = plain([g.ball.fling, g.ball.split]); assert.ok(g.ball.split[0] === 1 && g.ball.fling[3] < -10);
  await g.run(5); assert.deepStrictEqual(plain([g.ball.fling, g.ball.split]), was);
  g.updatePick('no'); await g.run(3); assert.ok(!g.update.on && Math.abs(g.ball.fling[3]) < 0.5);
}, 'fade');

check('update: "Update now" in the panel asks in spite of an earlier No, also from the edge', async () => {
  const g = await offered(); g.updatePick('no'); await g.run(4);
  g.updateFound({ ...NEW, now: true }); await g.run(6); assert.ok(asked(g));
  g.updatePick('no'); await g.run(4); await g.to('app'); assert.ok(onEdge(g));
  g.updateFound({ ...NEW, now: true }); await g.run(5); assert.ok(asked(g) && g.island.out);
});

check('update: opened as a new version it rises, and says so instead of introducing itself', async () => {
  const old = await load({ met: false }); await old.updateInit(); await old.run(5);
  assert.ok(!old.said.length && !old.voice.met && old.store.get('blackdrop-version') === '0.1.0', 'the first start with this in it is no update');
  const g = await load({ met: false, ran: '0.0.9' }); await g.updateInit();
  assert.ok(g.voice.met, 'no introduction'); await g.run(1); assert.ok(g.ball.nap > 0.5, 'still the puddle');
  await g.run(5);
  assert.ok(!g.update.on && g.ball.nap < 0.01); assert.deepStrictEqual(plain(g.said), ['absorbed']);
  g.store.set('blackdrop-version', '0.0.9'); g.said.length = 0; await g.updateInit(); await g.run(5);
  assert.deepStrictEqual(plain(g.said), ['fed'], 'later ones say any of them');
  g.said.length = 0; await g.updateInit(); await g.run(5); assert.ok(!g.said.length, 'the same version again is an ordinary start');
}, 'fade');

check('update: it says it has eaten over a song too, all of it before it is the clock again, and muted it keeps the line for the next time', async () => {
  const g = await load({ kept: 'clock', ran: '0.0.9' }); g.media.playing = true; g.st.mode = 'clock';
  await g.updateInit(); await g.run(3.5); assert.deepStrictEqual(plain(g.said), ['absorbed']);
  g.voice.line = { id: 'absorbed' }; await g.run(13); assert.ok(g.update.on === 'rise' && g.st.mode === 'ball', 'still talking');
  g.voice.line = null; await g.run(1.5); assert.ok(!g.update.on && g.st.mode === 'clock', g.st.mode);
  const mute = await load({ ran: '0.0.9' }); mute.voice.quiet = true;
  await mute.updateInit(); await mute.run(5); assert.ok(!mute.update.on && !mute.said.length && !mute.store.has('blackdrop-ate'));
}, 'fade');

check('update: behind an app that lets it draw nothing, it still goes to the edge after one', async () => {
  const g = await load({ ran: '0.0.9' }); await g.updateInit(); g.where = 'app';
  g.step = () => {}; await g.run(45); assert.ok(!g.update.on);
}, 'fade');

(async () => {
  let bad = 0, all = 0;
  for (const how of ['flight', 'fade']) for (const [name, fn, only] of checks) {
    if (only && only !== how) continue;
    fade = how === 'fade'; all++;
    try { await fn(); console.log('ok   ' + how + ': ' + name); } catch (e) { bad++; console.log('FAIL ' + how + ': ' + name + '\n     ' + String(e.stack).split('\n').slice(0, 4).join('\n     ')); }
  }
  console.log(bad ? bad + ' of ' + all + ' failed' : 'all ' + all + ' passed');
  process.exitCode = bad ? 1 : 0;
})();
