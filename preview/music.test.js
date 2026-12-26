// Logic checks for app/ui/music.js: node preview/music.test.js (dev only, never shipped).
// music.js loads like the page loads it, a plain script sharing globals, with goo.js's few globals stubbed here.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

/** A fresh music.js with seeded randomness; returns the live objects the checks drive. */
function load() {
  let seed = 7;
  const ctx = vm.createContext({ console, Float32Array, Uint8ClampedArray });
  ctx.Math = Object.create(Math);
  ctx.Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  vm.runInContext(`
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const clamp01 = (v) => clamp(v, 0, 1);
    const spring = (s, target, k, c, dt) => { s.v += (k * (target - s.x) - c * s.v) * dt; s.x += s.v * dt; };
    const CARDS = { music: [440, 210] };
    const st = { t: 0, mode: 'music', w: [0, 0, 1, 0, 0], lastKick: -9, bars: new Float32Array(12).fill(0.5) }; // the bars: a song playing
    const media = { playing: true };
    const ripples = [];
    const ripple = (x, y, amp) => ripples.push([x, y, amp]);
  `, ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/ui/music.js'), 'utf8'), ctx, { filename: 'music.js' });
  return vm.runInContext(`({ st, media, music, musicFrame, musicPress, palette, paletteFill, arc, launch, CARDS,
    LAVA_G, BUB_N, LAVA_N, SPLAT_N, MIST_N, HOLD_MAX, EDGE_IN, MIST_A, RING_A, SPARK_A, DRIP_SWELL, ripples })`, ctx);
}

const FPS = 60, DT = 1 / FPS;
/** Runs the form for secs at 60 fps: a kick every `kick` s (0 for none), play toggled every `toggle` frames. */
function sim(g, secs, { kick = 0, toggle = 0, each } = {}) {
  let nextKick = kick ? g.st.t + kick / 2 : Infinity;
  for (let f = 0; f < Math.round(secs * FPS); f++) {
    g.st.t += DT;
    if (g.st.t >= nextKick) { g.st.lastKick = g.st.t; nextKick += kick; }
    if (toggle && f % toggle === 0) g.media.playing = !g.media.playing;
    g.musicFrame(DT, false);
    if (each && each(f) === true) return; // each can stop the run early
  }
}
/** Calls on(burst) each time a bubble bursts: { t, kicked, age, swell, simmer }. */
function watchBursts(g, on) {
  const was = g.music.bub.map((b) => b.pop);
  return () => g.music.bub.forEach((b, i) => {
    if (was[i] < 0 && b.pop >= 0) on({ t: g.st.t, kicked: g.st.lastKick === g.st.t, age: b.pop - b.t0, swell: b.swell, simmer: b.simmer, fizz: !!b.fizz });
    was[i] = b.pop;
  });
}
const live = (pool) => pool.filter((o) => o.live).length;
const image = (parts) => { // [[r, g, b, share], ...] into a 24x24 RGBA buffer
  const px = new Uint8ClampedArray(24 * 24 * 4);
  let i = 0;
  parts.forEach(([r, g, b, share]) => {
    for (let n = Math.round(share * 576); n > 0 && i < 576; n--, i++) px.set([r, g, b, 255], i * 4);
  });
  return px;
};

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

check('palette picks orange first, then blue', () => {
  const pal = load().palette(image([[255, 120, 40, 0.6], [40, 120, 255, 0.3], [128, 128, 128, 0.1]]));
  assert.ok(pal && pal.length >= 2, 'two colors at least');
  assert.ok(pal[0][0] > pal[0][2], 'first is orange');
  assert.ok(pal[1][2] > pal[1][0], 'second is blue');
});

check('palette is null for grey', () => {
  assert.strictEqual(load().palette(image([[128, 128, 128, 1]])), null);
});

check('paletteFill always gives 4 finite colors', () => {
  const g = load();
  [null, [[1, 0.5, 0.2]]].forEach((pal) => {
    const out = g.paletteFill(pal, [0.3, 0.9, 0.6]);
    assert.strictEqual(out.length, 4);
    out.flat().forEach((v) => assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, 'channel in 0..1: ' + v));
    if (pal) assert.deepStrictEqual(out[0], pal[0]);
  });
});

check('arc reaches the apex and lands on target', () => {
  const g = load(), { vx, vy, T } = g.arc(0, -105, 120, 50, g.LAVA_G);
  let top = Infinity;
  for (let t = 0; t <= T; t += 0.001) top = Math.min(top, -105 + vy * t + 0.5 * g.LAVA_G * t * t);
  assert.ok(Math.abs(top + 155) < 0.5, 'apex 50 px up: ' + top);
  assert.ok(Math.abs(vx * T - 120) < 0.5, 'lands 120 px along');
  assert.ok(Math.abs(vy * T + 0.5 * g.LAVA_G * T * T) < 0.5, 'lands at launch height');
});

check('bursts land on kicks', () => {
  const g = load(), bursts = [];
  const seen = watchBursts(g, (b) => bursts.push(b));
  sim(g, 12, { kick: 0.5, each: seen });
  const real = bursts.filter((b) => !b.simmer && !b.fizz); // fizz keeps its own small time
  assert.ok(real.length >= 10, 'enough bursts: ' + real.length);
  real.forEach((b) => assert.ok(b.kicked, 'off the beat at ' + b.t.toFixed(3))); // a 0.5 s beat never lets one time out
});

check('a swollen bubble bursts on its own when no kick comes', () => {
  const g = load(), bursts = [];
  const seen = watchBursts(g, (b) => bursts.push({ ...b, blobsBefore: live(g.music.lava) }));
  sim(g, 1.3, { kick: 0.5, each: seen }); // the third kick erupts: a big bubble starts swelling
  let blobs = 0;
  sim(g, 2, { each: () => { seen(); blobs = Math.max(blobs, live(g.music.lava)); } });
  const late = bursts.filter((b) => !b.kicked && !b.fizz);
  assert.strictEqual(late.length, 1, 'one burst without a kick');
  assert.ok(Math.abs(late[0].age - late[0].swell - g.HOLD_MAX) < 1.5 * DT, 'at its timeout');
  assert.ok(blobs >= 4, 'the big one throws at least four blobs: ' + blobs);
});

check('a pumping bass with no kicks keeps its own calm pulse', () => { // missed kicks, or a build without audio capture
  const g = load(), times = [];
  const seen = watchBursts(g, (b) => { if (!b.fizz) times.push(b.t); });
  sim(g, 10, { each: seen });
  assert.ok(times.length >= 4, 'keeps bubbling: ' + times.length);
  times.slice(1).forEach((t, i) => assert.ok(t - times[i] >= 0.3, 'calm, not frantic'));
});

check('paused only simmers', () => {
  const g = load();
  g.media.playing = false;
  let bubbles = 0, blobs = 0;
  const seen = watchBursts(g, () => { bubbles += 1; });
  sim(g, 12, { each: () => { seen(); blobs = Math.max(blobs, live(g.music.lava)); } });
  assert.ok(bubbles >= 2, 'simmer bubbles: ' + bubbles);
  assert.strictEqual(blobs, 0, 'no blobs while paused');
});

check('playing but silent only simmers, like paused', () => {
  const g = load();
  g.st.bars.fill(0.06); // the capture runs but hears nothing: a quiet intro, a pause in a podcast
  let bubbles = 0, fizz = 0, blobs = 0;
  const seen = watchBursts(g, (b) => { if (b.fizz) fizz += 1; else bubbles += 1; });
  sim(g, 12, { each: () => { seen(); blobs = Math.max(blobs, live(g.music.lava)); } });
  assert.ok(bubbles >= 2, 'it still simmers: ' + bubbles);
  assert.strictEqual(blobs, 0, 'no eruptions in silence');
  assert.strictEqual(fizz, 0, 'no fizz without sound');
});

check('leaving fades the mist and smoke with the card', () => {
  const g = load();
  sim(g, 10, { kick: 0.5, each: () => g.music.mist.some((m) => m.live && m.ring) });
  assert.ok(g.music.mist.some((m) => m.live && m.ring), 'a smoke ring rose');
  g.st.mode = 'ball';
  const top = Math.max(g.MIST_A, g.RING_A, g.SPARK_A);
  for (let f = 0; f < 90; f++) {
    g.st.t += DT;
    g.st.w[2] *= Math.exp(-DT * 2.2); // the card melts back at goo.js's rate
    g.musicFrame(DT, false);
    for (let i = 0; i < g.MIST_N; i++) assert.ok(g.music.uMist[i * 4 + 3] <= g.st.w[2] * top + 1e-6, `puff ${i} at ${g.music.uMist[i * 4 + 3].toFixed(3)} over a card at ${g.st.w[2].toFixed(2)}`);
  }
});

check('drips never jump in one frame: not on a kick, at the snap or as a new drop starts', () => {
  const g = load(), u = g.music.uDrip, v = g.music.uDripB, bot = g.CARDS.music[1] / 2, was = [];
  let sagStep = 0, threadStep = 0, snaps = 0, snapJump = 0;
  sim(g, 10, { kick: 0.5, each: () => g.music.drip.forEach((d, i) => {
    const now = { on: d.on, L: u[i * 4 + 1], r: u[i * 4 + 2], thread: u[i * 4 + 3], fall: d.fall };
    const p = was[i];
    if (p && p.on && now.on) sagStep = Math.max(sagStep, Math.abs(now.L - p.L)); // while it gathers
    if (p) threadStep = Math.max(threadStep, Math.abs(now.thread - p.thread));
    if (p && now.fall >= 0 && now.fall !== p.fall) { // the snap: the falling drop's bottom against the hanging one's
      snaps++;
      snapJump = Math.max(snapJump, Math.abs(v[i * 4] + v[i * 4 + 1] * v[i * 4 + 2] - (bot + p.L + p.r)));
    }
    was[i] = now;
  }) });
  assert.ok(snaps >= 5, 'drops snapped: ' + snaps);
  assert.ok(sagStep < 1.2, 'a kick moves a gathering drop smoothly: largest step ' + sagStep.toFixed(2) + ' px');
  assert.ok(snapJump < 1, 'its bottom stays put as it lets go: jumped ' + snapJump.toFixed(2) + ' px');
  assert.ok(threadStep < 0.6, 'the thread never pops wider or thinner: largest step ' + threadStep.toFixed(2) + ' px');
});

check('the lava leaves room in the ripple ring', () => {
  const g = load();
  sim(g, 10, { kick: 0.5 });
  assert.ok(g.ripples.length <= 22, `about 2 ripples a second at most, so touches and clicks keep theirs: ${g.ripples.length} in 10 s`);
});

check('a burst throws embers that fly up, arc back down and fade out', () => {
  const g = load(), sparks = () => g.music.mist.filter((m) => m.live && m.spark);
  sim(g, 6, { kick: 0.5, each: () => sparks().length >= 6 });
  const s = sparks();
  assert.ok(s.length >= 6, 'embers from one burst: ' + s.length);
  const m = s.reduce((a, b) => (b.life > a.life ? b : a)), i = g.music.mist.indexOf(m), ys = [], as = [];
  assert.strictEqual(g.music.uMistC[i * 4 + 3], 2, 'drawn as an ember');
  sim(g, 1.5, { each: () => {
    if (!m.live) return true;
    ys.push(g.music.uMist[i * 4 + 1]);
    as.push(g.music.uMist[i * 4 + 3]);
  } });
  const top = ys.indexOf(Math.min(...ys));
  assert.ok(top > 0 && top < ys.length - 1, `it rises, then falls back (highest at frame ${top} of ${ys.length})`);
  assert.ok(as[as.length - 1] < 0.1 * Math.max(...as), 'and fades out: ' + as[as.length - 1].toFixed(3));
});

check('embers and smoke keep lava colors whatever the album', () => {
  const g = load();
  g.music.palTo = [[0, 0.4, 1], [0.1, 1, 0.5], [0.2, 0.3, 1], [0, 0.8, 0.9]]; // a cold blue and green cover
  g.music.pal = g.music.palTo.map((c) => c.slice());
  let seen = 0;
  sim(g, 6, { kick: 0.5, each: () => g.music.mist.forEach((m, i) => {
    if (!m.live) return;
    const [r, gr, b] = g.music.uMistC.slice(i * 4, i * 4 + 3);
    seen++;
    assert.ok(r >= gr && gr >= b, `${m.spark ? 'ember' : m.ring ? 'ring' : 'puff'} ${i}: ${[r, gr, b].map((v) => v.toFixed(2))}`);
  }) });
  assert.ok(seen > 100, 'colors checked: ' + seen);
});

check('blobs leave the crater glowing hot and cool to black goo in flight', () => {
  const g = load();
  g.launch(0, 6, 60, 1, 0);
  const i = g.music.lava.findIndex((o) => o.live);
  sim(g, DT);
  assert.ok(g.music.uLavaH[i] > 0.9, 'hot as it leaves: ' + g.music.uLavaH[i].toFixed(2));
  sim(g, 0.6);
  assert.ok(g.music.lava[i].live, 'still in flight');
  assert.ok(g.music.uLavaH[i] < 0.3, 'cooled on the way: ' + g.music.uLavaH[i].toFixed(2));
});

const TAU = 2 * Math.PI;
/** How far each wave ribbon's phase runs (unwrapped) over secs; also() is called every frame. */
function phaseRun(g, secs, also) {
  const ran = [0, 0, 0, 0], was = Array.from(g.music.uWavePh);
  sim(g, secs, { each: () => {
    for (let k = 0; k < 4; k++) { ran[k] += (g.music.uWavePh[k] - was[k] + TAU) % TAU; was[k] = g.music.uWavePh[k]; }
    if (also) also();
  } });
  return ran;
}

check('the waves roll along the card while music plays, and only drift when paused', () => {
  const g = load();
  sim(g, 1);
  const playing = phaseRun(g, 2);
  playing.forEach((r, k) => assert.ok(r / 2 > 0.8, `ribbon ${k} rolls ${(r / 2).toFixed(2)} rad/s`));
  g.music.uWavePh.forEach((v) => assert.ok(v >= 0 && v < TAU, 'phase kept within one turn: ' + v));
  g.media.playing = false;
  sim(g, 2);
  const paused = phaseRun(g, 2);
  paused.forEach((r, k) => assert.ok(r < 0.25 * playing[k], `paused ribbon ${k} drifts ${r.toFixed(2)} against ${playing[k].toFixed(2)}`));
  assert.ok(g.music.uWaveM[0] < 0.4, 'and lies low: ' + g.music.uWaveM[0].toFixed(2));
});

check('a kick pushes the waves along and pumps them up, without a jolt', () => {
  const calm = load(), kicked = load();
  sim(calm, 1);
  sim(kicked, 1);
  const calmAmp = calm.music.uWaveM[0], a = phaseRun(calm, 0.5);
  kicked.st.lastKick = kicked.st.t + DT; // a kick on the next frame
  let peak = 0, jolt = 0, prev = [kicked.music.uWaveM[0], kicked.music.uWaveM[1]];
  const b = phaseRun(kicked, 0.5, () => {
    const m = kicked.music.uWaveM;
    peak = Math.max(peak, m[0]);
    jolt = Math.max(jolt, Math.abs(m[0] - prev[0]), Math.abs(m[1] - prev[1]));
    prev = [m[0], m[1]];
  });
  const sum = (r) => r.reduce((x, y) => x + y, 0);
  assert.ok(sum(b) > 1.15 * sum(a), `pushed along: ${sum(b).toFixed(2)} against ${sum(a).toFixed(2)} rad`);
  assert.ok(peak > calmAmp + 0.2, `pumped up: ${peak.toFixed(2)} from ${calmAmp.toFixed(2)}`);
  assert.ok(jolt < 0.1, 'eased, never a jump: largest step ' + jolt.toFixed(3));
});

check('each kick sends a pulse out: the shader gets the ages of the last two kicks', () => {
  const g = load();
  sim(g, 1.2, { kick: 0.5 });
  const m = g.music.uWaveM;
  assert.ok(Math.abs(m[2] - (g.st.t - g.st.lastKick)) < 1e-6, 'the last kick\'s age: ' + m[2]);
  assert.ok(Math.abs(m[3] - m[2] - 0.5) < 0.02, 'the one before, a beat earlier: ' + (m[3] - m[2]).toFixed(3));
});

check('reduced motion holds the waves still', () => {
  const g = load();
  sim(g, 1, { kick: 0.5 });
  const ph = Array.from(g.music.uWavePh);
  for (let f = 0; f < 60; f++) { g.st.t += DT; g.st.lastKick = g.st.t; g.musicFrame(DT, true); }
  assert.deepStrictEqual(Array.from(g.music.uWavePh), ph, 'phases frozen');
  assert.ok(g.music.uWaveM[2] > 5 && g.music.uWaveM[3] > 5, 'no kick pulses');
});

check('caps hold under spam', () => {
  const g = load();
  sim(g, 10, { kick: 0.25, toggle: 3, each: () => {
    assert.ok(live(g.music.bub) <= g.BUB_N && live(g.music.lava) <= g.LAVA_N);
    assert.ok(live(g.music.splat) <= g.SPLAT_N && live(g.music.mist) <= g.MIST_N);
  } });
});

check('music off clears spawns', () => {
  const g = load();
  sim(g, 2, { kick: 0.5 });
  g.st.mode = 'ball';
  g.st.w = [1, 0, 0, 0, 0];
  sim(g, 3, { kick: 0.5 });
  ['bub', 'lava', 'splat', 'mist'].forEach((k) => assert.strictEqual(live(g.music[k]), 0, k + ' still live'));
});

check('drip falls under gravity', () => {
  const g = load();
  let snap = null;
  sim(g, 6, { each: (f) => {
    const d = g.music.drip[0];
    if (!snap && d.fall >= 0 && d.fall === g.st.t) snap = { f, y0: d.y0 };
  } });
  assert.ok(snap, 'drip 0 let go');
  const g2 = load(); // same seed, same frames: it lets go on the same frame, then falls 12 more (0.2 s)
  sim(g2, (snap.f + 1 + 12) / FPS);
  const y = g2.music.uDripB[0], want = snap.y0 + 40 * 0.2 + 0.5 * g2.LAVA_G * 0.04;
  assert.ok(Math.abs(y - want) < 1, 'fell to ' + y + ', want ' + want);
});

/** Runs until drip 0 snaps, then calls each(frame after the snap, seconds since it) for secs more. */
function afterSnap(g, secs, each) {
  let snapT = -1, L = 0;
  sim(g, 6 + secs, { each: () => {
    const d = g.music.drip[0];
    if (snapT < 0 && d.fall >= 0 && d.fall === g.st.t) { snapT = g.st.t; L = d.Ls; }
    if (snapT >= 0 && g.st.t > snapT && g.st.t - snapT <= secs) each(g.st.t - snapT, L);
  } });
  assert.ok(snapT >= 0, 'drip 0 let go');
}

check('a snapped drop rings round as it falls', () => {
  const g = load(), asp = [];
  afterSnap(g, 0.35, (t) => asp.push([t, g.music.uDripB[2]]));
  assert.ok(asp[0][1] > 1.2, 'it leaves pulled long: ' + asp[0][1]);
  assert.ok(asp.some(([, a]) => a < 0.97), 'overshoots round');
  const last = asp[asp.length - 1][1];
  assert.ok(Math.abs(last - 1) < 0.05, 'and settles round: ' + last);
});

check('the thread springs back up after the snap', () => {
  const g = load(), hang = [];
  afterSnap(g, 0.6, (t, L) => hang.push([t, g.music.uDrip[1], L]));
  const L = hang[0][2], quick = hang.find(([t]) => t >= 0.05)[1];
  assert.ok(L > 20, 'it hung long before: ' + L);
  assert.ok(quick < 0.5 * L, 'snaps most of the way up within 0.05 s: ' + quick);
  assert.ok(hang.some(([t, h]) => t > 0.03 && t < 0.2 && h < 2), 'overshoots into the card a little');
  assert.ok(hang[hang.length - 1][1] > 1.5, 'then a new bulge gathers: ' + hang[hang.length - 1][1]);
});

check('a tiny satellite drop trails the falling one', () => {
  const g = load(), gaps = [];
  afterSnap(g, 0.3, () => { const b = g.music.uDripB; if (b[3] > 0) gaps.push(b[0] - b[3]); });
  assert.ok(gaps.length > 10, 'it is there for a while: ' + gaps.length);
  assert.ok(gaps.every((gap) => gap > 0), 'above the drop');
  assert.ok(gaps[gaps.length - 1] > gaps[0] + 5, 'falling behind it: ' + gaps[0] + ' to ' + gaps[gaps.length - 1]);
});

check('while playing, small bubbles fizz between the beats', () => {
  const g = load();
  let spawned = 0, most = 0, threw = 0;
  const seen = watchBursts(g, (b) => { if (b.fizz && g.music.lava.some((o) => o.live && o.t0 === g.st.t && o.gen === 0)) threw++; });
  sim(g, 6, { kick: 0.5, each: () => {
    seen();
    const fizz = g.music.bub.filter((b) => b.live && b.fizz);
    spawned += fizz.filter((b) => b.t0 === g.st.t).length;
    most = Math.max(most, fizz.length);
  } });
  assert.ok(spawned >= 8, 'fizzes: ' + spawned);
  assert.ok(most <= g.BUB_N - 2, 'never takes the slots the beat needs: ' + most);
  assert.ok(threw <= 1, 'fizz throws nothing (a beat burst may share its frame): ' + threw);
  const p = load(); // paused: only the slow simmer
  p.media.playing = false;
  let fizzPaused = 0;
  sim(p, 6, { each: () => { fizzPaused += p.music.bub.filter((b) => b.live && b.fizz).length; } });
  assert.strictEqual(fizzPaused, 0, 'no fizz while paused');
});

check('hops that would run off the end turn back', () => {
  const g = load(), lim = g.CARDS.music[0] / 2 - g.EDGE_IN;
  for (let k = 0; k < 200; k++) {
    g.music.lava.forEach((o) => { o.live = false; });
    g.launch(lim - 50, 6, 40, 1, 0); // the film: from x 125 every hop to the right clamped at 175
    const o = g.music.lava.find((b) => b.live);
    assert.ok(o.x1 >= -lim && o.x1 <= lim, 'lands on the card: ' + o.x1);
    assert.ok(Math.abs(o.x1 - o.x0) >= 30, 'a real hop: ' + (o.x1 - o.x0));
    assert.ok(o.x1 < lim - 0.5, 'never piles up on the end: ' + o.x1);
  }
});

check('a blob leaves on a neck that pinches off, then wobbles round', () => {
  const g = load();
  g.media.playing = false; // nothing else throws blobs
  g.launch(0, 6, 60, 1, 0);
  const i = g.music.lava.findIndex((b) => b.live), wob = [];
  let necked = 0, pinch = -1, stubGone = -1;
  sim(g, 0.7, { each: () => {
    const neck = g.music.uLavaV[i * 4 + 2], len = g.music.uLavaV[i * 4 + 3]; // len < 0: the neck runs to the drop
    if (neck > 0.05 && len < 0) necked++;
    if (pinch < 0 && necked && len >= 0) pinch = g.st.t;
    if (pinch > 0 && stubGone < 0 && neck <= 0.05) stubGone = g.st.t;
    wob.push(g.music.uLava[i * 4 + 3]);
  } });
  assert.ok(necked >= 3, 'the neck shows for a few frames: ' + necked);
  assert.ok(pinch > 0 && pinch < 0.25, 'then pinches off: ' + pinch);
  assert.ok(stubGone > pinch && stubGone < 0.45, 'and what is left of it sinks back: ' + stubGone);
  assert.ok(Math.max(...wob) > 1.2, 'the drop is pulled long as it leaves');
  assert.ok(Math.min(...wob) < 0.97, 'and overshoots round: it wobbles');
  assert.ok(Math.abs(wob[wob.length - 1] - 1) < 0.05, 'then settles round: ' + wob[wob.length - 1]);
});

check('the snapped stub springs back at a steady pace and balls up as it goes', () => {
  const g = load();
  g.media.playing = false; // nothing else throws blobs
  g.launch(0, 6, 60, 1, 0);
  const i = g.music.lava.findIndex((b) => b.live), o = g.music.lava[i], stub = [];
  let neckLen = 0;
  sim(g, 0.5, { each: () => {
    const neck = g.music.uLavaV[i * 4 + 2], len = g.music.uLavaV[i * 4 + 3];
    if (len < 0) neckLen = Math.hypot(o.x - o.x0, o.y - o.y0); // the neck still runs to the drop
    else if (neck > 0.05) stub.push([len, neck]);
  } });
  assert.ok(stub.length >= 5, 'the stub shows for a few frames: ' + stub.length);
  assert.ok(stub[0][0] <= 0.6 * neckLen, `it is left well short of the drop: ${stub[0][0].toFixed(1)} of ${neckLen.toFixed(1)}`);
  const steps = stub.slice(1).map((s, k) => stub[k][0] - s[0]), mean = steps.reduce((a, b) => a + b, 0) / steps.length;
  assert.ok(steps[0] > 0.6 * mean, `it snaps back from the first frame, not slowly at first: ${steps[0].toFixed(2)} vs ${mean.toFixed(2)}`);
  assert.ok(stub[stub.length >> 1][1] > stub[0][1] * 1.15, `and thickens as it gathers: ${stub[0][1].toFixed(2)} to ${stub[stub.length >> 1][1].toFixed(2)}`);
});

check('uniforms stay finite', () => {
  const g = load();
  const arrays = Object.keys(g.music).filter((k) => k[0] === 'u' && g.music[k] instanceof Float32Array);
  assert.ok(arrays.length >= 10, 'uniform arrays: ' + arrays.join(','));
  sim(g, 6, { kick: 0.5, each: () => arrays.forEach((k) => g.music[k].forEach((v) => assert.ok(Number.isFinite(v), k))) });
});

check('palette eases', () => {
  const g = load();
  const from = g.music.pal.map((c) => c.slice()), to = [[0, 0, 1], [0, 1, 0], [1, 0, 0], [1, 1, 1]];
  g.music.palTo = to;
  sim(g, 0.25);
  g.music.pal.forEach((c, i) => c.forEach((v, j) => {
    if (from[i][j] !== to[i][j]) assert.ok((v - from[i][j]) * (v - to[i][j]) < 0, 'between at ' + i + ',' + j);
  }));
  sim(g, 3);
  g.music.pal.forEach((c, i) => c.forEach((v, j) => assert.ok(Math.abs(v - to[i][j]) < 0.01)));
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed += 1; console.log('FAIL ' + name + ': ' + e.message); }
}
console.log(failed ? failed + ' failed' : 'all ' + checks.length + ' passed');
process.exitCode = failed ? 1 : 0;
