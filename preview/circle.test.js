// Logic checks for app/ui/circle.js, the small ball that floats over the apps: node preview/circle.test.js (dev only, never shipped).
// Here the island is off (island.test.js has it on). settings.js, circle.js and island.js load like the page loads them, plain scripts sharing globals, with the other files' few globals stubbed.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), ui = (name) => read('app/ui/' + name);
const { defaults, choices } = JSON.parse(ui('settings.json'));
const plain = (o) => JSON.parse(JSON.stringify(o));

const S = 1.25;
const ONE = { name: 'one', x: 0, y: 0, w: 1920, h: 1080, s: S, work: { x: 0, y: 0, w: 1920, h: 1020 } };
const TWO = { name: 'two', x: 1920, y: 0, w: 1920, h: 1080, s: 1, work: { x: 1920, y: 0, w: 1920, h: 1080 } };

/** The page around the circle, on a clock the checks move by hand. Its middle starts at (1000, 500) on the screen. */
function load(touch = {}, screens = [ONE]) {
  const ctx = vm.createContext({ console, Float32Array, performance, setTimeout: (fn) => fn() });
  vm.runInContext(`
    const ANCHOR = { x: 300, y: 270 }, W = 600, H = 540, POD_DIST = 172, EV_FIRST = 45, DIRS = [[0, -1], [-0.866, 0.5], [0.866, 0.5]];
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), clamp01 = (v) => clamp(v, 0, 1);
    const pods = Array.from({ length: 3 }, () => ({ x: 0, v: 0, hv: 0 }));
    const st = { t: 500, mode: 'ball', modeAt: 0, zoom: 1, w: [1, 0, 0, 0, 0, 0], pods, head: { x: 0, y: 0 }, body: { x: 0, y: 0 }, mouse: { x: 9999, y: 9999 }, face: {}, pointer: null, busy: false, wobble: 0 };
    const ball = { ev: null, eat: { on: false }, nextEv: 0 }, clk = { eat: { on: false } }, voice = { line: null }, reduce = { matches: false }, search = { coming: false }, update = { on: null }, updateWaits = () => false, pet = { on: false, lift: false, next: 0 };
    const dock = { on: false, leaving: false, lift: false, drag: null, hold: 0, restore: false, down: false, screens: ${JSON.stringify(screens)}, win: { x: 1000 - 375, y: 500 - 337.5 }, ours: 0 };
    let now = 100; const seconds = () => now, dpr = () => ${S}, readScreens = async () => {}, petHome = () => {}, undock = () => {}, gobbleStop = () => {}, eatStop = () => {};
    const inRect = (x, y, r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
    const petPlace = () => ({ x: dock.win.x + ANCHOR.x * dpr(), y: dock.win.y + ANCHOR.y * dpr() });
    const spring2 = (o, x, y, k, c, dt) => { o.vx += ((x - o.x) * k - o.vx * c) * dt; o.vy += ((y - o.y) * k - o.vy * c) * dt; o.x += o.vx * dt; o.y += o.vy * dt; };
    const spring = (s, target, k, c, dt) => { s.v += (k * (target - s.x) - c * s.v) * dt; s.x += s.v * dt; };
    const jolt = () => {}, ripple = () => {}, ballCenter = () => ({ x: 0, y: 0 }), logError = (e) => { throw e; };
    const root = { style: {} }, canvas = { style: {} }, ringPaint = () => {};
    const done = [], invoke = async (cmd, args) => { done.push(cmd === 'act' ? args.name + (root.style.opacity === '0' ? ' unseen' : '') : cmd + ':' + JSON.stringify(args)); }, layer = invoke;
    const go = (mode) => { if (mode === st.mode) return; done.push('go ' + mode); st.mode = mode; st.modeAt = st.t; if (mode === 'menu') ringOpen(); }, summon = () => { done.push('summon'); };
    const moveWindow = (to) => { Object.assign(dock.win, to); }, windowRound = ({ x, y }) => ({ x: Math.round(x - ANCHOR.x * dpr()), y: Math.round(y - ANCHOR.y * dpr()) });
  `, ctx);
  for (const name of ['settings.js', 'circle.js', 'island.js']) vm.runInContext(ui(name), ctx, { filename: name });
  const g = vm.runInContext('({ CIRCLE, SETS, DIRS, circle, sideOf, fitIn, podDir, circlePress, circleTap, circleCarry, circleFrame, ringPick, ringTap, ringTurn, applySettings, circleCorner, ringWheel, circleDozes, habits, st, ball, dock, pet, voice, done, root, canvas, petPlace, wait: (s) => { now += s; } })', ctx);
  g.set = (more) => g.applySettings({ ...defaults, touch: { ...defaults.touch, island: false, ...more } });
  g.set(touch);
  g.done.length = 0;
  g.acts = () => plain(g.done.filter((d) => !/^(take_keys|keep_place)/.test(d)));
  g.run = async (secs) => { for (let i = 0; i < secs * 60; i++) { g.wait(1 / 60); g.st.t += 1 / 60; g.circleFrame(1 / 60, false); g.each?.(); g.pods(); await null; await null; } };
  g.pods = () => { for (const p of g.st.pods) p.x += ((g.st.mode === 'menu' && !g.circle.turn ? 1 : 0) - p.x) * 0.2; }; // out and in like goo.js's
  g.shown = () => plain(g.SETS[g.circle.set].map((d) => d.id));
  g.open = async () => { await g.click(); await g.run(2); g.done.length = 0; };
  g.press = async (x, y) => { g.st.mouse = { x, y }; g.dock.down = true; await g.run(0.05); g.dock.down = false; await g.run(0.05); };
  g.click = async (held = 0.08) => { g.st.pointer = { x: 0, y: 0 }; g.circlePress(); await g.run(held); if (g.st.pointer) { g.st.pointer = null; g.circleTap(); } };
  return g;
}

const checks = [], check = (name, fn) => checks.push([name, fn]);
const near = (a, b, by = 1.5) => Math.abs(a - b) <= by;

check('floating it is small and glides to the nearer side of the screen', async () => {
  const g = load();
  await g.run(3);
  const { x, y } = g.petPlace();
  assert.ok(near(g.st.zoom, g.CIRCLE.small, 0.01), 'zoom ' + g.st.zoom);
  assert.ok(near(x, 1920 - g.CIRCLE.rest * S) && near(y, 500), x + ', ' + y);
});

check('from the left half it rests on the left, and never under the taskbar or off the top', () => {
  const g = load(), at = (x, y) => plain(g.sideOf({ x, y }, [ONE]));
  assert.strictEqual(at(300, 500).x, g.CIRCLE.rest * S);
  assert.strictEqual(at(300, 1070).y, 1020 - g.CIRCLE.top * S);
  assert.strictEqual(at(300, -40).y, g.CIRCLE.top * S);
});

check('on a second screen it rests on that one\'s side, by its scale', () => {
  assert.strictEqual(load().sideOf({ x: 2000, y: 500 }, [ONE, TWO]).x, 1920 + load().CIRCLE.rest);
});

check('a place on no screen (one was unplugged) becomes one on the first', () => {
  const { x } = load().sideOf({ x: 5000, y: 500 }, [ONE]);
  assert.ok(x > 0 && x < 1920);
});

check('not floating it is the ball it was: full size, and it stays where it is', async () => {
  const g = load({ floats: false });
  await g.run(2);
  assert.strictEqual(g.st.zoom, 1);
  assert.deepStrictEqual(plain(g.petPlace()), { x: 1000, y: 500 });
});

check('one click opens the first three, a moment later, clear of the screen\'s side; closed, it goes back', async () => {
  const g = load();
  await g.run(3);
  const home = g.petPlace();
  await g.click();
  assert.deepStrictEqual(g.acts(), []);
  await g.run(2);
  assert.deepStrictEqual(g.acts(), ['go menu']);
  assert.deepStrictEqual(g.shown(), ['music', 'clock', 'search']); // where the big ball has them
  assert.ok(g.petPlace().x + g.CIRCLE.reach * g.CIRCLE.ring * S <= 1920 + 1, 'the ring leaves the screen');
  g.st.mode = 'ball';
  await g.run(3);
  assert.ok(near(g.petPlace().x, home.x) && near(g.petPlace().y, home.y));
});

check('a double click and a hold do what the panel says, and open nothing', async () => {
  const g = load();
  await g.run(3);
  await g.click(); await g.run(0.1); await g.click(); await g.run(1);
  assert.deepStrictEqual(g.acts(), ['summon']);
  g.done.length = 0;
  g.set({ hold: 'lock' });
  await g.click(0.9); await g.run(1);
  assert.deepStrictEqual(g.acts(), ['lock']);
});

check('a slow second click is still a double click once it started in time', async () => {
  const g = load({ double: 'apps' });
  await g.click(); await g.run(0.15); await g.click(0.3); await g.run(1);
  assert.deepStrictEqual(g.acts(), ['apps']);
});

check('it is out of the picture while the screenshot is taken, and back after it', async () => {
  const g = load();
  await g.click(0.9); await g.run(0.2);
  assert.deepStrictEqual(g.acts(), ['screenshot unseen']);
  assert.strictEqual(g.root.style.opacity, '');
});

check('there are never more than three drops: the old ones are in before the next come out', async () => {
  const g = load();
  assert.ok(g.SETS.every((set) => set.length === 3) && g.st.pods.length === 3);
  await g.run(3); await g.open();
  let out = 0, swaps = 0, set = g.circle.set;
  g.each = () => { if (g.circle.set !== set) { set = g.circle.set; swaps++; out = Math.max(out, ...g.st.pods.map((p) => p.x)); } };
  g.ringTurn(1); await g.run(1);
  assert.strictEqual(swaps, 1);
  assert.ok(out < 0.2, 'a drop was still ' + out + ' out');
  assert.ok(g.st.pods.every((p) => p.x > 0.95), 'the next three stayed in');
});

check('each click on the ball brings the next three, and after the last it closes', async () => {
  const g = load(), seen = [];
  await g.run(3); await g.open();
  for (let i = 0; i < g.SETS.length; i++) { seen.push(...g.shown()); g.ringTap(); await g.run(1); }
  assert.deepStrictEqual(g.acts(), ['go ball']);
  assert.deepStrictEqual([...seen].sort(), ['alerts', 'apps', 'clock', 'controls', 'desktop', 'lock', 'louder', 'music', 'mute', 'quieter', 'screenshot', 'search']);
  await g.open();
  assert.deepStrictEqual(g.shown(), ['music', 'clock', 'search']);
});

check('the wheel turns it both ways and round; a turn under way is let finish', async () => {
  const g = load(), n = g.SETS.length;
  await g.run(3); await g.open();
  g.ringTurn(-1); await g.run(1);
  assert.strictEqual(g.circle.set, n - 1);
  g.ringTurn(1); g.ringTurn(1); g.ringTurn(-1); await g.run(1);
  assert.strictEqual(g.circle.set, 0);
  g.ringTurn(1); g.st.mode = 'ball'; await g.run(1); await g.open(); // closed in the middle of a turn
  assert.strictEqual(g.circle.set, 0);
});

check('the drops swing round as they turn, stay next to their own place, and end up exactly there', async () => {
  const g = load(), angle = ([x, y]) => Math.atan2(y, x);
  await g.run(3); await g.open();
  const off = () => g.DIRS.map((home, i) => { const a = angle(g.podDir(i)) - angle(home); return Math.atan2(Math.sin(a), Math.cos(a)); });
  let far = 0;
  g.each = () => { far = Math.max(far, ...off().map(Math.abs)); };
  g.ringTurn(1); await g.run(3);
  assert.ok(far > 0.5 && far < Math.PI / 3, 'swung by ' + far); // from a sixth of a turn on the shader would look for a drop in the wrong place
  assert.ok(off().every((a) => Math.abs(a) < 0.002), 'rests off its place');
  assert.deepStrictEqual(plain(load({ floats: false }).podDir(1)), plain(g.DIRS[1]));
});

check('a click anywhere else closes it; one on it, or the one that opened it, does not', async () => {
  const g = load();
  await g.run(3);
  g.dock.down = true; await g.open();
  assert.strictEqual(g.st.mode, 'menu');
  g.dock.down = false; await g.run(0.1);
  await g.press(150, 60);
  assert.strictEqual(g.st.mode, 'menu');
  await g.press(400, 60);
  assert.strictEqual(g.st.mode, 'ball');
  g.set({ floats: false }); g.st.mode = 'menu';
  await g.press(400, 60);
  assert.strictEqual(g.st.mode, 'menu', 'the big ball never did that');
});

check('louder can be clicked again, lock closes it', async () => {
  const g = load(), to = async (id) => { while (!g.shown().includes(id)) { g.ringTurn(1); await g.run(1); } };
  await g.run(3); await g.open();
  g.ringPick('louder');
  assert.deepStrictEqual(g.acts(), [], 'a drop that is not out was picked');
  await to('louder');
  g.ringPick('louder'); g.ringPick('louder');
  assert.deepStrictEqual(g.acts(), ['louder', 'louder']);
  assert.strictEqual(g.st.mode, 'menu');
  await to('lock');
  g.ringPick('lock');
  assert.deepStrictEqual(g.acts().slice(2), ['go ball', 'lock']);
});

check('let go after a drag it slides to the side; a form stays where it was put', async () => {
  const g = load();
  await g.run(3);
  g.circleCarry(); g.dock.down = true;
  Object.assign(g.dock.win, { x: 400 - 375, y: 300 - 337.5 });
  await g.run(1);
  assert.ok(near(g.petPlace().x, 400), 'it pulls away in the hand');
  g.dock.down = false;
  await g.run(3);
  assert.ok(near(g.petPlace().x, g.CIRCLE.rest * S) && near(g.petPlace().y, 300));
  g.st.mode = 'music';
  await g.run(3);
  g.circleCarry(); g.dock.down = true;
  Object.assign(g.dock.win, { x: 900 - 375, y: 500 - 337.5 });
  await g.run(0.5); g.dock.down = false; await g.run(2);
  assert.ok(near(g.petPlace().x, 900), 'the card ran away');
});

check('its place is kept once it has landed at the side, not on the way, nor where the ring opened', async () => {
  const g = load(), kept = () => g.done.filter((d) => d.startsWith('keep_place')).length;
  await g.run(0.2);
  assert.strictEqual(kept(), 0);
  await g.run(3);
  assert.strictEqual(kept(), 1);
  g.st.mode = 'menu'; await g.run(3);
  assert.strictEqual(kept(), 1);
});

check('on an edge or on a window it leaves the moving to them', async () => {
  for (const busy of [(g) => { g.dock.on = true; }, (g) => { g.pet.on = true; }, (g) => { g.pet.lift = true; }, (g) => { g.dock.drag = {}; }]) {
    const g = load();
    busy(g);
    await g.run(1);
    assert.deepStrictEqual(plain(g.petPlace()), { x: 1000, y: 500 });
  }
});

check('up on a window it is full size', async () => {
  const g = load();
  await g.run(2);
  g.pet.on = true;
  await g.run(2);
  assert.ok(near(g.st.zoom, 1, 0.01));
});

check('nobody near, it fades a little; the mouse, an act or its voice brings it back', async () => {
  const g = load(), seen = () => Number(g.canvas.style.opacity || 1);
  await g.run(8);
  assert.ok(near(seen(), g.CIRCLE.dim, 0.02), 'opacity ' + seen());
  for (const [wake, sleep] of [[() => { g.st.mouse = { x: 50, y: 0 }; }, () => { g.st.mouse = { x: 9999, y: 0 }; }], [() => { g.ball.ev = {}; }, () => { g.ball.ev = null; }], [() => { g.voice.line = {}; }, () => { g.voice.line = null; }]]) {
    wake(); await g.run(1);
    assert.strictEqual(seen(), 1);
    sleep(); await g.run(8);
  }
});

check('it takes the keyboard only with something open that needs it', async () => {
  const g = load(), keys = () => g.done.filter((d) => d.startsWith('take_keys')).at(-1);
  await g.run(1);
  assert.strictEqual(keys(), 'take_keys:{"on":false}');
  g.st.mode = 'menu'; await g.run(0.5);
  assert.strictEqual(keys(), 'take_keys:{"on":false}');
  g.st.mode = 'search'; await g.run(0.5);
  assert.strictEqual(keys(), 'take_keys:{"on":true}');
});

check('switched off it grows back, whole on the screen', async () => {
  const g = load();
  await g.run(3);
  g.set({ floats: false });
  await g.run(3);
  assert.strictEqual(g.st.zoom, 1);
  assert.ok(g.petPlace().x <= 1920 - g.CIRCLE.reach * S + 1, 'its pods open off the screen');
  const keys = () => g.done.filter((d) => d.startsWith('take_keys')).at(-1);
  g.st.mode = 'music'; await g.run(0.1);
  assert.strictEqual(keys(), 'take_keys:{"on":false}', 'clicked, it would be in front of the desktop, and Win+D brings no windows back');
  g.st.mode = 'search'; await g.run(0.1);
  assert.strictEqual(keys(), 'take_keys:{"on":true}');
});

check('"Move back to the corner" takes it there, and it stays', async () => {
  const g = load();
  g.dock.win.x = -300; await g.run(3); // it rests on the left
  g.circleCorner([1140, 335]); // the window's corner, as main.rs reckons it
  await g.run(4);
  assert.ok(near(g.petPlace().x, 1920 - g.CIRCLE.rest * S) && near(g.petPlace().y, 1020 - g.CIRCLE.top * S), JSON.stringify(g.petPlace()));
});

check('"Move back to the corner" is not its business as the big ball', () => {
  const g = load({ floats: false });
  g.circleCorner([1140, 335]);
  assert.strictEqual(g.circle.rest, null);
});

check('the screen gets smaller: it comes along to the new side', async () => {
  const g = load();
  await g.run(3);
  g.dock.screens = [{ ...ONE, w: 1280, h: 720, work: { x: 0, y: 0, w: 1280, h: 660 } }];
  await g.run(3);
  assert.ok(near(g.petPlace().x, 1280 - g.CIRCLE.rest * S) && g.petPlace().y <= 660, JSON.stringify(g.petPlace()));
});

check('a screen that is away for a moment (sleep, a cable): it goes back to where you left it', async () => {
  for (const mode of ['ball', 'music']) {
    const g = load({}, [ONE, TWO]);
    g.dock.win.x = 2600; await g.run(3);
    if (mode === 'music') { g.st.mode = mode; g.circleCarry(); g.dock.down = true; await g.run(0.3); g.dock.down = false; await g.run(1); }
    const { x, y } = g.petPlace();
    g.dock.screens = [{ ...ONE, w: 800, h: 600, work: { x: 0, y: 0, w: 800, h: 560 } }]; await g.run(3);
    assert.ok(g.petPlace().x < 800, mode + ' is at ' + g.petPlace().x);
    g.dock.screens = [ONE, TWO]; await g.run(3);
    assert.ok(near(g.petPlace().x, x) && near(g.petPlace().y, y), mode + ' came back to ' + JSON.stringify(g.petPlace()));
  }
});

check('an open form you push half off the screen stays there', async () => {
  const g = load();
  await g.run(3);
  g.st.mode = 'clock'; g.circleCarry(); g.dock.down = true; await g.run(0.3);
  g.dock.win.x = -60 - 300 * S; // its middle 60 px past the edge
  g.dock.down = false; await g.run(2);
  assert.ok(near(g.petPlace().x, -60), 'it is at ' + g.petPlace().x);
});

check('its screen is unplugged: the ball and an open form come back to the one that is left', async () => {
  for (const mode of ['ball', 'music']) {
    const g = load({}, [ONE, TWO]);
    g.dock.win.x = 2600; await g.run(3);
    if (mode === 'music') { g.st.mode = mode; g.circleCarry(); g.dock.down = true; await g.run(0.3); g.dock.down = false; await g.run(1); assert.ok(g.circle.put, 'it was put there by hand'); }
    g.dock.screens = [ONE];
    await g.run(3);
    const { x } = g.petPlace();
    assert.ok(x > 0 && x < 1920, mode + ' is at ' + x);
  }
});

check('read again, the same screens move nothing', async () => {
  const g = load();
  await g.run(3);
  const { x, y } = g.petPlace(), told = g.done.length;
  for (let i = 0; i < 4; i++) { g.dock.screens = plain([ONE]); await g.run(0.5); }
  assert.deepStrictEqual([g.petPlace().x, g.petPlace().y, g.done.length], [x, y, told]);
});

check('one swipe on a touchpad is one turn, however long; each notch of a wheel is one too', async () => {
  const g = load(); let turns = 0, was = 0;
  g.each = () => { if (g.circle.turn && !was) turns++; was = g.circle.turn; };
  const roll = async (steps, gap) => { turns = was = 0; for (const d of steps) { g.ringWheel(d); await g.run(gap); } await g.run(1.5); return turns; };
  await g.open();
  assert.strictEqual(await roll(Array(90).fill(24), 1 / 60), 1, 'a long swipe');
  assert.strictEqual(await roll(Array(30).fill(6), 1 / 60), 1, 'a gentle one');
  assert.strictEqual(await roll([100, 100, 100], 0.6), 3, 'three notches');
  assert.strictEqual(await roll([-100], 0.6), 1, 'one notch back');
  assert.strictEqual(await roll([3, 2], 1 / 60), 0, 'a finger just resting there');
});

check('a wheel does nothing to the big ball, nor with no drops out', () => {
  const g = load();
  g.ringWheel(100);
  assert.strictEqual(g.circle.turn, 0);
  const big = load({ floats: false }); big.st.mode = 'menu';
  big.ringWheel(100);
  assert.strictEqual(big.circle.turn, 0);
});

check('it dozes only once it has faded with nothing going on', async () => {
  const g = load(), dozes = async (secs = 0.1) => { await g.run(secs); return g.circleDozes(); };
  g.ball.calm = true; g.st.bass = 0; g.st.face.lid = 0;
  assert.strictEqual(await dozes(1), false);
  assert.strictEqual(await dozes(8), true);
  for (const [o, k, busy, calm] of [[g.ball, 'calm', false, true], [g.st, 'bass', 0.3, 0], [g.st.face, 'lid', 0.5, 0]]) { // an act, a thump of the music, a blink
    o[k] = busy; assert.strictEqual(await dozes(), false, k); o[k] = calm; assert.strictEqual(await dozes(), true, k);
  }
  g.st.mouse = { x: 50, y: 0 };
  assert.strictEqual(await dozes(), false, 'the mouse is near');
});

check('under reduced motion it is simply there', () => {
  const g = load();
  g.circleFrame(1 / 60, true);
  assert.strictEqual(g.st.zoom, g.CIRCLE.small);
  assert.ok(near(g.petPlace().x, 1920 - g.CIRCLE.rest * S));
});

check('every action it knows is one the app knows', () => {
  const g = load(), rust = read('app/src/actions.rs');
  const drops = g.SETS.flat(), asked = [...drops.filter((d) => !d.go).map((d) => d.id), ...choices['touch.double'], ...choices['touch.hold']];
  for (const id of asked) if (id !== 'search') assert.ok(rust.includes(`"${id}"`), id);
  for (const d of drops) assert.ok(d.label && (d.icon || d.go || d.id === 'search'), d.id);
});

(async () => {
  let bad = 0;
  for (const [name, fn] of checks) {
    try { await fn(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 4).join('\n     ')); }
  }
  console.log(bad ? bad + ' of ' + checks.length + ' failed' : 'all ' + checks.length + ' passed');
  process.exitCode = bad ? 1 : 0;
})();
