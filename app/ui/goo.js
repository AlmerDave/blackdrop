// Blackdrop page: the goo's physics and morphs, the music and clock cards, and the glue to main.rs.
// Shaders live in shaders.js, anime.js touches in polish.js.
'use strict';

const tauri = window.__TAURI__;
const appWindow = tauri.window.getCurrentWindow();
const { invoke } = tauri.core;
const { listen } = tauri.event;

const W = 600, H = 540;
const ANCHOR = { x: 300, y: 270 };
const SHAPES = ['ball', 'menu', 'music', 'clock', 'search', 'dock']; // dock: on the screen's edge (dock.js)
const FORMS = new Set(['music', 'clock', 'search']);
const DIRS = [[0, -1], [-0.866, 0.5], [0.866, 0.5]];
const POD_DIST = 172;
const ACCENTS = {
  ball: [0.62, 0.5, 1.0], menu: [0.62, 0.5, 1.0], music: [0.3, 0.9, 0.6],
  clock: [0.42, 0.16, 0.92], search: [0.66, 0.36, 1.0], dock: [0.42, 0.16, 0.92],
};
// The aura the ball, menu and clock glow with: it holds each color, then flows into the next.
const AURA = [[0.66, 0.36, 1.0], [1.0, 0.3, 0.75], [1.0, 0.24, 0.3], [1.0, 0.55, 0.18], [0.82, 0.28, 0.6]]; // violet, magenta, red, orange, plum
const AURA_HOLD = 4.5;     // s per aura color, the flow into the next included
const AURA_FORMS = new Set(['ball', 'menu']); // the clock keeps one deep violet
let auraAt = 0; // when the clock's text last took the aura color
const CARDS = { music: [440, 210] };
// Top-left corner of each form's HTML layer, and where its collapse droplet buds off, both relative to ANCHOR.
const ORIGINS = { music: [-220, -105], clock: [-160, -120] };
const BEADS = { music: [232, -117], clock: [138, 62] }; // the clock's buds off the puddle's right end
const BURST = { ball: [74, 74], music: [210, 100] }; // the clock and the search have no burst: the weave and the stretch are the show
const BALL_R = 84;
const BALL_HIT = 100;      // px around the ball that catch the mouse
const CORE_HIT = 70;       // menu core
const LOOK_RANGE = 260;    // how far away the ball starts paying attention to the cursor
const DRAG_START = 5;      // px a press must travel before it becomes a window drag
const DRAG_STRETCH = 140;  // max px the body trails behind while the window is dragged
const MENU_AWAY = 300;     // cursor distance that counts as "left the menu"
const MENU_IDLE = 2.5;     // s away before the menu folds back into the ball
const TIME_WRAP = 16384;   // s; uTime wraps here (about 4.5 h) so float32 keeps millisecond steps
const SEEK_HOLD = 1500;    // ms after a seek when the player's own position report is ignored
const FINGER_REACH = 60;   // px beyond the goo where the cursor starts pushing it away
const CARD_REACH = 36;     // same for a card's edge
const CURIOUS_AFTER = 0.7; // s the cursor must hover nearby and still before tendrils reach for it
const KICK_GAP = 0.22;     // s between bass ripples, so a fast beat doesn't blur into one wobble
const BANDS_STALE = 300;   // ms without audio bands before the bars fall quiet
const BANDS = 12;
const SCRUB_DOTS = 32;
const SEEK_STEP = 5;       // s per arrow key on the scrubber

const $ = (id) => document.getElementById(id);
const root = $('root'), canvas = $('goo'), scrub = $('scrub');
const podEls = [$('pod0'), $('pod1'), $('pod2')];
/** The circle's drops: made once, filled anew when they turn. Their icons are chalk like the three pods', which music, clock and search borrow. */
const ringEls = DIRS.map(() => {
  const el = document.createElement('div');
  el.className = 'layer pod drop';
  el.append(document.createElement('button'));
  el.firstChild.className = 'gb';
  $('pod2').after(el);
  return el;
});
function ringPaint() {
  const borrowed = { music: 0, clock: 1, search: 2 };
  ringSets()[circle.set].forEach(({ id, label, icon }, i) => {
    const b = ringEls[i].firstChild, name = document.createElement('span');
    b.dataset.ring = id;
    name.textContent = label;
    if (icon) {
      b.innerHTML = '<svg width="30" height="30" viewBox="8 8 48 48" fill="none" stroke="#f4f6ff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + icon
        + '"/><path d="' + icon + '" transform="translate(1.5 1.1) rotate(1.6 32 32)" opacity="0.5"/></svg>';
    } else {
      const svg = podEls[borrowed[id]].querySelector('svg').cloneNode(true);
      svg.setAttribute('width', 30); svg.setAttribute('height', 30);
      b.replaceChildren(svg);
    }
    b.append(name);
  });
}
const formEls = { music: $('music'), clock: $('clock') };
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const logError = (e) => console.error('[blackdrop]', e);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (v) => clamp(v, 0, 1);
const vec = () => ({ x: 0, y: 0, vx: 0, vy: 0 });

const st = {
  mode: 'ball', prevMode: 'ball', modeAt: 0, t: 0, last: 0, zoom: 1, // zoom: the picture's scale round ANCHOR (circle.js)
  w: [1, 0, 0, 0, 0, 0],
  pods: DIRS.map(() => ({ x: 0, v: 0, hv: 0 })),
  head: vec(), body: vec(), look: vec(), shy: vec(), finger: vec(),
  press: { x: 0, v: 0 }, dent: { x: 0, v: 0 }, tend: { x: 0, v: 0 }, jelly: { x: 0, v: 0 }, jellyAng: 0,
  mouse: { x: -9999, y: -9999 }, prevMouse: null, mouseV: { x: 0, y: 0 }, speed: 0, fingerZ: 0,
  accent: ACCENTS.ball.slice(), accentMix: 0.3, album: null,
  bars: new Float32Array(BANDS), bandsIn: new Float32Array(BANDS), bandsAt: 0, bass: 0, prevBass: 0, lastKick: -9,
  rip: new Float32Array(16), ripNext: 0,
  face: { yaw: 0, pitch: 0, open: 1, lid: 0, blinkAt: -1, nextBlink: 2.5, surprise: 0 },
  wobble: 0, burstT: 99, burstHalf: BURST.ball, seed: 0,
  busy: false, unseen: false, awaySince: -1, lastMin: -1, lastSec: 0, bead: 0, beadHover: false,
  pointer: null, // an active left press that has not turned into a drag yet
  menus: 0, // right-click menus open: the ball and the clock don't eat the mouse meanwhile
  nextFeeler: 3, nextPeek: 8, peekUntil: -1, peekAt: 0, nextCrawl: 20, nextLoose: 30,
  reach: { x: 0, v: 0 }, reachTo: vec(), reachCalm: 0,
  feelers: [0, 1].map(() => ({ x: 0, y: 0, ang: 0, t0: -9, dur: 1, len: 0, curl: 1, done: true })),
  peek: { x: 0, v: 0 }, peekX: { x: 0, v: 0 },
  nextDrip: 5,
};
const feelerA = new Float32Array(8), feelerB = new Float32Array(4);
const media = { track: null, at: 0, playing: false, played: -1, hover: -1, label: '', seekAt: -Infinity };

const spring = (s, target, k, c, dt) => {
  s.v += (k * (target - s.x) - c * s.v) * dt;
  s.x += s.v * dt;
};
const spring2 = (s, tx, ty, k, c, dt) => {
  s.vx += (k * (tx - s.x) - c * s.vx) * dt;
  s.vy += (k * (ty - s.y) - c * s.vy) * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
};
const fmt = (sec) => {
  const s = Math.max(0, Math.floor(sec || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const ballCenter = () => ({ x: (st.body.x + st.head.x) / 2 + st.shy.x, y: (st.body.y + st.head.y) / 2 + st.shy.y });
/** Where the white eyes sit: the ball, the menu's core, the clock's peeking head or the search bar's front end. show is 0 with no face. */
function faceSpot() {
  const c = ballCenter(), h = peekHead();
  const ballR = BALL_R * (1 - 0.1 * st.press.x) * (1 + 0.04 * st.bass);
  // [weight, x, y, radius, depth] for each form that wears the face; on the music card it is the bulb that is the
  // play button (music.js). The ball's eyes close as it melts into the clock's pool and open once it has gathered
  // back. A breath lifts the face with the top; a nap sinks it with the small head that peeks out of the puddle.
  const napR = ballR * (1 - 0.25 * ball.nap), napY = c.y + ballR * 0.62 * ball.nap - napR * ball.breath; // the nap's low dome
  const b = music.uBulb, e = dock.face;
  const spots = [[st.w[0] * (1 - st.w[3]) ** 2, c.x, napY, napR, 0], [st.w[1], 0, 0, 58, 0],
    [st.w[3] * clamp01((h.a - 0.4) / 0.3), h.x, h.y, h.r, 0], [st.w[4], ...searchFace(), 0], [st.w[2], b[0], b[1], b[2], BULB_Z],
    [st.w[5] * e[0], e[1], e[2], e[3], e[4]]];
  const sum = spots.reduce((s, sp) => s + sp[0], 0);
  if (sum < 1e-3) return { x: c.x, y: c.y, r: ballR, z: 0, show: 0 };
  const mix = (k) => spots.reduce((s, sp) => s + sp[0] * sp[k], 0) / sum;
  return { x: mix(1), y: mix(2), r: mix(3), z: mix(4), show: Math.min(1, sum) };
}
/** Signed distance from (x, y) to a w by h box centered on ANCHOR: negative inside. */
const boxDist = (x, y, w, h) => {
  const qx = Math.abs(x) - w / 2, qy = Math.abs(y) - h / 2;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
};

// ---------- modes ----------

function go(mode) {
  const from = st.mode;
  if (from === mode) return;
  if (mode === 'search' && !gfx.gooQ) { st.wobble = 1; return; } // only right after the very first start
  if (BURST[mode] && (FORMS.has(mode) || (mode === 'ball' && BURST[from] && FORMS.has(from)))) {
    st.burstT = 0;
    st.seed = (st.seed + 1) % 89;
    st.burstHalf = BURST[mode];
  }
  st.wobble = mode === 'menu' ? 0.5 : 1;
  st.prevMode = from;
  st.modeAt = st.t;
  st.mode = mode;
  st.awaySince = -1;
  st.beadHover = false;
  if (mode === 'menu') ringOpen();
  if (mode === 'music') showTitle(true);
  if (mode === 'clock') clockEnter();
  if (mode === 'search') searchEnter();
}

/** The glow color for a form: the album's color while music plays, otherwise the form's own. */
function accentFor(mode) {
  const albumLit = st.album && (mode === 'music' || (mode === 'ball' && media.playing));
  if (albumLit) return st.album;
  if (!AURA_FORMS.has(mode)) return ACCENTS[mode];
  const p = st.t / AURA_HOLD, i = Math.floor(p), f = clamp01((p - i - 0.55) / 0.45), k = f * f * (3 - 2 * f);
  const a = AURA[i % AURA.length], b = AURA[(i + 1) % AURA.length];
  return a.map((v, j) => v + (b[j] - v) * k);
}

// ---------- webgl ----------

const gfx = {};

function initGL() {
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return false;
  // The goo is a raymarch per pixel; cap the resolution so 4K screens don't pay 4x.
  gfx.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.round(W * gfx.dpr);
  canvas.height = Math.round(H * gfx.dpr);
  const halves = { music: CARDS.music.map((v) => v / 2) };
  const web = { np: WEB_PTS, ng: WEB_GROUPS, pad: WEB_PAD, puddle: [PUDDLE.y, PUDDLE.rx, PUDDLE.ry] };
  const src = buildShaders({ ballR: BALL_R, podDist: POD_DIST, halves, beads: BEADS, bar: BAR, web });
  const build = (vs, fs) => {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, text]) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, text);
      gl.compileShader(sh);
      gl.attachShader(p, sh);
    });
    gl.bindAttribLocation(p, 0, 'a'); // both goo programs share the quad's vertex array
    gl.linkProgram(p);
    return p;
  };
  gfx.build = (name) => build(src.QUAD_VS, src[name]); // the rare shader copies, compiled later by finishGL
  const goo = build(src.QUAD_VS, src.GOO_FS), part = build(src.PART_VS, src.PART_FS), mist = build(src.MIST_VS, src.MIST_FS);
  // The goo shader takes the GPU's compiler about a minute the first time (ANGLE caches it after). Waiting on it
  // in one blocking call froze the page and sometimes lost the GL context, so it compiles in the background and the
  // goo appears once it is ready (draw() skips frames until then).
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const ready = () => {
    if (gl.isContextLost()) { $('nogl').style.display = 'block'; return; }
    if (par && ![goo, part, mist].every((p) => gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR))) { setTimeout(ready, 250); return; }
    if ([goo, part, mist].every((p) => gl.getProgramParameter(p, gl.LINK_STATUS))) { finishGL(gl, goo, part, mist); return; }
    [goo, part, mist].forEach((p) => {
      gl.getAttachedShaders(p).forEach((sh) => { if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) logError(gl.getShaderInfoLog(sh)); });
      logError(gl.getProgramInfoLog(p));
    });
    $('nogl').style.display = 'block';
  };
  ready();
  return true;
}

/** Buffers and uniform locations once the programs have linked; draw() starts with gfx.gl set. */
function finishGL(gl, goo, part, mist) {
  gfx.vaoQuad = gl.createVertexArray();
  gl.bindVertexArray(gfx.vaoQuad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(goo, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gfx.vaoEmpty = gl.createVertexArray();
  gl.bindVertexArray(null);
  const names = (p, list) => Object.fromEntries(list.map((k) => [k, gl.getUniformLocation(p, k)]));
  const gooNames = (p) => names(p, ['uRes', 'uScale', 'uTime', 'uAnchor', 'uBody', 'uHead', 'uLook', 'uShy', 'uJelly', 'uFinger',
    'uRip', 'uTend', 'uFace', 'uWBall', 'uWMenu', 'uWMusic', 'uWClock', 'uPod', 'uWobble',
    'uPress', 'uBars', 'uBass', 'uAccent', 'uAccentMix', 'uBead',
    'uFaceC', 'uBulb', 'uDrip', 'uDripB', 'uTendA', 'uTendB', 'uPeek', 'uPeekS', 'uWeb', 'uWebBox', 'uWebRange', 'uSecBead', 'uFall', 'uCrawl', 'uReach', 'uReachA', 'uGrab', 'uHeavy', 'uLid', 'uBlob', 'uBlobV', 'uBlobReach', 'uMimic', 'uLump', 'uPerch', 'uGrip', 'uClaw', 'uSplit', 'uFling', 'uCoil', 'uNap', 'uZzz', 'uSleep', 'uShock',
    'uBub', 'uLava', 'uLavaV', 'uSplat', 'uPal', 'uLavaBox', 'uHeat', 'uWavePh', 'uWaveM', 'uLavaH', // this row only the music copy has (the waves the dock's too)
    'uWSearch', 'uSearch', // these two only the search's
    'uWDock', 'uDockO', 'uDockN', 'uDockA', 'uDockB', 'uDockC']); // and this one only the dock's
  gfx.ug = gooNames(goo);
  gfx.up = names(part, ['uT', 'uRes', 'uScale', 'uAnchor', 'uHalf', 'uSeed', 'uAccent']);
  gfx.um = names(mist, ['uMist', 'uMistC', 'uRes', 'uScale', 'uAnchor']);
  gl.viewport(0, 0, canvas.width, canvas.height);
  Object.assign(gfx, { gl, goo, part, mist });
  // Copies of the goo shader with heavy shapes compile in the background once the goo is up: the mimic's desktop
  // icons (gfx.gooM: the ball can't mimic until it is ready, see startEvent), a sound hit's standing-wave peaks
  // (gfx.gooS: till then a hit plays without them), the music form's lava, waves and album light (gfx.gooU: till
  // then the card shows without them), the edge dock (gfx.gooD: till then no edge catches it) and the search bar
  // (gfx.gooQ, the lightest: till then its pod only wobbles). The everyday shader never pays for any of them.
  const par = gl.getExtension('KHR_parallel_shader_compile');
  [['Q', 'GOO_SEARCH_FS'], ['M', 'GOO_MIMIC_FS'], ['S', 'GOO_SHOCK_FS'], ['U', 'GOO_MUSIC_FS'], ['D', 'GOO_DOCK_FS']].forEach(([k, name]) => {
    const p = gfx.build(name);
    const ready = () => {
      if (gl.isContextLost()) return;
      if (par && !gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) { setTimeout(ready, 500); return; }
      if (gl.getProgramParameter(p, gl.LINK_STATUS)) { gfx['ug' + k] = gooNames(p); gfx['goo' + k] = p; return; }
      gl.getAttachedShaders(p).forEach((sh) => { if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) logError(gl.getShaderInfoLog(sh)); });
      logError(gl.getProgramInfoLog(p)); // the rest of the goo runs fine without it
    };
    ready();
  });
}

// ---------- physics, per frame ----------

function step(dt, reduced) {
  const mode = st.mode;
  const ease = (r) => (reduced ? 1 : 1 - Math.exp(-dt * r));
  const since = st.t - st.modeAt;
  // Picking the clock drops the ball: it falls under gravity and keeps its shape till it lands in the puddle's spot.
  const falling = mode === 'clock' && !reduced && since < DROP_FALL;
  // Leaving the clock, the puddle first takes back everything it wove (no threads left hanging in the air).
  const packing = mode !== 'clock' && st.w[3] > 0.5 && !reduced && since < PACK_MAX && !clockPacked() && !search.coming && !island.leap; // no time for it when called, or on its way to the edge
  // The search bar whips back into a round drop before it is the ball again; both are the same drop then, so the change is quick.
  const reeling = search.reeling();
  const si = reeling ? 4 : falling ? 0 : packing ? 3 : SHAPES.indexOf(mode);
  const rate = search.coming || (island.out && !island.out.shown) ? 14 : island.leap && mode === 'ball' ? 6 : falling || mode === 'search' || (mode === 'ball' && st.prevMode === 'search') ? 6 : mode === 'menu' ? 5 : mode === 'ball' ? (FORMS.has(st.prevMode) ? 2.2 : 5) : mode === 'clock' ? 3 : mode === 'dock' ? 7 : 1.3;
  for (let i = 0; i < st.w.length; i++) st.w[i] += ((i === si ? 1 : 0) - st.w[i]) * ease(rate);
  const acc = accentFor(mode);
  for (let i = 0; i < 3; i++) st.accent[i] += (acc[i] - st.accent[i]) * ease(2);
  st.accentMix += ((acc === st.album ? 0.85 : mode === 'clock' || mode === 'dock' ? 0.95 : AURA_FORMS.has(mode) || mode === 'search' ? 0.8 : 0.3) - st.accentMix) * ease(2); // the aura shows over the oil-slick sheen

  st.pods.forEach((p, i) => {
    const tgt = mode === 'menu' && !circle.turn && (reduced || st.t - st.modeAt > i * 0.08) ? 1 : 0; // st.t stands still under reduced motion
    if (reduced) p.x = tgt; else spring(p, tgt, 150, tgt ? 11 : 22, dt);
    const [ux, uy] = podDir(i), px = ux * POD_DIST * p.x, py = uy * POD_DIST * p.x;
    const near = tgt && Math.hypot(st.mouse.x - px, st.mouse.y - py) < 52 ? 1 : 0;
    p.hv += (near - p.hv) * ease(10);
  });

  // Head springs home, body trails it: a window drag pushes the body away and it catches up.
  const sitY = PUDDLE.y - 40; // the ball's head sitting in the puddle's spot
  spring2(st.head, dock.shift, mode === 'clock' || packing ? sitY : 0, 120, 10, dt); // leaving, it springs up out of the puddle
  if (falling) { const k = since / DROP_FALL; st.head.y = sitY * k * k; st.head.vy = (2 * sitY * k) / DROP_FALL; }
  else if (mode === 'clock' && !clk.landed) { // the landing: it squashes, the spring carries it on into a dip, the pool ripples
    clk.landed = true;
    if (!reduced) { jolt(Math.PI / 2, -1.4); ripple(0, PUDDLE.y - 20, 1); }
  }
  spring2(st.body, st.head.x, st.head.y, 70, 9, dt);
  trackCursor(dt);
  touch(dt, reduced);
  eyes(dt, reduced);
  audio(reduced);
  clockFrame(dt, reduced);
  ballFrame(dt, reduced);
  petFrame(dt, reduced);
  updateFrame(dt, reduced);
  islandFrame(dt, reduced);
  dockFrame(dt, reduced);
  musicFrame(dt, reduced);
  searchFrame(dt, reduced);
  voiceFrame(dt, reduced);
  circleFrame(dt, reduced);

  st.wobble = reduced ? 0 : st.wobble * Math.exp(-dt * 1.3);
  st.burstT += dt;
  st.bead += ((st.beadHover ? 1 : 0) - st.bead) * ease(12);

  if (mode === 'menu' && Math.hypot(st.mouse.x, st.mouse.y) > MENU_AWAY) {
    const now = performance.now() / 1000; // wall time: st.t stands still under reduced motion
    if (st.awaySince < 0) st.awaySince = now;
    else if (now - st.awaySince > MENU_IDLE) go('ball');
  } else {
    st.awaySince = -1;
  }
}

function trackCursor(dt) {
  const m = st.mouse, prev = st.prevMouse || m;
  st.mouseV = { x: (m.x - prev.x) / dt, y: (m.y - prev.y) / dt };
  st.prevMouse = { x: m.x, y: m.y };
  st.speed += (Math.min(Math.hypot(st.mouseV.x, st.mouseV.y), 5000) - st.speed) * (1 - Math.exp(-dt * 10));
  // The ball eyes the cursor with a liquid lag instead of snapping onto it.
  const c = faceSpot();
  // The clock's head looks around on its own, except while it eats the cursor.
  const watching = (st.mode !== 'clock' || clk.eat.on) && Math.hypot(m.x - c.x, m.y - c.y) < LOOK_RANGE;
  // Nobody near: the ball glances about on its own (ball.js), the clock's peeking head and a drip just come out look side to side.
  const idle = st.mode === 'ball' ? ball.gaze : st.mode === 'search' ? searchGaze() : { x: st.mode === 'clock' ? 200 * Math.sin(st.t * 0.8) : dock.peek > 0 ? 260 * Math.sin(dock.peek * 2.7) : 0, y: 0 };
  spring2(st.look, watching ? m.x : c.x + idle.x, watching ? m.y : c.y + idle.y, 30, 10, dt);
}

/** Kicks the jelly mode: amount above 0 stretches the ball along angle, below 0 squashes it. */
function jolt(angle, amount) {
  const j = st.jelly;
  if (Math.abs(j.x) < 0.03 && Math.abs(j.v) < 0.3) { st.jellyAng = angle; j.v += amount; return; }
  j.v += amount * Math.cos(2 * (angle - st.jellyAng)); // a stretch at 90 degrees is a squash on the current axis
}

function ripple(x, y, amp) {
  st.rip.set([x, y, st.t % TIME_WRAP, amp], st.ripNext * 4);
  st.ripNext = (st.ripNext + 1) % 4;
}

/** The cursor as a fingertip: the goo dents away from it, shies off, jiggles, and gets curious when it lingers. */
function touch(dt, reduced) {
  const c = ballCenter(), m = st.mouse;
  const dx = m.x - c.x, dy = m.y - c.y, dist = Math.hypot(dx, dy) || 1;
  const card = CARDS[st.mode];
  let press = 0, z = 0;
  if (st.mode === 'ball') {
    press = clamp01((BALL_R + FINGER_REACH - dist) / (FINGER_REACH + 30));
    z = Math.sqrt(Math.max(BALL_R * BALL_R - dist * dist, 0)); // front of the sphere under the cursor
  } else if (card && st.w[SHAPES.indexOf(st.mode)] > 0.9) {
    const e = boxDist(m.x, m.y, card[0], card[1]);
    press = e > 0 ? clamp01(1 - e / CARD_REACH) : clamp01(1 + e / 12); // only the rim reacts, not the face
  }
  if (reduced) press = 0;
  const was = st.dent.x;
  spring(st.dent, press, 90, 9, dt);
  spring2(st.finger, m.x, m.y, 260, 26, dt);
  st.fingerZ = z;
  // First contact: a ripple runs out from the touch and the body jolts along the push.
  if (was < 0.35 && st.dent.x >= 0.35) {
    const onBall = st.mode === 'ball';
    ripple(onBall ? c.x + (dx / dist) * BALL_R : m.x, onBall ? c.y + (dy / dist) * BALL_R : m.y, onBall ? 0.9 : 0.4);
    if (onBall) jolt(Math.atan2(dy, dx), -0.9);
  }
  // Sliding across it smears the goo along with the finger.
  if (st.mode === 'ball' && st.dent.x > 0.3 && st.speed > 200) {
    jolt(Math.atan2(st.mouseV.y, st.mouseV.x), clamp(st.speed * 0.00012, 0, 0.08) * st.dent.x);
  }
  const shy = st.mode === 'ball' ? 16 * Math.max(0, st.dent.x) : 0;
  spring2(st.shy, (-dx / dist) * shy, (-dy / dist) * shy, 60, 7, dt);
  spring(st.jelly, 0, 140, 3.2, dt);

  // Magnet: tendrils stretch toward a cursor that comes near, farther the closer it is, and whip back when it
  // pushes into the ball. They grow out slow and snap back fast.
  const near = st.mode === 'ball' && !st.pointer && dist > BALL_R + 15 && dist < LOOK_RANGE - 30;
  const pull = 1 - (dist - BALL_R - 15) / (LOOK_RANGE - 45 - BALL_R); // 1 at the rim, 0 at the edge of its range
  const want = !reduced && near && st.dent.x < 0.2 ? Math.min(1, 0.5 + pull) : 0;
  const out = want > st.tend.x;
  spring(st.tend, want, out ? 14 : 90, out ? 6 : 18, dt);
}

function eyes(dt, reduced) {
  const f = st.face, c = faceSpot();
  const k = reduced ? 1 : 1 - Math.exp(-dt * 7);
  const range = 1 - 0.35 * (st.w[2] + st.w[4] + st.w[5]); // the music face's bulb, the search's front end and the dock's drip are small: their eyes turn less before they slide off
  f.yaw += (clamp((st.look.x - c.x) / 300, -1, 1) * 0.5 * range - f.yaw) * k;
  f.pitch += (clamp((st.look.y - c.y) / 300, -1, 1) * 0.42 * range - f.pitch) * k;
  if (st.t >= f.nextBlink) {
    f.blinkAt = st.t;
    f.nextBlink = st.t + (Math.random() < 0.2 ? 0.28 : 2.2 + Math.random() * 4.5); // now and then a double blink
  }
  // The ball blinks with a lid of goo sliding down from the brow, a touch slower; the clock's head keeps its squash.
  const lidShare = (st.w[0] + st.w[2] + st.w[4] + st.w[5]) * (1 - st.w[3]); // the music face, the search and the dock have the ball's eyes
  const b = (st.t - f.blinkAt) / (0.17 + 0.06 * lidShare);
  const s3 = (x) => x * x * (3 - 2 * x); // smoothstep on 0..1
  const lidCurve = b < 0.35 ? s3(b / 0.35) : 1 - s3((b - 0.35) / 0.65); // shuts fast, opens slower
  const blink = b >= 0 && b < 1 ? Math.sin(Math.PI * b) * (1 - lidShare) + lidCurve * lidShare : 0;
  f.lid = reduced ? 0 : blink * lidShare;
  f.surprise = Math.max(0, f.surprise - dt * 2.5);
  const stretch = Math.min(1, Math.hypot(st.head.x - st.body.x, st.head.y - st.body.y) / 160);
  const sleeping = (1 - 0.95 * music.face.shut * st.w[2]) * (st.mode === 'dock' ? dock.lids : 1); // the music face sleeps while the song is paused: state, kept under reduced motion
  f.open = sleeping * (reduced ? 1
    : (1 - 0.95 * blink * (1 - lidShare)) * (1 - 0.5 * clamp01(st.dent.x)) * (1 - ball.squint) * (1 - 0.4 * stretch) * (1 + 0.2 * f.surprise)
      * (st.mode === 'clock' ? clamp01((st.peek.x - 0.55) / 0.35) : 1)); // the clock's head opens its eyes once it is up
}

const dance = (i) => {
  const t = st.t;
  return 0.15 + 0.85 * Math.pow(Math.abs(Math.sin(t * 2.3 + i * 0.9) * Math.sin(t * 1.37 + i * 0.41 + Math.sin(t * 0.7))), 0.7);
};

/** Bars follow the real audio bands; the ball thumps and ripples on the kick, but not on its own deep voice. */
function audio(reduced) {
  const live = media.playing && performance.now() - st.bandsAt < BANDS_STALE;
  // shortcut: an app build without audio capture sends no bands, so it keeps the old made-up dance.
  const legacy = media.playing && st.bandsAt === 0;
  for (let i = 0; i < BANDS; i++) {
    const target = reduced ? 0.3 : live ? 0.06 + 0.94 * st.bandsIn[i] : legacy ? dance(i) : 0.06; // reduced: the waves stand still
    st.bars[i] += (target - st.bars[i]) * (reduced ? 1 : target > st.bars[i] ? 0.6 : 0.16);
  }
  const bass = live && !reduced ? (st.bandsIn[0] + st.bandsIn[1]) / 2 : 0, felt = habits.island && dock.on && !dock.isOpen ? 0 : bass * habits.bass; // the island's line stands still, so it need not be drawn. reduced: the rim, the ball and the crust stop pulsing too
  st.bass += (felt - st.bass) * (felt > st.bass ? 0.6 : 0.12);
  if (!reduced && live && habits.bass && !voice.line && bass > 0.55 && bass - st.prevBass > 0.2 && st.t - st.lastKick > KICK_GAP) {
    st.lastKick = st.t;
    if (st.mode === 'ball') {
      const c = ballCenter();
      ripple(c.x, c.y, 0.6 * habits.bass);
      jolt(Math.PI / 2, -0.7 * habits.bass);
    } else if (st.mode === 'music') {
      ripple(0, 0, 0.3 * habits.bass);
    }
  }
  st.prevBass = bass;
}

// ---------- drawing ----------

const WHOLE = [-ANCHOR.x, -ANCHOR.y, W - ANCHOR.x, H - ANCHOR.y], podA = new Float32Array(4 * DIRS.length);

function draw(reduced) {
  const { gl, up: p } = gfx, { zoom } = st;
  if (!gl) return;
  // The search, the mimic, a sound hit and the music form each draw with their own copy of the shader, once it has compiled.
  const k = dockDrawn() ? 'D' : st.w[4] > 0.001 ? 'Q' : (ball.mimic > 0 || ball.coil[3] > 0 || ball.coil[5] > 0) && gfx.gooM ? 'M' : ball.shock[0] > 0 && gfx.gooS ? 'S'
    : st.w[2] > 0.001 && gfx.gooU ? 'U' : '', u = gfx['ug' + k];
  const now = new Date();
  gl.disable(gl.BLEND);
  gl.useProgram(gfx['goo' + k]);
  gl.bindVertexArray(gfx.vaoQuad);
  gl.uniform2f(u.uRes, canvas.width, canvas.height);
  gl.uniform1f(u.uScale, gfx.dpr * zoom);
  gl.uniform1f(u.uTime, st.t % TIME_WRAP);
  gl.uniform2f(u.uAnchor, ANCHOR.x / zoom, ANCHOR.y / zoom);
  gl.uniform2f(u.uBody, st.body.x, st.body.y);
  gl.uniform2f(u.uHead, st.head.x, st.head.y);
  gl.uniform2f(u.uLook, st.look.x, st.look.y);
  gl.uniform2f(u.uShy, st.shy.x, st.shy.y);
  gl.uniform2f(u.uJelly, st.jellyAng, st.jelly.x);
  const dent = clamp01(st.dent.x);
  gl.uniform4f(u.uFinger, st.finger.x, st.finger.y, st.fingerZ + 12 * dent, dent);
  gl.uniform4fv(u.uRip, st.rip);
  gl.uniform1f(u.uTend, Math.max(0, st.tend.x));
  const face = faceSpot(), head = peekHead(), cf = ball.cface, fw = cf[3]; // the frog wears the eyes on its head
  gl.uniform4f(u.uFace, st.face.yaw, st.face.pitch + ball.roll, st.face.open, face.show * (fw > 0 ? 1 : 1 - clamp01(ball.mimic * 3.3))); // a mimic hides its eyes
  gl.uniform4f(u.uFaceC, face.x + (cf[0] - face.x) * fw, face.y + (cf[1] - face.y) * fw, face.r + (cf[2] - face.r) * fw, face.z * (1 - fw));
  gl.uniform4fv(u.uBulb, music.uBulb);
  gl.uniform4fv(u.uDrip, music.uDrip);
  gl.uniform4fv(u.uDripB, music.uDripB);
  if (k === 'U') {
    gl.uniform4fv(u.uBub, music.uBub);
    gl.uniform4fv(u.uLava, music.uLava);
    gl.uniform4fv(u.uLavaV, music.uLavaV);
    gl.uniform4fv(u.uSplat, music.uSplat);
    gl.uniform3fv(u.uPal, music.uPal);
    gl.uniform4fv(u.uLavaBox, music.uBox);
    gl.uniform1f(u.uHeat, music.heat);
    gl.uniform1fv(u.uWavePh, music.uWavePh);
    gl.uniform4fv(u.uWaveM, music.uWaveM);
    gl.uniform1fv(u.uLavaH, music.uLavaH);
  }
  if (k === 'D') dockUniforms(gl, u);
  gl.uniform4f(u.uPeek, head.x, head.y, head.r, head.a);
  gl.uniform1f(u.uPeekS, head.stretch);
  gl.uniform4fv(u.uWeb, clk.pts);
  gl.uniform4fv(u.uWebBox, clk.boxes);
  gl.uniform2fv(u.uWebRange, clk.ranges);
  gl.uniform4fv(u.uSecBead, clk.secBead);
  gl.uniform4fv(u.uCrawl, clk.crawl);
  gl.uniform4f(u.uReach, clk.reach[0], clk.reach[1], clk.reach[2], clk.reach[3]);
  gl.uniform1f(u.uReachA, Math.max(0, st.reach.x));
  gl.uniform4fv(u.uGrab, clk.grab);
  gl.uniform4fv(u.uFall, clk.fall);
  st.feelers.forEach((f, i) => {
    feelerA.set([f.x, f.y, f.ang, (st.t - f.t0) / f.dur], i * 4);
    feelerB.set([f.len, f.curl], i * 2);
  });
  gl.uniform4fv(u.uTendA, feelerA);
  gl.uniform2fv(u.uTendB, feelerB);
  gl.uniform4f(u.uHeavy, ball.heavy.x, ball.heavy.y, ball.breath, 0);
  gl.uniform1f(u.uLid, st.face.lid || 0);
  gl.uniform4fv(u.uBlob, ball.blob);
  gl.uniform3fv(u.uBlobV, ball.blobV);
  gl.uniform1f(u.uBlobReach, ball.blobReach);
  gl.uniform4f(u.uMimic, ball.mimic, ball.icon, ball.crit[0], ball.crit[1]);
  gl.uniform4fv(u.uLump, ball.lump);
  gl.uniform4fv(u.uPerch, pet.uPerch);
  gl.uniform4fv(u.uGrip, pet.uGrip);
  gl.uniform4fv(u.uClaw, pet.uClaw);
  gl.uniform3fv(u.uSplit, ball.split);
  gl.uniform4fv(u.uFling, ball.fling);
  gl.uniform4fv(u.uCoil, ball.coil); // only the mimic's copy has the coil
  gl.uniform1f(u.uNap, ball.nap);
  gl.uniform4fv(u.uZzz, ball.zzz);
  gl.uniform1f(u.uSleep, Math.max(ball.sleep, music.face.shut * st.w[2])); // shut eyes droop like a nap's
  gl.uniform4f(u.uShock, ball.shock[0], ball.shock[1], Math.cos(st.t * 60), Math.sin(st.t * 55.8)); // the peaks' two beats, once a frame, not per pixel
  gl.uniform1f(u.uWBall, st.w[0]);
  gl.uniform1f(u.uWMenu, st.w[1]);
  gl.uniform1f(u.uWMusic, st.w[2]);
  gl.uniform1f(u.uWClock, st.w[3]);
  gl.uniform1f(u.uWSearch, st.w[4]);
  gl.uniform4fv(u.uSearch, search.shape);
  st.pods.forEach((p, i) => podA.set([...podDir(i), p.x, p.hv], ((DIRS.length - i) % DIRS.length) * 4)); // the shader counts them round like a clock, DIRS the other way
  gl.uniform4fv(u.uPod, podA);
  gl.uniform1f(u.uWobble, st.wobble);
  gl.uniform1f(u.uPress, st.press.x);
  gl.uniform1fv(u.uBars, st.bars);
  gl.uniform1f(u.uBass, st.bass);
  gl.uniform3f(u.uAccent, st.accent[0], st.accent[1], st.accent[2]);
  gl.uniform1f(u.uAccentMix, st.accentMix);
  if (performance.now() - auraAt > 100) { // the clock's text glows in the aura too; repainted only when it changes
    auraAt = performance.now();
    const aura = st.accent.map((v) => Math.round(clamp01(v) * 255)).join(',');
    if (aura !== st.auraCss) { st.auraCss = aura; $('clock').style.setProperty('--aura', aura); }
  }
  const sec = (now.getSeconds() + now.getMilliseconds() / 1000) / 60;
  if (sec < st.lastSec) tick(); // the minute turned: re-weave the digits this frame
  st.lastSec = sec;
  gl.uniform1f(u.uBead, st.bead);
  const box = (k === 'D' ? dockBounds() : clockBounds()) || (zoom < 1 ? WHOLE : null);
  if (box) { // shade only the clock's or the dock's box, or what a smaller picture leaves of the window; the rest stays clear
    const d = gfx.dpr, H = canvas.height, [l, t, r, b] = box.map((v) => v * zoom);
    const x0 = Math.max(0, Math.floor((ANCHOR.x + l) * d)), x1 = Math.min(canvas.width, Math.ceil((ANCHOR.x + r) * d));
    const y0 = Math.max(0, Math.floor(H - (ANCHOR.y + b) * d)), y1 = Math.min(H, Math.ceil(H - (ANCHOR.y + t) * d));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.disable(gl.SCISSOR_TEST);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // the overlays below are premultiplied
  if (!reduced && st.w[2] > 0.001 && music.mist.some((m) => m.live)) drawMist(gl);
  if (reduced || st.burstT > PARTICLE_LIFE) return;
  gl.enable(gl.BLEND);
  gl.useProgram(gfx.part);
  gl.bindVertexArray(gfx.vaoEmpty);
  gl.uniform1f(p.uT, st.burstT);
  gl.uniform2f(p.uRes, canvas.width, canvas.height);
  gl.uniform1f(p.uScale, gfx.dpr * zoom);
  gl.uniform2f(p.uAnchor, ANCHOR.x / zoom, ANCHOR.y / zoom);
  gl.uniform2f(p.uHalf, st.burstHalf[0], st.burstHalf[1]);
  gl.uniform1f(p.uSeed, st.seed);
  gl.uniform3f(p.uAccent, st.accent[0], st.accent[1], st.accent[2]);
  gl.drawArrays(gl.POINTS, 0, 1800);
}

/** The music form's mist and smoke rings over the goo (music.js fills the arrays). */
function drawMist(gl) {
  const m = gfx.um;
  gl.enable(gl.BLEND);
  gl.useProgram(gfx.mist);
  gl.bindVertexArray(gfx.vaoEmpty);
  gl.uniform4fv(m.uMist, music.uMist);
  gl.uniform4fv(m.uMistC, music.uMistC);
  gl.uniform2f(m.uRes, canvas.width, canvas.height);
  gl.uniform1f(m.uScale, gfx.dpr);
  gl.uniform2f(m.uAnchor, ANCHOR.x, ANCHOR.y);
  gl.drawArrays(gl.POINTS, 0, MIST_N);
}

/** Fades the HTML layers in and out with the goo shape they sit on. */
function place() {
  const show = (el, x, y, w, from, scale = 1) => {
    const o = clamp01((w - from) / (1 - from));
    el.style.transform = 'translate(' + x + 'px,' + y + 'px)' + (scale === 1 ? '' : ' scale(' + scale + ')');
    el.style.opacity = o;
    el.style.visibility = o < 0.01 ? 'hidden' : 'visible';
    el.style.pointerEvents = o > 0.5 ? 'auto' : 'none';
  };
  const open = st.mode === 'menu';
  const pod = (el, i, on) => {
    const b = st.pods[i].x, [ux, uy] = podDir(i), far = POD_DIST * b * st.zoom;
    show(el, ANCHOR.x + ux * far - 60, ANCHOR.y + uy * far - 36, on ? b : 0, 0.55, st.zoom);
  };
  podEls.forEach((el, i) => pod(el, i, open && !floating()));
  ringEls.forEach((el, i) => pod(el, i, open && floating()));
  ['music', 'clock'].forEach((name) => {
    const [ox, oy] = ORIGINS[name];
    show(formEls[name], ANCHOR.x + ox, ANCHOR.y + oy, st.w[SHAPES.indexOf(name)], 0.72);
  });
  dockPlace();
  searchPlace();
  updatePlace(show);
}

// Frame pacing: on a screen over 90 Hz the goo can't be drawn within one refresh (7 ms at 144 Hz), so frames
// landed 7, 14, 7, 21 ms apart and the motion juddered. Drawing on every other refresh gives even steps
// (72 fps on 144 Hz) at half the GPU cost. pace.gap tracks the shortest gap between refreshes, in ms.
const pace = { prev: 0, last: 0, gap: 1000 / 60, drawn: 0, shown: 0 };
const UNSEEN_EVERY = 1000; // ms between pictures while nobody can see it (main.rs), so what comes back into view is never older
const DOZE_EVERY = 25;     // the same while the small ball rests, faded (circle.js): every other picture at 72 or 60 a second

function frame(now) {
  requestAnimationFrame(frame);
  const gap = now - pace.prev;
  pace.prev = now;
  if (gap > 0) pace.gap = Math.min(Math.max(gap, pace.last), pace.gap * 1.002); // two short ones in a row: one alone is a hiccup. Creeps back up if the screen's rate drops
  pace.last = gap;
  if (pace.gap < 11 && now - pace.drawn < 2 * pace.gap - 2) return;
  pace.drawn = now;
  const dt = Math.min(1 / 30, (now - (st.last || now)) / 1000);
  st.last = now;
  if (st.busy || dt <= 0) return; // a fullscreen game or video is up: spend nothing
  const reduced = lessMotion();
  if (!reduced) st.t += dt;
  step(dt, reduced);
  showProgress(now);
  if (now - pace.shown < (st.unseen ? UNSEEN_EVERY : circleDozes() ? DOZE_EVERY : 0)) return; // it lives on. Before dockResting, or the edge bar would come back with an old picture
  pace.shown = now;
  if (!dockResting(dt)) draw(reduced);
  place();
}

// ---------- music card ----------

const scrubDots = Array.from({ length: SCRUB_DOTS }, () => scrub.appendChild(document.createElement('span')));
const posRoll = polish.roller($('m-pos'));
const durRoll = polish.roller($('m-dur'));

function setPlaying(on) {
  media.playing = on;
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play'); // the face shows it: eyes open while playing (music.js)
  $('d-play').setAttribute('aria-label', on ? 'Pause' : 'Play');
  $('d-play').classList.toggle('on', on);
}

/** Writes the title; it rises in letter by letter when the card is up to see it. */
function showTitle(animate) {
  const t = media.track;
  const text = t ? t.title || 'Unknown track' : 'Nothing playing';
  polish.reveal($('m-title'), text, !animate);
}

function showTrack(t) {
  const before = media.track;
  const same = before && t && before.title === t.title && before.artist === t.artist;
  // Players report the old position for a moment after a seek; keep ours until they catch up.
  if (same && performance.now() - media.seekAt < SEEK_HOLD) t = { ...t, position: position(performance.now()) };
  media.track = t;
  media.at = performance.now();
  if (!!t && t.playing !== media.playing) setPlaying(t.playing);
  if (!t && media.playing) setPlaying(false);
  if (!same && (t || before)) { // still nothing playing: index.html says it already
    showTitle(st.mode === 'music');
    $('m-artist').textContent = t ? t.artist : 'Play something in Spotify';
    dockTrack(t);
  }
  durRoll(fmt(t ? t.duration : 0));
}

const position = (now) => {
  const t = media.track;
  return t ? Math.min(t.duration, t.position + (media.playing ? (now - media.at) / 1000 : 0)) : 0;
};

function showProgress(now) {
  const t = media.track, pos = position(now);
  const label = fmt(pos), spoken = label + ' of ' + fmt(t ? t.duration : 0);
  if (spoken !== media.label) {
    media.label = spoken;
    posRoll(label);
    scrub.setAttribute('aria-valuemax', String(Math.round(t ? t.duration : 0)));
    scrub.setAttribute('aria-valuenow', String(Math.round(pos)));
    scrub.setAttribute('aria-valuetext', spoken);
  }
  const played = t && t.duration > 0 ? Math.round((pos / t.duration) * SCRUB_DOTS) : 0;
  if (played !== media.played) { media.played = played; paintDots(); }
}

/** A played dot's color: the album palette spread along the scrubber. */
function dotColor(i) {
  const t = (i / (SCRUB_DOTS - 1)) * 3, k = Math.min(2, Math.floor(t)), f = t - k, a = music.palTo[k], b = music.palTo[k + 1];
  return 'rgb(' + a.map((v, j) => Math.round((v + (b[j] - v) * f) * 255)).join(' ') + ')';
}

function paintDots() {
  scrubDots.forEach((d, i) => {
    d.classList.toggle('on', i < media.played);
    d.style.backgroundColor = st.album && i < media.played ? dotColor(i) : '';
    d.classList.toggle('head', i === media.played && !!media.track);
    d.classList.toggle('ghost', media.hover >= 0 && i >= media.played && i < media.hover);
  });
}

const scrubFraction = (e) => {
  const r = scrub.getBoundingClientRect();
  return clamp01((e.clientX - r.left) / r.width);
};

/** Jumps the song to sec, shows it right away, and asks the player to follow. */
function seek(sec) {
  const t = media.track;
  if (!t || !(t.duration > 0)) return;
  const pos = clamp(sec, 0, t.duration);
  media.track = { ...t, position: pos };
  media.at = media.seekAt = performance.now();
  invoke('media', { cmd: 'seek', position: pos }).catch(logError);
}

scrub.addEventListener('pointermove', (e) => {
  media.hover = Math.round(scrubFraction(e) * SCRUB_DOTS);
  paintDots();
});
scrub.addEventListener('pointerleave', () => { media.hover = -1; paintDots(); });
scrub.addEventListener('click', (e) => {
  const t = media.track;
  if (!t) return;
  seek(scrubFraction(e) * t.duration);
  const r = scrub.getBoundingClientRect();
  ripple(e.clientX - ANCHOR.x, r.top + r.height / 2 - ANCHOR.y, 0.25);
});
scrub.addEventListener('keydown', (e) => {
  const t = media.track;
  if (!t) return;
  const pos = position(performance.now());
  const to = { ArrowLeft: pos - SEEK_STEP, ArrowRight: pos + SEEK_STEP, Home: 0, End: t.duration - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  seek(to);
});

function showArt(url) {
  $('art').style.backgroundImage = $('d-art').style.backgroundImage = url ? 'url("' + url + '")' : '';
  // The cover's colors (palette() in music.js): the music form's glow, waves and lava light blend over to them; the
  // first, its most present vivid color, also lights the scrubber and the cover's rim (--accent).
  const useColor = (pal) => {
    music.palTo = paletteFill(pal, ACCENTS.music);
    st.album = pal ? music.palTo[0] : null;
    if (st.album) root.style.setProperty('--accent', 'rgb(' + st.album.map((v) => Math.round(v * 255)).join(' ') + ')');
    else root.style.removeProperty('--accent');
    paintDots();
  };
  if (!url) return useColor(null);
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas');
      c.width = c.height = 24;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, 24, 24);
      useColor(palette(g.getImageData(0, 0, 24, 24).data));
    } catch (e) {
      logError(e);
      useColor(null);
    }
  };
  img.onerror = () => { logError('album art did not load'); useColor(null); };
  img.src = url;
}

// ---------- mouse, clicks and click-through ----------

/** A place in the window, in the goo's own px from ANCHOR. */
const gooAt = (x, y) => ({ x: (x - ANCHOR.x) / st.zoom, y: (y - ANCHOR.y) / st.zoom });

/** True when (x, y) in window pixels is on the goo or one of its controls. */
function overWidget(x, y) {
  if (x < 0 || y < 0 || x >= W || y >= H) return false;
  const el = document.elementFromPoint(x, y);
  if (el && el !== root && el !== canvas && root.contains(el)) return true;
  const { x: lx, y: ly } = gooAt(x, y);
  if (st.mode === 'ball') { const c = ballCenter(); return Math.hypot(lx - c.x, ly - c.y) < BALL_HIT; }
  if (st.mode === 'menu') return Math.hypot(lx, ly) < (floating() ? CIRCLE.reach : CORE_HIT); // floating also between the drops: the wheel and the next click stay with it while they turn
  if (st.mode === 'search') return overSearch(lx, ly);
  if (st.mode === 'clock') return ((lx / (PUDDLE.rx + 10)) ** 2 + ((ly - PUDDLE.y) / (PUDDLE.ry + 14)) ** 2) < 1; // only the puddle: clicks fall through the web
  return false;
}

let passThrough = null;
function updateClickThrough(x, y) {
  const want = !st.pointer && !(st.mode === 'dock' ? dockCatches() : overWidget(x, y)) && !clk.eat.hide; // the window must own the cursor to hide it
  if (want === passThrough) return;
  passThrough = want;
  invoke('set_click_through', { on: want }).catch(logError);
}

root.addEventListener('pointerdown', (e) => {
  if (clk.eat.on) { eatStop(); return; } // a click takes the cursor back from the mini goo
  if (ball.eat.on) { gobbleStop(); return; } // or from the ball
  if (island.leap || (island.out && st.mode === 'ball')) return; // on its way
  if (e.button === 0 && st.mode === 'dock' && !e.target.closest('button')) { dockPress(e); return; }
  if (e.button !== 0 || e.target.closest('button, #scrub, #q, #found') || !overWidget(e.clientX, e.clientY)) return;
  st.pointer = { x: e.clientX, y: e.clientY };
  circlePress();
});
root.addEventListener('pointermove', (e) => {
  st.mouse = gooAt(e.clientX, e.clientY);
  dockPoint(e);
  const p = st.pointer;
  if (!p || habits.locked || Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_START) return;
  st.pointer = null;
  if (st.mode === 'ball') dockDrag();
  petGrab();
  circleCarry();
  carry(p.x, p.y);
});
root.addEventListener('pointercancel', () => { st.pointer = null; dockRelease(); });
// A right-click opens a small menu (main.rs): in front of the apps or behind them, and the ball can mimic a desktop
// icon (ball.js). A right-click on the mimic calls it back. On an edge it is always in front.
root.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (st.mode === 'dock' || !overWidget(e.clientX, e.clientY)) return;
  if (st.mode === 'ball' && ball.ev?.name === 'mimic') { if (ball.ev.end < 0) ball.ev.end = st.t; return; }
  st.menus++;
  const isBall = st.mode === 'ball' && !update.on; // it holds still while it asks
  invoke('right_click', { mimic: isBall && !!gfx.gooM, climb: isBall && !lessMotion() ? (pet.on ? 'Come down' : 'Climb a window') : null }) // the mimic's shader copy is ready a minute or two after a start
    .catch(logError).finally(() => { st.menus--; });
});
listen('mimic', () => startEvent('mimic')).catch(logError);
listen('climb', petCall).catch(logError);
root.addEventListener('pointerup', () => {
  const p = st.pointer;
  st.pointer = null;
  dockRelease();
  if (!p) return;
  if (st.mode === 'ball') {
    const c = ballCenter();
    ripple(c.x, c.y, 1.2);
    jolt(Math.PI / 2, -1.6);
    st.face.surprise = 1;
    if (!update.on && !skipIntro()) { voiceTap(); circleTap(); }
  } else if (st.mode === 'menu') {
    if (floating()) ringTap(); else go('ball');
  }
});
root.addEventListener('wheel', (e) => ringWheel(e.deltaY), { passive: true });
root.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.go === 'search') summon(); // it asks for the keyboard: a click does not take it
  else if (b.dataset.go) go(b.dataset.go);
  if (b.dataset.ring) ringPick(b.dataset.ring);
  if (b.dataset.update) updatePick(b.dataset.update);
  const cmd = b.dataset.media;
  if (!cmd) return;
  if (cmd === 'toggle') { setPlaying(!media.playing); musicPress(); }
  voicePress(cmd);
  invoke('media', { cmd }).catch(logError);
});
window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && st.mode !== 'dock') go('ball'); });

// The collapse droplets: hovering or focusing one makes it swell in the shader.
document.querySelectorAll('.bead').forEach((b) => {
  const name = b.closest('.layer').id;
  const [ox, oy] = ORIGINS[name], [bx, by] = BEADS[name];
  b.style.left = bx - ox - 18 + 'px';
  b.style.top = by - oy - 18 + 'px';
  const hover = (on) => () => { st.beadHover = on; };
  b.addEventListener('pointerenter', hover(true));
  b.addEventListener('pointerleave', hover(false));
  b.addEventListener('focus', hover(true));
  b.addEventListener('blur', hover(false));
});

// The goo face swells a little under the cursor or the keyboard's focus, like the droplets.
['pointerenter', 'focus', 'pointerleave', 'blur'].forEach((ev, i) => $('play').addEventListener(ev, () => { music.hoverOn = i < 2; }));

// Dragging the window: leave the body behind for a moment so the goo stretches like taffy.
let lastPos = null;
appWindow.onMoved(({ payload }) => {
  if (dockMoved(payload)) { lastPos = payload; return; }
  if (lastPos && !pet.on) voiceDrag(); // riding on a window is no drag
  const s = dpr() * st.zoom;
  if (lastPos && st.mode === 'ball') {
    const bx = st.body.x - (payload.x - lastPos.x) / s, by = st.body.y - (payload.y - lastPos.y) / s;
    const len = Math.hypot(bx, by), k = len > DRAG_STRETCH ? DRAG_STRETCH / len : 1;
    st.body.x = bx * k;
    st.body.y = by * k;
    st.wobble = Math.max(st.wobble, 0.3);
  }
  lastPos = payload;
}).catch(logError);

listen('cursor', ({ payload: [x, y, down, sx, sy] }) => {
  st.mouse = gooAt(x, y);
  dockFeed(down, sx, sy);
  updateClickThrough(x, y);
}).catch(logError);
listen('media', ({ payload }) => showTrack(payload)).catch(logError);
listen('art', ({ payload }) => showArt(typeof payload === 'string' ? payload : '')).then(() => invoke('send_art')).catch(logError); // the first may have come before the page
listen('bands', ({ payload }) => {
  if (!Array.isArray(payload)) return;
  for (let i = 0; i < BANDS; i++) st.bandsIn[i] = clamp01(Number(payload[i]) || 0);
  st.bandsAt = performance.now();
}).catch(logError);
listen('busy', ({ payload }) => {
  st.busy = payload;
  if (payload) { hush(); searchLeave(); dockBusy(); } else { voiceBack(); passThrough = null; } // main.rs forgets it for a window it hid
}).catch(logError);
listen('summon', summon).catch(logError);
listen('settings', ({ payload }) => applySettings(payload.settings)).then(() => invoke('get_settings')).then((now) => applySettings(now.settings)).catch(logError);
listen('unseen', ({ payload }) => { st.unseen = payload; }).catch(logError);
listen('beat', () => { dockTick().catch(logError); petTick(); }).catch(logError);
listen('where', ({ payload }) => { islandTick(payload); updateTick(); }).catch(logError);
listen('update', ({ payload }) => updateFound(payload)).catch(logError);
listen('update_share', ({ payload }) => updateShare(payload)).catch(logError);
listen('corner', ({ payload }) => { dockCorner(payload); petCorner(payload); circleCorner(payload); }).catch(logError);
listen('quiet', ({ payload }) => { voice.quiet = payload; if (payload && voice.line) hush(); }).catch(logError);

// ---------- start ----------

voiceInit();
searchInit();
const settled = islandInit().catch(logError);
const placed = appWindow.outerPosition().then(dockMoved).catch(logError);
settled.then(() => invoke('dock_saved')).then(dockSaved).catch(logError);
updateInit().catch(logError);
window.blackdrop = { st, go, clk, glyphs, pace, ball, music, voice, search, dock, pet, circle, island, update, updateFound, petCall, dockTo, undock, LINES, say, event: startEvent, shaders: () => ({ search: !!gfx.gooQ, mimic: !!gfx.gooM, shock: !!gfx.gooS, music: !!gfx.gooU, dock: !!gfx.gooD }) }; // read by the browser preview's dev panel (preview/shell.js) and for tuning
music.palTo = paletteFill(null, ACCENTS.music); // until a cover comes
music.pal = music.palTo.map((c) => c.slice());
setPlaying(false);
showTrack(null);
paintDots();
tick();
setInterval(tick, 1000);
if (!initGL()) $('nogl').style.display = 'block';
requestAnimationFrame(frame);
