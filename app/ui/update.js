'use strict';
// An update, eaten: a glowing drop of new goo hangs above the ball, which wants it but has to ask. Yes and No bud off its sides. Yes: it grabs
// the drop, swallows it and glows more the more has come in, melts, and opens again as the new version. The look and the lines were picked by the
// user (docs/superpowers/specs/2026-12-26-updates-design.md). Loaded before goo.js, after island.js. It draws with what the ball has: the split, a
// free drop, the strings, a lump and the nap's puddle; only the glow is its own, an element on the page. preview/island.test.js checks it.

const UPDATE = {
  calm: 3,              // s of calm before it asks
  day: 24 * 3600e3,     // ms a No lasts, and until it tries again after one that went wrong
  up: 88, r: 17,        // px from the skin to where the drop hangs; its size
  low: 34,              // px Yes and No hang lower than a split's drops
  wish: 1.6, again: 7,  // s before it first reaches for the drop, and between two times
  bud: 2.4,             // s before Yes and No bud off
  meal: 6200, melt: 1500, // ms: swallowed and chewed at least this long, however fast it comes in, so its line is not cut off; melting
  stuck: 40,            // s: an act that takes longer than this is not being drawn
  chew: 0.9,            // s between two bites
};
const RAN_KEY = 'blackdrop-version', LATER_KEY = 'blackdrop-update-later', ATE_KEY = 'blackdrop-ate'; // the page's storage: the version it ran as last, quiet until (ms), it has eaten before

const update = {
  version: null, on: null,          // the new one out there; what goes on: ask, eat, melt, no, spit or rise
  t0: 0, since: 0, fired: {},       // s: when that began, and the calm before it; what has happened in it once
  form: null,                       // what it was, and is again afterwards
  share: 0, fill: 0, bite: 0,       // how much of it has come in, and how far the glow is with showing it; s: the next bite
  s: 0, s0: 0, nap0: 0, lean: 0,    // how far Yes and No are out, and were when this began, as was the puddle; the drop leans to the one under the mouse
  out: false,                       // Yes and No can be clicked
  way: -1,                          // the drop hangs above the ball, or below it (1) close to the top of the screen
  drop: { x: 0, y: 0 },             // where the drop hangs, from the ball's middle
  glow: { x: 0, y: 0, r: 0, sx: 1, sy: 1, k: 0 }, // its middle and size in goo px, its squash, how bright
};

// ---------- when ----------

/** There is one, and no No holds it back. */
const updateWaits = () => !!update.version && Date.now() >= Number(localStorage.getItem(LATER_KEY) || 0);
const updateLater = () => localStorage.setItem(LATER_KEY, String(Date.now() + UPDATE.day));

/** From the app: there is a newer version. now: "Update now" in the panel, so an earlier No is over. */
function updateFound(news) {
  if (typeof news?.version !== 'string' || !news.version || update.on) return;
  update.version = news.version;
  $('up-yes').setAttribute('aria-label', 'Yes, update to version ' + news.version);
  if (!news.now) return;
  localStorage.removeItem(LATER_KEY);
  if (dock.on && habits.island && islandFree()) islandOut();
}

function updateShare(n) { update.share = Math.max(update.share, clamp01(Number(n) || 0)); }

/** At the desktop, seen, and nothing else going on. shortcut: with the island off and the ball put on an edge by hand it never asks by itself, only from the panel. */
const updateFree = () => !!gfx.gooD && (voice.met || voice.quiet) && !voice.line && island.where !== 'app' && !island.out && circleFree() && KEPT.includes(st.mode)
  && !(st.busy || st.unseen || st.pointer || st.menus || ball.ev || ball.eat.on || clk.eat.on || circle.hidden)
  && !(search.coming || search.called || search.back || search.reeling());

/** Four times a second (goo.js), not in a frame: a page behind an app may not be drawing. */
function updateTick() {
  const u = update;
  if (u.on === 'ask' && !island.out && habits.island && islandCalls()) { updateEnd(); return; } // off to the edge; there the line glows
  if (['no', 'spit', 'rise'].includes(u.on) && seconds() - u.t0 > UPDATE.stuck) updateEnd(); // or it would never go to the edge
  if (u.on || !updateWaits() || !updateFree()) { u.since = 0; return; }
  u.since ||= seconds();
  if (seconds() - u.since > UPDATE.calm) updateAsk();
}

// ---------- what ----------

function updatePhase(on) { Object.assign(update, { on, t0: seconds(), fired: {}, s0: update.s, nap0: ball.nap, bite: 0 }); }

/** Which way there is room for the drop. The small ball moves to where there is (circle.js). */
function updateWay() {
  const { win } = dock, q = floating() ? null : homeScreen(win);
  return q && win.y + (ANCHOR.y - (BALL_R + UPDATE.up + 2 * UPDATE.r) * st.zoom) * q.s < q.y ? 1 : -1;
}

/** Its question: as the ball, wherever it is. */
function updateAsk() {
  const u = update;
  u.form ||= st.mode;
  u.way = updateWay();
  go('ball');
  updatePhase('ask');
}

/** Yes or No (goo.js). */
function updatePick(id) {
  if (update.on !== 'ask') return;
  if (id === 'yes') { updateEat(); return; }
  updateLater();
  updatePhase('no');
}

/** Not in frames: whatever covers it meanwhile, the update goes on. */
async function updateEat() {
  const u = update;
  Object.assign(u, { share: 0, fill: 0 });
  updatePhase('eat');
  try {
    await Promise.all([invoke('update_fetch'), pause(UPDATE.meal)]);
    updatePhase('melt');
    await pause(UPDATE.melt);
    await invoke('update_install'); // it closes here, and opens as the new version
  } catch (e) {
    logError(e);
    updateLater();
    updatePhase('spit');
  }
}

/** It is what it was. Called away as something else (the search, an edge), it stays that, and is the old form after the next question. */
function updateEnd() {
  const u = update, { form } = u;
  Object.assign(u, { on: null, since: 0 });
  if (st.mode !== 'ball') return;
  u.form = null;
  if (form && !island.out) go(form);
}

/** Opened as a version it was not the last time: it has just eaten. No introduction then. */
async function updateInit() {
  const now = await tauri.app.getVersion(), was = localStorage.getItem(RAN_KEY);
  localStorage.setItem(RAN_KEY, now);
  if (!was || was === now) return;
  voice.met = true;
  if (st.mode !== 'ball') { update.form = st.mode; go('ball'); }
  updatePhase('rise');
}

/** Also over a song: you clicked, or it has just eaten. */
function updateSay(line) {
  if (voice.quiet || st.busy) return false;
  say(line);
  return true;
}

/** The first time always this one line, after that any of them. */
function updateSaid() {
  const first = !localStorage.getItem(ATE_KEY);
  if (updateSay(first ? LINES.find((l) => l.id === 'absorbed') : pickLine(['fed']))) localStorage.setItem(ATE_KEY, '1');
}

// ---------- per frame ----------

/** One frame of it, from step(), after ballFrame has cleared what the ball's acts drive. */
function updateFrame(dt, reduced) {
  const u = update, c = ballCenter(), a = reduced ? 99 : seconds() - u.t0, g = { k: 0 }; // reduced: everything is simply there
  u.s = 0;
  if (u.on === 'ask' && st.mode !== 'ball') updateEnd();
  if (u.on && st.mode === 'ball') ({ ask: updateAsking, eat: updateEating, melt: updateMelting, no: updateRefused, spit: updateSpat, rise: updateRising })[u.on](a, c, g, dt, reduced);
  else if (!u.on && dock.on && !dock.isOpen && habits.island && updateWaits()) { // the line glows, and holds still
    const [nx, ny] = EDGES[dock.spot.edge];
    Object.assign(g, { x: dock.o.x + nx * 2, y: dock.o.y + ny * 2, r: 62, sx: nx ? 0.3 : 1, sy: ny ? 0.3 : 1, k: 0.8 });
  }
  if (u.on !== 'ask') u.lean = 0;
  const w = u.glow, k = w.k + (g.k - w.k) * (reduced ? 1 : 1 - Math.exp(-dt * 7));
  Object.assign(w, g.k ? { sx: 1, sy: 1, ...g } : {}, { k: Math.abs(k - g.k) < 0.004 ? g.k : k });
}

/** Yes and No on the ball's sides, s of the way out. */
function updateSides(s) {
  update.s = s;
  const low = (i) => (UPDATE.low + 4 * Math.sin(st.t * 1.6 + i * 1.9)) * s;
  ball.split.set([s, low(0), low(1)]);
}

/** The free drop at a place from the ball's middle, and its glow. */
function updateDrop(c, g, x, y, r) {
  ball.fling.set([c.x + x, c.y + y, 0, -r], 0);
  Object.assign(ball.gaze, { x, y, next: st.t + 0.4 }); // it can't take its eyes off it
  Object.assign(g, { x: c.x + x, y: c.y + y, r: 3.1 * r, k: r > 1 ? 1 : 0 });
}

function updateAsking(a, c, g, dt, reduced) {
  const u = update, U = UPDATE;
  if (!u.fired.here) { // first it is the ball: a clock packs up its threads before that
    if (st.w[0] < 0.97) { u.t0 = seconds(); return; }
    u.fired.here = true;
  }
  const fall = 130 * Math.exp(-3.2 * a) * Math.cos(7 * a), out = ramp(a, U.bud, 1.1);
  updateSides(out);
  const over = out > 0.9 ? [0, 1].find((i) => { const p = updateSide(i, c); return Math.hypot(st.mouse.x - p.x, st.mouse.y - p.y) < 44; }) : undefined;
  u.lean += ((over === 0 ? 1 : over === 1 ? -1 : 0) - u.lean) * (reduced ? 1 : 1 - Math.exp(-dt * 9)); // glad over Yes, small over No
  Object.assign(u.drop, { x: 7 * Math.sin(st.t * 1.1), y: u.way * (BALL_R + U.up - 5 * Math.sin(st.t * 1.7) - 9 * u.lean + fall) });
  const r = U.r * ramp(a, 0, 0.3) * (1 + 0.2 * u.lean);
  updateDrop(c, g, u.drop.x, u.drop.y, r);
  // It reaches for it, almost has it, and snatches its strings back: not without your word.
  const t = (a - U.wish) % U.again, wish = reduced || a < U.wish ? 0 : 0.86 * ramp(t, 0, 0.8) * (1 - ramp(t, 1.25, 0.2));
  if (wish > 0.01) grip(c, c.x + u.drop.x, c.y + u.drop.y, r, wish); else st.tend.x = st.tend.v = 0;
  if (!reduced && t > 1.25 && t < 1.6 && a > u.bite) { u.bite = a + 2; jolt(-Math.PI / 2, -0.7); st.face.surprise = 0.7; }
  if (once(u, 'see', a > 0.35)) { st.face.surprise = 1; jolt(-Math.PI / 2, 0.6); }
  if (once(u, 'say', a > 1) && !media.playing) updateSay(pickLine(['offer'])); // nobody asked it: not over a song
}

/** Where Yes (0) or No (1) hangs, as the shader draws a split's drops. */
function updateSide(i, c) {
  return { x: c.x + (i * 2 - 1) * (BALL_R * 0.42 + SPLIT_OUT * update.s), y: c.y + BALL_R * 0.32 + ball.split[i + 1] };
}

function updateEating(a, c, g, dt) {
  const u = update, U = UPDATE, p = s01((a - 0.75) / 0.95), sunk = ramp(a, 1.6, 0.3);
  updateSides(u.s0 * (1 - ramp(a, 0, 0.45)));
  u.fill += (u.share - u.fill) * (1 - Math.exp(-dt * 2));
  if (sunk < 1) {
    const x = u.drop.x * (1 - p) + 9 * (1 - p) * ramp(a, 0.5, 0.1) * Math.sin(a * 15), y = u.drop.y + (u.way * (BALL_R - 4) - u.drop.y) * p; // it wriggles on the strings
    updateDrop(c, g, x, y, U.r * (1 - sunk));
    grip(c, c.x + x, c.y + y, U.r, (ramp(a, 0.1, 0.35) + ramp(a, 0.42, 0.2)) * (1 - sunk));
  } else st.tend.x = st.tend.v = 0;
  if (once(u, 'grab', a > 0.5)) jolt(-Math.PI / 2, 0.5);
  if (once(u, 'gulp', a > 1.75)) { jolt(Math.PI / 2, -0.8); ripple(c.x, c.y + u.way * BALL_R, 0.9); st.face.surprise = 0.6; u.bite = 2.5; }
  if (a < 1.6) return;
  const rl = U.r * LUMP * (1 - 0.7 * u.fill) * sunk, ang = (u.way * Math.PI) / 2 + 1.4 * (a - 1.6), lump = skin(Math.cos(ang), Math.sin(ang), 0.35, BALL_R - rl + LUMP_OUT);
  ball.lump.set([...lump, rl]);
  ball.squint = 0.3 + 0.1 * Math.sin(a * 7);
  if (u.bite && a > u.bite) { u.bite = a + U.chew; u.fired.side = -(u.fired.side || 1); jolt(Math.PI / 2, 0.35 * u.fired.side); }
  if (once(u, 'say', a > 2.1)) updateSay(pickLine(['chew']));
  st.bass = Math.max(st.bass, (0.2 + 0.45 * u.fill) * (0.7 + 0.3 * Math.sin(a * 5))); // its rim lights up with it
  const mix = (from, to) => from + (to - from) * Math.max(u.fill, 0.25 * sunk);
  Object.assign(g, { x: mix(lump[0], c.x), y: mix(lump[1], c.y), r: 52 + 88 * u.fill + 5 * Math.sin(a * 5), k: 0.65 });
}

/** The puddle and the light in it: how it closes, and how it opens again. */
function updatePuddle(nap, c, g, k) {
  ball.nap = nap;
  ball.squint = nap;
  Object.assign(g, { x: c.x, y: c.y + BALL_R * 0.72 * nap, r: 140, sx: 1 + 0.15 * nap, sy: 1 - 0.62 * nap, k });
}

function updateMelting(a, c, g) {
  if (once(update, 'melt', true)) { jolt(Math.PI / 2, 0.5); st.wobble = Math.max(st.wobble, 0.5); }
  updatePuddle(ramp(a, 0, 1.2), c, g, 0.75);
}

function updateRising(a, c, g) {
  if (!gfx.gl) { update.t0 = seconds(); return; } // the goo is not up yet
  updatePuddle(1 - ramp(a, 1.2, 1.3), c, g, 0.75 * (1 - ramp(a, 2.2, 1.6)));
  if (once(update, 'up', a > 2.2)) { jolt(-Math.PI / 2, 0.9); ripple(c.x, c.y, 1); st.face.surprise = 1; }
  if (once(update, 'say', a > 2.6)) updateSaid();
  if (a > 4.5 && !voice.line) updateEnd();
}

/** The drop goes flying out of the window, b s after the knock. */
function updateKnocked(b, c, g, from) {
  if (b > 0.6) return;
  updateDrop(c, g, from.x + 480 * b, from.y - 150 * b + 520 * b * b, UPDATE.r * (1 - ramp(b, 0.3, 0.28)));
}

function updateRefused(a, c, g) {
  const u = update, KNOCK = 0.4;
  updateSides(u.s0 * (1 - ramp(a, 0, 0.45)));
  if (a < KNOCK) updateDrop(c, g, u.drop.x, u.drop.y, UPDATE.r); else updateKnocked(a - KNOCK, c, g, u.drop);
  if (once(u, 'knock', a > KNOCK - 0.08)) { jolt(-Math.PI / 2, 1.2); st.head.vy -= 260; }
  if (once(u, 'say', a > 0.9)) updateSay(pickLine(['refused']));
  ball.squint = 0.45 * ramp(a, 0.8, 0.3) * (1 - ramp(a, 2.2, 0.3)); // it sulks, looking away
  if (a > 1) Object.assign(ball.gaze, { x: -190, y: 60, next: st.t + 0.4 });
  if (a > 2.6 && !voice.line) updateEnd();
}

/** It went down wrong: back up it comes. */
function updateSpat(a, c, g) {
  const u = update, POP = 0.9, rl = UPDATE.r * LUMP;
  ball.nap = u.nap0 * (1 - ramp(a, 0, 0.7));
  if (a < POP) {
    const lump = skin(0.5 * (1 - ramp(a, 0, POP)), -1, 0.3, BALL_R - rl + LUMP_OUT);
    ball.lump.set([...lump, rl * ramp(a, 0.2, 0.4)]);
    ball.squint = 0.6;
    Object.assign(g, { x: lump[0], y: lump[1], r: 52, k: 0.8 });
  } else updateKnocked(a - POP, c, g, { x: 0, y: -BALL_R - 8 });
  if (once(u, 'pop', a > POP)) { jolt(-Math.PI / 2, 1); ripple(c.x, c.y - BALL_R, 0.9); st.face.surprise = 1; }
  if (once(u, 'say', a > POP + 0.5)) updateSay(pickLine(['bad']));
  if (a > 3.2 && !voice.line) updateEnd();
}

/** Yes, No and the glow over the goo, from place() in goo.js. */
function updatePlace(show) {
  const u = update, { x, y, r, sx, sy, k } = u.glow, el = $('glow'), z = st.zoom, c = ballCenter();
  ['up-yes', 'up-no'].forEach((id, i) => {
    const p = updateSide(i, c);
    show($(id).parentNode, ANCHOR.x + p.x * z - 60, ANCHOR.y + p.y * z - 36, u.on === 'ask' ? u.s : 0, 0.55, z);
  });
  const out = u.on === 'ask' && u.s > 0.8;
  if (out !== u.out) { u.out = out; updateClickThrough(ANCHOR.x + st.mouse.x * z, ANCHOR.y + st.mouse.y * z); } // they can come out under a still mouse
  const look = k ? 'translate(' + (ANCHOR.x + x * z).toFixed(1) + 'px,' + (ANCHOR.y + y * z).toFixed(1) + 'px) scale(' + (r * sx * z / 100).toFixed(3) + ',' + (r * sy * z / 100).toFixed(3) + ')' : '';
  if (look !== u.look) { u.look = look; el.style.transform = look; el.style.visibility = look ? 'visible' : 'hidden'; } // written only when it changes: the line on the edge must cost nothing
  if (k !== u.bright) { u.bright = k; el.style.opacity = k.toFixed(3); }
}
