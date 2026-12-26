// Preview shell: hosts the widget iframe over the wallpaper, plays the desktop's part
// (the screen, the mouse, window moves, a fake app and taskbar) and runs the dev panel. Dev only.
'use strict';
const frame = document.getElementById('widget');
const statusEl = document.getElementById('status');
const errors = [];
const stub = () => frame.contentWindow.__stub;
const app = () => frame.contentWindow.blackdrop; // goo.js exposes this for the preview
let pos = { x: 0, y: 0 };

function place(x, y) {
  pos = { x, y };
  frame.style.left = x + 'px';
  frame.style.top = y + 'px';
}
const center = () => {
  place(Math.round((innerWidth - 600) / 2), Math.max(0, Math.round((innerHeight - 540) / 2) - 40));
  if (app()?.dock) Object.assign(app().dock.win, { x: pos.x * devicePixelRatio, y: pos.y * devicePixelRatio }); // quietly: a move would slosh the goo
};

/** The control panel's window, in the middle of the screen as controls.rs opens it. */
const panelFrame = document.getElementById('controls');
function controls(open) {
  panelFrame.hidden = !open;
  panelFrame.src = open ? '/app/controls.html' : 'about:blank';
  if (open) panelFrame.style.cssText = `left:${Math.max(0, innerWidth - 440)}px;top:${Math.max(0, (innerHeight - TASKBAR - 640) / 2)}px`;
}

const TASKBAR = 48;  // px, as in index.html
window.__shell = {
  at: () => pos,
  size: () => ({ w: innerWidth, h: innerHeight, bar: TASKBAR }),
  moveTo(x, y) {
    if (x === pos.x && y === pos.y) return;
    place(x, y);
    stub()?.moved(pos.x * devicePixelRatio, pos.y * devicePixelRatio);
  },
  moveBy(dx, dy) { this.moveTo(pos.x + dx, pos.y + dy); },
  through(on) { frame.style.pointerEvents = on ? 'none' : ''; }, // clicks land on what is under it, as on the desktop
  layer(on) { frame.classList.toggle('above', on); },            // above the apps, or below them
  corner() { if (!app()?.dock.on) this.moveTo(innerWidth - 624, innerHeight - 604); },
  controls,
  error(msg) { errors.push(String(msg)); },
};

// ---------- where you are ----------

let front = 'desk'; // or 'app': one of the small windows was clicked last
Object.assign(window.__shell, {
  maximized: () => document.body.classList.contains('app'),
  where() { return this.maximized() ? 'app' : front; },
  desktop() { document.body.classList.remove('app'); wins.forEach((w) => { w.hidden = true; }); front = 'desk'; }, // Win+D
});
document.addEventListener('pointerdown', (e) => { if (e.target === document.body || e.target === document.documentElement) front = 'desk'; });

// ---------- the windows it climbs ----------

const wins = [...document.querySelectorAll('.w')]; // front to back
let hold = null; // { id, x, y }: what pet.rs keeps, in physical px
const winId = (el) => Number(el.dataset.id);
const winRect = (el) => { const r = el.getBoundingClientRect(), k = devicePixelRatio; return { x: Math.round(r.x * k), y: Math.round(r.y * k), w: Math.round(r.width * k), h: Math.round(r.height * k) }; };
function toFront(el) {
  wins.splice(wins.indexOf(el), 1);
  wins.unshift(el);
  wins.forEach((w, i) => { w.style.zIndex = wins.length - i; });
}
/** Keeps the widget at its place on the window it holds on to. */
function follow() {
  const el = hold && wins.find((w) => winId(w) === hold.id && !w.hidden);
  if (!el) return;
  const { x, y } = winRect(el), k = devicePixelRatio;
  window.__shell.moveTo((x + hold.x) / k, (y + hold.y) / k);
}
Object.assign(window.__shell, {
  windows() {
    const open = wins.filter((w) => !w.hidden).map((w) => ({ id: winId(w), ...winRect(w), perch: true })), k = devicePixelRatio;
    return document.body.classList.contains('app') ? [{ id: 1, x: 0, y: 0, w: innerWidth * k, h: (innerHeight - TASKBAR) * k, perch: false }, ...open] : open;
  },
  hold(to) { hold = to; follow(); },
});
wins.forEach((el) => {
  const bar = el.querySelector('header');
  let from = null;
  el.addEventListener('pointerdown', () => { toFront(el); front = 'app'; });
  bar.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) { from = { x: e.clientX - el.offsetLeft, y: e.clientY - el.offsetTop }; bar.setPointerCapture(e.pointerId); } });
  bar.addEventListener('pointermove', (e) => { if (from) { el.style.left = e.clientX - from.x + 'px'; el.style.top = e.clientY - from.y + 'px'; follow(); } });
  bar.addEventListener('pointerup', () => { from = null; });
  bar.querySelector('button').addEventListener('click', () => { el.hidden = true; if (wins.every((w) => w.hidden)) front = 'desk'; });
});

// The real app gets the mouse even outside its window; forward it while it is over the shell.
['mousemove', 'mousedown', 'mouseup'].forEach((name) => document.addEventListener(name, (e) => stub()?.mouse(e.clientX, e.clientY, (e.buttons & 1) === 1)));
// A real mouse stops at the screen's edges, but here it slides on out of the page: rest it there a moment, then call it gone.
let gone = 0;
document.documentElement.addEventListener('mouseleave', (e) => {
  if (e.buttons & 1) return;
  const wall = e.clientY <= 0 || e.clientX <= 0 || e.clientX >= innerWidth - 1;
  if (wall) stub()?.mouse(e.clientX, e.clientY);
  gone = setTimeout(() => stub()?.cursor(-9999, -9999), wall ? 1500 : 0);
});
document.documentElement.addEventListener('mouseenter', () => clearTimeout(gone));

document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.stub) stub()?.control(b.dataset.stub);
  if (b.dataset.go) { if (app()?.dock.on) app().undock(null); else app()?.go(b.dataset.go); } // on the edge: home first
  if (b.dataset.ev) app()?.event(b.dataset.ev, b.dataset.icon); // the ball's rare events, on demand (icon: which mimic)
  if (b.dataset.voice) speak(b.dataset.voice === 'next');
  if (b.dataset.edge) app()?.dockTo(null, true, b.dataset.edge);
  if (b.dataset.act === 'undock') app()?.undock(null);
  if (b.dataset.act === 'climb') app()?.petCall();
  if (b.dataset.act === 'windows') { const show = wins.some((w) => w.hidden); wins.forEach((w) => { w.hidden = !show; }); if (!show) front = 'desk'; }
  if (b.dataset.act === 'controls') controls(panelFrame.hidden);
  if (b.dataset.act === 'app') document.body.classList.toggle('app');
  if (b.dataset.act === 'desktop') window.__shell.desktop();
  if ('tab' in b.dataset) document.querySelectorAll('[data-tab]').forEach((t) => t.classList.toggle('on', t === b)); // proof that a click reached the app
  if (b.dataset.act === 'center') { if (app()?.dock.on) app().undock(null); else center(); }
  if (b.dataset.act === 'frame') frame.classList.toggle('frame');
  if (b.dataset.act === 'first') introduces = true;
  if (b.dataset.act === 'reload' || b.dataset.act === 'first') frame.contentWindow.location.reload();
});

/** Says the chosen line on the ball, or the one after it; the split and the snack play their act with it. */
const lineBox = document.getElementById('line');
function speak(next) {
  const { LINES, say, event } = app();
  if (next) lineBox.selectedIndex = (lineBox.selectedIndex + 1) % LINES.length;
  const line = LINES[lineBox.selectedIndex];
  if (line.on === 'split' || line.on === 'snack') event(line.on);
  say(line);
}
let introduces = false; // here only on demand: a minute of speech after every reload would be in the way
frame.addEventListener('load', () => { if (app()) app().voice.met = !introduces; introduces = false; });
frame.addEventListener('load', () => { lineBox.replaceChildren(...(app()?.LINES || []).map((l) => new Option(l.on + ': ' + l.text))); });

let frames = 0, fps = 0, since = performance.now();
function count(now) {
  frames += 1;
  if (now - since >= 1000) { fps = frames; frames = 0; since = now; }
  requestAnimationFrame(count);
}
requestAnimationFrame(count);

setInterval(() => {
  const st = app()?.st, s = stub()?.state;
  if (!st || !s) { statusEl.textContent = 'widget loading'; return; }
  statusEl.textContent = 'form ' + st.mode + ' | ' + fps + ' fps | click-through ' + (s.clickThrough ? 'on' : 'off')
    + ' | ' + (errors.length ? 'error: ' + errors[errors.length - 1] : 'no errors');
}, 300);

addEventListener('resize', () => { if (!app()?.dock?.on) center(); });
center();

// ---------- tuning tools, from the browser's JavaScript console or an agent's ----------
const gooGL = () => frame.contentWindow.document.getElementById('goo').getContext('webgl2');

/** Filmstrip: copies the goo around the ball into one canvas pinned top-left, at these seconds after t0 (default now),
 *  so one screenshot judges a whole motion. opts: cols, T (tile px), box [x, y, w, h] around the ball, t0, bg. */
window.__film = (times, opts = {}) => new Promise((resolve) => {
  const cv = frame.contentWindow.document.getElementById('goo'), gl = gooGL(), b = app();
  const T = opts.T || 120, cols = opts.cols || times.length, box = opts.box || [-150, -170, 300, 300];
  document.getElementById('film')?.remove();
  const strip = Object.assign(document.createElement('canvas'), { id: 'film', width: cols * T, height: Math.ceil(times.length / cols) * T });
  Object.assign(strip.style, { position: 'fixed', left: 0, top: 0, zIndex: 9, width: strip.width / devicePixelRatio + 'px' });
  document.body.appendChild(strip);
  const sx = strip.getContext('2d'), t0 = opts.t0 ?? b.st.t, orig = gl.drawArrays;
  sx.fillStyle = opts.bg || '#7d8794'; sx.fillRect(0, 0, strip.width, strip.height);
  let n = 0;
  const done = (why) => { gl.drawArrays = orig; resolve(why); };
  gl.drawArrays = function (mode, ...rest) { // copy right after the goo is drawn, before the buffer is cleared
    orig.call(this, mode, ...rest);
    if (mode === gl.POINTS || n >= times.length || b.st.t - t0 < times[n]) return;
    const s = cv.width / 600, cx = 300 + (b.st.body.x + b.st.head.x) / 2 + box[0], cy = 270 + (b.st.body.y + b.st.head.y) / 2 + box[1];
    sx.drawImage(cv, cx * s, cy * s, box[2] * s, box[3] * s, (n % cols) * T, Math.floor(n / cols) * T, T, T);
    if (++n === times.length) done('done');
  };
  setTimeout(() => done('timeout at ' + n), (times[times.length - 1] + 5) * 1000);
});

/** GPU time of the goo draw, in ms, over secs (EXT_disjoint_timer_query_webgl2). */
window.__gpu = (secs = 4) => new Promise((resolve) => {
  const gl = gooGL(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), orig = gl.drawArrays, qs = [], ms = [];
  gl.drawArrays = function (mode, ...rest) {
    if (mode === gl.POINTS) return orig.call(this, mode, ...rest);
    const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); orig.call(this, mode, ...rest); gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q);
  };
  const poll = () => qs.splice(0).forEach((q) => {
    if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { qs.push(q); return; }
    if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) ms.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
    gl.deleteQuery(q);
  });
  const iv = setInterval(poll, 50);
  setTimeout(() => {
    gl.drawArrays = orig;
    setTimeout(() => { poll(); clearInterval(iv); ms.sort((x, y) => x - y); resolve({ n: ms.length, median: ms[ms.length >> 1], p90: ms[Math.floor(ms.length * 0.9)] }); }, 300);
  }, secs * 1000);
});
