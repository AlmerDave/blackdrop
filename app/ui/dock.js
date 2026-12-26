// The edge dock: Blackdrop clings to the edge of the screen as a thin line of goo and opens like a drawer when pulled.
// First the rules, plain functions that preview/dock.test.js checks; then the live dock, run from goo.js's step().
// Loaded before goo.js; shares its state (st, ball) and helpers (clamp, clamp01, spring, ANCHOR) as ball.js does.
// Distances are CSS px, places on the screen physical px.
'use strict';

const DOCK = {
  hold: 1,          // s: held at the edge before it latches on, the button still down
  off: 0.12,        // s: pulled out past loose before it comes off, so a jerk of the hand does not
  wake: 0.2,        // s the mouse rests on the line before it wakes
  drip: 22,         // px the waking drip swells out
  latch: 90,        // px: pulled this far, the drawer drops open
  stretch: 230,     // px: the longest the goo stretches
  loose: 160,       // px: pulled out past this, it comes off the edge
  away: 5,          // s without the mouse before the open drawer closes by itself
  push: 28,         // px: pushed back this far, the drawer closes
  click: 5,         // px a press may travel and still be a click
  corner: 24,       // px between the drawer and any corner
  buttons: 150,     // px kept clear at the top right: minimize, maximize and close
  touch: 3,         // px from the edge of the screen that count as at it
  strip: 65, thick: 5, // px: half the line's length, and its thickness
  song: [340, 135], plain: [170, 110], // px: the drawer with a song, and with only the time
  news: [270, 50], newsFor: 3.4, // px: the small drawer a new song swells out, and s it stays
  side: 40,         // px along the line the drip can swell out, so it comes out under the mouse
  inset: 140,       // px the window's anchor lies inside the screen on the left and right: the drawer is deeper there than half the window
  far: 160,         // px at most that the goo stretches farther there
};
const EDGES = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] }; // which way is out of the edge, into the screen

// ---------- the rules ----------

/** Edge coordinates: out of the edge, and along it (to the right, or down). */
const outOf = (edge, x, y) => EDGES[edge][0] * x + EDGES[edge][1] * y;
const alongOf = (edge, x, y) => (EDGES[edge][0] ? y : x);
const edgeX = (edge, out, along) => (EDGES[edge][0] ? EDGES[edge][0] * out : along);
const edgeY = (edge, out, along) => (EDGES[edge][1] ? EDGES[edge][1] * out : along);

const inRect = (x, y, r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

/** Tauri's Monitor as { x, y, w, h, s, work }: work is the part the taskbar leaves free. */
function screenOf({ name, position: p, size, scaleFactor, workArea: k }) {
  return { name, x: p.x, y: p.y, w: size.width, h: size.height, s: scaleFactor,
    work: { x: k.position.x, y: k.position.y, w: k.size.width, h: k.size.height } };
}

/** Which edge the cursor is up against, if any: the top or a side, never the taskbar. An edge with
 *  another screen beyond it is no wall. */
function edgeAt(sx, sy, screens) {
  const o = screens.find((q) => inRect(sx, sy, q));
  if (!o) return null;
  const k = o.work, t = DOCK.touch * o.s;
  const sides = [
    ['top', sy < Math.max(o.y + t, k.y), sx, o.y - 1],
    ['left', sx < Math.max(o.x + t, k.x), o.x - 1, sy],
    ['right', sx >= Math.min(o.x + o.w - t, k.x + k.w), o.x + o.w, sy],
  ];
  const hit = sides.find(([, at, bx, by]) => at && !screens.some((q) => inRect(bx, by, q)));
  return hit ? { edge: hit[0], screen: o } : null;
}

/** The place on an edge nearest to (sx, sy) where the whole drawer still fits, clear of the corners. */
function spotOn(edge, sx, sy, { work: k, s }) {
  const flat = !EDGES[edge][0], half = DOCK.song[flat ? 0 : 1] / 2;
  const from = flat ? k.x : k.y, to = from + (flat ? k.w : k.h);
  const lo = from + (DOCK.corner + half) * s, hi = to - ((edge === 'top' ? DOCK.buttons : DOCK.corner) + half) * s;
  const at = lo > hi ? (from + to) / 2 : clamp(flat ? sx : sy, lo, hi);
  return flat ? { edge, x: at, y: edge === 'top' ? k.y : k.y + k.h } : { edge, x: edge === 'left' ? k.x : k.x + k.w, y: at };
}

/** The window's top-left corner that puts ANCHOR on the spot, or on the sides DOCK.inset inside it. */
const windowAt = ({ edge, x, y }, s) => ({ x: Math.round(x + (EDGES[edge][0] * DOCK.inset - ANCHOR.x) * s), y: Math.round(y - ANCHOR.y * s) });

/** The same place along its edge after the screens changed: before is the screen it was on. Null when that one is gone. */
function movedSpot(spot, { name, work: a }, screens) {
  const now = screens.find((q) => q.name === name);
  if (!now) return null;
  const b = now.work;
  return spotOn(spot.edge, b.x + ((spot.x - a.x) * b.w) / a.w, b.y + ((spot.y - a.y) * b.h) / a.h, now);
}

const newDock = () => ({
  on: false, spot: null, byHand: false,
  hold: 0, at: null,                // how far into the hold at an edge (0..1), and which edge
  pull: { x: 0, v: 0 }, side: { x: 0, v: 0 }, open: { x: 0, v: 0 }, // px out, px along, how open (0..1)
  isOpen: false, news: false, awake: false, press: null, // news: open by itself, small, for a new song; press: { kind: '' | 'pull' | 'slide' | 'done', out, along, pull, side, goal }
  peek: 0,                          // s left of looking out after a trip of its own
  wasDown: false, overFor: 0, awayFor: 0, loose: 0, gather: 0, glow: 0, // the button last frame, s on it, s off the open drawer, s far out; drawn: into a ball, lit (0..1)
});

/** Every frame of a drag: at is edgeAt's answer. Says 'dock' after the full hold, without waiting for the release. */
function holdStep(d, at, down, dt) {
  if (!down || !at || at.edge !== d.at) d.hold = 0;
  d.at = at && down ? at.edge : null;
  if (!d.at) return null;
  d.hold = Math.min(1, d.hold + dt / DOCK.hold);
  return d.hold >= 1 ? 'dock' : null;
}

/** Every frame on the edge. Input: out and along, the cursor from the spot; over, it is on the goo; pressed, the page saw
 *  a press start on the goo; down, the mouse button; far, px its drawer is deeper than at the top. Answers what the hand just did, and moves the goo after it. */
function dockStep(d, i, dt) {
  const D = DOCK;
  let said = null;
  if (!i.down) {
    if (d.press && !d.press.kind) said = 'poke';
    d.press = null;
  } else if (i.pressed && !d.press) {
    const pull = Math.max(0, d.pull.x);
    d.press = { kind: '', out: i.out, along: i.along, pull, side: d.side.x, goal: pull };
  }
  const P = d.press;
  if (P) said = pressStep(d, i, P) || said;
  d.loose = P && P.kind === 'pull' && i.out >= D.loose + i.far ? d.loose + dt : 0;
  if (d.loose >= D.off) { d.loose = 0; P.kind = 'done'; said = 'undock'; }
  d.awayFor = d.isOpen && !P && !i.over ? d.awayFor + dt : 0;
  const clicked = i.down && !d.wasDown && !d.news; // dragging off one of its buttons is no click elsewhere. A new song's swell stays: in an app you click all the time
  d.wasDown = i.down;
  if (d.isOpen && !P && !i.over && (clicked || d.awayFor >= D.away)) { d.isOpen = false; said = 'close'; } // a click elsewhere, or left alone
  d.overFor = i.over && (P || !i.down) ? d.overFor + dt : 0; // a button held down over it is dragging something else
  d.peek = Math.max(0, d.peek - dt);
  d.awake = !!P || d.overFor >= D.wake || d.peek > 0;
  dockMove(d, i, P, dt);
  return said;
}

/** A press under way: the first few px decide whether it pulls or slides. */
function pressStep(d, i, P) {
  const D = DOCK, out = i.out - P.out, side = i.along - P.along;
  if (!P.kind && Math.hypot(out, side) > D.click) P.kind = Math.abs(side) > Math.abs(out) ? 'slide' : 'pull';
  if (P.kind === 'slide') return 'slide';
  if (P.kind !== 'pull') return null;
  P.goal = clamp(d.isOpen ? i.out : P.pull + out, 0, D.stretch + Math.min(D.far, i.far)); // out of the open drawer it comes right under the cursor
  if (!d.isOpen && P.goal >= D.latch) { d.isOpen = true; P.out = i.out; return 'open'; } // pushing back counts from here
  if (d.isOpen && out <= -D.push) { d.isOpen = false; P.kind = 'done'; return 'close'; }
  return null;
}

/** The goo's own motion: it follows the hand like taffy, snaps back, swells out sleepily and drops open. */
function dockMove(d, i, P, dt) {
  const D = DOCK, held = P && P.kind !== 'done', pulled = held && P.kind === 'pull', drip = d.awake && !d.isOpen;
  if (drip && !held && d.pull.x < 1) { d.side.x = clamp(i.along, -D.side, D.side); d.side.v = 0; } // it swells out under the mouse
  const goal = held ? P.goal : drip ? D.drip : 0;
  const lean = pulled ? P.side + i.along - P.along : held ? P.side : drip ? clamp(i.along, -D.side, D.side) : d.side.x;
  if (i.reduced) { // no taffy: the drip and the drawer are simply there (goo.js fades them)
    d.pull.x = drip ? D.drip : 0; d.open.x = d.isOpen ? 1 : 0; d.side.x = d.pull.v = d.open.v = d.side.v = 0;
  } else {
    if (pulled) spring(d.pull, goal, 420, 30, dt);
    else if (drip) spring(d.pull, goal, 160, 14, dt);
    else spring(d.pull, goal, 420, 17, dt);
    const most = D.stretch + Math.min(D.far, i.far);
    if (d.pull.x > most) { d.pull.x = most; d.pull.v = Math.min(0, d.pull.v); }
    spring(d.side, clamp(lean, -D.latch, D.latch), pulled ? 300 : 60, pulled ? 24 : 12, dt);
    if (d.isOpen) spring(d.open, 1, 170, 15, dt); else spring(d.open, 0, 260, 26, dt);
  }
  const ease = (rate) => (i.reduced ? 1 : 1 - Math.exp(-dt * rate));
  d.gather += (clamp01(d.loose / D.off) - d.gather) * ease(14);
  const lit = d.awake || held || d.isOpen ? 1 : 0;
  d.glow += (lit - d.glow) * ease(lit ? 6 : 3);
}

// ---------- the live dock ----------

const GLIDE = 0.33;     // s the window takes to settle on its spot while the goo flattens
const FAR_GLIDE = 0.6;  // s when it was not dragged there
const REST = 0.5;       // s of nothing moving before it stops drawing
const STARE = 1;        // s it stares at you after a poke
const LOOSE_W = 0.27;   // the ball's weight at which it is as big as the drop that came loose (36 px)
const SLIP = 70;        // px the goo trails behind a slide at most
const PRESS_LAG = 60;   // ms: what main.rs says of the button can be older than what the page saw itself
const PEEP = 2.4;       // s it looks out there, once

const dock = Object.assign(newDock(), {
  screens: [], screen: null,             // the PC's screens, and the one it clings to
  win: { x: 0, y: 0 },                   // where the window is
  ours: 0,                               // ms: until then the window moves by our doing, not by a drag
  last: null, restore: false,            // the spot picked by hand last; it was there when Blackdrop closed
  shift: 0,                              // px the ball keeps from ANCHOR, on the sides
  home: null, drag: null,                // its place on the desktop; a drag of the ball under way: { home }
  sx: NaN, sy: NaN, down: false, downAt: 0, upAt: 0, pressed: false, // the mouse on the screen; a press the rules have not seen yet
  glide: null, slide: null,              // { x, y, to, k, time }; { at, was }: where along the edge the slide began, the mouse and the spot
  lift: false, leaving: false,           // off the edge but still held above the apps; soaking in to go home
  o: { x: 0, y: 0 },                     // the spot from ANCHOR, in px: 0, 0 once the window has settled
  len: { x: 0, v: 0 }, slip: { x: 0, v: 0 }, song: 0, wave: 0, // half the line's length; px it trails behind a slide; 0..1 wide enough for a song; 0..1 waves
  vis: 0, half: 0, depth: 0, small: 0,   // how much of the drawer there is, half its width, its depth, 0..1 as small as for a new song
  lids: 0.5, stare: 0, still: 0, mood: '', // how open its eyes are; s left to stare; s nothing moved; reduced motion's last look
  face: new Float32Array(5),             // show, x, y, radius, depth: where the eyes sit, for faceSpot()
  box: [0, 0, 0, 0],
});
const dockIn = { out: 0, along: 0, over: false, pressed: false, down: false, far: 0, reduced: false };

/** Not before the window's own place is known (placed, goo.js): from 0, 0 the floating ball would glide to the left side and stay. */
const readScreens = async () => { await placed; dock.screens = (await tauri.window.availableMonitors()).map(screenOf); };
const dpr = () => window.devicePixelRatio || 1;
const seconds = () => performance.now() / 1000; // wall time: st.t stands still in fullscreen and under reduced motion
/** Where the window goes for a spot, by the scale of the spot's own screen: the window takes it over on arrival. */
const windowFor = (spot) => windowAt(spot, (screenFor(spot) || dock.screens[0]).s);
/** The window whose ANCHOR is at a place on the screen. */
const windowRound = ({ x, y }) => ({ x: Math.round(x - ANCHOR.x * dpr()), y: Math.round(y - ANCHOR.y * dpr()) });
/** So many px out of the edge at a spot, on the screen. */
const edgePlace = ({ edge, x, y }, out) => ({ x: x + EDGES[edge][0] * out * dpr(), y: y + EDGES[edge][1] * out * dpr() });
/** The screen a home on the desktop is on, if it is still there. */
const homeScreen = (home) => dock.screens.find((q) => inRect(home.x + ANCHOR.x * q.s, home.y + ANCHOR.y * q.s, q));
const screenFor = ({ edge, x, y }) => dock.screens.find((q) => inRect(x + 2 * EDGES[edge][0], y + 2 * EDGES[edge][1], q));

let layered = Promise.resolve();
/** The commands that move the window between the apps and the desktop, or give it the keyboard, one after another: sent together,
 *  Windows now and then got the second one first, and the search lost the keyboard as it opened. */
function layer(cmd, args) {
  const done = layered.then(() => invoke(cmd, args));
  layered = done.catch(() => {}); // whoever asked hears of it
  return done;
}

function moveWindow({ x, y }) {
  if (x === Math.round(dock.win.x) && y === Math.round(dock.win.y)) return;
  dock.ours = performance.now() + 150;
  appWindow.setPosition(new tauri.window.PhysicalPosition(x, y)).catch(logError);
}

/** The window moved (goo.js). True when the dock moved it: then nobody is dragging it about. */
function dockMoved({ x, y }) {
  if (!dock.slide) { dock.win.x = x; dock.win.y = y; } // in a slide this comes a few frames late: the goo would jump back and forth
  return dock.on || performance.now() < dock.ours;
}

/** The mouse on the screen, from main.rs. */
function dockFeed(down, sx, sy) {
  dock.sx = sx; dock.sy = sy;
  if (performance.now() - (down ? dock.upAt : dock.downAt) > PRESS_LAG) dock.down = down;
}

/** The page saw the button come up. In a drag main.rs tells. */
function dockRelease() {
  if (dock.drag) return;
  dock.down = false; dock.upAt = performance.now();
}

/** The window follows the mouse (main.rs) until the button comes up, held at (x, y) in it. */
function carry(x, y) { invoke('carry', { x: x * dpr(), y: y * dpr() }).catch(logError); }

/** The ball starts being dragged: remember where it lives, in case this ends on an edge. */
function dockDrag() {
  if (Number.isNaN(dock.sx)) return; // no word from main.rs yet: no edge can catch it
  dock.drag = { home: { ...dock.win } };
  dock.down = true; dock.downAt = performance.now();
  readScreens().catch(logError);
}

/** The mouse by the page's own events: they come more often than main.rs tells. Not in a slide: the window moves under them. */
function dockPoint(e) {
  if (!dock.on || dock.slide) return;
  dock.sx = dock.win.x + e.clientX * dpr(); dock.sy = dock.win.y + e.clientY * dpr();
}

/** A press on the goo starts right where it lands, not where the mouse is by the next frame: fast pulls and taps count in full. */
function dockPress(e) {
  if (dock.leaving || !dock.on) return;
  dockPoint(e);
  dock.down = dock.pressed = true;
  dock.downAt = performance.now();
  edgeFrame(0, lessMotion(), dpr());
}

/** Clings to a spot on an edge; with none given, to the nearest place on that edge. */
async function dockTo(spot, byHand, edge = 'top') {
  const d = dock, s = dpr();
  if (d.on || pet.on || !gfx.gooD || ball.ev?.name === 'mimic') return;
  if (!spot || !d.screens.length) await readScreens(); // a drag has just read them
  if (!spot) { d.home = { ...d.win }; spot = nearHome(edge); }
  hush();
  go('dock');
  st.wobble = 0.25;
  d.len.v += 700; // the landing: it spreads before it draws in
  const to = windowFor(spot), far = Math.hypot(to.x - d.win.x, to.y - d.win.y) > 200 * s;
  d.glide = { x: d.win.x, y: d.win.y, to, k: 0, time: far ? FAR_GLIDE : GLIDE };
  cling(spot, byHand);
}

/** The place on an edge nearest to where the window is. */
function nearHome(edge) {
  const d = dock, s = dpr(), x = d.win.x + ANCHOR.x * s, y = d.win.y + ANCHOR.y * s;
  return spotOn(edge, x, y, d.screens.find((q) => inRect(x, y, q)) || d.screens[0]);
}

function cling(spot, byHand) {
  const d = dock;
  Object.assign(d, { on: true, spot, byHand, screen: screenFor(spot) || d.screens[0], hold: 0, at: null, press: null, pressed: false,
    isOpen: false, news: false, awake: false, overFor: 0, awayFor: 0, loose: 0, leaving: false, still: 0, peek: 0 });
  layer('dock_layer', { on: true, home: d.home }).catch(logError);
  if (!byHand) return;
  d.restore = false;
  saveSpot();
}

/** Remembers the spot picked by hand, and whether it is there to stay. */
function saveSpot() {
  const { edge, x, y } = dock.last = dock.spot;
  invoke('dock_spot', { spot: { edge, x: Math.round(x), y: Math.round(y) }, docked: dock.on && dock.byHand }).catch(logError);
}

/** Lets go of the edge: into the hand that pulled it off (its place on the screen), or with none, back home. */
function undock(hand) {
  const d = dock;
  if (!d.on) return;
  if (!hand) { d.leaving = true; d.isOpen = d.awake = false; d.press = null; d.peek = 0; return; }
  dropOff(hand);
  d.drag = { home: d.home };
  d.lift = true; // it stays above the apps until it is dropped
  carry(ANCHOR.x, ANCHOR.y);
}

/** The drop at the end of the pull comes off and is the ball's start: it springs from there to a place on the screen. */
function dropOff(at) {
  const d = dock, s = dpr(), to = windowRound(at), { edge } = d.spot;
  const x = (d.spot.x - to.x) / s - ANCHOR.x + edgeX(edge, d.pull.x, d.side.x), y = (d.spot.y - to.y) / s - ANCHOR.y + edgeY(edge, d.pull.x, d.side.x);
  d.open.x = d.vis; d.open.v = 0; // what was the drawer has run into the drop
  letGo(to, LOOSE_W);
  ballAt(x, y);
}

function ballAt(x, y) {
  Object.assign(st.head, { x, y, vx: 0, vy: 0 });
  Object.assign(st.body, { x, y, vx: 0, vy: 0 });
}

function letGo(to, weight) {
  const d = dock;
  d.shift = 0;
  Object.assign(d, { on: false, leaving: false, isOpen: false, news: false, awake: false, press: null, slide: null, glide: null, loose: 0 });
  go('ball');
  st.w[0] = Math.max(st.w[0], weight);
  st.wobble = 0.4;
  moveWindow(to);
  d.win.x = to.x; d.win.y = to.y;
  if (d.byHand) saveSpot();
}

// ---------- its chores ----------

/** Every 2 s from dock.rs while it is not hidden: the screens may have changed, and after a start it goes back to its edge.
 *  Not in a frame: a page behind another window may not be drawing. */
async function dockTick() {
  const d = dock;
  if (habits.island) d.restore = false; // it goes there by itself (island.js)
  if (!gfx.gooD || d.leaving || d.glide || d.press || d.drag || pet.on || pet.lift) return;
  await readScreens();
  if (d.on) {
    const spot = movedSpot(d.spot, d.screen, d.screens);
    if (!spot) { undock(null); return; }
    d.spot = spot; d.screen = screenFor(spot) || d.screen;
    moveWindow(windowFor(spot)); // stays put unless the screen changed
  }
  if (!d.restore || st.mode !== 'ball' || st.pointer || d.lift || st.busy) return;
  d.restore = false;
  if (!screenFor(d.last)) return;
  d.home = { ...d.win };
  dockTo(d.last, true).catch(logError);
}

/** With nobody to see it go (island.js): it is simply there, and looks out of the edge. */
function comeOut(spot) {
  const d = dock, to = windowFor(spot);
  go('dock');
  st.w.fill(0); st.w[5] = 1;
  d.len.x = d.len.v = d.pull.x = d.pull.v = d.open.x = d.side.x = 0;
  d.glide = null;
  moveWindow(to);
  Object.assign(d.win, to);
  cling(spot, false);
  d.peek = PEEP;
}

/** Last time it was on an edge by hand: it goes back there. */
function dockSaved(saved) {
  if (!saved) return;
  dock.last = { edge: saved.edge, x: saved.x, y: saved.y };
  dock.restore = saved.docked;
}

/** The tray's "Move back to the corner" while it is on an edge, or on its way there or back (island.js). */
function dockCorner([x, y]) {
  if (dock.on || island.away) dock.home = { x, y };
  undock(null);
}

/** Fullscreen: main.rs hides it, and the drawer is shut when it is back. */
function dockBusy() { Object.assign(dock, { isOpen: false, news: false, press: null, peek: 0 }); dock.open.x = dock.open.v = dock.pull.x = dock.pull.v = 0; }

// ---------- its frames ----------

/** Whether the mouse is on the goo: only the thin line while it rests, more once it is awake. */
function dockOver() {
  const d = dock, { out, along } = dockIn, side = Math.abs(along);
  const lift = d.spot.edge === 'bottom' ? 6 : 0; // the mouse does not stop at the taskbar as it does at the screen's edges
  if (!(out >= -1)) return false; // also when no mouse was seen yet
  if (d.isOpen && side < d.half + 12 && out < d.depth + 14) return true;
  if (!d.awake && !d.isOpen) return side <= DOCK.strip + 5 && out <= 8 + lift;
  return (side <= DOCK.strip + 10 && out <= 14 + lift) || Math.hypot(along - d.side.x, out - d.pull.x) < 30;
}

/** Whether the window keeps the mouse (goo.js): resting, clicks pass through to the app under it. Also through a new song's swell, until the mouse has rested on it. */
const dockCatches = () => !!dock.press || dock.pressed || ((dock.awake || (dock.isOpen && !dock.news)) && dockOver());

/** Whether goo.js draws with the edge's own copy of the shader. That one knows the ball and the line and nothing else: other forms wait until this is over. */
const dockDrawn = () => !!gfx.gooD && (st.w[5] > 0.01 || dock.hold > 0 || dock.len.x > 0.5);

/** One frame of all of it, from step(). */
function dockFrame(dt, reduced) {
  const d = dock, s = dpr();
  if (d.drag) dragFrame(dt);
  if (d.lift && !d.down) { // after dragFrame: going straight back on keeps it above
    d.lift = false;
    if (!islandCalls()) layer('dock_layer', { on: false }).catch(logError); // else it jumps back up from there
  }
  if (d.on && !d.leaving) edgeFrame(dt, reduced, s);
  else looseFrame(dt, reduced);
  // Its blobs draw in while it reaches for the edge or turns into something else: their shadows would stay behind without them.
  ball.tuck = Math.max(ball.tuck, smooth01(Math.max(d.hold, 1 - st.w[0]) * 1.5));
  if (!d.spot) return;
  d.o.x = (d.spot.x - d.win.x) / s - ANCHOR.x;
  d.o.y = (d.spot.y - d.win.y) / s - ANCHOR.y;
  drawerFrame(dt, reduced);
  dockFace(dt, reduced);
  if (reduced) fadeIn();
}

/** The ball is being dragged: held at an edge it reaches for it, and after a second it clings, in the hand or not. */
function dragFrame(dt) {
  const d = dock, at = gfx.gooD && ball.ev?.name !== 'mimic' ? edgeAt(d.sx, d.sy, d.screens) : null;
  if (at) { d.screen = at.screen; d.spot = spotOn(at.edge, d.sx, d.sy, at.screen); }
  const said = holdStep(d, at, d.down, dt);
  if (d.down && said !== 'dock') return;
  const { home } = d.drag;
  d.drag = null;
  if (said !== 'dock') return;
  d.home = home;
  d.lift = false; // it goes straight back on: it stays above the apps
  dockTo(d.spot, true).catch(logError);
}

/** On the edge: the rules, and what follows from them. */
function edgeFrame(dt, reduced, s) {
  const d = dock, i = dockIn, { edge, x, y } = d.spot;
  if (d.glide) glideFrame(reduced ? 1 : dt);
  i.out = outOf(edge, d.sx - x, d.sy - y) / s; i.along = alongOf(edge, d.sx - x, d.sy - y) / s;
  i.far = EDGES[edge][0] ? Math.max(0, d.depth - DOCK.song[1]) : 0;
  i.over = dockOver();
  i.down = d.down; i.pressed = d.pressed; i.reduced = reduced;
  d.pressed = false;
  const said = dockStep(d, d.peek > 0 && !i.over ? { ...i, along: 0 } : i, dt); // looking out, it does so of its middle, not toward the mouse
  if (said === 'poke' && habits.island && (d.news || !d.isOpen)) { islandOut(); return; }
  if (d.news && d.press?.kind === 'pull' && i.out > d.press.out + DOCK.click) d.news = false; // pulled on, it is the whole drawer
  if (said === 'poke') { d.stare = STARE; st.wobble = 0.35; if (d.isOpen) d.open.v -= 1.6; else d.pull.v -= 260; }
  if (said === 'open' || said === 'close') st.wobble = 0.35;
  if (said === 'slide' && !habits.locked) slideFrame(s);
  else if (d.slide && !d.press) { d.slide = null; saveSpot(); }
  spring(d.len, DOCK.strip, 110, 13, dt);
  spring(d.slip, 0, 70, 11, dt);
  if (reduced) { d.len.x = DOCK.strip; d.len.v = d.slip.x = 0; }
  if (said === 'undock' && !habits.locked) { undock({ x: d.sx, y: d.sy }); return; }
  updateClickThrough(ANCHOR.x + st.mouse.x, ANCHOR.y + st.mouse.y); // it can wake or close under a still mouse
}

function glideFrame(dt) {
  const g = dock.glide;
  g.k = Math.min(1, g.k + dt / g.time);
  const e = smooth01(g.k), shift = -EDGES[dock.spot.edge][0] * DOCK.inset * e;
  st.head.x += shift - dock.shift; st.body.x += shift - dock.shift; // on the sides the window goes past the spot: the ball stays with that
  dock.shift = shift;
  moveWindow({ x: Math.round(g.x + (g.to.x - g.x) * e), y: Math.round(g.y + (g.to.y - g.y) * e) });
  if (g.k >= 1) dock.glide = null;
}

function slideFrame(s) {
  const d = dock;
  d.glide = null;
  const { edge } = d.spot, was = alongOf(edge, d.spot.x, d.spot.y);
  if (!d.slide) d.slide = { at: was + d.press.along * s, was }; // from where the press landed
  const to = d.slide.was + alongOf(edge, d.sx, d.sy) - d.slide.at;
  d.spot = EDGES[edge][0] ? spotOn(edge, d.spot.x, to, d.screen) : spotOn(edge, to, d.spot.y, d.screen);
  const moved = (alongOf(edge, d.spot.x, d.spot.y) - was) / s; // the goo stays behind and springs after it
  d.slip.x = clamp(d.slip.x - moved, -SLIP, SLIP);
  d.side.x = clamp(d.side.x - moved, -DOCK.side, DOCK.side);
  const at = windowAt(d.spot, s);
  moveWindow(at);
  Object.assign(d.win, at);
}

/** Off the edge: reaching for it while held there, else the goo that is left soaks in. */
function looseFrame(dt, reduced) {
  const d = dock, c = ballCenter(), D = DOCK;
  let pull = 0, len = d.pull.x > 12 ? D.strip : 0;
  if (d.hold > 0) {
    const k = smooth01(d.hold * 1.4), { edge } = d.spot;
    pull = Math.max(0, outOf(edge, c.x - d.o.x, c.y - d.o.y)) * k;
    d.side.x = clamp(alongOf(edge, c.x - d.o.x, c.y - d.o.y), -D.latch, D.latch) * k; d.side.v = 0;
    len = D.strip * (0.6 + 1.4 * d.hold);
  }
  if (reduced) { d.pull.x = d.open.x = d.gather = 0; d.len.x = d.hold > 0 ? D.strip : 0; } // st.t stands still, dt does not
  else {
    spring(d.pull, pull, d.hold > 0 ? 160 : 420, d.hold > 0 ? 20 : 26, dt);
    spring(d.open, 0, 260, 26, dt);
    spring(d.len, len, 130, 18, dt);
    d.gather *= Math.exp(-dt * 9);
  }
  d.glow *= Math.exp(-dt * 3);
  if (!d.leaving || d.len.x > 2 || d.pull.x > 2 || d.open.x > 0.02) return;
  if (!homeScreen(d.home)) d.home = corner(); // it is gone
  ballAt(0, 0);
  letGo(d.home, 0);
  layer('dock_layer', { on: false }).catch(logError);
}

/** The bottom-right corner, as main.rs places it the first time. */
const corner = () => { const { work: k, s } = dock.screens[0]; return { x: Math.round(k.x + k.w - 624 * s), y: Math.round(k.y + k.h - 556 * s) }; };

/** The drawer's size and waves. Pulled far past it, its goo runs down into the drop, and it is taffy again. */
function drawerFrame(dt, reduced) {
  const d = dock, k = (rate) => (reduced ? 1 : 1 - Math.exp(-dt * rate));
  if (!d.isOpen && d.open.x < 0.02) d.news = false;
  const from = (rate) => (d.open.x < 0.01 ? 1 : k(rate)); // shut, there is nothing to see change
  d.song += ((media.track ? 1 : 0) - d.song) * from(7);
  d.small += ((d.news ? 1 : 0) - d.small) * from(9);
  d.wave += ((media.playing ? 1 : 0) - d.wave) * k(4);
  const [w, h] = [0, 1].map((n) => { const full = DOCK.plain[n] + (DOCK.song[n] - DOCK.plain[n]) * d.song; return full + (DOCK.news[n] - full) * d.small; });
  const side = EDGES[d.spot.edge][0]; // there it comes out long way first
  d.half = (side ? h : w) / 2; d.depth = side ? w : h;
  d.vis = Math.max(0, d.open.x) * (1 - smooth01((d.pull.x - d.depth) / 42));
}

/** Its eyes: on the drip and the drop, in the open drawer up in its right corner. Sleepy until you pull. */
function dockFace(dt, reduced) {
  const d = dock, f = d.face, { edge } = d.spot, side = EDGES[edge][0], k = smooth01(d.vis * 1.3 - 0.2), pull = Math.max(0, d.pull.x);
  d.stare = Math.max(0, d.stare - dt);
  const pulled = d.press && d.press.kind === 'pull';
  const lids = d.stare > 0 ? 1.2 : d.isOpen ? 0.85 : pulled ? 0.62 + 0.38 * smooth01(pull / 70) : d.awake || !d.on ? 0.62 : 0.05;
  d.lids += (lids - d.lids) * (reduced ? 1 : 1 - Math.exp(-dt * (d.stare > 0 ? 18 : 6)));
  const r = Math.min(36, 24 + pull * 0.13);
  const x = edgeX(edge, d.depth / 2, 0) + (side ? d.depth / 2 : d.half) - 29 - 2 * d.song; // the drawer's corner
  const y = edgeY(edge, d.depth / 2, 0) - (side ? d.half : d.depth / 2) + 19 + 10 * d.song;
  const px = edgeX(edge, pull, d.side.x), py = edgeY(edge, pull, d.side.x);              // the drop
  f[0] = k < 0.5 ? smooth01((pull - 9) / 9) * (1 - 2 * k) : 2 * k - 1; // they sink in on the drop and come up in the drawer
  f[1] = d.o.x + px + (x - px) * k;
  f[2] = d.o.y + py + (y - py) * k;
  f[3] = r + (30 - r) * k;
  f[4] = -8 - 6 * k;
}

/** Reduced motion: whatever changed is simply there, faded in. */
function fadeIn() {
  const mood = dock.on + '' + dock.awake + dock.isOpen;
  if (mood === dock.mood) return;
  if (dock.mood) canvas.animate([{ opacity: 0 }, { opacity: 1 }], 200);
  dock.mood = mood;
}

/** Whether this frame would look like the last one (goo.js then skips drawing: the canvas keeps its picture). */
function dockResting(dt) {
  const d = dock;
  const still = d.on && !d.glide && !d.press && !d.awake && !d.isOpen && !d.leaving && st.w[5] > 0.999 && d.glow < 0.01
    && Math.abs(d.pull.x) < 0.2 && d.open.x < 0.002 && Math.abs(d.len.x - DOCK.strip) < 0.2 && Math.abs(d.slip.x) < 0.2 && st.wobble < 0.02 && st.bass < 0.02;
  d.still = still ? d.still + dt : 0;
  return d.still > REST;
}

/** What it covers, padded for its glow and shadow, as clockBounds(): nothing is drawn beyond the edge, so the taskbar
 *  stays clear also while the ball sinks in. Null while the ball is off the edge. */
function dockBounds() {
  const d = dock, b = d.box, pull = Math.max(0, d.pull.x), open = d.vis > 0.004, n = EDGES[d.spot.edge];
  if (st.w[0] > 0.001 && !d.on) return null;
  let half = 600, out = 600;
  if (st.w[0] <= 0.001) {
    half = Math.max(d.len.x + Math.abs(d.slip.x) + 50, open ? d.half + 104 : 0, pull > 0.5 ? Math.abs(d.side.x) + 90 : 0);
    out = Math.max(56, open ? d.depth + 70 : 0, pull > 0.5 ? pull + 90 : 0);
  }
  b[0] = d.o.x - (n[0] ? (n[0] < 0 ? out : 0) : half); b[2] = d.o.x + (n[0] ? (n[0] > 0 ? out : 0) : half);
  b[1] = d.o.y - (n[1] ? (n[1] < 0 ? out : 0) : half); b[3] = d.o.y + (n[1] ? (n[1] > 0 ? out : 0) : half);
  return b;
}

function dockUniforms(gl, u) {
  const d = dock;
  gl.uniform1f(u.uWDock, st.w[5]);
  gl.uniform2f(u.uDockO, d.o.x, d.o.y);
  gl.uniform2f(u.uDockN, EDGES[d.spot.edge][0], EDGES[d.spot.edge][1]);
  gl.uniform4f(u.uDockA, d.pull.x, d.side.x, d.vis, d.len.x);
  gl.uniform4f(u.uDockB, d.half, d.depth, d.glow, d.gather);
  gl.uniform4f(u.uDockC, smooth01((d.vis - 0.6) / 0.35) * d.song * d.wave * (1 - d.small), st.bass * 2, d.slip.x, 0);
  gl.uniform3fv(u.uPal, music.uPal);
  gl.uniform1fv(u.uWavePh, music.uWavePh);
  gl.uniform4fv(u.uWaveM, music.uWaveM);
}

// ---------- what is in the drawer ----------

/** Drops the time and the song in with the drawer, and slides the time to the middle when there is no song. */
function dockPlace() {
  const d = dock, el = $('drawer'), o = clamp01((d.vis - 0.72) / 0.26);
  const shown = o > 0.01;
  if (shown || el.style.visibility !== 'hidden') el.style.visibility = shown ? 'visible' : 'hidden';
  if (!shown) return;
  el.style.opacity = o;
  el.style.pointerEvents = o > 0.5 ? 'auto' : 'none';
  el.classList.toggle('news', d.news);
  // The song hangs a little lower on the way than the time, so they land one after the other.
  const { edge } = d.spot, late = d.depth / 2 - 40 * (1 - d.vis), none = 1 - d.song, tall = EDGES[edge][0] ? d.half : d.depth / 2;
  el.style.transform = 'translate(' + (ANCHOR.x + d.o.x + edgeX(edge, late, 0) - (DOCK.song[0] + (DOCK.news[0] - DOCK.song[0]) * d.small) / 2) + 'px,' + (ANCHOR.y + d.o.y + edgeY(edge, late, 0) - tall) + 'px)';
  $('d-clock').style.transform = 'translate(' + 104 * none + 'px,' + 4 * none + 'px)';
  $('d-song').style.transform = 'translate(' + edgeX(edge, -28 * (1 - d.vis), 0) + 'px,' + edgeY(edge, -28 * (1 - d.vis), 0) + 'px)';
  $('d-song').style.opacity = d.song;
  $('d-song').style.visibility = d.song > 0.01 ? '' : 'hidden'; // never 'visible': that would show it in a hidden drawer
}

/** The song beside the music card's own (goo.js); it stays readable while the drawer shrinks after the last one. */
function dockTrack(t) {
  if (!t) return;
  $('d-title').textContent = t.title || 'Unknown track';
  $('d-artist').textContent = t.artist || '';
  const d = dock;
  if (habits.island && t.playing && d.on && !d.isOpen && !d.press && !d.leaving && !st.busy) Object.assign(d, { isOpen: true, news: true, small: d.open.x < 0.02 ? 1 : d.small, awayFor: DOCK.away - DOCK.newsFor });
}
