// The clock: the time woven out of goo strands that hang on threads over a small puddle (Blackdrop's body),
// the re-weave when the minute turns, and its idle life. goo.js owns the shared state (st) and draws what
// this builds. This file loads before goo.js, so nothing at its top level touches goo.js.
'use strict';
/* eslint-disable no-unused-vars */

const PUDDLE = { y: 94, rx: 112, ry: 23 }; // center height, half width, half height; px from ANCHOR
const TIME_TOP = -96;       // px from ANCHOR to the top of the digits
// px from ANCHOR to the top of the date: midway between the digits' bottom (about TIME_TOP + 100) and the puddle,
// a touch high because the puddle's sides sag lower than its top.
const DATE_TOP = (TIME_TOP + 100 + PUDDLE.y - PUDDLE.ry) / 2 - 12;
const GLYPH_S = 1.06;       // skeleton units (a 50 x 90 box) to px
const GLYPH_CX = 25 * GLYPH_S;
const CELL = 53, PAIR_GAP = 14, COLON_W = 30; // px: a digit's width, the gap inside the hours or minutes, the colon's room
const STEP = 9;             // px between points along a digit's strand
const STRAND_R = 5;         // px, a digit strand's radius
const DIGIT_PTS = 44;       // most points one digit can use (glyph steps keep every digit under this)
const THREAD_PTS = 7;
const SILK_PTS = 6;
const WEB_GROUPS = 11;      // what the shader culls by: the four digits, the colon, the four feeding threads, the silk left and right
const G_COLON = 4, G_THREADS = 5, G_SILK = 9;
const WEB_PTS = 4 * DIGIT_PTS + 4 + 4 * THREAD_PTS + 4 + 4 * SILK_PTS;
const ANCHOR_OUT = 42, ANCHOR_UP = 44; // px the silk anchors sit out from the time and above it
const FEED_SPEED = 28;      // px/s a swallowed lump travels along a digit's strand
const WEB_PAD = 30;         // px around a group's strands the shader still draws; the clock's halo and shadow end inside it
const WEAVE = 1.1;          // s for a digit to weave out of its thread
const UNWEAVE = 0.45;       // s to pull it back in
const THREAD_UP = 0.35;     // s for a feeding thread to shoot up out of the puddle
const ENTER_DELAY = 0.8;    // s after the clock is picked before the threads shoot: the ball falls, lands and melts in
const DROP_FALL = 0.3;      // s the ball falls under gravity, keeping its shape, before it lands in the puddle's spot
const PACK_MAX = 1.4;       // s at most the puddle spends taking its web back before it gathers into another form
const DRIP_FALL = 0.5;      // s an ambient drop takes to fall into the puddle
const CRAWL_SPEED = 30;     // px/s the baby crawler averages, inching along the web
const LOOSE_LEN = 30;       // px of a stroke's free end that slips loose and dangles
const LOOSE_TIME = 3.4;     // s from slipping loose to being pulled back in
const REACH_R = 150;        // px from the puddle where a cursor that lingers draws out a tentacle
const EAT_AFTER = 5;        // s a cursor must linger near the puddle before the mini goo eats it
const EAT_COOL = 25;        // s before it eats again
// The eating act, in s from its start: lunge, grab, pull in, chew, spit, land, then the head sinks back.
const ACT = { grab: 0.55, pull: 0.8, gulp: 1.6, spit: 2.6, land: 3.3, done: 3.6, end: 4.2 };

// Digit skeletons, one stroke each, in a 50 x 90 box with y down. [x, y, 1] marks a sharp corner.
const GLYPHS = {
  0: { closed: true, pts: [[25, 2], [42, 9], [48, 45], [42, 81], [25, 88], [8, 81], [2, 45], [8, 9]] },
  1: { pts: [[12, 20], [22, 10], [29, 2, 1], [29, 88]] },
  2: { pts: [[4, 22], [12, 7], [27, 2], [43, 10], [46, 28], [36, 46], [4, 88, 1], [48, 88]] },
  3: { pts: [[5, 12], [22, 2], [41, 8], [44, 24], [36, 38], [20, 43, 1], [38, 48], [47, 64], [42, 82], [25, 88], [10, 85], [3, 77]] },
  4: { pts: [[36, 88], [36, 2, 1], [2, 62, 1], [48, 62]] },
  5: { pts: [[45, 3], [10, 3, 1], [6, 41, 1], [22, 34], [39, 38], [47, 56], [44, 77], [28, 88], [12, 86], [3, 78]] },
  6: { pts: [[40, 5], [24, 3], [11, 13], [4, 36], [4, 62], [12, 82], [27, 88], [42, 81], [47, 64], [40, 49], [25, 44], [10, 50], [4, 62]] },
  7: { pts: [[3, 4], [47, 4, 1], [33, 34], [24, 62], [20, 88]] },
  8: { closed: true, pts: [[25, 2], [9, 9], [7, 26], [25, 42], [44, 58], [45, 77], [25, 88], [5, 77], [7, 58], [25, 42], [43, 26], [41, 9]] },
  9: { pts: [[45, 30], [35, 43], [21, 46], [8, 38], [4, 22], [11, 7], [27, 2], [41, 9], [46, 26], [45, 56], [38, 77], [24, 88], [9, 83]] },
};

/** A skeleton as a dense polyline in px (Catmull-Rom), its arc lengths, and the low point its thread feeds. */
function prepGlyph({ pts, closed }) {
  const P = pts.map(([x, y, c]) => ({ x: x * GLYPH_S, y: y * GLYPH_S, c: !!c }));
  const runs = [];
  if (closed) runs.push(P);
  else {
    let run = [P[0]];
    for (let i = 1; i < P.length; i++) {
      run.push(P[i]);
      if (P[i].c) { runs.push(run); run = [P[i]]; }
    }
    if (run.length > 1) runs.push(run);
  }
  const out = [];
  for (const r of runs) {
    const n = r.length;
    const at = (i) => (closed ? r[(i + n) % n] : r[Math.max(0, Math.min(n - 1, i))]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
      for (let k = 0; k < 10; k++) {
        const t = k / 10, t2 = t * t, t3 = t2 * t;
        const f = (p0, p1, p2, p3) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
        out.push([f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y)]);
      }
    }
  }
  const last = closed ? P[0] : P[P.length - 1];
  out.push([last.x, last.y]);
  const s = [0];
  for (let i = 1; i < out.length; i++) s.push(s[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  const L = s[s.length - 1], maxY = Math.max(...out.map((p) => p[1]));
  let ai = -1;
  out.forEach((p, i) => {
    if (p[1] < maxY - 1.5) return;
    if (ai < 0 || Math.abs(p[0] - GLYPH_CX) < Math.abs(out[ai][0] - GLYPH_CX)) ai = i;
  });
  // Where the corner silk holds on, fixed on the stroke so it glides with the sway instead of hopping between
  // points: the top, and the leftmost and rightmost points of the upper half.
  const ext = (keep, better) => out.reduce((m, p, i) => (keep(p) && (m < 0 || better(p, out[m])) ? i : m), -1);
  const upper = (p) => p[1] < 50;
  const silkU = [ext(() => true, (p, m) => p[1] < m[1]), ext(upper, (p, m) => p[0] < m[0]), ext(upper, (p, m) => p[0] > m[0])].map((i) => s[i]);
  // full: the reach from the feeding point that covers the whole stroke (both ways round a loop meet halfway)
  return {
    pts: out, s, L, sA: s[ai], closed: !!closed, full: closed ? L / 2 : Math.max(s[ai], L - s[ai]),
    step: Math.max(STEP, L / (DIGIT_PTS - 4)), silkU,
  };
}
const glyphs = Object.fromEntries(Object.entries(GLYPHS).map(([k, g]) => [k, prepGlyph(g)]));

/** The point at arc length u along a glyph (wrapping round a loop). */
function pointAt(g, u) {
  const v = g.closed ? ((u % g.L) + g.L) % g.L : Math.max(0, Math.min(g.L, u));
  let lo = 0, hi = g.s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (g.s[mid] <= v) lo = mid; else hi = mid;
  }
  const k = (v - g.s[lo]) / Math.max(g.s[hi] - g.s[lo], 1e-6), a = g.pts[lo], b = g.pts[hi];
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/** Arc positions of the woven part of a glyph: reach px both ways from the feeding point, on a fixed grid so points don't slide. */
function weaveSpan(g, reach) {
  let lo = g.sA - reach, hi = g.sA + reach;
  if (g.closed && hi - lo >= g.L - 0.5) { lo = g.sA - g.L / 2; hi = lo + g.L; }
  if (!g.closed) { lo = Math.max(0, lo); hi = Math.min(g.L, hi); }
  const us = [lo];
  for (let k = Math.floor((lo - g.sA) / g.step) + 1; g.sA + k * g.step < hi - 0.5; k++) {
    const u = g.sA + k * g.step;
    if (u > lo + 0.5) us.push(u);
  }
  us.push(hi);
  return us;
}

/** A feeding thread's radius at h (0 at the puddle, 1 at the digit): thick enough to catch the light, thinnest midway. */
const threadR = (h) => 3 + 2 * (1 - Math.sin(Math.PI * h));
const puddleTop = (x) => PUDDLE.y - PUDDLE.ry * Math.sqrt(Math.max(0, 1 - (x / PUDDLE.rx) ** 2));

const clk = {
  slots: [0, 1, 2, 3].map(() => ({
    ch: '', g: null, x: 0, want: '', wantX: 0, reach: 0, from: 0, t0: -9, phase: 'idle', readyAt: 0,
    thread: 0, top: { x: 0, y: 0, vx: 0, vy: 0 }, drawn: [], th: null,
  })),
  colon: { x: 0, want: 0, a: 0 }, silk: [0, 0], text: '', enterAt: -99,
  drop: { x: 0, y0: 0, y1: 0, t0: -99, grow: 4, landed: true },
  pts: new Float32Array(WEB_PTS * 4), boxes: new Float32Array(WEB_GROUPS * 4), ranges: new Float32Array(WEB_GROUPS * 2),
  secBead: new Float32Array(4), fall: new Float32Array(4), crawl: new Float32Array(8), reach: new Float32Array(4),
  crawler: { on: false, side: 0, si: 0, slot: null, d: 0, t0: -99, u0: 0, dir: 1, legs: [0, 0, 0] },
  loose: { slot: -1, end: 0, t0: -99 }, silkTop: [null, null],
  landed: true, // the dropped ball has landed (goo.js squashes it and ripples the puddle once)
  eat: { on: false, t0: -99, next: 0, mx: 0, my: 0, b0: [0, 0], l0: 0, hide: false, gulped: false, fed: false, chew: 0, squash: 0 },
  grab: new Float32Array(4),
};
const smooth01 = (x) => { const c = clamp01(x); return c * c * (3 - 2 * c); };

/** A point along a feeding thread (h 0 at the puddle, 1 at the digit): [base x, y, top x, y, normal x, y, bow]. */
const threadAt = (th, h) => {
  const b = Math.sin(Math.PI * h) * th[6];
  return [th[0] + (th[2] - th[0]) * h + th[4] * b, th[1] + (th[3] - th[1]) * h + th[5] * b];
};

/** Where a strand point at rest (x, y) sits now: swaying a little. The clock ignores the cursor on purpose: calm and cheap. */
function strandMove(x, y, k, reduced) {
  if (reduced) return [x, y];
  return [x + 1.3 * Math.sin(st.t * 0.8 + y * 0.045 + k * 1.7), y + 1.0 * Math.sin(st.t * 0.63 + x * 0.05 + k)];
}

// ---------- the time ----------

/** Cell left edges for the time: slots 0-1 are the hours (0 stays empty for a one-digit hour), then the colon, then 2-3. */
function layout(h, m) {
  const hs = String(h), two = hs.length > 1;
  let x = -((two ? CELL + PAIR_GAP : 0) + CELL + COLON_W + CELL + PAIR_GAP + CELL) / 2;
  const xs = [x];
  if (two) x += CELL + PAIR_GAP;
  xs[1] = x;
  x += CELL;
  const colon = x + COLON_W / 2;
  x += COLON_W;
  xs[2] = x;
  xs[3] = x + CELL + PAIR_GAP;
  return { chars: [two ? hs[0] : '', hs[hs.length - 1], m[0], m[1]], xs, colon, right: xs[3] + CELL };
}

function tick() {
  const d = new Date();
  const h = d.getHours() % 12 || 12, m = String(d.getMinutes()).padStart(2, '0'), ampm = d.getHours() < 12 ? 'am' : 'pm';
  const text = h + ':' + m;
  $('clock-time').textContent = text + ' ' + ampm;
  $('clock-ampm').textContent = ampm;
  $('d-time').textContent = text; // the edge dock's drawer
  $('d-date').textContent = d.toLocaleDateString('en-US', { weekday: 'short' }) + ' | ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const bar = Object.assign(document.createElement('span'), { className: 'bar', textContent: '|' });
  bar.setAttribute('aria-hidden', 'true');
  $('clock-date').replaceChildren(d.toLocaleDateString('en-US', { weekday: 'long' }), bar, d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }));
  if (text !== clk.text) {
    clk.text = text;
    const L = layout(h, m);
    clk.slots.forEach((s, i) => { s.want = L.chars[i]; s.wantX = L.xs[i]; });
    clk.colon.want = L.colon;
    const [ox, oy] = ORIGINS.clock;
    Object.assign($('clock-ampm').style, { left: L.right + 6 - ox + 'px', top: TIME_TOP + 4 - oy + 'px' });
    $('clock-date').style.top = DATE_TOP - oy + 'px';
  }
  if (d.getMinutes() !== st.lastMin) {
    // The seconds bead has run down the last thread: it lands in the puddle as the digits re-weave.
    if (st.lastMin >= 0 && st.mode === 'clock') ripple(clk.secBead[0], puddleTop(clk.secBead[0]), 0.5);
    st.lastMin = d.getMinutes();
  }
}

/** The clock was picked: the threads shoot once the ball has dropped, then the digits weave left to right. */
function clockEnter() {
  clk.enterAt = st.t;
  clk.landed = false;
  tick();
  clk.slots.forEach((s, i) => { s.readyAt = st.t + ENTER_DELAY + THREAD_UP + 0.14 * i; });
}

/** True once everything the clock wove is back in the puddle: only then may the puddle gather into another form. */
function clockPacked() {
  return clk.slots.every((s) => !s.ch && s.thread < 0.02) && clk.colon.a < 0.02 && clk.silk[0] < 0.03 && clk.silk[1] < 0.03;
}

/** One digit's weave: pulled back into its thread when it has to change, then woven out again from the feeding point. */
function weaveSlot(s, i, dt, reduced) {
  const on = st.mode === 'clock', target = on ? s.want : '';
  if (reduced) {
    Object.assign(s, { ch: target, g: target ? glyphs[target] : null, x: s.wantX, phase: 'idle', thread: target ? 1 : 0 });
    s.reach = s.g ? s.g.full : 0;
  } else {
    if (s.ch && (s.ch !== target || s.x !== s.wantX) && s.phase !== 'out') Object.assign(s, { phase: 'out', from: s.reach, t0: st.t });
    if (s.phase === 'out') {
      const p = clamp01((st.t - s.t0) / (on ? UNWEAVE : UNWEAVE * 0.7));
      s.reach = s.from * (1 - p * p); // lets go slowly, then snaps back in
      if (p >= 1) {
        Object.assign(s, { ch: '', g: null, reach: 0, phase: 'idle' });
        s.readyAt = Math.max(s.readyAt, st.t + 0.08);
      }
    }
    if (!s.ch && target && s.thread > 0.98 && st.t >= s.readyAt) {
      Object.assign(s, { ch: target, g: glyphs[target], x: s.wantX, phase: 'in', t0: st.t, reach: 0 });
    }
    if (s.phase === 'in') {
      const p = clamp01((st.t - s.t0) / WEAVE);
      s.reach = s.g.full * (1 - (1 - p) ** 3);
      if (p >= 1) s.phase = 'idle';
    }
    // The thread shoots up once the ball has dropped, and only pulls back in after its digit is gone.
    const want = on && s.want && st.t > clk.enterAt + ENTER_DELAY + 0.1 * i ? 1 : s.ch ? s.thread : 0;
    s.thread = clamp01(s.thread + Math.sign(want - s.thread) * (dt / THREAD_UP));
  }
  // The thread's top follows the digit's feeding point (or the one about to be woven) with a little lag.
  const g = s.g || glyphs[s.want];
  if (!g) return;
  const [gx, gy] = pointAt(g, g.sA);
  const [tx, ty] = strandMove((s.g ? s.x : s.wantX) + gx, TIME_TOP + gy, i, reduced);
  if (s.thread < 0.02 || reduced) Object.assign(s.top, { x: tx, y: ty, vx: 0, vy: 0 });
  else spring2(s.top, tx, ty, 200, 20, dt);
}

// ---------- the strands the shader draws ----------

/** A point of slot i's digit at arc length u, where the strand is drawn now (loose end and sway included). */
function slotPoint(s, i, u, reduced, lo) {
  let [gx, gy] = pointAt(s.g, u);
  if (lo) [gx, gy] = lo(u, gx, gy);
  return strandMove(s.x + gx, TIME_TOP + gy, i, reduced);
}

/** Fills the strand points (x, y, radius, joined to the point before) and each group's box and range for the shader. */
function buildWeb(dt, reduced) {
  const P = clk.pts, t = st.t;
  let n = 0;
  const push = (x, y, r, link) => {
    if (n >= WEB_PTS) return;
    P[n * 4] = x; P[n * 4 + 1] = y; P[n * 4 + 2] = r; P[n * 4 + 3] = link;
    n += 1;
  };
  const group = (gi, fill) => {
    const start = n;
    fill();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, rm = 0;
    for (let k = start; k < n; k++) {
      x0 = Math.min(x0, P[k * 4]); x1 = Math.max(x1, P[k * 4]);
      y0 = Math.min(y0, P[k * 4 + 1]); y1 = Math.max(y1, P[k * 4 + 1]);
      rm = Math.max(rm, P[k * 4 + 2]);
    }
    const pad = rm + WEB_PAD, B = clk.boxes, b = gi * 4;
    clk.ranges[gi * 2] = start; clk.ranges[gi * 2 + 1] = n;
    if (n > start) { B[b] = x0 - pad; B[b + 1] = y0 - pad; B[b + 2] = x1 + pad; B[b + 3] = y1 + pad; }
    else { B[b] = B[b + 1] = 1e5; B[b + 2] = B[b + 3] = -1e5; }
  };

  clk.slots.forEach((s, i) => group(i, () => {
    s.drawn = [];
    if (!s.g || s.reach < 0.5) return;
    const g = s.g, us = weaveSpan(g, s.reach), weaving = s.phase !== 'idle', lo = looseAt(i);
    us.forEach((u, k) => {
      const [x, y] = slotPoint(s, i, u, reduced, lo);
      // Uneven like real goo, fat where the thread feeds it, and a swallowed lump slowly travels the stroke.
      const feed = reduced ? -1e3 : ((t * FEED_SPEED + i * 90) % (g.L + 160)) - 80, uw = g.closed ? ((u % g.L) + g.L) % g.L : u;
      let r = STRAND_R * (0.82 + 0.18 * Math.sin(u * 0.07 + i * 2.1)) * (1 + 0.32 * Math.exp(-(((uw - feed) / 14) ** 2)))
        + 1.6 * Math.exp(-(((u - g.sA) / 16) ** 2));
      const tip = k === 0 || k === us.length - 1, strokeEnd = !g.closed && (u < 0.5 || u > g.L - 0.5);
      if (tip && weaving && !strokeEnd) r *= 1.45; // the tip being woven bulges with goo
      else if (tip && strokeEnd) r *= 1.2;        // a finished end rounds off in a small drop
      push(x, y, r, k ? 1 : 0);
      s.drawn.push([x, y, u]);
    });
  }));

  const c = clk.colon, colonOn = st.mode === 'clock' && (reduced || st.t > clk.enterAt + ENTER_DELAY + THREAD_UP); // st.t stands still under reduced motion
  c.a = reduced ? (colonOn ? 1 : 0) : clamp01(c.a + (colonOn ? dt * 2.5 : -dt * 5));
  c.x = c.a < 0.02 || reduced ? c.want : c.x + (c.want - c.x) * (1 - Math.exp(-dt * 6));
  group(G_COLON, () => {
    if (c.a < 0.02) return;
    const beat = reduced ? 0 : 1.1 * Math.exp(-((Date.now() / 1000) % 1) * 7); // a small pulse on every second
    [0.33, 0.7].forEach((f, k) => {
      const [x, y] = strandMove(c.x, TIME_TOP + f * 95, 7 + k, reduced), r = (6 + beat) * c.a;
      push(x, y, r, 0);
      push(x, y + 2.5, r * 0.9, 1); // a drop hangs a little
    });
  });

  clk.secBead[3] = 0;
  clk.slots.forEach((s, i) => group(G_THREADS + i, () => { // one group per thread: a pixel pays for the thread near it
    if (s.thread < 0.01) return;
    const e = 1 - (1 - s.thread) ** 2;
    const bx = clamp(s.top.x, -PUDDLE.rx + 16, PUDDLE.rx - 16), by = puddleTop(bx) + 6;
    const tx = bx + (s.top.x - bx) * e, ty = by + (s.top.y - by) * e;
    const len = Math.hypot(tx - bx, ty - by) || 1, nx = -(ty - by) / len, ny = (tx - bx) / len;
    const bow = (i % 2 ? 5 : -5) + (reduced ? 0 : 2.5 * Math.sin(t * 0.9 + i * 1.3)); // silk, not a stem: it curves
    s.th = [bx, by, tx, ty, nx, ny, bow];
    const at = (h) => threadAt(s.th, h);
    for (let k = 0; k < THREAD_PTS; k++) {
      const h = k / (THREAD_PTS - 1), [x, y] = at(h);
      push(x, y, k === THREAD_PTS - 1 && s.thread < 0.99 ? 5.5 : threadR(h), k ? 1 : 0);
    }
    // The seconds: a bead slides down the last digit's thread through the minute and lands as it turns.
    if (i === 3 && s.thread > 0.99 && st.mode === 'clock') {
      const d = new Date(), sec = (d.getSeconds() + d.getMilliseconds() / 1000) / 60, [x, y] = at(1 - sec);
      clk.secBead.set([x, y, 3.6 + 2.6 * sec, 1]);
    }
  }));


  // Silk: the woven time hangs from two splats stuck to the desktop above it, each fanning into its outer digit.
  // The splats come with the colon; a side's silk lets go only while its own digit re-weaves.
  [clk.slots[0].want ? 0 : 1, 3].forEach((si, side) => group(G_SILK + side, () => {
    const s = clk.slots[si], ready = st.mode === 'clock' && s.phase === 'idle' && s.drawn.length > 0;
    clk.silk[side] = reduced ? +ready : clamp01(clk.silk[side] + (ready ? dt * 1.2 : -dt * 4));
    clk.silkTop[side] = null;
    if (c.a < 0.02) return;
    const [x, y] = strandMove(side ? s.wantX + CELL + ANCHOR_OUT : s.wantX - ANCHOR_OUT, TIME_TOP - ANCHOR_UP, 9 + side, reduced);
    push(x, y, 5.5 * c.a, 0);
    push(x + (side ? -3 : 3), y + 1.5, 4.4 * c.a, 1); // a splat, smeared a little
    const v0 = clk.silk[side], v = v0 * v0 * (3 - 2 * v0); // eased: it shoots out and lets go smoothly
    if (v < 0.03 || !s.g) return;
    const [uTop, uLeft, uRight] = s.g.silkU, lo = looseAt(si);
    [uTop, side ? uRight : uLeft].forEach((u, j) => {
      if (j && Math.abs(u - uTop) < 12) return; // one line when the top is also the outer point
      const p = slotPoint(s, si, u, reduced, lo);
      const ex = p[0] + (x - p[0]) * v, ey = p[1] + (y - p[1]) * v; // shot from the digit out to the splat
      if (j === 0) clk.silkTop[side] = [p[0], p[1], u, ex, ey, v]; // the crawler's way down
      for (let k = 0; k < SILK_PTS; k++) {
        const h = k / (SILK_PTS - 1), b = Math.sin(Math.PI * h);
        push(p[0] + (ex - p[0]) * h, p[1] + (ey - p[1]) * h + 6 * b * v, 0.8 + 1.1 * (1 - b), k ? 1 : 0);
      }
    });
  }));
}

// ---------- idle life ----------

/** A stroke end that has slipped loose: its last LOOSE_LEN px hang from where it let go and swing, then get pulled back. */
function looseAt(i) {
  const L = clk.loose, s = clk.slots[i], age = st.t - L.t0;
  if (L.slot !== i || age > LOOSE_TIME || s.phase !== 'idle') return null;
  const back = clamp01((age - LOOSE_TIME + 0.7) / 0.7);
  const a = age < 0.4 ? 1 - (1 - age / 0.4) ** 3 : 1 - back * back * (3 - 2 * back);
  const ua = L.end ? s.g.L - LOOSE_LEN : LOOSE_LEN, [ax, ay] = pointAt(s.g, ua);
  const sw = 0.6 * Math.exp(-1.1 * age) * Math.sin(4.2 * age + 0.5) * (L.end ? 1 : -1) + 0.06 * Math.sin(st.t * 1.7);
  return (u, gx, gy) => {
    const k = L.end ? u - ua : ua - u;
    if (k <= 0) return [gx, gy];
    const w = a * Math.min(1, k / 8), len = k * 1.15; // goo stretches a little as it hangs
    return [gx + (ax + Math.sin(sw) * len - gx) * w, gy + (ay + Math.cos(sw) * len - gy) * w];
  };
}

/** Now and then the free end of an open stroke slips loose (never while the crawler is out). */
function looseIdle(on) {
  if (!on || st.t < st.nextLoose || clk.crawler.on) return;
  st.nextLoose = st.t + 28 + Math.random() * 30;
  const open = [0, 1, 2, 3].filter((i) => clk.slots[i].g && !clk.slots[i].g.closed && clk.slots[i].phase === 'idle');
  if (!open.length) return;
  const i = open[Math.floor(Math.random() * open.length)], g = clk.slots[i].g;
  Object.assign(clk.loose, { slot: i, end: g.sA < g.L / 2 ? 1 : 0, t0: st.t }); // the end away from the thread
}

/** Where the crawler is at a distance along its way: [x, y, radius of the strand under it]. */
function crawlAt(C, dist) {
  const s = C.slot, [l1, l2, l3] = C.legs;
  if (dist < l1) { // down the silk from the splat
    const k = clk.silkTop[C.side];
    if (!k) return null;
    const h = 1 - dist / l1;
    return [k[0] + (k[3] - k[0]) * h, k[1] + (k[4] - k[1]) * h + 6 * Math.sin(Math.PI * h) * k[5], 1.5];
  }
  if (dist < l1 + l2) { // along the digit to where its thread feeds it
    const [gx, gy] = pointAt(s.g, C.u0 + C.dir * (dist - l1));
    return [...strandMove(s.x + gx, TIME_TOP + gy, C.si, false), 5];
  }
  const h = Math.max(0, 1 - (dist - l1 - l2) / l3);
  return [...threadAt(s.th, h), threadR(h)]; // down the thread into the puddle
}

/** The baby crawler: now and then a small blob comes out of a silk splat and inches down the silk, along the digit
 *  and down its thread into the puddle. */
function crawlIdle(dt, on) {
  const C = clk.crawler, out = clk.crawl;
  out[3] = 0;
  if (!C.on) {
    const looseOut = clk.loose.slot >= 0 && st.t - clk.loose.t0 < LOOSE_TIME;
    if (!on || st.t < st.nextCrawl || looseOut || new Date().getSeconds() > 44) return; // done before the minute turns
    st.nextCrawl = st.t + 50 + Math.random() * 40;
    const side = Math.random() < 0.5 ? 0 : 1, k = clk.silkTop[side];
    const si = side ? 3 : clk.slots[0].want ? 0 : 1, s = clk.slots[si];
    if (!k || !s.g || !s.th || s.phase !== 'idle' || clk.silk[side] < 0.99) return;
    let du = s.g.sA - k[2];
    if (s.g.closed) du = (((du % s.g.L) + s.g.L * 1.5) % s.g.L) - s.g.L / 2; // the short way round a loop
    Object.assign(C, {
      on: true, side, si, slot: s, d: 0, t0: st.t, u0: k[2], dir: Math.sign(du) || 1,
      legs: [Math.hypot(k[3] - k[0], k[4] - k[1]), Math.abs(du), Math.hypot(s.th[2] - s.th[0], s.th[3] - s.th[1])],
    });
    return;
  }
  const s = C.slot, age = st.t - C.t0, [l1, l2, l3] = C.legs, w = age * 7.5; // w: the inching rhythm, a push then a rest
  if (st.mode !== 'clock' || s.phase !== 'idle') { C.on = false; return; }
  C.d += dt * CRAWL_SPEED * (1 - Math.cos(w));
  if (C.d >= l1 + l2 + l3) { C.on = false; ripple(s.th[0], puddleTop(s.th[0]), 0.3); return; }
  const head = crawlAt(C, C.d), tail = crawlAt(C, Math.max(0, C.d - 5 - 3 * Math.sin(w))), ahead = crawlAt(C, C.d + 2);
  if (!head || !tail || !ahead) { C.on = false; return; }
  // It rides on top of the strand: offset along the normal that points up (outward on an upright stroke).
  let nx = head[1] - ahead[1], ny = ahead[0] - head[0];
  const l = Math.hypot(nx, ny) || 1, cx = s.x + GLYPH_CX;
  nx /= l; ny /= l;
  if (Math.abs(ny) > 0.3 ? ny > 0 : nx * (head[0] - cx) < 0) { nx = -nx; ny = -ny; }
  const grow = Math.min(1, age / 0.5), off = head[2] + 4;
  out.set([head[0] + nx * off, head[1] + ny * off, 9 * grow, 1, tail[0] + nx * off, tail[1] + ny * off, 7 * grow, 1]);
}

/** A cursor that lingers near the puddle draws out a tentacle that snakes toward it and sways just short of it. */
function reachIdle(dt, reduced) {
  const m = st.mouse, a = Math.atan2((m.y - PUDDLE.y) / PUDDLE.ry, m.x / PUDDLE.rx);
  const bx = 0.85 * PUDDLE.rx * Math.cos(a), by = PUDDLE.y + 0.5 * PUDDLE.ry * Math.sin(a), dist = Math.hypot(m.x - bx, m.y - by);
  const near = st.mode === 'clock' && st.w[3] > 0.9 && !st.pointer && dist > 34 && dist < REACH_R + 30;
  st.reachCalm = near && !st.menus && st.speed < 160 ? st.reachCalm + dt : 0;
  if (!near) clk.eat.fed = false; // once per visit: a parked cursor isn't eaten again until it leaves and comes back
  if (!reduced && habits.eatCursor && !clk.eat.on && !clk.eat.fed && st.reachCalm > EAT_AFTER && st.t > clk.eat.next) eatStart();
  if (clk.eat.on) { eatFrame(); return; }
  clk.grab[3] = 0;
  clk.grab[2] *= Math.exp(-dt * 14); // a fist left by a cut-short act melts away
  const want = !reduced && st.reachCalm > CURIOUS_AFTER ? 1 : 0;
  spring(st.reach, want, want ? 12 : 90, want ? 6 : 18, dt); // grows slowly, whips back fast
  if (st.reach.x < 0.02) Object.assign(st.reachTo, { x: m.x, y: m.y, vx: 0, vy: 0 });
  else spring2(st.reachTo, m.x, m.y, 30, 8, dt); // a soft lag: the tip sways after the cursor
  const tx = st.reachTo.x - bx, ty = st.reachTo.y - by;
  clk.reach.set([bx, by, Math.atan2(ty, tx), clamp(Math.hypot(tx, ty) - 24, 0, REACH_R) * clamp01(st.reach.x)]);
}

/** The goo head that rises out of the puddle: center, radius and how far up it is (0 to about 1.2). */
const peekHead = () => {
  const k = clamp(st.peek.x, 0, 1.25), grow = clamp01(k / 0.45);
  return {
    x: st.peekX.x, y: PUDDLE.y - PUDDLE.ry + 6 - 24 * k + 1.5 * k * Math.sin(st.t * 2.1), r: 26 * grow * (2 - grow) * (1 + clk.eat.chew), a: k,
    stretch: clamp(st.peek.v * 0.12 + clk.eat.squash, -0.3, 0.35), // taller while rising fast, squashed as it lands
  };
};

/** Point and outward normal just under the puddle's top skin, a from 0 (left end) to 1 (right end). */
function puddlePoint(a) {
  const th = Math.PI * (1.08 + 0.84 * a);
  const nx = Math.cos(th) / PUDDLE.rx, ny = Math.sin(th) / PUDDLE.ry, l = Math.hypot(nx, ny);
  return { x: PUDDLE.rx * Math.cos(th) - (2 * nx) / l, y: PUDDLE.y + PUDDLE.ry * Math.sin(th) - (2 * ny) / l, nx: nx / l, ny: ny / l };
}

/** Sends a free feeler out of one end of the puddle (the middle is busy with threads). */
function spawnFeeler() {
  const f = st.feelers.find((x) => st.t - x.t0 > x.dur);
  if (!f) return;
  const r = puddlePoint(Math.random() < 0.5 ? Math.random() * 0.22 : 0.78 + Math.random() * 0.22);
  const head = peekHead();
  if (head.a > 0.3 && Math.hypot(r.x - head.x, r.y - head.y) < 50) return; // a feeler out of the head reads as a horn
  if (Math.hypot(r.x - BEADS.clock[0], r.y - BEADS.clock[1]) < 30) return; // keep clear of the collapse droplet
  Object.assign(f, {
    x: r.x, y: r.y, t0: st.t, dur: 5.5 + Math.random() * 2.5, curl: Math.random() < 0.5 ? -1 : 1, done: false,
    ang: Math.atan2(r.ny, r.nx), len: 34 + Math.random() * 30,
  });
}

/** Now and then a drop gathers under a low strand, falls into the puddle and leaves a ring. */
function dropIdle(on) {
  const d = clk.drop, age = st.t - d.t0;
  if (!d.landed && age > d.grow + DRIP_FALL * 0.85) { d.landed = true; ripple(d.x, d.y1, 0.25); }
  const ph = age < d.grow ? (0.6 * age) / d.grow : 0.6 + (0.4 * (age - d.grow)) / DRIP_FALL;
  clk.fall.set([d.x, d.y0, d.y1, st.mode === 'clock' ? ph : 0]);
  if (!on || st.t < st.nextDrip || age < d.grow + DRIP_FALL) return;
  st.nextDrip = st.t + 14 + Math.random() * 10;
  const spots = clk.slots.filter((s) => s.phase === 'idle').flatMap((s) => s.drawn.filter((p) => p[1] > TIME_TOP + 55
    && Math.abs(p[0]) < PUDDLE.rx - 12 && Math.abs(p[0] - s.top.x) > 14));
  if (!spots.length) return;
  const p = spots[Math.floor(Math.random() * spots.length)];
  Object.assign(d, { x: p[0], y0: p[1] + 2, y1: puddleTop(p[0]) + 4, t0: st.t, grow: 3 + Math.random() * 2, landed: false });
}

// ---------- the mini goo eats the cursor ----------
// The widget can't take the real cursor, so it hides it for a moment and a drawn arrow under the goo stands in:
// the goo covers it, so it looks swallowed, and it's spat back out exactly where the real cursor is.

/** Hides the real cursor (the window takes the mouse so it can) or brings it back, with the drawn arrow. */
function setCursorHidden(on) {
  const E = clk.eat;
  if (E.hide === on) return;
  E.hide = on;
  $('root').style.cursor = on ? 'none' : '';
  // A cursor style change alone waits for the mouse to move (Chromium, WebView2); a layer appearing under a still
  // mouse makes the browser re-check what it is over, and so the cursor, at once.
  $('cursorveil').style.display = on ? 'block' : 'none';
  if (!on) $('fakecur').style.display = 'none';
  updateClickThrough(ANCHOR.x + st.mouse.x, ANCHOR.y + st.mouse.y);
}

/** Puts the drawn arrow's tip at (x, y) from ANCHOR, turned and scaled about its tip; null hides it. */
function showFake(x, y, rot, scale) {
  const el = $('fakecur');
  el.style.display = x === null ? 'none' : 'block';
  if (x !== null) el.style.transform = `translate(${ANCHOR.x + x - 1}px,${ANCHOR.y + y - 1}px) rotate(${rot}deg) scale(${scale})`;
}

function eatStart() {
  const E = clk.eat;
  Object.assign(E, { on: true, t0: st.t, mx: st.mouse.x, my: st.mouse.y, b0: [clk.reach[0], clk.reach[1]], l0: clk.reach[3], gulped: false });
  st.peekAt = clamp(st.mouse.x, -55, 55); // the head pops up on the cursor's side
  st.peekUntil = st.t + ACT.done;
}

/** Ends the act, finished or cut short: the cursor comes back and the head sinks. */
function eatStop() {
  const E = clk.eat;
  Object.assign(E, { on: false, fed: true, chew: 0, squash: 0, next: st.t + EAT_COOL });
  setCursorHidden(false);
  st.reachCalm = 0;
  st.peekUntil = Math.min(st.peekUntil, st.t + 0.3);
}

/** One frame of the act: the tentacle out of the head, the goo fist, the drawn arrow and the chewing head. */
function eatFrame() {
  const E = clk.eat, age = st.t - E.t0, m = st.mouse, G = clk.grab, h = peekHead();
  const moved = Math.hypot(m.x - E.mx, m.y - E.my) > 30; // moving the mouse takes the cursor back
  if (age > ACT.end || ((moved || st.mode !== 'clock') && age < ACT.done)) { eatStop(); return; }
  const tx = m.x + 5, ty = m.y + 8; // the middle of the arrow, so the fist covers all of it
  const dx = tx - h.x, dy = ty - h.y, dist = Math.hypot(dx, dy) || 1, ux = dx / dist, uy = dy / dist;
  const b = smooth01(age / 0.4); // the tentacle's root slides from the puddle edge onto the rising head
  const bx = E.b0[0] + (h.x + ux * h.r * 0.5 - E.b0[0]) * b, by = E.b0[1] + (h.y + uy * h.r * 0.5 - E.b0[1]) * b;
  const far = Math.hypot(tx - bx, ty - by);
  let len = 0, fist = 0;
  E.chew = 0; E.squash = 0;
  if (age < ACT.grab) len = E.l0 + (far - E.l0) * smooth01(age / ACT.grab); // the lunge
  else if (age < ACT.gulp) { // grab, then pull it in
    setCursorHidden(true);
    const p = smooth01((age - ACT.pull) / (ACT.gulp - ACT.pull));
    len = far * (1 - p);
    fist = 13 * smooth01((age - ACT.grab) / (ACT.pull - ACT.grab)) * (1 - 0.35 * p);
    showFake(bx + (tx - bx) * (1 - p) - 5, by + (ty - by) * (1 - p) - 8, 12 * Math.sin(age * 9) * p, 1 - 0.3 * p);
  } else if (age < ACT.spit) { // gulp and chew
    if (!E.gulped) { E.gulped = true; ripple(h.x, h.y, 0.35); }
    showFake(null);
    const c = (age - ACT.gulp) * 11;
    E.chew = 0.08 * Math.abs(Math.sin(c));
    E.squash = 0.12 * Math.sin(c) + 0.2 * Math.exp(-(age - ACT.gulp) * 8); // a big gulp, then chewing
  } else if (age < ACT.land) { // spit: out of the head in an arc, landing on the real cursor
    const q = (age - ACT.spit) / (ACT.land - ACT.spit), sx = h.x, sy = h.y - h.r * 0.3;
    const x = sx + (m.x - sx) * q, y = sy + (m.y - sy) * q - 70 * 4 * q * (1 - q);
    E.squash = -0.25 * Math.exp(-q * 6); // the recoil
    showFake(x, y, -540 * (1 - q) ** 2, 0.6 + 0.4 * q);
    fist = 9 * (1 - smooth01(q / 0.5)); // a gob of goo flies with it and thins away
    G[0] = x + 5; G[1] = y + 8;
  } else { // it lands with a bounce, then the real cursor is back
    const q = clamp01((age - ACT.land) / (ACT.done - ACT.land));
    if (age > ACT.done) setCursorHidden(false); // drawn once more after this, the arrow would stay behind for good
    else showFake(m.x, m.y, 0, 1 + 0.18 * Math.sin(Math.PI * q));
  }
  if (age < ACT.spit) { G[0] = bx + ux * len; G[1] = by + uy * len; }
  G[2] = fist; G[3] = age < ACT.gulp ? 1 : 0;
  st.reach.x = len > 1 ? 1 : 0; st.reach.v = 0;
  clk.reach[0] = bx; clk.reach[1] = by; clk.reach[2] = Math.atan2(uy, ux); clk.reach[3] = len;
}

/** Feelers, drops, the crawler, a loose end, the cursor tentacle and the head peeking out of the puddle. */
function clockIdle(dt, reduced) {
  const on = st.mode === 'clock' && st.w[3] > 0.9 && !reduced;
  if (on && st.t > st.nextFeeler) {
    spawnFeeler();
    st.nextFeeler = st.t + 7 + Math.random() * 6;
  }
  st.feelers.forEach((f) => { // a feeler that slips back in leaves a small ring
    if (!f.done && st.t - f.t0 > f.dur * 0.95) { f.done = true; ripple(f.x, f.y, 0.2); }
  });
  dropIdle(on);
  crawlIdle(dt, on);
  looseIdle(on);
  reachIdle(dt, reduced);
  if (on && st.t > st.nextPeek) {
    st.peekUntil = st.t + 4 + Math.random() * 2;
    st.nextPeek = st.t + 22 + Math.random() * 18;
    st.peekAt = (Math.random() * 2 - 1) * 50;
  }
  const want = on && st.t < st.peekUntil ? 1 : 0, was = st.peek.x;
  spring(st.peek, want, want ? 18 : 24, want ? 7.5 : 6.5, dt);
  spring(st.peekX, st.peekAt, 14, 6.5, dt);
  const top = puddleTop(st.peekX.x);
  if (was < 0.3 && st.peek.x >= 0.3) ripple(st.peekX.x, top, 0.3);
  if (was > 0.3 && st.peek.x <= 0.3) ripple(st.peekX.x, top, 0.45); // the slump back in
}

/** Everything the clock draws, padded for its halo and shadow, as [x0, y0, x1, y1] from ANCHOR; null while it morphs.
 *  goo.js shades only this box, so the GPU skips the empty rest of the window and keeps up with the screen. */
function clockBounds() {
  if (st.w[3] < 0.995 || st.w.some((w, i) => i !== 3 && w > 0.005)) return null;
  // The puddle with room for its feelers, the peeking head and the collapse droplet.
  let x0 = -PUDDLE.rx - 120, y0 = PUDDLE.y - PUDDLE.ry - 110, x1 = PUDDLE.rx + 120, y1 = PUDDLE.y + PUDDLE.ry + 30;
  const add = (a, b, c, d) => { x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d); };
  const B = clk.boxes, R = clk.reach, C = clk.crawl;
  for (let b = 0; b < WEB_GROUPS * 4; b += 4) if (B[b] < B[b + 2]) add(B[b], B[b + 1], B[b + 2], B[b + 3]);
  if (R[3] > 0) add(R[0] - R[3] - 40, R[1] - R[3] - 40, R[0] + R[3] + 40, R[1] + R[3] + 40);
  if (C[3]) add(C[0] - 50, C[1] - 50, C[0] + 50, C[1] + 50);
  const G = clk.grab;
  if (G[2] > 0.5) add(G[0] - G[2] - 50, G[1] - G[2] - 50, G[0] + G[2] + 50, G[1] + G[2] + 50);
  return [x0 - 8, y0 - 8, x1 + 24, y1 + 34]; // the shadow falls 16 right and 26 down
}

/** Everything the clock does in a frame; runs in every form so the web can pull itself back in. */
function clockFrame(dt, reduced) {
  clk.slots.forEach((s, i) => weaveSlot(s, i, dt, reduced));
  buildWeb(dt, reduced);
  clockIdle(dt, reduced);
}
