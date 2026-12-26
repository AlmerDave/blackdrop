// The ball's own life: weight that sloshes and settles, slow breath, idle glances, circling blobs and rare events.
// Loaded before goo.js and run from its step(); shares its state (st) and helpers (spring, spring2, clamp, jolt).
'use strict';

const BREATH_RATE = 1.1;   // rad/s: one slow breath about every 5.7 s
const BREATH_AMP = 0.012;  // how far a breath stretches the ball upward (volume kept, bottom planted)

const BLOBS = 5;           // goo blobs circling the ball (the shader's uBlob holds this many)
const BLOB_R = [12, 9.5, 14, 11, 10]; // px: each blob's own size, so they read as goo, not beads
const ORBIT_TILT = 1.2;    // rad each blob's orbit is tipped toward you: thin ellipses, like an atom's
const SCATTER_REACH = 24;  // px past a blob's edge where a passing cursor catches it
const SCATTER_FAST = 250;  // px/s: a slower cursor only nudges a blob aside
const SCATTER_KICK = 0.55; // share of the swipe's speed a blob is flung with
const SCATTER_TOP = 750;   // px/s: the fastest a blob is flung
const SCATTER_MAX = 160;   // px: the farthest a blob strays from its orbit (half that toward or away from you)
const NUDGE = 50;          // how hard a slow cursor pushes a blob aside
const DRIFT_K = 7, DRIFT_DAMP = 3.2; // the pull back into orbit: about 1.5 s, overshooting a little like goo
const CHASE_GAP = [20, 45];  // s between two blobs chasing each other while it idles
const CHASE = { catch: 1.7, part: 2.6 }; // s: closing in behind its quarry, then running together, then letting go
const CHASE_K = 55, CHASE_D = 11; // the chaser's pull toward its quarry: stiff enough to keep up, damped so it doesn't buzz
const CHASE_NEAR = 170;      // px: only two blobs this close start a chase
const SUSPECT = [260, 420];  // px: a cursor hanging about here, just past LOOK_RANGE in goo.js, is up to something
const SUSPECT_AFTER = 1.5;   // s it must linger there before the eyes narrow at it
const STARTLE_SPEED = 1100;  // px/s: a cursor darting in this fast makes it flinch, wide-eyed
const DRIP_GAP = [35, 70];   // s between drips while it idles
const DRIP = { slide: 1.6, off: 2.4, rest: 4.6, home: 6.4, end: 6.9 }; // s: runs down, drops off, sits, crawls back, sinks in

const EV_FIRST = 45;       // s before the first one after start
const EV_DUR = { split: 5.8, shake: 7.9, nap: 20, mimic: 300, snack: 9.8, frog: 6 }; // a mimic holds 5 min unless someone comes
const WRAP_UP = 0.45;      // s an event takes to ease out when someone touches, drags or clicks the ball
const MIMIC_OUT = 1.9;     // s for a mimic, once found out, to flow back into the ball and settle
const MIMIC_NEAR = 140;    // px from its middle: a cursor coming this close finds a mimic out (the icons are about 140 px)
// What it can pass itself off as (the order matches iconS in shaders.js), each with the name Windows puts under it.
const ICONS = ['Recycle Bin', 'New folder', 'New Text Document', 'This PC', 'Settings'];
const WAKE = 0.9;          // s for a nap to gather back up into the ball
const WAKE_NEAR = 220;     // px: a moving cursor this close wakes a nap
const SPLIT_OUT = 74;      // px a split drop rolls out past the body's side
const FLING = [-2.5, -0.7, 0.5, 2.75]; // rad: where the shake flings its four droplets (up is -PI/2)
const LUMP = 1.3, LUMP_OUT = 11; // a swallowed blob's lump: this much bigger than the blob, bulging the skin this many px

const ball = {
  heavy: { x: 0, y: 1, vx: 0, vy: 0 }, // where its weight hangs: straight down is (0, 1)
  breath: 0,
  blob: new Float32Array(BLOBS * 4),      // x, y, z, radius of each revolving blob
  blobV: new Float32Array(BLOBS * 3),     // and which way it is heading (longer when flung: a longer tail)
  blobOff: new Float32Array(BLOBS * 3),   // how far a swipe has knocked each blob off its orbit (x, y, z)
  blobOffV: new Float32Array(BLOBS * 3),  // and how fast it is moving off it
  blobReach: 0,                           // px from the ball's center that holds every blob (the shader skips past it)
  gaze: { x: 0, y: 0, next: 2 },          // where the eyes wander when nobody is near, px from the ball's center
  chase: { i: -1, j: -1, t0: 0, next: 25, free: -1 }, // blob i chasing blob j since t0 (i -1: none), the next one not before next; free: let go, still swimming home
  drip: { on: false, t0: 0, side: 1, next: 50, fired: {} }, // a drip under way since t0, down which side (-1 left, 1 right)
  // Moods: how long a cursor has lurked just out of reach and the squint it earns, the last flinch, the cursor's last
  // distance and how fast it is closing in (smoothed, px/s).
  mood: { lurk: 0, squint: 0, startleAt: -9, gap: 0, close: 0 },
  calm: false, ev: null, nextEv: EV_FIRST,             // the rare event under way: { name, t0, dur, end, fired }
  // What the events drive, all 0 at rest: an upward stretch, the split (amount and two bobs), the shake's droplets
  // (x, y, z, radius each), the nap's melt, squinting eyes and blobs drawn into the body.
  stretch: 0, split: new Float32Array(3), fling: new Float32Array(16), nap: 0, squint: 0, tuck: 0, roll: 0, // roll: rad the face has turned forward (acts.js)
  mimic: 0, icon: 0, label: 0, // the mimic: how far it has become the icon, which icon, its name label showing
  // The frog (the mimic's shader, icon 5): how far it is off the floor (px) and its squash or stretch, and where
  // its eyes ride (x, y, radius, how far moved there from the ball's face).
  crit: new Float32Array(2), cface: new Float32Array(4), coil: new Float32Array(8), // coil: the honey coil (acts.js)
  // Asleep: how far its blobs have sunk into the puddle, how shut-and-drooped its eyes are, and the goo Zs floating
  // up (x, y, size, tilt each). A sound hit: the standing-wave peaks on its skin (px) and how swollen it is.
  sink: 0, sleep: 0, zzz: new Float32Array(12), shock: new Float32Array(2),
  // The snack: one blob (i) steered off its orbit toward (x, y, z) by weight w and scaled by r, and the lump it makes
  // sliding about under the skin (x, y, z, radius; radius 0 for none).
  hold: { i: -1, w: 0, x: 0, y: 0, z: 0, r: 1 }, lump: new Float32Array(4),
  // It eats the cursor: under way since t0, the cursor it grabbed (mx, my), how long one has sat still in reach, once
  // per visit (fed), not again before next, and which side the cursor was on.
  eat: { on: false, t0: 0, mx: 0, my: 0, still: 0, fed: false, next: 0, side: 1, fired: {} },
};

const s01 = (x) => { const k = clamp01(x); return k * k * (3 - 2 * k); }; // smoothstep on 0..1
const ramp = (a, t0, len) => s01((a - t0) / len);

/** Idle glances: aside, up or down, and every so often straight back at you. */
function gazeIdle() {
  const g = ball.gaze;
  if (st.t < g.next) return;
  g.next = st.t + 1.6 + Math.random() * 2.9;
  if (Math.random() < 0.35 || ball.nap > 0.5) { g.x = 0; g.y = 0; return; }
  const a = Math.random() * 2 * Math.PI, r = 120 + Math.random() * 140;
  g.x = Math.cos(a) * r;
  g.y = Math.sin(a) * r * 0.6; // more side to side than up and down
}

/** Goo blobs revolve round the ball like electrons round an atom: each on its own tilted orbit, so it swings out in
 *  front (larger, drawn over the body) and round behind (hidden by it). The orbits precess slowly, blobs that meet
 *  where orbits cross run together, and each dips toward the body now and then and stretches a bridge to it.
 *  They pulse with the bass; a nap draws them in. A swipe through them scatters them (scatter). */
function blobFrame(dt, reduced) {
  const c = ballCenter(), R = BALL_R * (1 - 0.1 * st.press.x) * (1 + 0.04 * st.bass), t = st.t, tk = ball.tuck;
  const ct = Math.cos(ORBIT_TILT), stl = Math.sin(ORBIT_TILT), o = ball.blobOff, ov = ball.blobOffV;
  const loose = !reduced && st.mode === 'ball';
  if (!loose) { o.fill(0); ov.fill(0); }
  let reach = BALL_R + 72;
  for (let i = 0; i < BLOBS; i++) {
    const phi = (i * Math.PI) / BLOBS + 0.05 * t, cp = Math.cos(phi), sp = Math.sin(phi); // the orbit's plane
    const w = 0.75 + 0.12 * i, th = w * t + i * 2.4, ca = Math.cos(th), sa = Math.sin(th); // the blob's place on it
    const ro = (R + 32 + 7 * Math.sin(0.5 * t + i * 2.3)) * (1 - tk) + R * 0.55 * tk;
    // The orbit is spanned by (cp, sp, 0) in the screen's plane and (-sp ct, cp ct, stl) tipped toward you.
    const x = ro * (ca * cp - sa * sp * ct), y = ro * (ca * sp + sa * cp * ct), z = ro * sa * stl;
    let r = BLOB_R[i] * (1 + 0.06 * Math.sin(2.1 * t + i * 1.3)) * (1 + 0.2 * st.bass) * (1 - 0.6 * tk)
      * (1 - ball.mimic) * (1 - ball.sink); // a mimic takes them in with the rest of it; asleep, they sink into the puddle
    if (loose) { chaseSteer(i, c.x + x, c.y + y, z, r, dt); scatter(i, c.x + x, c.y + y, r, dt); }
    const j = i * 3, q = i * 4, k = 1 - tk; // k: a nap draws strays home with the rest
    const h = ball.hold, hw = h.i === i ? h.w : 0; // a snack is steered off its orbit (snack)
    const ox = c.x + x + o[j] * k, oy = c.y + y + o[j + 1] * k, oz = z + o[j + 2] * k;
    const bx = ox + (h.x - ox) * hw, by = oy + (h.y - oy) * hw, bz = oz + (h.z - oz) * hw;
    // Heading: along the orbit plus however it was flung; a snack heads the way it is being dragged (from its last
    // place, still in ball.blob). Moving fast, it stretches out thinner with a longer tail.
    const mv = hw > 0.01 && dt > 0 ? hw / dt : 0;
    const hx = ((-sa * cp - ca * sp * ct) * ro * w + ov[j]) * (1 - hw) + (bx - ball.blob[q]) * mv;
    const hy = ((-sa * sp + ca * cp * ct) * ro * w + ov[j + 1]) * (1 - hw) + (by - ball.blob[q + 1]) * mv;
    const hz = (ca * stl * ro * w + ov[j + 2]) * (1 - hw) + (bz - ball.blob[q + 2]) * mv;
    const hs = Math.hypot(hx, hy, hz) || 1, tail = 1 + 0.9 * clamp01((hs - 200) / 500);
    r *= (1 - 0.12 * (tail - 1)) * (h.i === i ? h.r : 1) * (1 + 0.25 * clamp(bz / ro, -1, 1)); // nearer is bigger, wherever it is
    const tl = 1.2 * r * tail / hs; // head to tail, per unit of heading
    ball.blob.set([bx, by, bz, r], q);
    ball.blobV.set([(hx / hs) * tail, (hy / hs) * tail, (hz / hs) * tail], j);
    const head = Math.hypot(bx - c.x, by - c.y) + r, back = Math.hypot(bx - hx * tl - c.x, by - hy * tl - c.y) + 0.6 * r;
    reach = Math.max(reach, head + 12, back + 12);
  }
  ball.blobReach = reach;
}

/** A cursor swiping through a blob flings it along the swipe and out of the way; a slow one only nudges it aside.
 *  Either way it drifts back into its orbit on a soft spring. x, y: where its orbit has it now. */
function scatter(i, x, y, r, dt) {
  const o = ball.blobOff, v = ball.blobOffV, j = i * 3, m = st.mouse, mv = st.mouseV;
  const sp = Math.hypot(mv.x, mv.y), jump = sp * dt > 200; // a jump (the cursor entering the window) is no swipe
  const ex = jump ? 0 : mv.x * dt, ey = jump ? 0 : mv.y * dt; // the cursor's path this frame, ending at m
  const px = x + o[j] - (m.x - ex), py = y + o[j + 1] - (m.y - ey);
  const h = clamp01((px * ex + py * ey) / (ex * ex + ey * ey || 1));
  const dx = px - ex * h, dy = py - ey * h, d = Math.hypot(dx, dy) || 1, near = r + SCATTER_REACH;
  if (d < near && !st.pointer) {
    if (sp > SCATTER_FAST && !jump) {
      const kick = Math.min(sp * SCATTER_KICK, SCATTER_TOP), f = kick / sp;
      v[j] += (mv.x * f + (dx / d) * kick * 0.35 - v[j]) * 0.7;
      v[j + 1] += (mv.y * f + (dy / d) * kick * 0.35 - v[j + 1]) * 0.7;
      v[j + 2] += (i % 2 ? 0.4 : -0.4) * kick * 0.7 - v[j + 2] * 0.7; // and tumbles toward you or away
    } else {
      v[j] += (dx / d) * (near - d) * NUDGE * dt;
      v[j + 1] += (dy / d) * (near - d) * NUDGE * dt;
    }
  }
  for (let a = 0; a < 3; a++) {
    v[j + a] += (-DRIFT_K * o[j + a] - DRIFT_DAMP * v[j + a]) * dt;
    o[j + a] += v[j + a] * dt;
  }
  if (i === ball.chase.i) return; // a chaser follows another blob's orbit, which keeps it in bounds
  const far = Math.hypot(o[j], o[j + 1]);
  if (i === ball.chase.free) { // let go out of bounds: the spring swims it back in, a clamp now would snap it
    if (far > SCATTER_MAX || Math.abs(o[j + 2]) > SCATTER_MAX / 2) return;
    ball.chase.free = -1;
  }
  if (far > SCATTER_MAX) { o[j] *= SCATTER_MAX / far; o[j + 1] *= SCATTER_MAX / far; v[j] *= 0.5; v[j + 1] *= 0.5; }
  o[j + 2] = clamp(o[j + 2], -SCATTER_MAX / 2, SCATTER_MAX / 2); // rays start at z 240: keep it in front of them
}

/** Now and then one blob breaks orbit and chases its nearest neighbour, like drops of food coloring chasing each
 *  other on glass: it swings in behind it, closes the gap, they run together as one for a moment, then it lets go
 *  and the scatter spring swims it home, overshooting a little. Steers blob i (orbit place x, y, z) when it is the
 *  chaser, through the same offset a swipe uses. */
function chaseSteer(i, x, y, z, r, dt) {
  const C = ball.chase;
  if (i !== C.i) return;
  const a = st.t - C.t0, o = ball.blobOff, v = ball.blobOffV, k = i * 3, q = C.j * 4, hv = ball.blobV, hk = C.j * 3;
  const hl = Math.hypot(hv[hk], hv[hk + 1], hv[hk + 2]) || 1, rr = r + ball.blob[q + 3];
  // How far behind its quarry it aims: a body length or so, closing in till they overlap and run together as one.
  const gap = rr * (1.3 - 0.95 * ramp(a, 0.3, CHASE.catch - 0.3));
  // It leads its quarry by the spring's lag (D / K), or it trails a moving target and never quite catches it.
  const now = [ball.blob[q], ball.blob[q + 1], ball.blob[q + 2]], lead = dt > 0 && C.last ? CHASE_D / CHASE_K / dt : 0;
  const t = [0, 1, 2].map((n) => now[n] + (now[n] - (C.last ? C.last[n] : now[n])) * lead - (hv[hk + n] / hl) * gap - [x, y, z][n]);
  C.last = now;
  const g = ramp(a, 0, 0.4); // it eases off its own orbit
  for (let n = 0; n < 3; n++) // and cancels the pull home (scatter), so the lead matches the lag exactly
    v[k + n] += (CHASE_K * (t[n] - o[k + n]) - CHASE_D * v[k + n] + DRIFT_K * o[k + n] + DRIFT_DAMP * v[k + n]) * g * dt;
}

/** Starts a chase now and then while it idles, between the two blobs nearest each other, and ends it on time or as
 *  soon as anything else happens. The eyes follow the chaser. */
function chaseIdle(calm) {
  const C = ball.chase, c = ballCenter();
  if (C.i >= 0) {
    if (st.t - C.t0 > CHASE.part || ball.ev || !calm) { C.free = C.i; C.i = -1; C.next = st.t + CHASE_GAP[0] + Math.random() * (CHASE_GAP[1] - CHASE_GAP[0]); return; }
    Object.assign(ball.gaze, { x: ball.blob[C.i * 4] - c.x, y: ball.blob[C.i * 4 + 1] - c.y, next: st.t + 0.4 });
    return;
  }
  if (!calm || !actOn('chase') || ball.ev || ball.eat.on || ball.drip.on || st.t < C.next) return;
  let best = CHASE_NEAR;
  for (let i = 0; i < BLOBS; i++) for (let j = 0; j < BLOBS; j++) {
    const d = i === j ? 1e9 : Math.hypot(ball.blob[i * 4] - ball.blob[j * 4], ball.blob[i * 4 + 1] - ball.blob[j * 4 + 1], ball.blob[i * 4 + 2] - ball.blob[j * 4 + 2]);
    if (d < best) { best = d; C.i = i; C.j = j; }
  }
  if (C.i < 0) { C.next = st.t + 2; return; } // all too far apart right now: look again shortly
  C.t0 = st.t; C.last = null;
}

/** Moods in the eyes: a cursor lurking just out of reach earns a suspicious squint and a stare; one darting in fast
 *  makes it flinch back, wide-eyed. */
function moodEyes(dt) {
  const M = ball.mood, c = ballCenter(), m = st.mouse, gap = Math.hypot(m.x - c.x, m.y - c.y);
  const ok = st.mode === 'ball' && !ball.ev && !st.pointer && !ball.eat.on;
  M.lurk = ok && gap > SUSPECT[0] && gap < SUSPECT[1] && st.speed < 150 ? M.lurk + dt : 0;
  const sus = M.lurk > SUSPECT_AFTER && M.lurk < SUSPECT_AFTER + 8; // after a while it loses interest
  M.squint += ((sus ? 0.42 : 0) - M.squint) * (1 - Math.exp(-dt * (sus ? 3 : 6))); // narrows slowly, opens quickly
  if (M.squint > 0.02) ball.squint = Math.max(ball.squint, M.squint); // eases out even when a click or an event cuts it off
  if (M.squint > 0.02 && ok) Object.assign(ball.gaze, { x: m.x - c.x, y: m.y - c.y, next: st.t + 0.5 });
  const step = M.gap - gap; // px closer than last frame; a jump (the cursor entering the window) is no dart
  if (dt > 0) M.close += ((Math.abs(step) > 200 ? 0 : step / dt) - M.close) * (1 - Math.exp(-dt * 12));
  M.gap = gap;
  if (!ok || gap > SUSPECT[0] + 40 || M.close < STARTLE_SPEED || st.t - M.startleAt < 3) return;
  M.startleAt = st.t; st.face.surprise = 1;
  jolt(Math.atan2(m.y - c.y, m.x - c.x), -0.4); // squashes away from it
  const g = gap || 1; st.head.vx += ((c.x - m.x) / g) * 260; st.head.vy += ((c.y - m.y) / g) * 200; // and its head jerks back
}

/** Now and then a drop runs down its side, gathering goo as it goes, bulges off onto the floor on a neck that thins
 *  and snaps, sits there a moment with the eyes on it, then inches back in three heaves and sinks into the base.
 *  It borrows the sound hit's first droplet (uFling), so it never runs during an event. */
function dripIdle(calm) {
  const D = ball.drip, c = ballCenter(), R = BALL_R, floor = c.y + R * 1.06;
  if (!D.on) {
    if (!calm || !actOn('drip') || ball.ev || ball.eat.on || ball.chase.i >= 0 || st.t < D.next) return;
    Object.assign(D, { on: true, t0: st.t, side: Math.random() < 0.5 ? -1 : 1, fired: {} });
  }
  const sd = D.side; // read after a new drip picks its side, or its first frame runs down the other one
  const a = st.t - D.t0, T = DRIP;
  if (a > T.end || ball.ev || st.mode !== 'ball') { D.on = false; D.next = st.t + DRIP_GAP[0] + Math.random() * (DRIP_GAP[1] - DRIP_GAP[0]); return; }
  const rest = [c.x + sd * (R * 0.9 + 14), floor - 9], base = c.x + sd * R * 0.62; // where it lands, where it sinks back in
  const onSkin = (ang, r) => [c.x + sd * Math.cos(ang) * (R - 0.2 * r), c.y + Math.sin(ang) * (R - 0.2 * r)];
  let x, y, r = 9, w;
  if (a < T.slide) { // running down the skin, faster as it goes, a bump under it at first
    r = 3 + 6 * ramp(a, 0, 1.2);
    [x, y] = onSkin(-0.5 + 1.65 * clamp01(a / T.slide) ** 1.6, r); w = r;
  } else if (a < T.off) { // bulging off onto the floor, its neck stretching after it
    const u = s01((a - T.slide) / (T.off - T.slide)), p = onSkin(1.15, r);
    x = p[0] + (rest[0] - p[0]) * u; y = p[1] + (rest[1] - p[1]) * u; w = a < T.off - 0.08 ? r : -r; // the neck snaps
  } else if (a < T.rest) { // sitting on the floor, wobbling from the drop
    const s = a - T.off; r = 9 * (1 + 0.08 * Math.sin(s * 11) * Math.exp(-s * 2.5));
    [x, y] = rest; w = -r;
  } else { // inching home in three heaves, then sinking into the base
    const u = clamp01((a - T.rest) / (T.home - T.rest)) * 3, step = Math.min(Math.floor(u), 2), s = (step + s01(u - step)) / 3;
    r = 9 * (1 + 0.1 * Math.sin(Math.PI * (u - step))) * (1 - ramp(a, T.home, T.end - T.home));
    x = rest[0] + (base - rest[0]) * s; y = floor - r; w = -r;
  }
  ball.fling.set([x, y, 0, w], 0);
  if (a > T.slide) Object.assign(ball.gaze, { x: x - c.x, y: y - c.y, next: st.t + 0.4 }); // it watches its drop
  if (once(D, 'snap', a > T.off - 0.08)) { jolt(sd > 0 ? 0 : Math.PI, 0.25); ripple(rest[0], rest[1], 0.3); }
  if (once(D, 'home', a > T.home)) { jolt(Math.PI / 2, -0.3); ripple(base, floor, 0.4); }
}

// ---------- rare events ----------

/** Starts an event now (also the preview's dev buttons). icon: which one a mimic copies, or a random new one. */
function startEvent(name, icon) {
  if (name === 'chase' || name === 'drip') { ball[name].next = 0; return; } // small idles, not events: they start once it is calm
  const dur = EV_DUR[name] || ACTS[name]?.dur;
  if (!dur || st.mode !== 'ball' || ((name === 'mimic' || name === 'frog' || ACTS[name]?.gooM) && !gfx.gooM)) return; // the icons' shader may still be compiling
  ball.ev = { name, t0: st.t, dur: dur * (name === 'nap' ? 0.8 + Math.random() * 0.5 : 1), end: -1, fired: {} };
  ACTS[name]?.start?.(ball.ev);
  if (name === 'snack') { // the blob farthest out to the side, clear of the body, where the strings can get at it
    const c = ballCenter(), out = (i) => Math.hypot(ball.blob[i * 4] - c.x, ball.blob[i * 4 + 1] - c.y);
    ball.ev.blob = 0;
    for (let i = 1; i < BLOBS; i++) if (out(i) > out(ball.ev.blob)) ball.ev.blob = i;
  }
  if (name !== 'mimic') return;
  const n = ICONS.length, pick = Number(icon);
  const last = ball.icon < n ? ball.icon : Math.floor(Math.random() * n); // after the frog (icon n), any icon will do
  ball.icon = pick >= 0 && pick < n ? pick : (last + 1 + Math.floor(Math.random() * (n - 1))) % n; // never the same twice running
}

/** Picks the next event, or none with all of them switched off: naps come more often late at night, and never while music plays (it dances then). */
function pickEvent() {
  const h = new Date().getHours(), night = h >= 23 || h < 6;
  const w = { split: 1, shake: 1, snack: 1, mimic: gfx.gooM && !pet.on && !habits.floats ? 1 : 0, frog: gfx.gooM ? 1 : 0, nap: media.playing ? 0 : night ? 3 : 0.7 };
  for (const [name, act] of Object.entries(ACTS)) w[name] = act.gooM && !gfx.gooM ? 0 : 1;
  const on = Object.entries(w).filter(([name, v]) => v && actOn(name));
  let r = Math.random() * on.reduce((sum, [, v]) => sum + v, 0);
  return on.find(([, v]) => (r -= v) <= 0)?.[0];
}

/** Something happens once per event at a given age (a plop, a merge): true the first frame it is due. */
const once = (E, key, due) => (due && !E.fired[key] ? (E.fired[key] = true) : false);

function split(E, a) {
  const s = ramp(a, 0.2, 1.3) * (1 - ramp(a, 3.6, 1.3));
  ball.split.set([s, 5 * Math.sin(a * 4.2) * s, 5 * Math.sin(a * 4.2 + 1.9) * s]); // the drops bob as they roll
  const side = a > 1.5 && a < 2.4 ? -1 : a >= 2.4 && a < 3.3 ? 1 : 0; // it looks at one drop, then the other
  ball.gaze.x = side * (BALL_R * 0.42 + SPLIT_OUT);
  ball.gaze.y = side ? BALL_R * 0.32 : 0;
  ball.gaze.next = st.t + 0.6;
  if (once(E, 'bud', a > 0.4)) jolt(0, 0.4);
  if (once(E, 'merge', a > 4.6)) { const c = ballCenter(); jolt(0, -0.8); ripple(c.x, c.y, 0.7); }
}

// ---------- the sound hit (the shake) ----------
// Like a creature under a ringing bell: it convulses, its skin chops like disturbed water, strings lash out and
// droplets flail on threads; then it bursts, the threads snap, the droplets fly off and it splats flat. It lies there
// quivering, crawls the droplets back in, gathers itself up and shakes it off.
const SHOCK = { swell: 2.9, burst: 3.2, rise: 5.8, up: 6.9, shake: 7.0 }; // s from its start
const SHOCK_G = 1400;   // px/s/s pulling the burst's droplets down
const SHOCK_SPIKE = 26; // px: the tallest standing-wave peaks on its skin as the convulsions peak

function shake(E, a, k) {
  const S = SHOCK, c = ballCenter(), R = BALL_R, rnd = Math.random;
  const env = ramp(a, 0, 0.25) * (0.55 + 0.45 * ramp(a, 0.25, S.burst - 0.25)) * k; // the convulsions build to the burst
  if (once(E, 'hit', true)) { ripple(c.x, c.y, 1.2); jolt(rnd() * 6.28, -1); st.face.surprise = 1; Object.assign(E, { beat: 0, rip: 0, lash: 0, lashAng: 0, twitch: 0 }); }
  if (a < S.burst) convulse(E, a, c, env);
  if (once(E, 'burst', a > S.burst)) { jolt(Math.PI / 2, -1.4); ripple(c.x, c.y, 1.6); flingBlobs(c, 950); st.wobble = 1.3; }
  // The skin's peaks: building with the convulsions, tallest as it swells, then the puddle shivering, dying down,
  // with a twitch now and then.
  const after = a > S.burst ? Math.exp(-(a - S.burst) * 1.1) : 0;
  if (a > S.burst && a < S.rise && a > E.rip) {
    E.rip = a + 0.3 + 0.25 * rnd(); E.twitch = a;
    ripple(c.x + (rnd() - 0.5) * 2 * R, c.y + R * 0.8, 0.6 * (1 - ramp(a, S.burst, S.rise - S.burst)));
  }
  const twitch = a > S.burst ? 6 * kick(a - E.twitch) * (1 - ramp(a, S.burst, S.rise - S.burst)) : 0;
  const swell = ramp(a, S.swell, S.burst - S.swell) * (a < S.burst ? 1 : 0);
  ball.shock.set([(a < S.burst ? SHOCK_SPIKE * env + 10 * swell : 14 * after + twitch) * k, swell * k]);
  shockDrops(E, a, c);
  const f = 1 - ramp(a, S.rise + 0.5, S.up - S.rise - 0.5); // 1 flat, 0 gathered back up
  const splash = a > S.burst ? 0.14 * Math.sin((a - S.burst) * 9) * Math.exp(-(a - S.burst) * 3) : 0; // it splats out past its size and back
  ball.nap = (ramp(a, S.burst, 0.22) + splash) * f;
  ball.tuck = ramp(a, S.burst + 0.35, 0.7) * (1 - ramp(a, S.rise + 0.3, 0.8)); // the blobs sink into the puddle meanwhile
  ball.stretch = 0.18 * Math.sin(Math.PI * (1 - f)); // rising past round, as it wakes from a nap
  if (once(E, 'up', a > S.up)) { st.face.surprise = 1; jolt(Math.PI / 2, 0.6); }
  // And it shakes it off like a wet dog. Head and body swing together: apart, they pinch a groove down the face.
  const amp = 10 * ramp(a, S.shake, 0.12) * (1 - ramp(a, S.shake + 0.4, 0.3)) * k, w = 2 * Math.PI * 5.2;
  if (amp > 0.01) {
    st.head.x = st.body.x = amp * Math.sin(w * (a - S.shake));
    st.head.vx = st.body.vx = amp * w * Math.cos(w * (a - S.shake));
  }
  ball.squint = 0.85 * ramp(a, 0, 0.15) * (1 - ramp(a, S.rise + 0.4, 0.5)) + 0.4 * clamp01(amp / 8); // screwed shut
  ball.gaze.x = ball.gaze.y = 0;
}

/** The convulsions: the skin chops, it squashes and stretches any way and lurches, and its strings lash about. */
function convulse(E, a, c, env) {
  const R = BALL_R, rnd = Math.random;
  if (a > E.rip) { E.rip = a + 0.06; const t = rnd() * 6.28; ripple(c.x + Math.cos(t) * R * 0.7, c.y + Math.sin(t) * R * 0.7, 0.6 + 0.6 * env); }
  if (a > E.beat) {
    E.beat = a + 0.1 + 0.1 * rnd();
    jolt(rnd() * 6.28, (rnd() < 0.5 ? -1 : 1) * (0.45 + 0.35 * rnd()) * env);
    st.head.vx += (rnd() - 0.5) * 700 * env; st.head.vy += (rnd() - 0.5) * 500 * env; // the body lags: it tears like taffy
    flingBlobs(c, 350 * env);
  }
  if (a > E.lash) { E.lash = a + 0.1 + 0.08 * rnd(); E.lashAng = rnd() * 6.28; }
  const tx = c.x + Math.cos(E.lashAng) * (R + 110), ty = c.y + Math.sin(E.lashAng) * (R + 110);
  Object.assign(st.look, { x: st.look.x + (tx - st.look.x) * 0.35, y: st.look.y + (ty - st.look.y) * 0.35, vx: 0, vy: 0 });
  st.tend.x = 0.95 * env; st.tend.v = 0;
  st.wobble = Math.max(st.wobble, 0.7 * env);
}

/** Knocks every blob off its orbit, outward from the ball (they drift back on their own: scatter). */
function flingBlobs(c, speed) {
  const v = ball.blobOffV, rnd = Math.random;
  for (let i = 0; i < BLOBS; i++) {
    const dx = ball.blob[i * 4] - c.x, dy = ball.blob[i * 4 + 1] - c.y, l = Math.hypot(dx, dy) || 1, s = speed * (0.6 + 0.8 * rnd());
    v[i * 3] += (dx / l) * s; v[i * 3 + 1] += (dy / l) * s; v[i * 3 + 2] += (rnd() - 0.5) * speed * 0.6;
  }
}

/** The four droplets: flailing on threads, flying free when it bursts, lying where they land, crawling back in. */
function shockDrops(E, a, c) {
  const S = SHOCK, R = BALL_R;
  FLING.forEach((f, i) => {
    const r = 5 + 1.5 * (i % 2), ang = (t) => f + 0.5 * Math.sin(t * 9 + i * 2.1) + 0.25 * Math.sin(t * 23 + i);
    const len = (t) => R * 0.85 + (35 + 30 * (i % 2)) * ramp(t, 0.15, 0.4) * (0.7 + 0.3 * Math.sin(t * 11 + i * 1.7));
    let x, y, w;
    if (a < S.burst) { const g = ang(a), l = len(a); x = c.x + Math.cos(g) * l; y = c.y + Math.sin(g) * l; w = r * ramp(a, 0.15, 0.2); }
    else {
      E.d0 = E.d0 || [];
      if (!E.d0[i]) { const g = ang(S.burst), l = len(S.burst); E.d0[i] = [c.x + Math.cos(g) * l, c.y + Math.sin(g) * l, Math.cos(g) * (440 + 80 * (i % 2)), Math.sin(g) * 420 - 200]; }
      const [x0, y0, vx, vy] = E.d0[i], t = a - S.burst, floor = c.y + R * 0.9 - r * 0.4; // lying on the puddle's floor
      x = clamp(x0 + (vx * (1 - Math.exp(-3 * t))) / 3, c.x - 270, c.x + 270); // air drag, kept in the window
      y = Math.min(floor, y0 + vy * t + 0.5 * SHOCK_G * t * t);
      const home = c.x + clamp(x - c.x, -1.2 * R, 1.2 * R), u = ramp(a, S.rise, 0.6); // crawling to the puddle's edge
      x += (home - x) * u;
      w = -r * (1 - ramp(a, S.rise + 0.5, 0.3)); // threads snapped (negative), absorbed once home
    }
    ball.fling.set([x, y, 0, w], i * 4);
  });
}

/** A nap: it melts into a puddle with its head a low dome in it, eyes shut, and goo Zs float up off it. */
function nap(E, a) {
  ball.nap = ramp(a, 0, 2.4);
  ball.sink = ball.nap;
  ball.squint = 0.95 * ball.nap;
  ball.sleep = ramp(a, 1.4, 1);
  ball.breath += 0.02 * Math.sin(st.t * 0.9) * ball.nap; // slow, deep sleep breathing
  ball.gaze.x = 0; ball.gaze.y = 0;
  zzz(E, 1);
}

/** Wakes a nap: the puddle gathers back up with a stretch past round, eyes snapping open. f runs 1 to 0. */
function wake(E, f) {
  ball.nap = f * f;
  ball.sink = f;
  ball.stretch = 0.18 * Math.sin(Math.PI * (1 - f));
  zzz(E, f * f); // the Zs shrink away
  if (once(E, 'wake', true)) { st.face.surprise = 1; jolt(Math.PI / 2, 0.9); const c = ballCenter(); ripple(c.x, c.y + BALL_R * 0.6, 0.6); }
}

const ZZZ_LIFE = 3.6;   // s each goo Z floats before it melts away (three at a time, a third of that apart)
const ZZZ_AFTER = 2.6;  // s into the nap before the first one: once it has settled
/** Goo Zs float up off its head one after another, small then bigger, drifting aside and swaying, and melt away.
 *  k: 1, or shrinking to 0 as it wakes. */
function zzz(E, k) {
  const a = st.t - E.t0 - ZZZ_AFTER, c = ballCenter(), R = BALL_R, top = c.y + R * 0.62 - (R * 0.75) / 1.6; // the dome's top
  for (let n = 0; n < 3; n++) {
    const born = a - (n * ZZZ_LIFE) / 3, tau = ((born % ZZZ_LIFE) + ZZZ_LIFE) % ZZZ_LIFE, u = tau / ZZZ_LIFE;
    const size = born < 0 ? 0 : (14 + 20 * u) * ramp(tau, 0, 0.45) * (1 - ramp(tau, ZZZ_LIFE - 0.7, 0.7)) * k;
    ball.zzz.set([c.x + R * 0.25 + 75 * u + 9 * Math.sin(tau * 2.2 + n), top + 2 - 140 * u, size, -0.3 + 0.2 * Math.sin(tau * 1.7 + n)], n * 4);
  }
}

/** Mimicry: it draws its blobs in, pours itself into a desktop icon from the bottom up and sits dead still with the
 *  icon's name under it, for up to 5 minutes. A cursor coming near (or a right-click) finds it out: it flows back up
 *  into the ball, lands with a plop and blinks at you, wide-eyed. Left alone that long, it gives up and flows back calmly. */
function mimic(E, a) {
  const b = E.end < 0 ? -1 : st.t - E.end; // s since it was found out
  ball.tuck = ramp(a, 0, 0.5) * (1 - ramp(b, 1.1, 0.5));
  ball.mimic = ramp(a, 0.35, 1.5) * (1 - ramp(b, 0, 1.3));
  ball.label = ramp(a, 1.9, 0.35) * (1 - ramp(b, 0, 0.25));
  ball.gaze.x = ball.gaze.y = 0;
  if (once(E, 'gather', a > 0.05)) jolt(Math.PI / 2, -0.6); // it squashes down to gather itself
  if (once(E, 'plop', b > 1.3)) { const c = ballCenter(); jolt(Math.PI / 2, 0.8); ripple(c.x, c.y, 0.6); st.face.surprise = E.bored ? 0 : 1; }
}

// ---------- the frog ----------
// It takes over a frog: it pours itself into a goo frog wearing its own
// eyes, which looks round, crouches and hops once, then flows back up into the ball. The shape is frogS in
// shaders.js (icon 5 in the mimic's shader). A fish was tried too and dropped: no other critters.
const FROG = { pour: 0.35, out: 4.7, back: 1.3 }; // s: pouring in from 0.35 (1.5 s), flowing back from 4.7
const HOP = { crouch: 2.45, jump: 2.75, land: 3.3 }; // s: its one hop
const HOP_UP = 70;                                  // px: the top of the hop

/** [px off the floor, squash (-) or stretch (+), feet planted]. Crouch, spring up stretched, fall back round, land
 *  in a squash that rings out. */
function frogHop(a) {
  const H = HOP, t = a - H.land;
  if (a < H.jump) return [0, -0.22 * ramp(a, H.crouch, H.jump - H.crouch) + 0.03 * Math.sin(a * 3)];
  if (a < H.land) { const u = (a - H.jump) / (H.land - H.jump), go = ramp(a, H.jump, 0.06); return [HOP_UP * 4 * u * (1 - u), 0.3 * (1 - u) * go - 0.22 * (1 - go)]; }
  return [0, -0.26 * Math.min(t / 0.05, 1) * Math.exp(-t * 5) * Math.cos(t * 17)];
}

function frog(E, a) {
  const F = FROG, back = a - F.out, c = ballCenter();
  ball.icon = ICONS.length; // the frog comes after the icons in iconS
  ball.tuck = ramp(a, 0, 0.5) * (1 - ramp(back, 0.7, 0.5)); // the blobs are back out before it ends
  ball.mimic = ramp(a, F.pour, 1.5) * (1 - ramp(back, 0, F.back));
  const [lift, shape] = frogHop(a);
  ball.crit.set([lift, shape]);
  // Its eyes ride on its head's middle, as frogS moves it (the floor is 80 px under the ball's middle, plus 4).
  ball.cface.set([c.x, c.y + 4 + 80 - 56 * (1 + shape) - lift, 36, s01(ball.mimic * 1.4)]);
  // It looks one way, the other, then up where it will jump.
  const look = a < 2 ? [-90, 10] : a < 2.35 ? [90, 10] : a < 2.7 ? [0, -60] : [0, 0];
  Object.assign(ball.gaze, { x: look[0], y: look[1], next: st.t + 0.5 });
  if (once(E, 'gather', a > 0.05)) jolt(Math.PI / 2, -0.6);
  if (once(E, 'land', a > HOP.land)) ripple(c.x, c.y + 80, 0.6);
  if (once(E, 'plop', back > F.back)) { jolt(Math.PI / 2, 0.8); ripple(c.x, c.y, 0.6); }
}

// ---------- the snack ----------
// It reaches out with its strings and grabs one of its own blobs, winds up and throws it away, lassoes it in mid-air
// and reels it in a step at a time while the blob thrashes and jerks to break free, presses it in through the skin
// (the lump still fighting inside), and pops it back out of the top.
const SNACK = { grab: 0.6, wind: 1.0, release: 1.45, lasso: 1.85, caught: 2.15, skin: 6.3, sink: 6.9, gone: 7.35,
  rise: 7.85, pop: 8.3, home: 9.6 }; // s from its start
const SNACK_FAR = 125; // px past the skin the thrown blob flies before the strings catch it
const HAULS = [2.55, 3.4, 4.25, 5.05, 5.75]; // s: heaves on the strings, each reeling it in a step
const YANKS = [2.3, 2.95, 3.1, 3.85, 4.65, 4.8, 5.45]; // s: jerks the blob makes to break free
const turn = (from, to) => ((to - from + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; // the short way round, in rad
const kick = (x) => (x < 0 ? 0 : x < 0.08 ? x / 0.08 : Math.exp(-(x - 0.08) * 6)); // a jerk: quick out, slow give

/** The magnet's strings aimed so the middle tip lands on (x, y)'s near side; amt past 1 closes the outer two round it. */
function grip(c, x, y, r, amt) {
  const dx = x - c.x, dy = y - c.y, l = Math.hypot(dx, dy) || 1, g = l - r + 8; // the shader stops a tip 8 px short
  Object.assign(st.look, { x: c.x + (dx / l) * g, y: c.y + (dy / l) * g, vx: 0, vy: 0 });
  st.tend.x = amt; st.tend.v = 0;
}

function snack(E, a, k) {
  const S = SNACK, c = ballCenter(), i = E.blob, r0 = BLOB_R[i], h = ball.hold, R = BALL_R, q = i * 4;
  h.i = i;
  if (a < S.grab) { // the strings reach out for it where it swims
    E.g = [ball.blob[q], ball.blob[q + 1], ball.blob[q + 2]];
    grip(c, E.g[0], E.g[1], r0, ramp(a, 0, S.grab) * k);
    return;
  }
  if (E.side === undefined) { // grabbed: it will be thrown out to its own side, a little up, from where the ball sits now
    const ga = Math.atan2(E.g[1] - c.y, E.g[0] - c.x), side = Math.cos(ga) >= 0 ? 1 : -1, tt = side > 0 ? -0.3 : Math.PI + 0.3;
    Object.assign(E, { c0: { x: c.x, y: c.y }, side, ga, gr: Math.hypot(E.g[0] - c.x, E.g[1] - c.y), tt, tw: tt + side * 1.7, tr: tt + side * 0.5 });
  }
  // Its path is laid out from where the ball sat, so a tug on the ball closes the gap instead of dragging it along.
  const pt = (ang, rad) => [E.c0.x + Math.cos(ang) * rad, E.c0.y + Math.sin(ang) * rad];
  const far = (t) => R + SNACK_FAR + 8 * Math.max(0, t - S.release - 0.5); // it keeps trying to get away till caught
  let x, y, z = 0, s = 2, r = 1; // where it is held, the strings (past 1: gripping), its size
  if (a < S.wind) { // wound back the other way, held tight
    const u = ramp(a, S.grab, S.wind - S.grab);
    [x, y] = pt(E.ga + turn(E.ga, E.tw) * u, E.gr + (R + 40 - E.gr) * u);
    z = E.g[2] * (1 - u); s = 1 + ramp(a, S.grab - 0.1, 0.2);
  } else if (a < S.release) { // the whip: faster and faster round, let go at the top of the swing
    const u = ((a - S.wind) / (S.release - S.wind)) ** 2;
    [x, y] = pt(E.tw + turn(E.tw, E.tr) * u, R + 40 + 20 * u);
  } else if (a < S.caught) { // flying free and slowing; the strings let go, then lash out after it
    const u = 1 - (1 - clamp01((a - S.release) / 0.5)) ** 2;
    [x, y] = pt(E.tr + turn(E.tr, E.tt) * u, R + 60 + (far(a) - R - 60) * u);
    s = a < S.lasso ? 2 * (1 - ramp(a, S.release, 0.3)) : ramp(a, S.lasso, S.caught - S.lasso) + ramp(a, S.caught - 0.05, 0.12);
  } else if (a < S.pop) { // caught: a tug of war, then pressed in through the skin
    const pull = HAULS.reduce((p, t) => p + ramp(a, t, 0.4), 0) / HAULS.length;
    const yank = YANKS.reduce((p, t) => p + kick(a - t), 0), thrash = (1 - 0.5 * pull) * (1 - ramp(a, S.sink, 0.3));
    const lat = 13 * thrash * Math.sin(a * 14 + 2 * Math.sin(a * 4.3)); // side to side on the end of the strings
    const rad = R + r0 * 0.7 + (far(S.caught) - R - r0 * 0.7) * (1 - pull) + 16 * yank * (1 - 0.5 * pull) - r0 * 1.3 * ramp(a, S.sink, S.gone - S.sink);
    [x, y] = pt(E.tt, rad); x -= Math.sin(E.tt) * lat; y += Math.cos(E.tt) * lat;
    s = (1 + ramp(a, S.caught - 0.05, 0.12)) * (1 - ramp(a, S.skin, 0.6));
    r = (1 - 0.3 * kick(a - S.caught) + 0.14 * thrash * Math.sin(a * 21)) * (1 - ramp(a, S.sink + 0.1, S.gone - S.sink - 0.1));
  } else { // popped back out of the top
    const u = ramp(a, S.pop, 0.25);
    [x, y, z] = skin(0, -1, 0.25, R + r0 * 0.8 * u); r = u; s = 0;
  }
  Object.assign(h, { x, y, z, r, w: ramp(a, S.grab, 0.12) * (1 - ramp(a, S.pop + 0.2, S.home - S.pop - 0.2)) });
  if (s > 0.001) grip(c, x, y, r0, s * k); // the eyes follow the strings (uLook)
  else Object.assign(ball.gaze, { x: x - c.x, y: y - c.y, next: st.t + 0.5 });
  snackLump(E, a, c, r0);
  snackBeats(E, a, c);
}

/** Swallowed, it fights on as a lump pushing out against the skin in beats, then rises to the top to be popped out. */
function snackLump(E, a, c, r0) {
  const S = SNACK, rl = r0 * LUMP, deep = BALL_R - rl + LUMP_OUT;
  if (a < S.sink + 0.1 || a > S.pop + 0.15) { ball.lump.set([0, 0, 0, 0]); return; }
  const push = Math.max(0, Math.sin(a * 13)) ** 2 * (1 - ramp(a, S.rise, 0.3));
  const up = ramp(a, S.rise, S.pop - S.rise), ang = E.tt + turn(E.tt, -Math.PI / 2) * up + 0.2 * Math.sin(a * 7.3) * (1 - up);
  const p = skin(Math.cos(ang), Math.sin(ang), 0.2, deep + 8 * push);
  ball.lump.set([...p, rl * ramp(a, S.sink + 0.1, 0.3) * (1 - ramp(a, S.pop - 0.05, 0.2))]);
  Object.assign(ball.gaze, { x: p[0] - c.x, y: p[1] - c.y, next: st.t + 0.5 });
}

/** The snack's jolts: the grab, the throw, the catch, each heave and each jerk (which tugs the ball over), the gulp, the pop. */
function snackBeats(E, a, c) {
  const S = SNACK, dx = Math.cos(E.tt), dy = Math.sin(E.tt);
  if (once(E, 'grab', true)) jolt(E.ga, 0.3);
  if (once(E, 'throw', a > S.release)) jolt(E.tr, 0.6);
  if (once(E, 'catch', a > S.caught)) { jolt(E.tt, 0.5); st.face.surprise = 0.5; }
  HAULS.forEach((t, n) => { if (once(E, 'h' + n, a > t)) { jolt(E.tt, -0.35); st.head.vx -= dx * 70; st.head.vy -= dy * 70; } });
  YANKS.forEach((t, n) => { if (once(E, 'y' + n, a > t)) { jolt(E.tt, 0.35); st.head.vx += dx * 120; st.head.vy += dy * 120; } });
  if (once(E, 'gulp', a > S.sink + 0.25)) { jolt(Math.PI / 2, -0.5); ripple(c.x + dx * BALL_R, c.y + dy * BALL_R, 0.6); }
  if (once(E, 'pop', a > S.pop)) { jolt(-Math.PI / 2, 0.8); ripple(c.x, c.y - BALL_R, 0.8); st.face.surprise = 0.8; }
  const held = ramp(a, S.caught, 0.2) * (1 - ramp(a, S.pop - 0.1, 0.2)); // straining, then holding it down
  ball.squint = 0.45 * held + 0.2 * held * ramp(a, S.gone, 0.2);
}

/** A point d px from the ball's center toward (dx, dy, dz): under the skin, or just off it. */
function skin(dx, dy, dz, d) {
  const c = ballCenter(), l = Math.hypot(dx, dy, dz) || 1;
  return [c.x + (dx / l) * d, c.y + (dy / l) * d, (dz / l) * d];
}

// ---------- it eats the cursor ----------
// The clock's act, done the ball's way. The window can't take the real cursor, so it hides it for a moment and a
// drawn arrow stands in (setCursorHidden, showFake in clock.js): a tendril grabs it, it is swallowed as a lump that
// slides down one side, and it is burped back out of the top, landing exactly where the real cursor is.

const GOBBLE_AFTER = 4.5; // s a cursor must sit still in the tendrils' reach before they grab it
const GOBBLE = { grab: 0.5, pull: 0.6, gulp: 1.5, burp: 3.3, spit: 4.1, land: 4.8, done: 5.1 }; // s from its start

/** Counts how long a cursor has sat still in reach; once per visit, it is grabbed. */
function gobbleIdle(dt) {
  const E = ball.eat;
  if (E.on) { gobbleFrame(); return; }
  const near = st.mode === 'ball' && st.tend.x > 0.8 && !st.menus && !telling() && !update.on;
  if (st.tend.x < 0.05) E.fed = false; // a cursor parked in reach isn't eaten twice: it has to leave and come back
  E.still = near && !st.pointer && !ball.ev && st.speed < 160 ? E.still + dt : 0;
  if (habits.eatCursor && !habits.floats && !E.fed && E.still > GOBBLE_AFTER && st.t > E.next) {
    const c = ballCenter();
    Object.assign(E, { on: true, t0: st.t, mx: st.mouse.x, my: st.mouse.y, side: st.mouse.x < c.x ? -1 : 1, fired: {} });
  }
}

/** Ends the act, finished or cut short: the real cursor comes back. */
function gobbleStop() {
  Object.assign(ball.eat, { on: false, fed: true, still: 0, next: st.t + EAT_COOL });
  setCursorHidden(false);
}

/** One frame of the act: the grab, the pull, the lump going down and coming back up, the spit and the landing. */
function gobbleFrame() {
  const E = ball.eat, A = GOBBLE, age = st.t - E.t0, m = st.mouse, c = ballCenter(), sd = E.side;
  const moved = Math.hypot(m.x - E.mx, m.y - E.my) > 30; // moving the mouse (or clicking) takes the cursor back
  if (age > A.done || ((moved || st.mode !== 'ball' || st.pointer) && age < A.done)) { gobbleStop(); return; }
  const tx = E.mx + 5, ty = E.my + 8; // the middle of the arrow, so the fist covers all of it
  const dx = tx - c.x, dy = ty - c.y, gap = Math.hypot(dx, dy) || 1, ux = dx / gap, uy = dy / gap;
  const rx = c.x + ux * BALL_R * 0.75, ry = c.y + uy * BALL_R * 0.75; // where the middle tendril roots
  let lump = [0, 0, 0, 0];
  if (age < A.gulp) { // lunge onto it (the shader stops a tendril 8 px short of where the eyes look), grab, pull in
    st.look.x = tx + ux * 8; st.look.y = ty + uy * 8; st.look.vx = st.look.vy = 0;
    const p = s01((age - A.pull) / (A.gulp - A.pull)), x = rx + (tx - rx) * (1 - p), y = ry + (ty - ry) * (1 - p);
    st.tend.x = 1 - p; st.tend.v = 0;
    if (age > A.grab) {
      setCursorHidden(true);
      lump = [x, y, 0, 10 * ramp(age, A.grab, 0.1) * (1 - 0.4 * p)]; // a fist of goo round it
      showFake(x - 5, y - 8, 12 * Math.sin(age * 9) * p, 1 - 0.3 * p);
    }
  } else {
    st.tend.x = 0; st.tend.v = 0;
    showFake(null);
    const rl = 10 * LUMP, deep = BALL_R - rl + LUMP_OUT;
    if (age < A.burp - 0.4) { // swallowed: a lump slides down the cursor's side, chewed on the way
      const u = ramp(age, A.gulp, 1.2);
      lump = [...skin(ux + (sd * 0.6 - ux) * u, uy + (0.8 - uy) * u, 0.45 - 0.15 * u, deep), rl * (1 - ramp(age, A.burp - 0.8, 0.4))];
      ball.squint = 0.35;
    } else if (age < A.spit) { // the burp: a bubble rises up the other side to the top
      const u = ramp(age, A.burp, A.spit - A.burp - 0.05);
      lump = [...skin(-sd * 0.85 * (1 - u ** 3), 0.72 - 1.72 * u, 0.3 - 0.05 * u, deep), rl * 0.9 * ramp(age, A.burp, 0.25)];
    } else if (age < A.land) { // spat out of the top in an arc, spinning, landing on the real cursor
      const q = (age - A.spit) / (A.land - A.spit), sx = c.x - 5, sy = c.y - BALL_R - 8;
      const x = sx + (m.x - sx) * q, y = sy + (m.y - sy) * q - 70 * 4 * q * (1 - q);
      showFake(x, y, -540 * (1 - q) ** 2, 0.6 + 0.4 * q);
      lump = [x + 5, y + 8, 0, 9 * (1 - s01(q / 0.5))]; // a gob of goo flies with it and thins away
      st.look.x = x; st.look.y = y; // the eyes follow it
    } else showFake(m.x, m.y, 0, 1 + 0.18 * Math.sin(Math.PI * (age - A.land) / (A.done - A.land))); // a little bounce
  }
  ball.lump.set(lump);
  if (once(E, 'gulp', age > A.gulp)) { jolt(Math.atan2(uy, ux), -0.6); ripple(rx, ry, 0.4); }
  if (once(E, 'chew', age > A.gulp + 0.5)) jolt(Math.PI / 2, 0.3);
  if (once(E, 'chew2', age > A.gulp + 0.9)) jolt(Math.PI / 2, -0.3);
  if (once(E, 'spit', age > A.spit)) { jolt(-Math.PI / 2, 0.8); ripple(c.x, c.y - BALL_R, 0.7); st.face.surprise = 0.8; }
}

/** Shows the mimic's name under it, the way Windows labels a desktop icon. */
function mimicLabel() {
  const el = document.getElementById('mimic-label'), o = Math.round(ball.label * 100) / 100;
  if (!el || (o === 0 && el.style.opacity === '0')) return;
  const name = ICONS[ball.icon] || ''; // the frog has none
  if (el.textContent !== name) el.textContent = name;
  const c = ballCenter();
  el.style.opacity = String(o);
  el.style.transform = `translate(${ANCHOR.x + c.x}px, ${ANCHOR.y + c.y + 80}px) translateX(-50%)`;
}

/** Runs the event under way, or starts one now and then while the ball sits idle. */
function eventIdle(calm) {
  ball.stretch = ball.nap = ball.squint = ball.tuck = ball.mimic = ball.label = ball.sink = ball.sleep = ball.roll = 0;
  ball.zzz.fill(0); ball.shock.fill(0);
  ball.hold.w = 0; ball.hold.r = 1; ball.lump[3] = 0;
  ball.split.fill(0);
  ball.fling.fill(0);
  ball.crit.fill(0); ball.cface[3] = 0; ball.coil.fill(0);
  const E = ball.ev;
  if (!E) { if (calm && st.t > ball.nextEv) startEvent(pickEvent()); return; }
  const a = st.t - E.t0, m = st.mouse, c = ballCenter();
  const gap = Math.hypot(m.x - c.x, m.y - c.y), near = gap < WAKE_NEAR && st.speed > 60;
  // A mimic holds until a cursor comes near it, but not the one that right-clicked it until that one has left once.
  if (gap > MIMIC_NEAR + 20) E.armed = true;
  const poke = E.name === 'mimic' ? E.armed && gap < MIMIC_NEAR : st.dent.x > 0.1;
  if (E.end < 0 && (st.mode !== 'ball' || st.pointer || poke || (E.name === 'nap' && near) || a > E.dur)) {
    E.end = st.t;
    E.bored = a > E.dur; // nobody came: a mimic gives up calmly instead of being caught out
  }
  const out = E.end < 0 ? 0 : (st.t - E.end) / (E.name === 'nap' ? WAKE : E.name === 'mimic' ? MIMIC_OUT : WRAP_UP); // 0 to 1 easing out
  const k = E.end >= 0 && a <= E.dur && E.name !== 'mimic' ? 1 - s01(out) : 1; // cut short: all eases back (a mimic flows back itself)
  if (E.name === 'nap' && E.end >= 0) wake(E, 1 - s01(out));
  else {
    (({ split, shake, nap, mimic, snack, frog })[E.name] || ACTS[E.name].run)(E, a, k);
    if (k < 1) {
      ball.stretch *= k; ball.squint *= k; ball.nap *= k; ball.sink *= k; ball.shock[0] *= k; ball.shock[1] *= k; // a sound hit's puddle gathers back up
      ball.split[0] *= k;
      for (let i = 3; i < 16; i += 4) ball.fling[i] *= k;
      ball.mimic *= k; ball.tuck *= k; ball.label *= k * k;
      ball.hold.w *= k; ball.hold.r = 1 - (1 - ball.hold.r) * k; ball.lump[3] *= k; // a snack cut short grows back
      ball.crit[0] *= k; ball.crit[1] *= k; ball.cface[3] *= k; ball.coil[3] *= k; ball.coil[5] *= k;
      E.up ??= ball.roll > Math.PI ? 2 * Math.PI : 0; // a roll cut short finishes or rocks back, whichever was nearer (decided once)
      ball.roll = E.up + (ball.roll - E.up) * k;
    }
  }
  // Ran its full length: done (a nap still wakes, and a mimic that gave up still flows back, on their own time).
  if (out >= 1 || (E.end >= 0 && a > E.dur && E.name !== 'nap' && E.name !== 'mimic')) {
    ball.ev = null;
    ball.nextEv = st.t + anyIn(habits.gap);
  }
}

/** Weight, breath, glances, blobs and events, every frame. Moving, the heavy bottom swings the other way and sloshes. */
function ballFrame(dt, reduced) {
  blobFrame(dt, reduced); // st.t stands still under reduced motion, so the blobs hold still too
  if (reduced) {
    Object.assign(ball.heavy, { x: 0, y: 1, vx: 0, vy: 0 });
    ball.breath = 0;
    ball.ev = null;
    eventIdle(false); // clears what the events drive
    mimicLabel();
    if (ball.eat.on) gobbleStop(); // never leave the cursor hidden
    return;
  }
  const sway = 0.22 * Math.sin(st.t * 0.31) * Math.sin(st.t * 0.17 + 1); // getting comfortable, side to side
  const vx = (st.body.vx + st.head.vx) / 2, vy = (st.body.vy + st.head.vy) / 2;
  // Rising, the weight drags behind; falling, it lightens (free fall), so a drop lands and only then sags.
  spring2(ball.heavy, clamp(sway - vx * 0.003, -0.9, 0.9), clamp(1 - vy * 0.002, 0.3, 1.8), 38, 4.5, dt);
  ball.breath = BREATH_AMP * Math.sin(st.t * BREATH_RATE);
  const calm = st.mode === 'ball' && st.w[0] > 0.99 && !st.pointer && st.tend.x < 0.05 && st.dent.x < 0.05 && !ball.eat.on && !telling() && !pet.leg && !update.on;
  ball.calm = calm && !ball.ev && ball.chase.i < 0 && !ball.drip.on; // free to climb something (pet.js)
  eventIdle(calm && ball.chase.i < 0 && !ball.drip.on); // no rare event starts mid-chase or mid-drip
  chaseIdle(calm);
  dripIdle(calm);
  moodEyes(dt);
  gobbleIdle(dt);
  mimicLabel();
  ball.breath += ball.stretch;
  gazeIdle();
}
