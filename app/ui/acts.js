// More of the ball's rare events (ball.js runs them through ACTS): the bouncing drop, peekaboo, the bubble burp,
// the roll and the honey coil. Loaded after ball.js and before goo.js; shares their state and helpers.
'use strict';

// ---------- the bouncing drop ----------
// A blob swims up over its head and drops onto it. Like a real drop landing on a pool, only part of it merges: a
// smaller drop pops back up, lands, half merges again, smaller each time, till the last one melts in. Then the blob
// grows back out of the top and swims home.
const BOUNCE = { lift: 0.8, drop: 1.25 }; // s: up over its head, then let go
const BOUNCE_G = 900;                     // px/s/s: gravity, slowed so each bounce reads
const BOUNCE_H = [70, 34, 16, 7];         // px: the first fall, then each smaller drop's hop
const BOUNCE_R = [1, 0.62, 0.4, 0.25];    // the drop's size after each landing
const BOUNCE_TOUCH = 0.1;                 // s each landing sits before the rest pops back up
const BOUNCE_BIG = 1.5;                   // it gathers itself up this much bigger to drop, so the drop reads

/** The blob riding highest, in front rather than behind: the one to drop. */
function topBlob() {
  const up = (i) => ball.blob[i * 4 + 1] - 0.3 * ball.blob[i * 4 + 2];
  let best = 0;
  for (let i = 1; i < BLOBS; i++) if (up(i) < up(best)) best = i;
  return best;
}

/** Where the drop is t s after it was let go: [px above its resting place, size, landing number or -1 once gone]. */
function hops(t) {
  const g = BOUNCE_G, fall = Math.sqrt((2 * BOUNCE_H[0]) / g);
  if (t < fall) return [BOUNCE_H[0] - 0.5 * g * t * t, 1, 0];
  t -= fall;
  for (let k = 1; k < BOUNCE_H.length; k++) {
    if (t < BOUNCE_TOUCH) return [0, BOUNCE_R[k - 1] + (BOUNCE_R[k] - BOUNCE_R[k - 1]) * s01(t / BOUNCE_TOUCH), k];
    t -= BOUNCE_TOUCH;
    const v = Math.sqrt(2 * g * BOUNCE_H[k]), T = (2 * v) / g;
    if (t < T) return [v * t - 0.5 * g * t * t, BOUNCE_R[k], 0];
    t -= T;
  }
  const melt = 0.18, last = BOUNCE_R[BOUNCE_R.length - 1];
  return t < melt ? [-4 * t / melt, last * (1 - s01(t / melt)), BOUNCE_H.length] : [0, 0, -1];
}

function bounce(E, a) {
  const c = ballCenter(), i = E.blob, r0 = BLOB_R[i], h = ball.hold, top = c.y - BALL_R;
  E.g = E.g || [ball.blob[i * 4], ball.blob[i * 4 + 1], ball.blob[i * 4 + 2]]; // where it was when it set off
  const sit = (s) => top - r0 * s * 0.7; // resting on its crown, sunk in a little
  let x = c.x, y, z = 0, s = 1, landed = 0;
  if (a < BOUNCE.lift) {
    const u = s01(a / BOUNCE.lift);
    x = E.g[0] + (c.x - E.g[0]) * u; y = E.g[1] + (sit(BOUNCE_BIG) - BOUNCE_H[0] - E.g[1]) * u; z = E.g[2] * (1 - u); s = 1 + (BOUNCE_BIG - 1) * u;
  } else if (a < BOUNCE.drop) s = BOUNCE_BIG, y = sit(s) - BOUNCE_H[0] - 3 * Math.sin((Math.PI * (a - BOUNCE.lift)) / (BOUNCE.drop - BOUNCE.lift));
  else {
    const [up, size, k] = hops(a - BOUNCE.drop);
    s = size * BOUNCE_BIG; y = sit(s) - up; landed = k;
    if (k < 0) { // all merged: after a beat the blob grows back out of the top
      E.back = E.back || a;
      const u = ramp(a, E.back + 0.3, 0.35);
      [x, y, z] = skin(0, -1, 0.25, BALL_R + r0 * 0.8 * u); s = u;
    }
  }
  const home = E.back ? ramp(a, E.back + 0.8, 1.2) : 0; // then lets it swim back into its orbit
  Object.assign(h, { i, x, y, z, r: s * (1 - home) + home, w: ramp(a, 0, 0.12) * (1 - home) });
  if (landed > 0 && once(E, 'land' + landed, true)) {
    const p = BOUNCE_R[landed - 1];
    jolt(Math.PI / 2, -0.35 * p); ripple(c.x, top, 0.55 * p);
  }
  if (!E.back) Object.assign(ball.gaze, { x: x - c.x, y: y - c.y, next: st.t + 0.4 }); // eyes on the drop
}

// ---------- peekaboo ----------
// It sinks flat into a puddle like the nap, but awake: just its eyes on the low dome, looking one way, then the
// other, then at you, before it pops back up.
const PEEK = { down: 1.1, up: 4.6, len: 5.6 }; // s: sunk by, rising from, back up by
const PEEK_LOOKS = [[1.6, 0, 0], [2.5, -300, 10], [3.4, 300, 10], [99, 0, 20]]; // [until s, gaze x, gaze y]

function peek(E, a) {
  const fin = ramp(a, 0, PEEK.down), fout = 1 - ramp(a, PEEK.up, PEEK.len - PEEK.up);
  ball.nap = fin * fout * fout; ball.sink = fin * fout;
  ball.squint = 0.2 * ball.sink; // eyes open, a little narrowed: it is watching
  ball.stretch = 0.18 * Math.sin(Math.PI * (1 - fout)); // rising past round, like waking
  const [, gx, gy] = PEEK_LOOKS.find(([until]) => a < until);
  Object.assign(ball.gaze, { x: gx, y: gy, next: st.t + 0.5 });
  if (once(E, 'duck', true)) jolt(Math.PI / 2, -0.7);
  if (once(E, 'pop', a > PEEK.len - 0.3)) { jolt(Math.PI / 2, 0.8); st.face.surprise = 0.7; }
}

// ---------- the bubble burp ----------
// A bubble rises inside it as a lump, wobbling up its front, squeezes out of the top on a neck, floats up drifting
// and pops into a spray of tiny drops. No mouth: the skin does it all.
const BURP = { rise: 0.4, top: 2.0, pop: 3.9 }; // s: the lump forms, reaches the top, the bubble pops
const BURP_R = 12;                             // px: the bubble
const SPRAY = [-2.5, -1.57, -0.65];            // rad: where the popped bubble's drops fly (up is -PI/2)

function burp(E, a) {
  const c = ballCenter(), R = BALL_R, rl = BURP_R + 1, deep = R - rl + LUMP_OUT;
  if (a < BURP.top + 0.35) { // rising inside, pushing out the skin
    const u = ramp(a, BURP.rise, BURP.top - BURP.rise), sw = 0.25 * Math.sin(a * 5) * (1 - u);
    const p = skin(0.1 + sw, 0.75 - 1.75 * u, 0.1 + 0.5 * (1 - u), deep + 4 * Math.sin(a * 9) * (1 - u));
    ball.lump.set([...p, rl * ramp(a, BURP.rise - 0.2, 0.3) * (1 - ramp(a, BURP.top + 0.05, 0.3))]);
    if (a < BURP.top) Object.assign(ball.gaze, { x: p[0] - c.x, y: p[1] - c.y, next: st.t + 0.4 });
  }
  if (a < BURP.top) return;
  const t = a - BURP.top, born = ramp(t, 0, 0.35), up = Math.max(0, t - 0.2);
  const x = c.x + 14 * Math.sin(t * 1.9), y = c.y - R - 11 * born - 38 * up - 4 * up * up;
  const r = BURP_R * born * (1 + 0.05 * Math.sin(t * 7)) * (1 - ramp(a, BURP.pop, 0.07));
  ball.fling.set([x, y, 0, born < 1 ? r : -r], 0); // on a neck while it squeezes out, then free
  if (a > BURP.pop) { // popped: a spray of tiny drops, falling as they shrink away
    const s = a - BURP.pop;
    SPRAY.forEach((ang, n) => ball.fling.set([x + Math.cos(ang) * 140 * s, y + Math.sin(ang) * 140 * s + 300 * s * s, 0, -5 * (1 - ramp(s, 0.1, 0.4))], (n + 1) * 4));
  } else Object.assign(ball.gaze, { x: x - c.x, y: y - c.y, next: st.t + 0.4 });
  if (once(E, 'burp', true)) { jolt(Math.PI / 2, -0.6); ripple(c.x, c.y - R, 0.6); }
  if (once(E, 'pop', a > BURP.pop)) st.face.surprise = 1;
}

// ---------- the roll ----------
// It leans back, then rolls forward once like a ball: its face goes down, under, round the back and up over the
// top, and it settles with a little rock. The reflections stay put, as on a real glossy ball; only the face turns
// (goo.js adds ball.roll to the eyes' pitch).
const ROLL = { lean: 0.35, turn: 1.6 }; // s: the lean back, the turn

function roll(E, a) {
  const u = clamp01((a - ROLL.lean) / ROLL.turn), e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2; // eased in and out
  const end = a - ROLL.lean - ROLL.turn;
  ball.roll = a < ROLL.lean ? -0.3 * s01(a / ROLL.lean)
    : -0.3 + (2 * Math.PI + 0.3) * e + (end > 0 ? 0.12 * Math.sin(end * 10) * Math.exp(-end * 4) : 0);
  Object.assign(ball.gaze, { x: 0, y: 0, next: st.t + 0.5 });
  if (once(E, 'go', a > ROLL.lean)) jolt(Math.PI / 2, -0.4);
  if (once(E, 'stop', end > 0)) { const c = ballCenter(); jolt(Math.PI / 2, -0.5); ripple(c.x, c.y + BALL_R, 0.5); }
}

// ---------- the honey coil ----------
// It lifts a blob over its head and pours it onto its own crown in a thin stream, which coils as it lands like honey
// on toast (liquid rope coiling). Then the stream breaks, the coils sink in, and the emptied blob fills back up as it
// swims home. The stream and coils are in the mimic's copy of the shader (shaders.js), which draws while it pours.
const COIL = { lift: 0.9, pour: 1.3, stop: 4.0, gone: 4.6 }; // s: lifted by, pouring from, stops, sunk in by
const COIL_HIGH = 105; // px over its crown where it holds the blob
const COIL_PILE = 12;  // px: the coils at their tallest, about three turns

function coil(E, a) {
  const c = ballCenter(), i = E.blob, r0 = BLOB_R[i], h = ball.hold, top = c.y - BALL_R, C = COIL;
  E.g = E.g || [ball.blob[i * 4], ball.blob[i * 4 + 1], ball.blob[i * 4 + 2]];
  const u = s01(a / C.lift), sway = ramp(a, C.lift, 0.5);
  const x = E.g[0] + (c.x + 4 - E.g[0]) * u + 3 * Math.sin(a * 2.3) * sway;
  const y = E.g[1] + (top - COIL_HIGH - E.g[1]) * u + 2 * Math.sin(a * 3.1) * sway;
  // It gathers itself up, empties as it pours, fills back up after, and swims home.
  const s = 1 + 0.4 * u - 0.6 * ramp(a, C.pour, C.stop - C.pour) + 0.2 * ramp(a, C.gone, 0.8), home = ramp(a, C.gone + 0.3, 1.2);
  Object.assign(h, { i, x, y, z: E.g[2] * (1 - u), r: s * (1 - home) + home, w: ramp(a, 0, 0.15) * (1 - home) });
  const land = top + 3, from = y + r0 * s * 0.8; // from under the blob down to its crown
  const pile = COIL_PILE * ramp(a, C.pour + 0.3, 1.2) * (1 - ramp(a, C.stop + 0.1, C.gone - C.stop - 0.1));
  const front = from + (land - from) * ramp(a, C.pour, 0.3) ** 2; // the first of it falling
  const tail = from + (land - from) * ramp(a, C.stop, 0.35) ** 2; // the last of it, once it breaks
  const thick = ramp(a, C.pour, 0.25) * (1 - ramp(a, C.stop + 0.25, 0.1));
  ball.coil.set([x, tail, Math.min(front, land - pile), thick, land, pile, c.x, ramp(a, C.pour + 0.25, 0.15)]);
  Object.assign(ball.gaze, { x: x - c.x, y: (y + top) / 2 - c.y, next: st.t + 0.4 });
  if (once(E, 'lands', a > C.pour + 0.3)) jolt(Math.PI / 2, -0.25);
  if (once(E, 'sunk', a > C.gone)) { jolt(Math.PI / 2, -0.3); ripple(c.x, top, 0.4); }
}

// What ball.js reads: each act's length, how to run it, what to pick when it starts, and whether it needs the
// mimic's copy of the shader (gfx.gooM).
const ACTS = {
  bounce: { dur: 5.5, run: bounce, start: (E) => { E.blob = topBlob(); } },
  peek: { dur: PEEK.len, run: peek },
  burp: { dur: BURP.pop + 0.6, run: burp },
  roll: { dur: ROLL.lean + ROLL.turn + 0.8, run: roll },
  coil: { dur: COIL.gone + 1.6, run: coil, start: (E) => { E.blob = topBlob(); }, gooM: true },
};
