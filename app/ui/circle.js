// The circle: with the island off (island.js), the ball floats small above the apps at the side of the screen, like the iPhone's AssistiveTouch. A click opens
// three drops, never more: another click or the wheel spins them in and the next three out. A double click and a hold are shortcuts. preview/circle.test.js checks it.
// Loaded before goo.js, after pet.js. The goo stays in its own px: st.zoom only scales the picture round the ball's middle.
// Places on the screen are physical px, always the ball's middle.
'use strict';

const CIRCLE = {
  small: 0.42, ring: 0.9, // the picture's scale as a floating ball, and with the ring open
  rest: 52, top: 60,      // css px from the screen's side, and at least from its top and bottom
  reach: 216,             // goo px from its middle to a drop's far side
  hold: 0.5, twice: 0.28, // s a hold takes; s between two clicks of a double click
  idle: 3, dim: 0.55,     // s with nobody near before it fades, and how far
  near: 120,              // css px round it that count as near
  trail: 0.5,             // share of every glide its body stays behind
  swing: 0.95,            // rad the drops run round while they turn; under a sixth of a circle, or the shader looks for them in the wrong place
  notch: 20, pause: 0.08, // px of wheel that make a turn; s without any before the next turn: a swipe on a touchpad comes in many small steps
};

// A drop turns it into a form (go) or does something (actions.rs); stay keeps the drops out. Three at a time, in the places of DIRS:
// top, lower left, lower right. The first three are the big ball's.
const SETS = [
  [{ id: 'music', label: 'Music', go: 'music' }, { id: 'clock', label: 'Clock', go: 'clock' }, { id: 'search', label: 'Search' }],
  [
    { id: 'screenshot', label: 'Screenshot', icon: 'M14 22 C17 21 21 22 23 21 L27 15.5 C31 15 34 15.4 37.5 15.2 L41 21 C45 21.6 48 21 51 22 C51.6 31 51 40 50.6 47.5 C38 48.6 26 48.2 13.4 47.6 C13 39 13.2 30 14.6 21 M32 26 C38 25.6 41 30 40.6 34.6 C40 40 36 42.6 31.4 42.2 C26.4 41.6 23.4 38 24 33.4 C24.6 28.6 28 26 33 26.6' },
    { id: 'apps', label: 'Apps', icon: 'M12.4 24 C22 23 31 23.2 40 24 C40.6 33 40.2 41 39.8 49.4 C30 50.4 21 50 12.8 49.6 C12 41 12 32 13 23.4 M22 22.6 L22.4 14.4 C32 13.6 42 13.8 51 14.6 C51.6 23 51.2 31 50.6 39.4 L41 39.8' },
    { id: 'desktop', label: 'Desktop', icon: 'M11.6 32 L32 13 L52.6 32.4 M17.6 27.6 C17 36 17.2 43 17.8 50.6 C22 51 25 50.6 28 50.8 L28.2 38.6 L36.4 38.4 L36.6 50.6 C40 51 43 50.4 46.4 50.6 C47 43 46.8 35 46.4 27.4' },
  ],
  [
    { id: 'louder', label: 'Louder', stay: true, icon: 'M12 26.4 L20.4 26 L31 16.4 L31.4 48 L20.6 38.4 L12.4 38 L12.2 25 M44.6 24 L44.8 40.6 M36.4 32.4 L53 32' },
    { id: 'quieter', label: 'Quieter', stay: true, icon: 'M12 26.4 L20.4 26 L31 16.4 L31.4 48 L20.6 38.4 L12.4 38 L12.2 25 M37 32.4 L53 32' },
    { id: 'mute', label: 'Mute', stay: true, icon: 'M12 26.4 L20.4 26 L31 16.4 L31.4 48 L20.6 38.4 L12.4 38 L12.2 25 M38.4 25.4 L51.6 39.6 M51.4 25 L38.6 39.8' },
  ],
  [
    { id: 'controls', label: 'Controls', icon: 'M12 19 L31 18.4 M43 18.6 L52 18.2 M37 13 L36.8 24 M12 32 L18 32.2 M30 31.8 L52 32 M24 26 L24.2 38 M12 45.4 L34 45 M46 45.2 L52 45 M40 39.4 L40.2 51' },
    { id: 'alerts', label: 'Alerts', icon: 'M14.6 43.4 C19 39 19.4 33 19.8 27 C20.4 19 25 14.2 32 14 C39 14.2 43.6 19 44.2 27 C44.6 33 45 39 49.6 43 C38 44.4 26 44.2 15 43.2 M27.4 48.8 C29 52.6 35 52.4 36.6 48.6 M32 14 L32.2 10' },
    { id: 'lock', label: 'Lock', icon: 'M16 29 C26 28 37 28.2 47.8 29 C48.4 37 48 43.6 47.6 50.6 C37 51.8 27 51.4 16.6 50.8 C15.8 43 16 35.6 16.8 28.2 M22 28.4 C21 18 25 12.6 32 12.8 C39 13 42.6 18.6 42 28.2 M32 36.6 L32.2 43.4' },
  ],
];

/** Small above the apps: the circle, or off the edge for its drops (island.js). */
const floating = () => habits.floats || !!island.out;
const ringSets = () => (island.out ? ISLAND_SETS : SETS);

// ---------- the rules ----------

/** The screen a place is on, or the first one: its own may be unplugged. */
const screenAt = ({ x, y }, screens) => screens.find((q) => inRect(x, y, q)) || screens[0];

/** The nearest place that leaves half (css px, each way) of room on the screen, clear of the taskbar. */
function fitIn(at, half, screens) {
  const { work: k, s } = screenAt(at, screens), w = half.x * s, h = half.y * s;
  return { x: clamp(at.x, k.x + w, Math.max(k.x + w, k.x + k.w - w)), y: clamp(at.y, k.y + h, Math.max(k.y + h, k.y + k.h - h)) };
}

/** Where it rests: at the nearer side of its screen. */
function sideOf(at, screens) {
  const { work: k, s } = screenAt(at, screens), { y } = fitIn(at, { x: CIRCLE.rest, y: CIRCLE.top }, screens);
  return { x: at.x < k.x + k.w / 2 ? k.x + CIRCLE.rest * s : k.x + k.w - CIRCLE.rest * s, y };
}

// ---------- the live circle ----------

const circle = {
  set: 0, turn: 0, spin: { x: 0, v: 0 }, // which three show; the way they are turning (1 on, -1 back); rad they are off their places
  at: null, rest: null, put: null,       // the glide under way { x, y, vx, vy }; where you left it, its side is near there; where you put the open form
  hand: 0, down: 0, tap: 0, held: false, // s: when it was picked up, pressed, and clicked once; the mouse button was down last frame
  still: 0, fade: 1, hidden: false,      // s: when something last went on; how solid it is; out of a screenshot's way
  keys: null, leaving: false, look: 0,   // what the app was last told of the keyboard; growing back into the big ball
  roll: 0, rolled: 0,                    // px the wheel has gone since its last pause; when it last moved
};

/** Which way the i-th drop lies right now. */
function podDir(i) {
  const [x, y] = DIRS[i], a = floating() ? circle.spin.x : 0;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/** From the menu opening (goo.js). */
function ringOpen() {
  if (!floating()) return;
  Object.assign(circle, { set: 0, turn: 0, spin: { x: 0, v: 0 } });
  ringPaint();
}

/** Nothing else moves the window: no edge, no window it sits on, no hand. */
const circleFree = () => !(dock.on || dock.leaving || dock.lift || dock.drag || dock.restore || pet.on || pet.lift || island.leap);

/** How big it should be. An edge, a window it climbs and the icon it copies know only the big ball. */
function circleZoom() {
  if (!(floating() || island.leap?.small) || ball.ev?.name === 'mimic' || dock.on || dock.leaving || dock.hold > 0 || pet.on || pet.lift) return 1;
  return st.mode === 'menu' || (update.on && st.mode === 'ball') ? CIRCLE.ring : st.mode === 'ball' ? CIRCLE.small : 1; // update.js needs the ring's room for its question
}

// ---------- clicks (goo.js) ----------

function circlePress() { circle.down = seconds(); }

/** A click on the ball. While it floats the menu waits a moment: it may become a double click. */
function circleTap() {
  const c = circle;
  if (!habits.floats) { go('menu'); return; }
  if (c.tap && c.down - c.tap < CIRCLE.twice) { c.tap = 0; circleDo(habits.double); } else c.tap = seconds();
}

/** Picked up by the mouse. */
function circleCarry() { Object.assign(circle, { hand: seconds(), at: null, tap: 0 }); }

/** The next three, or the ones before. A turn under way is let finish. */
function ringTurn(by) { circle.turn ||= by; }

/** The wheel (goo.js): one turn for a notch, and for a whole swipe on a touchpad. */
function ringWheel(by) {
  const c = circle, now = seconds();
  if (!floating() || st.mode !== 'menu') return;
  if (now - c.rolled > CIRCLE.pause) c.roll = 0;
  const was = c.roll;
  Object.assign(c, { roll: was + by, rolled: now });
  if (Math.abs(was) < CIRCLE.notch && Math.abs(c.roll) >= CIRCLE.notch) ringTurn(Math.sign(c.roll));
}

/** A click on the ball with its drops out: the next three; after the last it closes. */
function ringTap() { if (circle.set < ringSets().length - 1) ringTurn(1); else go('ball'); }

function ringPick(id) {
  const d = ringSets()[circle.set].find((q) => q.id === id);
  if (!d || circle.turn) return;
  if (d.go) { go(d.go); return; }
  if (!d.stay && id !== 'search') go('ball');
  if (island.out && id === 'desktop') island.out.until = seconds() + ISLAND.wait;
  circleDo(id);
}

function circleDo(id) {
  if (id === 'search') { summon(); return; }
  (id === 'screenshot' ? shoot() : invoke('act', { name: id })).catch((e) => { logError(e); jolt(0, 0.9); });
}

const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

/** A picture of the screen without Blackdrop in it. */
async function shoot() {
  if (circle.hidden) return;
  circle.hidden = true;
  root.style.opacity = '0';
  try {
    await pause(150); // until the screen shows it gone
    await invoke('act', { name: 'screenshot' });
    await pause(400);
  } finally {
    circle.hidden = false;
    root.style.opacity = '';
  }
  const c = ballCenter(); // it swallowed the picture
  st.face.surprise = 1;
  ripple(c.x, c.y, 1.2);
  jolt(Math.PI / 2, 1.4);
}

// ---------- per frame ----------

/** One frame of it, from step(). */
function circleFrame(dt, reduced) {
  const c = circle, now = seconds(), want = circleZoom();
  st.zoom = reduced || Math.abs(want - st.zoom) < 0.002 ? want : st.zoom + (want - st.zoom) * (1 - Math.exp(-dt * 9));
  circleClicks(now);
  ringSpin(dt, reduced);
  if (c.hand && now - c.hand > 0.15 && !dock.down) { // let go
    c.hand = 0;
    c.rest = null;
    c.put = st.mode === 'ball' || st.mode === 'menu' ? null : petPlace();
  }
  const free = circleFree();
  circleFade(dt, now, free, reduced);
  if (!free) { Object.assign(c, { at: null, rest: null, keys: null }); return; } // they tell the app about the keyboard themselves
  const keys = search.coming || (habits.floats ? !(st.mode === 'ball' || st.mode === 'menu') : st.mode === 'search'); // not in the big ball's forms: see stick_to_desktop() in main.rs
  if (c.keys !== keys) { c.keys = keys; layer('take_keys', { on: keys }).catch(logError); }
  if (!c.hand && !st.pointer) circleGlide(dt, now, reduced);
}

/** The old three run round and in; the next three come out from the other side and swing on into their places. */
function ringSpin(dt, reduced) {
  const c = circle, s = c.spin, far = CIRCLE.swing;
  if (c.turn && st.pods.every((p) => p.x < 0.12)) { // the old ones are in
    c.set = (c.set + c.turn + ringSets().length) % ringSets().length;
    s.x = -c.turn * far;
    c.turn = 0;
    st.modeAt = st.t;
    ringPaint();
  }
  if (reduced) { s.x = s.v = 0; return; }
  spring(s, c.turn * far, 150, 12, dt);
  s.x = clamp(s.x, -far, far);
}

function circleClicks(now) {
  const c = circle, pressed = dock.down && !c.held;
  c.held = dock.down;
  if (pressed && floating() && Math.hypot(st.mouse.x, st.mouse.y) > CIRCLE.reach) { // a click elsewhere
    if (st.mode === 'menu') go('ball'); else if (update.on === 'ask' && island.out) updateEnd();
  }
  if (!habits.floats || st.mode !== 'ball' || update.on) { c.tap = 0; return; }
  if (st.pointer && c.down && now - c.down > CIRCLE.hold) {
    Object.assign(c, { down: 0, tap: 0 });
    st.pointer = null;
    circleDo(habits.hold);
  }
  if (c.tap && !st.pointer && now - c.tap >= CIRCLE.twice) { c.tap = 0; go('menu'); }
}

/** Where its middle belongs right now, or null: it stays where it is. */
function circleSpot() {
  const c = circle, here = petPlace(), room = CIRCLE.reach * CIRCLE.ring;
  if (island.out) return fitIn(edgePlace(dock.spot, 2), st.mode === 'search' ? { x: W / 2, y: H / 2 } : { x: room, y: room }, dock.screens);
  if (!habits.floats) return c.leaving ? fitIn(here, { x: CIRCLE.reach, y: CIRCLE.reach }, dock.screens) : null;
  c.rest ||= here;
  const side = sideOf(c.rest, dock.screens); // worked out every time: a screen may go, and come back
  if (st.mode === 'ball' && !update.on) { c.put = null; return side; }
  const over = CIRCLE.reach * dpr();
  if (c.put && dock.screens.some((q) => inRect(c.put.x, c.put.y, { x: q.x - over, y: q.y - over, w: q.w + 2 * over, h: q.h + 2 * over }))) return c.put; // half off the edge is fine
  return fitIn(side, st.mode === 'menu' || update.on ? { x: room, y: room } : { x: W / 2, y: H / 2 }, dock.screens);
}

/** Moves the window, and leaves the body a share of the way behind the head like taffy, no longer than it is wide. */
function moveTrailing(win, share) {
  const px = dpr() * st.zoom, b = st.body, far = 74;
  const bx = b.x - ((win.x - dock.win.x) / px) * share - st.head.x, by = b.y - ((win.y - dock.win.y) / px) * share - st.head.y;
  const k = Math.min(1, far / (Math.hypot(bx, by) || 1));
  if (share) { b.x = st.head.x + bx * k; b.y = st.head.y + by * k; }
  moveWindow(win);
  Object.assign(dock.win, win); // the app's word comes a few frames later
}

function circleGlide(dt, now, reduced) {
  const c = circle;
  if (!dock.screens.length) {
    if (now > c.look) { c.look = now + 1; readScreens().catch(logError); }
    return;
  }
  const to = circleSpot(), here = petPlace();
  if (!to || (!c.at && Math.hypot(to.x - here.x, to.y - here.y) < 1)) { c.leaving = false; return; }
  c.at ||= { ...here, vx: 0, vy: 0 };
  if (reduced) Object.assign(c.at, to, { vx: 0, vy: 0 }); else spring2(c.at, to.x, to.y, 90, 15, dt);
  if (Math.hypot(to.x - c.at.x, to.y - c.at.y) < 0.6 && Math.hypot(c.at.vx, c.at.vy) < 12) Object.assign(c.at, to, { vx: 0, vy: 0 });
  moveTrailing(windowRound(c.at), reduced ? 0 : CIRCLE.trail);
  if (c.at.x !== to.x || c.at.y !== to.y) return;
  Object.assign(c, { at: null, leaving: false });
  if (st.mode === 'ball' && !island.out && !update.on) invoke('keep_place').catch(logError);
}

/** It fades while nothing goes on and nobody is near. */
function circleFade(dt, now, free, reduced) {
  const c = circle, quiet = habits.floats && free && st.mode === 'ball' && !st.pointer && !c.hand && !c.tap && !ball.ev && !voice.line && !update.on
    && Math.hypot(st.mouse.x, st.mouse.y) * st.zoom > CIRCLE.near;
  if (!quiet) c.still = now;
  const to = now - c.still > CIRCLE.idle ? CIRCLE.dim : 1, was = c.fade;
  if (was === to) return;
  c.fade = reduced || Math.abs(to - was) < 0.01 ? to : was + (to - was) * (1 - Math.exp(-dt * (to < 1 ? 3 : 14)));
  canvas.style.opacity = c.fade === 1 ? '' : c.fade.toFixed(3);
}

/** Faded, with nothing fast going on: drawn half as often it looks the same (goo.js). */
const circleDozes = () => circle.fade === CIRCLE.dim && ball.calm && st.bass < 0.02 && !st.face.lid;

/** "Move back to the corner": there it lives from now on. (x, y) is the window's place there (main.rs). */
function circleCorner([x, y]) {
  if (habits.floats) Object.assign(circle, { rest: { x: x + ANCHOR.x * dpr(), y: y + H * dpr() }, put: null }); // H: small, it fits lower down
}

/** The panel turned it on or off (settings.js). */
function circleSwitch() {
  if (st.mode === 'menu') go('ball');
  Object.assign(circle, { leaving: !habits.floats, rest: null, at: null });
}
