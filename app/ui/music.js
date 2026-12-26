// The music form's life: lava boiling along the card's top edge that bursts on the beat and throws blobs leaping
// along it, five drips under it, the album's colors, mist and smoke rings, and the goo face that is the play button.
// Loaded before goo.js and run from its step(); shares its state (st, media) and helpers (clamp, spring, ripple).
// Each frame it packs everything into the fixed arrays the shader reads (music.u*), with no allocation.
'use strict';

const LAVA_G = 900;          // px/s²: one gravity for blobs and drips, so every arc and fall reads as the same world
const BUB_N = 5, LAVA_N = 10, SPLAT_N = 6, DRIP_N = 5, MIST_N = 56; // the shader's arrays hold this many
const SWELL = 0.45;          // s a bubble takes to swell while music plays (less on a fast beat)
const HOLD_MAX = 0.6;        // s a swollen bubble waits for a kick before it bursts on its own
const POP = 0.1;             // s its dome takes to collapse once it bursts
const SIMMER_SWELL = 1.2, SIMMER_HOLD = 0.3, SIMMER_GAP = [2.5, 5]; // s: paused, one slow small bubble now and then
const FIZZ_GAP = [0.12, 0.35], FIZZ_SWELL = [0.2, 0.38], FIZZ_HOLD = 0.04; // s: while playing, small bubbles boil up
const FIZZ_R = [4, 7];       // px: between the beats and pop without throwing anything
const NO_KICK = 2;           // s without a kick before the lava keeps its own calm time
const OWN_BEAT = 0.8;        // s between its own beats then
const QUIET = 0.1, BEAT_BASS = 0.25; // bar levels (0.06 at rest): under QUIET the song is silent; with the bass under
                             // BEAT_BASS and no kicks it has no beat (talk, ambient): the lava only simmers then
const BIG_EVERY = 4;         // every 4th kick erupts: three blobs, mist and a smoke ring
const BUB_R = [15, 20], BIG_R = 27, SIMMER_R = [9, 12]; // px: dome radii
const LAVA_R = [6, 8.5], BIG_LAVA_R = 8.5; // px
const APEX = [35, 70], BIG_APEX = [80, 100]; // px: how high blobs fly
const REACH = [50, 200], RELAY_REACH = [40, 120]; // px: how far along the edge they land
const EDGE_IN = 45;          // px: landings stay this far inside the card's ends
const RELAY = 0.35;          // share of blobs that hop on once more, smaller
const LIP = 4;               // px above the edge where blobs leave and land
const PINCH = 0.1;           // s a blob rises on its neck of lava before the neck pinches off
const STUB = 0.12;           // s what is left of the neck takes to snap back into the lava
const NECK_R = 0.7, STUB_R = 0.35; // their thickness, in blob radii
const STUB_LEN = 0.5;        // of the neck's length, what is left standing when it breaks
const STUB_GROW = 0.6, STUB_SINK = 0.3; // it thickens this much as it gathers back, then sinks in over this last share
const PULL = 0.45;           // how long the neck pulls the drop as it leaves (its length over its width, less 1)
const WOBBLE_HZ = 7, WOBBLE_T = 0.12; // then it rings round and settles, like a drop of thick liquid
const SPLAT_T = 0.35;        // s a landing takes to spread and sink in
const MIST_LIFE = 1.6, MIST_RISE = 70, MIST_R = [5, 24], MIST_A = 0.3, MIST_PER = 8;
const RING_LIFE = 1.8, RING_RISE = 80, RING_R = [9, 36], RING_A = 0.36;
const SPARKS = 7, BIG_SPARKS = 14; // embers a burst throws: bright specks that shoot up, hang, fall back in and fade
const SPARK_V = [160, 300], SPARK_SPREAD = 130; // px/s: how fast they shoot up, and their sideways spread
const SPARK_G = 700;         // px/s²: lighter than the lava, they hang a moment at the top
const SPARK_LIFE = [0.6, 1], SPARK_R = [1.3, 2.4], SPARK_A = 0.95;
const COOL = 0.25;           // s a thrown blob's glow takes to fall by e: it leaves the crater hot and lands as black goo
const DRIPS = [[-172, 2.9], [-104, 3.4], [78, 3.1], [130, 2.6], [188, 3.7]]; // x px, period s
const DRIP_SWELL = 0.62;     // share of a drip's period spent gathering before its thread snaps
const DRIP_V0 = 40;          // px/s a drop already has as its thread snaps
const DRIP_END = 270;        // px below the middle: the window's bottom edge, where a falling drop is gone
const DRIP_FADE = 50;        // px over which it shrinks away before that
const DRIP_PULL = 0.4, DRIP_RING_HZ = 6, DRIP_RING_T = 0.1; // a snapped drop leaves pulled long, then rings round
const RECOIL_HZ = 6, RECOIL_T = 0.07; // the thread left hanging snaps back up, overshoots into the card and settles
const SAG = 6, SAG_DECAY = 4; // px a full drop sags on a kick; how fast the kick's pull fades (1/s)
const SAG_K = 400, SAG_C = 40; // the spring that eases the sag in and out, so a kick never jolts a drop in one frame
const THREAD_IN = 0.15;      // share of a drip's swell over which its new thread grows back in
const SAT_R = 0.25, SAT_V0 = 15; // the satellite droplet the snap leaves: its size in drop radii, its start speed px/s
const WAVE_W = [1.2, 2.2, 0.8, 3]; // rad/s each wave ribbon's phase runs at the steady pace: with the wavelengths in
                             // shaders.js, crests roll about 60 to 115 px/s along the card when it is loud
const ENERGY_AT = 0.35;      // bar level over the rest level at which the waves run at full swing
const TAU = 2 * Math.PI;
const FACE = { x: 0, y: 60, r: 25 }; // the goo face: the middle of #play in index.html
const BULB_Z = 10;           // px: how deep the face's center sits (shaders.js reads this)

const SMOKE = [0.78, 0.76, 0.74]; // what the lava-lit mist fades to as it rises and cools
const mg = [0, 0, 0];              // magma()'s answer, reused so a frame allocates nothing
/** The lava's one color ramp, whatever the album: dark red (0) to white hot (1). shaders.js magma() keeps in step. */
function magma(t) {
  t = clamp01(t);
  mg[0] = Math.min(0.2 + 1.9 * t, 1); mg[1] = 0.92 * t * t; mg[2] = 0.65 * t ** 5;
  return mg;
}

const rand = ([lo, hi]) => lo + (hi - lo) * Math.random();
const pool = (n, make) => Array.from({ length: n }, make);
const put = (a, i, x, y, z, w) => { a[i * 4] = x; a[i * 4 + 1] = y; a[i * 4 + 2] = z; a[i * 4 + 3] = w; };

const music = {
  pal: [[1, 0.55, 0.25], [1, 0.8, 0.45], [0.75, 0.3, 0.6], [0.45, 0.18, 0.5]], // goo.js sets it from the cover
  palTo: null,
  heat: 0,        // 0..1: how hot the lava glows; it cools when paused and is gone off the music form
  hoverOn: false, // the cursor is on #play (goo.js)
  lastKick: -9, prevKick: -9, beat: 0.5, ownBeat: 0, kicks: 0, nextSimmer: 0, nextFizz: 0, sag: { x: 0, v: 0 }, sagTo: 0,
  bub: pool(BUB_N, () => ({ live: false, x: 0, rMax: 0, t0: 0, swell: SWELL, big: false, simmer: false, fizz: false, pop: -1, rPop: 0 })),
  lava: pool(LAVA_N, () => ({ live: false, x: 0, y: 0, x0: 0, y0: 0, x1: 0, vx: 0, vy: 0, ang: 0, t0: 0, T: 1, r: 0, h: 0, gen: 0 })),
  splat: pool(SPLAT_N, () => ({ live: false, x: 0, r: 0, t0: 0 })),
  drip: DRIPS.map(([x, period], i) => ({ x, period, t0: -period * ((i * 0.618) % 1), on: true, L: 4, Ls: 0, r: 3.5, fall: -1, y0: 0, fr: 0 })),
  mist: pool(MIST_N, () => ({ live: false, ring: false, spark: false, x0: 0, y0: 0, drift: 0, vx: 0, vy: 0, r: 0, t0: 0, life: 1, c: 0 })),
  face: { bob: { x: 0, v: 0 }, squash: { x: 0, v: 0 }, shut: 1, hover: 0 },
  uBub: new Float32Array(BUB_N * 4),     // x, dome radius, heat, pop 0..1
  uLava: new Float32Array(LAVA_N * 4),   // x, y, radius, aspect (length over width along the way it left)
  uLavaV: new Float32Array(LAVA_N * 4),  // launch x, the way it left (radians), neck base radius (0: none), stub length px (-1: to the drop)
  uSplat: new Float32Array(SPLAT_N * 4), // x, radius, spread 0..1, 0
  uDrip: new Float32Array(DRIP_N * 4),   // x, hang length, drop radius, thread radius (0: none)
  uDripB: new Float32Array(DRIP_N * 4),  // falling drop: y, radius (0: none), aspect (length over width), satellite y (0: none)
  uMist: new Float32Array(MIST_N * 4),   // x, y, size, alpha
  uMistC: new Float32Array(MIST_N * 4),  // r, g, b, ring (1) or puff (0)
  uPal: new Float32Array(12),
  uBox: new Float32Array(4),             // the lava's bounds: center x, y, half width, half height
  uBulb: new Float32Array(4),            // the face bulb: x, y, radius, squash
  wave: { amp: 0.3, speed: 0.1, bright: 0.55 },
  uWavePh: new Float32Array(4),          // each wave ribbon's phase, kept within one turn
  uLavaH: new Float32Array(LAVA_N),     // each blob's glow: 1 as it leaves the crater, cooling to 0
  uWaveM: new Float32Array(4),           // the waves' height and brightness scales, the ages of the last two kicks (s)
};
music.palTo = music.pal.map((c) => c.slice());

/** Up to 4 vivid colors of the album art, most present first, brightened to glow on black. Null for grey covers. */
function palette(px) {
  const bins = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (max < 0.2 || d / max < 0.25) continue;
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const bin = bins[Math.floor(h * 2) % 12];
    bin.w += d;
    bin.r += r * d;
    bin.g += g * d;
    bin.b += b * d;
  }
  const ranked = bins.filter((b) => b.w >= 4).sort((a, b) => b.w - a.w);
  if (!ranked.length) return null;
  return ranked.filter((b) => b.w >= ranked[0].w * 0.08).slice(0, 4).map((b) => { // specks don't count
    const rgb = [b.r / b.w, b.g / b.w, b.b / b.w], top = Math.max(...rgb);
    return rgb.map((v) => v / top);
  });
}

/** Always 4 colors: the cover's, topped up with lighter and deeper shades of them (or of accent for grey covers). */
function paletteFill(pal, accent) {
  const base = pal && pal.length ? pal.slice(0, 4) : [accent.map((v) => v / Math.max(...accent, 1e-3))];
  const a = base[0], b = base[1] || a;
  const extra = [a.map((v) => v + (1 - v) * 0.45), b.map((v) => v * 0.55), b.map((v) => v + (1 - v) * 0.25)];
  while (base.length < 4) base.push(extra[base.length - 1]);
  return base.map((c) => c.map(clamp01));
}

/** The launch for a ballistic hop from (x0, y0) to (x1, y0) peaking h px up, under gravity g (y runs down). */
function arc(x0, y0, x1, h, g) {
  const up = Math.sqrt(2 * g * h), T = (2 * up) / g;
  return { vx: (x1 - x0) / T, vy: -up, T };
}

const cardTop = () => -CARDS.music[1] / 2;
const free = (p) => { for (let i = 0; i < p.length; i++) if (!p[i].live) return p[i]; return null; };
/** Whether a beat or simmer bubble is up (swelling only: not yet bursting); the fizz doesn't count. */
const anyBubble = (swelling) => music.bub.some((b) => b.live && !b.fizz && (!swelling || b.pop < 0));

function spawnBubble(kind) {
  const b = free(music.bub);
  if (!b) return;
  const half = CARDS.music[0] / 2 - 60;
  let x = 0;
  for (let k = 0; k < 6; k++) { // keep clear of the other domes
    x = (Math.random() * 2 - 1) * half;
    if (!music.bub.some((o) => o.live && Math.abs(o.x - x) < (o.fizz || kind === 'fizz' ? 24 : 60))) break;
  }
  b.live = true; b.x = x; b.t0 = st.t; b.pop = -1;
  b.big = kind === 'big'; b.simmer = kind === 'simmer'; b.fizz = kind === 'fizz';
  b.rMax = b.big ? BIG_R : b.simmer ? rand(SIMMER_R) : b.fizz ? rand(FIZZ_R) : rand(BUB_R);
  b.swell = b.simmer ? SIMMER_SWELL : b.fizz ? rand(FIZZ_SWELL) : Math.min(SWELL, music.beat * 0.85); // swollen by the next beat
}

function bubbleR(b) {
  if (b.pop >= 0) return b.rPop * (1 - clamp01((st.t - b.pop) / POP));
  const age = st.t - b.t0, s = clamp01(age / b.swell);
  return b.rMax * s * s * (3 - 2 * s) * (1 + 0.1 * clamp01((age - b.swell) / HOLD_MAX)); // keeps stretching while it waits
}

function launch(x0, r, h, dir, gen) {
  const o = free(music.lava);
  if (!o) return;
  const lim = CARDS.music[0] / 2 - EDGE_IN, [lo, hi] = gen ? RELAY_REACH : REACH;
  if (lim - dir * x0 < lo + 10) dir = -dir; // no room that way: it hops back along the card instead of piling up at the end
  const x1 = clamp(x0 + dir * (lo + Math.random() * (Math.min(hi, lim - dir * x0) - lo)), -lim, lim);
  const y0 = cardTop() - LIP, a = arc(x0, y0, x1, h, LAVA_G);
  o.live = true; o.x = o.x0 = x0; o.y = o.y0 = y0; o.x1 = x1;
  o.vx = a.vx; o.vy = a.vy; o.ang = Math.atan2(a.vy, a.vx); o.T = a.T; o.t0 = st.t; o.r = r; o.h = h; o.gen = gen;
}

function puff(x, n, ring) {
  for (let k = 0; k < n; k++) {
    const m = free(music.mist);
    if (!m) return;
    m.live = true; m.ring = m.spark = false; m.t0 = st.t; m.c = k % 4;
    m.x0 = x + (Math.random() - 0.5) * 16; m.y0 = cardTop() - 8; m.drift = (Math.random() - 0.5) * 30;
    m.life = MIST_LIFE * (0.8 + 0.4 * Math.random());
  }
  const m = ring && free(music.mist);
  if (!m) return;
  m.live = true; m.ring = true; m.spark = false; m.t0 = st.t; m.c = 0;
  m.x0 = x; m.y0 = cardTop() - 16; m.drift = (Math.random() - 0.5) * 10; m.life = RING_LIFE;
}

/** A burst's embers, in the lava's two hottest colors. */
function embers(x, n) {
  for (let k = 0; k < n; k++) {
    const m = free(music.mist);
    if (!m) return;
    m.live = true; m.ring = false; m.spark = true; m.t0 = st.t; m.c = k % 2;
    m.x0 = x + (Math.random() - 0.5) * 10; m.y0 = cardTop() - LIP;
    m.vx = (Math.random() * 2 - 1) * SPARK_SPREAD; m.vy = -rand(SPARK_V);
    m.life = rand(SPARK_LIFE); m.r = rand(SPARK_R);
  }
}

/** A bubble bursts: its dome collapses and, while music plays, throws blobs, a mist puff and, if big, a smoke ring. */
function burst(b, throwing) {
  b.rPop = bubbleR(b);
  b.pop = st.t;
  if (!throwing) { if (b.simmer) ripple(b.x, cardTop(), 0.12); return; } // fizz pops stay out of the 4-slot ripple ring
  const n = b.big ? 5 : 1 + Math.floor(Math.random() * 3), side = Math.random() < 0.5 ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const dir = k >= 2 ? (Math.random() < 0.5 ? 1 : -1) : k ? -side : side;
    launch(b.x + (Math.random() - 0.5) * b.rMax * 0.6, b.big ? BIG_LAVA_R : rand(LAVA_R), rand(b.big ? BIG_APEX : APEX), dir, 0);
  }
  puff(b.x, MIST_PER, b.big);
  embers(b.x, b.big ? BIG_SPARKS : SPARKS);
  ripple(b.x, cardTop(), b.big ? 0.5 : 0.25);
}

/** A beat (a real kick, or the lava's own when none come): swollen bubbles burst and the next may start swelling. */
function beat(real, on) {
  for (const b of music.bub) if (b.live && b.pop < 0 && !b.simmer && !b.fizz && st.t - b.t0 >= b.swell) burst(b, media.playing);
  if (!on || !media.playing) return;
  if (real) music.kicks += 1;
  const big = real && (music.kicks + 1) % BIG_EVERY === 0;
  if (!real && anyBubble(true)) return; // its own time stays calm: one bubble at a time
  if (big || Math.random() < (real ? 0.75 : 0.7)) spawnBubble(big ? 'big' : 'small');
}

function land(o, on) {
  o.live = false;
  const s = free(music.splat);
  if (s) { s.live = true; s.x = o.x1; s.r = o.r; s.t0 = st.t; }
  if (on && media.playing && o.gen === 0 && Math.random() < RELAY) launch(o.x1, o.r * 0.7, Math.max(18, o.h * 0.55), Math.sign(o.vx) || 1, 1);
}

function lavaFrame(on, level, bass) {
  if (st.lastKick !== music.lastKick) { // a kick from audio() in goo.js
    const gap = st.lastKick - music.lastKick;
    if (gap > 0.25 && gap < 1.5) music.beat += (clamp(gap, 0.3, 1.2) - music.beat) * 0.3;
    music.prevKick = music.lastKick;
    music.lastKick = st.lastKick;
    if (on && media.playing) { music.face.bob.v -= 90; music.sagTo = 1; beat(true, on); }
  }
  const kicking = st.t - music.lastKick <= NO_KICK;
  const beating = on && media.playing && (kicking || bass >= BEAT_BASS); // silence, talk and ambient only simmer
  if (beating && !kicking && st.t >= music.ownBeat) {
    music.ownBeat = st.t + OWN_BEAT;
    beat(false, on);
  }
  if (on && media.playing && level >= QUIET && st.t >= music.nextFizz) {
    music.nextFizz = st.t + rand(FIZZ_GAP);
    if (music.bub.reduce((n, b) => n + !b.live, 0) > 2) spawnBubble('fizz'); // two slots stay free for the beat
  }
  if (on && !beating && st.t >= music.nextSimmer && !anyBubble(false)) {
    spawnBubble('simmer');
    music.nextSimmer = st.t + SIMMER_SWELL + rand(SIMMER_GAP);
  }
  for (const b of music.bub) {
    if (!b.live) continue;
    if (b.pop >= 0) { if (st.t - b.pop >= POP) b.live = false; continue; }
    if (!on) burst(b, false); // leaving the form: domes sink back without throwing anything
    else if (st.t - b.t0 >= b.swell + (b.simmer ? SIMMER_HOLD : b.fizz ? FIZZ_HOLD : HOLD_MAX)) burst(b, !b.simmer && !b.fizz && media.playing);
  }
  for (const o of music.lava) {
    if (!o.live) continue;
    const t = st.t - o.t0;
    if (t >= o.T) { land(o, on); continue; }
    o.x = o.x0 + o.vx * t;
    o.y = o.y0 + o.vy * t + 0.5 * LAVA_G * t * t;
  }
  for (const s of music.splat) if (s.live && st.t - s.t0 >= SPLAT_T) s.live = false;
  for (const m of music.mist) if (m.live && st.t - m.t0 >= m.life) m.live = false;
}

function dripFrame(d, i, reduced) {
  const u = music.uDrip, v = music.uDripB, bot = CARDS.music[1] / 2;
  if (reduced) { put(u, i, d.x, 9, 5.75, 2.4); put(v, i, 0, 0, 1, 0); return; } // still, half gathered
  while (st.t - d.t0 >= d.period) { d.t0 += d.period; d.on = true; }
  const c = (st.t - d.t0) / d.period;
  if (c < DRIP_SWELL) {
    const s = c / DRIP_SWELL;
    d.L = 4 + 20 * s * s + SAG * music.sag.x * s; // heavier drops sag more on the kick
    d.r = 3.5 + 4.5 * s;
    put(u, i, d.x, d.L, d.r, 3.2 * (1 - 0.75 * s * s) * clamp01(s / THREAD_IN)); // the thread thins as the drop fills
  } else {
    if (d.on) { d.on = false; d.fall = st.t; d.y0 = bot + d.L; d.fr = d.r; d.Ls = d.L; } // the thread snaps
    // What hangs springs back up, overshoots into the card and settles into a new bulge gathering where it hung.
    const g = (c - DRIP_SWELL) / (1 - DRIP_SWELL), tr = st.t - d.fall, rest = 4 * g;
    const L = rest + (d.Ls - d.fr - rest) * Math.exp(-tr / RECOIL_T) * Math.cos(2 * Math.PI * RECOIL_HZ * tr);
    put(u, i, d.x, Math.max(L, 0.5), Math.max(3.5 * g, 2.4 * Math.exp(-tr / 0.25)), 0.8 * Math.exp(-tr / 0.06)); // 0.8: the thinned thread
  }
  const tf = st.t - d.fall, y = d.y0 + DRIP_V0 * tf + 0.5 * LAVA_G * tf * tf;
  if (d.fall >= 0 && y >= DRIP_END) d.fall = -1;
  if (d.fall < 0) { put(v, i, 0, 0, 1, 0); return; }
  const ring = 1 + DRIP_PULL * Math.exp(-tf / DRIP_RING_T) * Math.cos(2 * Math.PI * DRIP_RING_HZ * tf);
  const sy = d.y0 - d.fr * (1 + DRIP_PULL) - 2 + SAT_V0 * tf + 0.5 * LAVA_G * tf * tf; // born just above it, slower
  const fr = d.fr * clamp01((DRIP_END - y) / DRIP_FADE);
  put(v, i, y - fr * (ring - 1), fr, ring, sy < DRIP_END ? sy : 0); // its bottom keeps to the fall: the pull lifts its top
}

/** A blob's jet t s after it left: it rises on a neck that thins and pinches off, the stub left behind sinks back,
 * and the drop, pulled long, rings round and settles (its axis keeps the way it left: nothing turns a drop in flight). */
const jet = { aspect: 1, neck: 0, len: -1 };
function jetAt(o, t) {
  if (t < PINCH) {
    jet.aspect = 1 + (PULL * t) / PINCH; jet.neck = o.r * NECK_R * Math.sqrt(1 - t / PINCH); jet.len = -1;
    return jet;
  }
  const u = (t - PINCH) / STUB, w = t - PINCH;
  jet.aspect = 1 + PULL * Math.exp(-w / WOBBLE_T) * Math.cos(2 * Math.PI * WOBBLE_HZ * w);
  // It broke near the drop. Surface tension pulls the free end back at a steady pace and what it gathers balls up at
  // the end (the shader puts a bead there), so the stub thickens as it shortens, then sinks into the lava.
  jet.neck = u < 1 ? o.r * STUB_R * (1 + STUB_GROW * u) * Math.min(1, (1 - u) / STUB_SINK) : 0;
  jet.len = u < 1 ? STUB_LEN * Math.hypot(o.vx * PINCH, o.vy * PINCH + 0.5 * LAVA_G * PINCH * PINCH) * (1 - u) : 0;
  return jet;
}

const box = [0, 0, 0, 0];
const boxAdd = (x0, y0, x1, y1) => {
  box[0] = Math.min(box[0], x0); box[1] = Math.min(box[1], y0); box[2] = Math.max(box[2], x1); box[3] = Math.max(box[3], y1);
};

function pack() {
  const top = cardTop(), pal = music.pal;
  box[0] = box[1] = 1e9; box[2] = box[3] = -1e9;
  for (let i = 0; i < BUB_N; i++) {
    const b = music.bub[i], R = b.live ? bubbleR(b) : 0, s = b.live ? clamp01((st.t - b.t0) / b.swell) : 0;
    put(music.uBub, i, b.x, R, s * s, b.pop >= 0 ? clamp01((st.t - b.pop) / POP) : 0);
    if (R > 0) boxAdd(b.x - R - 4, top - 2 * R - 4, b.x + R + 4, top + R);
  }
  for (let i = 0; i < LAVA_N; i++) {
    const o = music.lava[i];
    music.uLavaH[i] = o.live ? Math.exp(-(st.t - o.t0) / COOL) : 0;
    if (!o.live) { put(music.uLava, i, 0, 0, 0, 1); put(music.uLavaV, i, 0, 0, 0, 0); continue; }
    const j = jetAt(o, st.t - o.t0), e = o.r * (1 + PULL) + 2; // e: its longest half-axis
    put(music.uLava, i, o.x, o.y, o.r, j.aspect);
    put(music.uLavaV, i, o.x0, o.ang, j.neck, j.len);
    boxAdd(o.x - e, o.y - e, o.x + e, o.y + e);
    if (j.neck > 0) { // the neck runs from where it left; the stub along the way it left
      boxAdd(o.x0 - o.r, o.y0 - o.r, o.x0 + o.r, o.y0 + o.r);
      const sx = o.x0 + Math.cos(o.ang) * Math.max(j.len, 0), sy = o.y0 + Math.sin(o.ang) * Math.max(j.len, 0);
      boxAdd(sx - o.r, sy - o.r, sx + o.r, sy + o.r);
    }
  }
  for (let i = 0; i < SPLAT_N; i++) {
    const s = music.splat[i], k = s.live ? clamp01((st.t - s.t0) / SPLAT_T) : 0, r = s.live ? s.r : 0;
    put(music.uSplat, i, s.x, r, 1 - (1 - k) ** 3, 0); // it flattens fast on impact, then slowly sinks in
    if (r > 0) boxAdd(s.x - r * 4, top - r * 2, s.x + r * 4, top + r);
  }
  if (box[0] > box[2]) put(music.uBox, 0, 0, -1e4, 0, 0); // nothing: a box no pixel is near
  else put(music.uBox, 0, (box[0] + box[2]) / 2, (box[1] + box[3]) / 2, (box[2] - box[0]) / 2, (box[3] - box[1]) / 2);
  for (let i = 0; i < MIST_N; i++) {
    const m = music.mist[i];
    if (!m.live) { put(music.uMist, i, 0, 0, 0, 0); continue; }
    if (m.spark) { // it flies under its own gravity, fades as it cools, and is gone once it falls back into the lava
      const t = st.t - m.t0, u = clamp01(t / m.life), y = m.y0 + m.vy * t + 0.5 * SPARK_G * t * t, c = magma(1 - 0.65 * u - 0.1 * m.c);
      put(music.uMist, i, m.x0 + m.vx * t, y, m.r * (1 - 0.5 * u), SPARK_A * (1 - u) ** 1.5 * clamp01((top + 6 - y) / 10) * st.w[2]);
      put(music.uMistC, i, c[0], c[1], c[2], 2); // white hot, cooling to red
      continue;
    }
    const u = clamp01((st.t - m.t0) / m.life), rise = 1 - (1 - u) * (1 - u), c = magma(0.72 - 0.1 * (m.c % 2));
    const R = m.ring ? RING_R : MIST_R, size = R[0] + (R[1] - R[0]) * Math.sqrt(u);
    const a = (m.ring ? RING_A : MIST_A) * clamp01(u / 0.12) * (1 - u) * (1 - u) * st.w[2]; // fades with the card
    put(music.uMist, i, m.x0 + m.drift * u, m.y0 - (m.ring ? RING_RISE : MIST_RISE) * rise, size, a);
    put(music.uMistC, i, c[0] + (SMOKE[0] - c[0]) * u, c[1] + (SMOKE[1] - c[1]) * u, c[2] + (SMOKE[2] - c[2]) * u, m.ring ? 1 : 0); // lit by the lava, cooling to smoke; 2: an ember
  }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) music.uPal[i * 3 + j] = pal[i][j];
  const f = music.face;
  put(music.uBulb, 0, FACE.x, FACE.y + f.bob.x, FACE.r + 2 * f.hover, clamp(f.squash.x, -0.3, 0.4));
}

/** The waves roll along at the music's pace: faster, taller and brighter as it gets louder, pushed on every kick. */
function waveFrame(dt, level, kw) {
  const wv = music.wave, e = clamp01((level - 0.06) / ENERGY_AT), p = music.sag.x, play = media.playing;
  wv.amp += ((play ? 0.55 + 0.45 * e : 0.3) - wv.amp) * kw;
  wv.speed += ((play ? 0.6 + 0.8 * e : 0.1) - wv.speed) * kw;
  wv.bright += ((play ? 0.75 + 0.35 * e : 0.55) - wv.bright) * kw;
  const run = wv.speed + 1.6 * p; // the kick's eased pull (the drips' sag) shoves them along
  for (let i = 0; i < 4; i++) music.uWavePh[i] = (music.uWavePh[i] + dt * WAVE_W[i] * run) % TAU;
  put(music.uWaveM, 0, wv.amp + 0.6 * p, wv.bright + 0.7 * p, st.t - music.lastKick, st.t - music.prevKick);
}

/** Advances the music form one frame (from goo.js step()) and fills the arrays the shader reads. */
function musicFrame(dt, reduced) {
  const on = st.mode === 'music' && st.w[2] > 0.5, f = music.face;
  const k = (rate) => (reduced ? 1 : 1 - Math.exp(-dt * rate));
  const kp = k(2.5);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) music.pal[i][j] += (music.palTo[i][j] - music.pal[i][j]) * kp;
  music.heat += ((on ? (media.playing ? 1 : 0.35) : 0) - music.heat) * k(2);
  f.shut += ((media.playing ? 0 : 1) - f.shut) * k(5);
  f.hover += ((music.hoverOn ? 1 : 0) - f.hover) * k(10);
  if (reduced) { // still: nothing flies, the drips hang half gathered, the face just sits
    for (const p of [music.bub, music.lava, music.splat, music.mist]) for (const o of p) o.live = false;
    f.bob.x = f.bob.v = f.squash.x = f.squash.v = 0;
    put(music.uWaveM, 0, 0.5, 0.8, 99, 99); // the waves stand still: no kick pulses
  } else {
    let sum = 0;
    for (let i = 0; i < st.bars.length; i++) sum += st.bars[i];
    const level = sum / st.bars.length;
    lavaFrame(on, level, (st.bars[0] + st.bars[1]) / 2);
    waveFrame(dt, level, k(4));
    spring(f.bob, 0, 180, 12, dt);
    spring(f.squash, 0, 220, 10, dt);
    music.sagTo *= Math.exp(-dt * SAG_DECAY);
    spring(music.sag, music.sagTo, SAG_K, SAG_C, dt);
  }
  for (let i = 0; i < DRIP_N; i++) dripFrame(music.drip[i], i, reduced);
  pack();
}

/** The face bulb squashes when the play button is clicked. */
function musicPress() {
  music.face.squash.v += 6;
}
