// The desktop pet: now and then the ball leaps onto the side of an open window, climbs it and sits on its top edge.
// First the rules, plain functions that preview/pet.test.js checks; then the live pet, run from goo.js's step().
// Loaded before goo.js, after dock.js: up there it uses the edge dock's layer above the apps (dock_layer).
// Places on the screen are physical px. On a window they are CSS px from its top left corner to the ball's middle.
'use strict';

const PET = {
  sit: 74,        // px from its middle to what it sits on: a little less than BALL_R, so it lies flat there
  head: 96,       // px from its middle that have to stay on the screen
  side: 90,       // px of edge it needs on both sides of its middle
  buttons: 150,   // px at the right end it does not sit on: minimize, maximize and close
  wide: 320, tall: 160, // px: the smallest window it climbs
  climb: 260,     // px up the side at most, and as far along the top at first
  heave: 62,      // px it gets on with every heave
  beat: 0.52,     // s a heave takes
  crouch: 0.32,   // s it gathers before a leap
  catch: 60,      // px from its seat: let go this close, it sits down
  trail: 0.6,     // share of every move its body stays behind
};
const STAY = [60, 240];    // s it stays up
const STROLL = [14, 35];   // s between a few steps along the edge
const PET_RETRY = 60;      // s until it looks again when there was no window for it
const PET_LOOK = 0.3;      // s between two looks at the windows while it is up
const PET_PATIENCE = 4;    // looks in a row its place has to be covered: a window or a tip that only passes does not chase it away
const CLAWS = [20, 36, 13]; // px: how far its three fingers hang over the edge

// ---------- the rules ----------

/** Where it can be on one window of the list (front to back), or null: seat is the stretch of the top edge its middle
 *  can be on, edge the same with the part by the window's buttons, walls the sides it can climb. */
function perchOn(list, i, screens) {
  const r = list[i], o = r.perch && screens.find((q) => inRect(r.x + r.w / 2, r.y + r.h / 2, q));
  if (!o) return null;
  const s = o.s, w = r.w / s, h = r.h / s, P = PET;
  if (w < P.wide || h < P.tall) return null;
  const rel = (q) => ({ x0: (q.x - r.x) / s, y0: (q.y - r.y) / s, x1: (q.x + q.w - r.x) / s, y1: (q.y + q.h - r.y) / s });
  const k = rel(o.work), over = list.slice(0, i).map(rel);
  const edge = -P.sit - P.head < k.y0 ? null : freeEdge([Math.max(P.side, k.x0 + P.head), Math.min(w - P.side, k.x1 - P.head)], over);
  const hi = edge && Math.min(edge[1], w - P.buttons), seat = edge && hi >= edge[0] ? [edge[0], hi] : null;
  const top = seat ? 0 : Math.max(P.side / 2, k.y0 + P.head), from = Math.min(top + P.climb, Math.min(h, k.y1) - P.side);
  const walls = [-1, 1].map((side) => ({ side, x: side < 0 ? -P.sit : w + P.sit, top, from })).filter(({ side, x }) => from > top + P.heave / 2
    && x + side * P.head >= k.x0 && x + side * P.head <= k.x1
    && !over.some((q) => q.x0 < x + P.side && q.x1 > x - P.side && q.y0 < from + P.side && q.y1 > top - P.side));
  return seat || walls.length ? { id: r.id, rect: r, s, w, h, seat, edge, walls } : null;
}

/** The longest stretch of the top edge no window in front covers, or null. */
function freeEdge([from, to], over) {
  const spans = over.filter((q) => q.y0 < 20 && q.y1 > -PET.sit - PET.head).reduce((list, q) => list.flatMap(([a, b]) => {
    const lo = q.x0 - PET.side, hi = q.x1 + PET.side;
    return hi < a || lo > b ? [[a, b]] : [[a, lo], [hi, b]].filter(([c, d]) => d >= c);
  }), to >= from ? [[from, to]] : []);
  return spans.length ? spans.reduce((best, x) => (x[1] - x[0] > best[1] - best[0] ? x : best)) : null;
}

/** One of the windows it can sit on; with none, one it can hang on. */
function pickPerch(list, screens, rnd = Math.random) {
  const all = list.map((_, i) => perchOn(list, i, screens)).filter(Boolean), tops = all.filter((p) => p.seat);
  const pool = tops.length ? tops : all;
  return pool[Math.floor(rnd() * pool.length)];
}

/** The way up from a place on the screen, leg by leg: onto the nearer side and up it, round the corner and along the
 *  top. With no side free it leaps straight onto the top. side is the wall it ends up hanging on, or 0. */
function wayUp(p, { x }, rnd = Math.random) {
  const here = (x - p.rect.x) / p.s, near = (a, b) => Math.abs(a.x - here) - Math.abs(b.x - here);
  const reached = ({ side }) => !p.seat || (side < 0 ? p.edge[0] <= PET.side + 1 : p.edge[1] >= p.w - PET.side - 1);
  const wall = [...p.walls].sort(near).find(reached);
  if (!wall) return { side: 0, legs: [{ kind: 'leap', to: { x: clamp(here, ...p.seat), y: -PET.sit } }] };
  const foot = { x: wall.x, y: wall.from }, top = { x: wall.x, y: wall.top };
  const up = [{ kind: 'leap', to: foot }, crawl('climb', foot, top)];
  if (!p.seat) return { side: wall.side, legs: up };
  const corner = { x: wall.side < 0 ? 0 : p.w, y: -PET.sit }, far = rnd() * Math.min(p.seat[1] - p.seat[0], PET.climb);
  const end = { x: wall.side < 0 ? p.seat[0] + far : p.seat[1] - far, y: -PET.sit };
  return { side: wall.side, legs: [...up, { kind: 'corner', from: top, to: corner, beats: 1, time: 0.8 }, crawl('stroll', corner, end)] };
}

/** A leg on the window, as many heaves as it is long. */
function crawl(kind, from, to) {
  const beats = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y) / PET.heave));
  return { kind, from, to, beats, time: beats * PET.beat };
}

/** How far it is after a share k of the time: it reaches, pulls itself up and rests, once a beat. */
function heave(k, beats) {
  const u = k * beats, i = Math.min(beats - 1, Math.floor(u));
  return (i + smooth01((u - i) / 0.7)) / beats;
}

/** Where a leg has it after a share k of its time. */
function legAt({ kind, from, to, beats }, k) {
  const mix = (a, b, e) => a + (b - a) * e;
  if (kind === 'leap') { // thrown: up past the higher end, down onto the other
    const high = 50 + Math.max(0.45 * (from.y - to.y), 0.25 * (to.y - from.y));
    return { x: mix(from.x, to.x, k), y: mix(from.y, to.y, k) - 4 * high * k * (1 - k) };
  }
  const e = heave(k, beats), a = (e * Math.PI) / 2;
  if (kind === 'corner') return { x: mix(to.x, from.x, Math.cos(a)), y: mix(from.y, to.y, Math.sin(a)) };
  return { x: mix(from.x, to.x, e), y: mix(from.y, to.y, e) };
}

// ---------- the live pet ----------

const pet = {
  on: false, going: false, asking: false, lift: false, // off its home; on its way back; waiting for the list; in the hand, or just let go
  id: 0, rect: null, s: 1, side: 0, seat: null,        // the window it is on, and where on it
  at: { x: 0, y: 0 }, held: '', home: null, until: 0,  // its middle on the window, what the app was told last, home, until when it stays
  legs: [], leg: null, k: 0, crouch: 0, look: 0, lost: 0, stroll: 0, keys: false,
  next: anyIn(habits.climbs) / 2,                      // s: the first time comes sooner
  wet: 0, claw: [0, 0, 0],                             // how far it has settled against the window, and its fingers
  uPerch: new Float32Array(4), uGrip: new Float32Array(4), uClaw: new Float32Array(4),
};

/** Every 2 s (main.rs), also while its page draws nothing: time to climb something? */
function petTick() {
  if (pet.on || habits.floats) readScreens().catch(logError); // one may have been unplugged, with its home on it
  if (seconds() < pet.next || !habits.climb || habits.floats || habits.locked || lessMotion() || !ball.calm) return;
  petGo().catch(logError);
}

/** Right-click: up onto a window, or down again. */
function petCall() {
  if (pet.on) petHome();
  else petGo().then((went) => { if (!went) { jolt(0, 0.9); st.wobble = Math.max(st.wobble, 0.6); } }).catch(logError); // nothing here to climb
}

/** Leaves for a window. Answers whether there was one. */
async function petGo() {
  const p = pet, may = () => !p.on && !p.lift && !dock.on && !dock.drag && !island.away && !island.leap && st.mode === 'ball' && !st.pointer && !st.busy && !!gfx.gl && !lessMotion();
  if (p.asking || !may()) return false;
  p.asking = true;
  try {
    await readScreens();
    const perch = pickPerch(await invoke('windows'), dock.screens);
    p.next = seconds() + PET_RETRY;
    if (!perch || !may()) return false;
    p.home = { ...dock.win };
    petOnto(perch, wayUp(perch, petPlace()));
    return true;
  } finally { p.asking = false; }
}

/** The ball's middle on the screen. */
const petPlace = () => ({ x: dock.win.x + ANCHOR.x * dpr(), y: dock.win.y + ANCHOR.y * dpr() });

function petOnto(perch, { legs, side }) {
  ball.ev = null; // whatever it was up to, it drops
  if (ball.eat.on) gobbleStop();
  Object.assign(pet, { on: true, going: false, lift: false, id: perch.id, rect: perch.rect, s: perch.s, side, seat: perch.seat, legs, leg: null, look: PET_LOOK, lost: 0, held: '',
    until: seconds() + anyIn(STAY) });
  const { x, y } = petPlace();
  pet.at = { x: (x - perch.rect.x) / perch.s, y: (y - perch.rect.y) / perch.s };
  petNext();
  petLayer(false);
}

/** Above the apps. It may take the keyboard only for the search: as a ball, the next app that closes would hand it over,
 *  and what you type would go nowhere. */
function petLayer(focus) {
  pet.keys = focus;
  layer('dock_layer', { on: true, home: pet.home, focus }).catch(logError);
}

/** The next leg of its way, from where it is. */
function petNext() {
  const p = pet;
  p.leg = p.legs.shift() || null;
  p.k = p.crouch = 0;
  p.stroll = st.t + anyIn(STROLL);
  if (p.leg?.kind !== 'leap') return;
  const from = { ...p.at }, { to } = p.leg;
  p.leg = { kind: 'leap', from, to, time: leapTime(Math.hypot(to.x - from.x, to.y - from.y)) };
}

const leapTime = (far) => clamp(0.35 + far / 1900, 0.45, 1.1); // s

/** Leaps home. Startled when its window is suddenly gone. */
function petHome(startled) {
  const p = pet;
  if (!p.on || p.going) return;
  if (st.mode !== 'ball') { p.until = 0; return; } // a form stays where it is: home once it is a ball again
  const flying = p.leg?.kind === 'leap', { x, y } = petPlace();
  if (!flying) p.rect = { ...p.rect, x: x - p.at.x * p.s, y: y - p.at.y * p.s }; // where the window was when it let go
  invoke('perch_hold', { hold: null }).catch(logError);
  p.going = true;
  if (dock.screens.length && !homeScreen(p.home)) p.home = corner(); // the screen it lived on is gone
  p.legs = [{ kind: 'leap', to: petOn(p.home) }];
  petNext();
  if (flying) p.crouch = 1; // turned round in the air
  if (startled) { st.face.surprise = 1; jolt(-Math.PI / 2, 0.8); }
}

/** Its home, as a place on the window it climbs. By the scale of home's own screen: its window takes that over on arrival. */
function petOn({ x, y }) {
  const s = homeScreen(pet.home)?.s || dpr();
  return { x: (x + ANCHOR.x * s - pet.rect.x) / pet.s, y: (y + ANCHOR.y * s - pet.rect.y) / pet.s };
}

/** Home again: behind the apps. */
function petLand() {
  moveWindow(pet.home); // to the pixel, also when the scale has just changed
  Object.assign(pet, { on: false, going: false, leg: null, legs: [], next: seconds() + anyIn(habits.climbs) });
  layer('dock_layer', { on: false, home: pet.home }).catch(logError);
}

/** Taken into the hand (goo.js), as a ball or as a form. It stays above the apps until it is let go as a ball. */
function petGrab() {
  if (!pet.on) return;
  Object.assign(pet, { on: false, going: false, lift: true, leg: null, legs: [] });
  invoke('perch_hold', { hold: null }).catch(logError);
  if (dock.drag) dock.drag.home = pet.home; // an edge that catches it sends it home, not up here
}

/** Let go: near the top edge of a window it sits down there, anywhere else is its new home. */
async function petDrop() {
  const p = pet;
  p.lift = false;
  p.asking = true;
  try {
    const list = habits.climb ? await invoke('windows') : [], { x, y } = petPlace();
    if (dock.on) return; // caught by an edge
    if (dock.drag) { p.lift = true; return; } // in the hand again: once more when it is let go
    const near = ({ rect, s, seat }) => seat && Math.abs((y - rect.y) / s + PET.sit) < PET.catch && (x - rect.x) / s > seat[0] - PET.catch && (x - rect.x) / s < seat[1] + PET.catch;
    const perch = list.map((_, i) => perchOn(list, i, dock.screens)).find((q) => q && near(q));
    if (perch) petOnto(perch, { side: 0, legs: [{ kind: 'leap', to: { x: clamp((x - perch.rect.x) / perch.s, ...perch.seat), y: -PET.sit } }] });
    else layer('dock_layer', { on: false }).catch(logError);
    p.next = seconds() + anyIn(habits.climbs);
  } finally { p.asking = false; }
}

/** The tray's "Move back to the corner" while it is up. */
function petCorner([x, y]) {
  if (pet.lift) { // a form it opened up there and that was dragged off: still above the apps
    pet.lift = false;
    moveWindow({ x, y });
    layer('dock_layer', { on: false, home: { x, y } }).catch(logError);
  }
  if (!pet.on) return;
  Object.assign(pet, { home: { x, y }, going: false });
  petHome();
}

/** Its window is still there, and it can still be where it is? If not, it walks back in or goes home. */
async function petLook() {
  const p = pet, list = await invoke('windows');
  if (!p.on || p.going) return;
  const i = list.findIndex((w) => w.id === p.id), perch = i < 0 ? null : perchOn(list, i, dock.screens);
  if (!perch) { if (!list[i]?.perch || ++p.lost >= PET_PATIENCE) petHome(true); return; }
  Object.assign(p, { rect: perch.rect, s: perch.s }); // on another screen the scale may be another
  if (!p.leg) petHold();
  if (p.leg || st.mode !== 'ball') return; // on its way, or in use: only a window that is gone ends that
  if (p.at.y > -PET.sit) { // it hangs on a side
    const wall = !perch.seat && perch.walls.find(({ side }) => side === p.side);
    if (!wall) { if (perch.seat || ++p.lost >= PET_PATIENCE) petHome(true); return; }
    Object.assign(p, { lost: 0, at: { x: wall.x, y: clamp(p.at.y, wall.top, wall.from) } }); // the window may have become narrower
    petHold();
    return;
  }
  p.seat = perch.seat;
  const to = perch.seat ? clamp(p.at.x, ...perch.seat) : NaN, off = Math.abs(to - p.at.x);
  if (off < 2) { p.lost = 0; return; }
  if (p.at.x <= perch.w - PET.side && ++p.lost < PET_PATIENCE) return; // only covered
  p.lost = 0;
  if (off < PET.climb) petWalk(to); else petHome(true);
}

function petWalk(x) { pet.legs = [crawl('stroll', { ...pet.at }, { x, y: -PET.sit })]; petNext(); }

/** One frame of it, from step(), after ballFrame. */
function petFrame(dt, reduced) {
  const p = pet;
  if (p.lift && dock.on) p.lift = false; // an edge has it now
  if (p.lift && !dock.down && !dock.drag && !p.asking) {
    if (st.mode === 'ball') petDrop().catch(logError);
    else if (p.home.x !== dock.win.x || p.home.y !== dock.win.y) { // a form stays above the apps, and lives where it was put
      p.home = { ...dock.win };
      petLayer(st.mode === 'search');
    }
  }
  if (p.on && reduced) { // no leaps: it is simply home
    invoke('perch_hold', { hold: null }).catch(logError);
    moveWindow(p.home);
    petLand();
  }
  if (p.on) {
    if (p.keys !== (st.mode === 'search')) petLayer(!p.keys);
    p.look -= dt;
    if (p.look < 0) { p.look = PET_LOOK; petLook().catch(logError); }
    if (p.leg && (p.leg.kind === 'leap' || (st.mode === 'ball' && !st.pointer))) petStep(dt); // pressed or a form, it stays where it is
    else if (!p.leg && p.going) { if (st.mode === 'ball') petLand(); } // a form stays in front of the apps until it is closed
    else if (!p.leg && ball.calm) petRest();
  }
  petGoo(dt);
}

/** Up there with nothing going on: a few steps now and then, and at last home. */
function petRest() {
  if (seconds() > pet.until) { petHome(); return; }
  if (st.t < pet.stroll || !pet.seat || pet.at.y > -PET.sit) return;
  petWalk(clamp(pet.at.x + (Math.random() < 0.5 ? -1 : 1) * anyIn([50, 150]), ...pet.seat));
}

/** One frame of a leg. */
function petStep(dt) {
  const p = pet, L = p.leg, leap = L.kind === 'leap';
  const dx = L.to.x - p.at.x, dy = L.to.y - p.at.y, far = Math.hypot(dx, dy) || 1;
  Object.assign(ball.gaze, { x: (dx / far) * 220, y: (dy / far) * 160, next: st.t + 0.4 }); // it looks where it goes
  if (leap && p.crouch < 1) {
    p.crouch = Math.min(1, p.crouch + dt / PET.crouch);
    ball.breath -= 0.2 * smooth01(p.crouch);
    if (p.crouch === 1) { jolt(Math.atan2(dy, dx), 0.9); invoke('perch_hold', { hold: null }).catch(logError); }
    return;
  }
  p.k = Math.min(1, p.k + dt / L.time);
  const to = legAt(L, p.k);
  petTrail(to);
  if (leap) moveWindow(petWindow(p.rect)); else petHold();
  if (p.k < 1) return;
  if (leap) { // the splat: against the side it hit, or down onto what it landed on
    const wall = !p.going && p.at.y > -PET.sit, c = ballCenter();
    jolt(wall ? 0 : Math.PI / 2, -1.3);
    ripple(c.x + (wall ? (dx < 0 ? -1 : 1) * 70 : 0), c.y + (wall ? 0 : 70), 0.8);
    st.wobble = Math.max(st.wobble, 0.4);
    if (p.going) { p.leg = null; return; } // petFrame lands it
    petHold();
  }
  petNext();
}

/** Its window's place for where it is on the window it climbs. */
const petWindow = ({ x, y }) => ({ x: Math.round(x + pet.at.x * pet.s - ANCHOR.x * dpr()), y: Math.round(y + pet.at.y * pet.s - ANCHOR.y * dpr()) });

/** Moves it on, the body behind the head like taffy. */
function petTrail(to) {
  const b = st.body, bx = b.x - (to.x - pet.at.x) * PET.trail, by = b.y - (to.y - pet.at.y) * PET.trail, len = Math.hypot(bx - st.head.x, by - st.head.y);
  const k = len > PET.sit ? PET.sit / len : 1; // no longer than it is wide
  b.x = st.head.x + (bx - st.head.x) * k; b.y = st.head.y + (by - st.head.y) * k;
  pet.at = to;
}

/** Tells the app to keep it at this place on the window, wherever that goes (pet.rs). */
function petHold() {
  const hold = { id: pet.id, ...petWindow({ x: 0, y: 0 }) }, key = hold.x + ',' + hold.y;
  if (key === pet.held) return;
  pet.held = key;
  dock.ours = performance.now() + 150;
  invoke('perch_hold', { hold }).catch(logError);
}

/** What the shader draws of it: how flat it lies against the window, and the fingers over the edge. */
function petGoo(dt) {
  if (pet.wet > 0.004 && pet.at.y <= -PET.sit) ball.breath -= 0.05 * pet.wet; // it sits heavy
  const p = pet, k = 1 - Math.exp(-dt * 9), touching = p.on && !(p.leg?.kind === 'leap' && (p.crouch === 1 || !p.held));
  p.wet += ((touching ? st.w[0] * (1 - ball.nap) : 0) - p.wet) * k;
  if (p.wet < 0.004 && !touching) { p.uClaw.fill(0); return; }
  const pulling = p.leg && touching ? 0.5 + 0.5 * Math.cos(2 * Math.PI * p.k * (p.leg.beats || 1)) : 1; // reaching out before every heave
  CLAWS.forEach((len, i) => { p.claw[i] += (p.wet * len * pulling * (1 + 0.12 * Math.sin(st.t * 0.9 + i * 2.1)) - p.claw[i]) * k; });
  const c = ballCenter(), s = p.s / dpr(), x = -p.at.x * s, y = -p.at.y * s, w = p.rect.w / dpr(), h = p.rect.h / dpr();
  const qx = clamp(c.x, x, x + w), qy = clamp(c.y, y, y + h), d = Math.hypot(qx - c.x, qy - c.y) || 1;
  p.uPerch.set([x + w / 2, y + h / 2, w / 2, h / 2]);
  p.uGrip.set([qx, qy, (qx - c.x) / d, (qy - c.y) / d]);
  p.uClaw.set([...p.claw, p.wet]);
}
