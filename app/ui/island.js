// The island: there is one blob. At the desktop it is the big widget, in an app that same blob is a thin line at the top of the
// screen (dock.js), and it goes from one to the other by itself. The app says where you are (place.rs). preview/island.test.js checks it.
// Loaded before goo.js, after circle.js and search.js. Places on the screen are physical px, always the ball's middle.
'use strict';

const ISLAND = {
  crouch: 0.3,  // s it gathers before it leaps up
  hang: 0.42,   // s it hangs from the edge as a drop before it falls
  touch: 60,    // px from the edge where the leap ends and it splashes
  drop: 40,     // px out of the edge where it hangs
  land: 0.3,    // s its squash is seen before it turns into what it was
  echo: 250,    // ms on top of the dock's own 150 after our last move
  stall: 1,     // s without a frame: nobody sees it leap, so it is simply there
  fade: 0.25,   // s it takes to fade out, and to fade in again at the other place
  dark: 0.15,   // s between the two: Windows moves the window a few frames late
  wait: 1.6,    // s it stays there after its Desktop drop: by then the app has said that you are at the desktop
};
const KEPT_KEY = 'blackdrop-form', KEPT = ['ball', 'music', 'clock']; // the page's storage: what it is at the desktop

// Its drops in an app, three at a time like the circle's. Spotify and the clock are for the desktop.
const ISLAND_SETS = [['search', 'screenshot', 'desktop'], ['apps', 'controls', 'alerts'], ['louder', 'quieter', 'mute']]
  .map((set) => set.map((id) => SETS.flat().find((d) => d.id === id)));

const island = {
  where: null, due: false,   // 'app' or 'desk', as the app said last; you came to the desktop, and it is not what it was there yet
  away: false, form: 'ball', // it has left its home for the edge; what it is at home
  landed: -9,                // s: when it last came home
  shown: 1, dark: 0,         // how visible it is, 0 to 1; s: until then it stays gone
  leap: null, out: null,     // on its way: { up, small, fade, spot, crouch, k, from, to, time, seen }; off the edge with its drops: { shown, until }
};

/** In an app it belongs on the edge. */
const islandCalls = () => habits.island && island.where === 'app';

/** Windows tells of our own moves a few frames late (dockMoved): until those are in, dock.win may be a place on the way, not where it is. */
const windowSettled = () => performance.now() > dock.ours + ISLAND.echo || pet.on;

/** It is not in anyone's hand and nothing else is under way. Just opened, it introduces itself (voice.js) before it goes, or sulks when that was gagged. */
const islandFree = () => !!gfx.gooD && dock.screens.length > 0 && windowSettled() && !st.busy && !st.pointer && !island.leap && !island.out && !update.on
  && !(dock.drag || dock.lift || dock.press || dock.glide || dock.leaving || pet.asking || (pet.lift && (st.mode === 'ball' || dock.down)))
  && !(search.coming || search.called || search.back || st.mode === 'search' || search.reeling())
  && (voice.met || voice.quiet || st.mode !== 'ball') && voice.line?.on !== 'first' && voice.line?.on !== 'gagged';

/** Four times a second from place.rs. Everything it does by itself starts here, not in a frame: a page behind an app may not be drawing. */
function islandTick(where) {
  const I = island;
  if (where && where !== I.where) {
    if (I.where === 'app') { searchLeave(); if (I.out) go('ball'); } // open in the app you left, the search and the drops are over
    I.where = where; I.due = where === 'desk';
  }
  if (I.leap && !st.busy && seconds() - I.leap.seen > ISLAND.stall) arrive(I.leap);
  if (!habits.island || !islandFree()) return;
  if (I.where === 'app') { if (dock.on) I.away = true; else islandLeave(); return; }
  if (I.due) { islandHome(); return; }
  if (I.where !== 'desk' || dock.on) return; // put on an edge by hand at the desktop, it stays there until you were in an app
  I.away = false;
  if (KEPT.includes(st.mode) && st.mode !== I.form) keepForm(st.mode);
}

function keepForm(form) {
  island.form = form;
  localStorage.setItem(KEPT_KEY, form);
}

// ---------- up ----------

function islandLeave() {
  const d = dock;
  if (!island.away) {
    const { x, y } = pet.on ? pet.home : d.win, middle = { x: x + ANCHOR.x * dpr(), y: y + ANCHOR.y * dpr() };
    d.home = circle.leaving ? windowRound(fitIn(middle, { x: CIRCLE.reach, y: CIRCLE.reach }, d.screens)) : { x, y }; // the small ball's place is too far out for the big one
  }
  island.away = true;
  if (pet.on) { // up on a window: it leaps from there
    petGrab();
    pet.next = seconds() + anyIn(habits.climbs);
  }
  pet.lift = false;
  if (!st.unseen && !lessMotion()) { islandLeap({ up: true, fade: habits.fade, spot: islandSpot() }); return; }
  dropAll();
  arrive({ up: true, spot: islandSpot() });
}

/** Its place on the edge: the one you gave it last, else the middle of the top of the screen it lives on. */
function islandSpot() {
  const { last, home, screens } = dock;
  if (last && screenFor(last)) return last;
  const { work: k, ...screen } = homeScreen(home) || screens[0];
  return spotOn('top', k.x + k.w / 2, k.y, { ...screen, work: k });
}

// ---------- home ----------

/** You are at the desktop: home, and there it is again what it was. */
function islandHome() {
  const d = dock, I = island;
  if (!d.on && !I.away) {
    if (seconds() - I.landed < ISLAND.land) return;
    I.due = false;
    if (I.form !== st.mode && st.mode === 'ball') go(I.form);
    return;
  }
  if (!homeScreen(d.home)) d.home = corner(); // it is gone
  if (lessMotion()) { arrive({ up: false }); return; }
  if (d.on && !habits.fade) dropOff(edgePlace(d.spot, ISLAND.drop));
  islandLeap({ up: false, fade: habits.fade });
}

function islandLand() {
  const { home } = dock;
  moveWindow(home);
  Object.assign(dock.win, home);
  Object.assign(island, { leap: null, away: false, landed: seconds() });
  layer('dock_layer', { on: false, home }).catch(logError);
}

// ---------- on its way ----------

/** Whatever it was up to, it drops. */
function dropAll() {
  ball.ev = null;
  ball.nextEv = Math.max(ball.nextEv, st.t + 8);
  if (ball.eat.on) gobbleStop();
  if (clk.eat.on) eatStop();
  hush();
  Object.assign(circle, { leaving: false, at: null, rest: null, put: null });
}

/** It is at the other place at once, and what it is there. */
function arrive({ up, spot }) {
  const I = island;
  I.leap = null;
  I.dark = seconds() + ISLAND.dark;
  if (habits.fade) fadeTo(0);
  if (up) {
    st.unseen = false; // above the apps now. The app says so only a moment later, and until then it would show its last picture
    comeOut(spot);
    return;
  }
  if (dock.on) { letGo(dock.home, 1); ballAt(0, 0); }
  islandLand();
  go(I.form);
  st.modeAt = -99; // long ago: the clock does not drop in
  step(1 / 60, true); // one frame without motion: nothing melts or weaves
}

function islandLeap(leap) {
  dropAll();
  if (!leap.fade && st.mode !== 'ball') go('ball');
  island.leap = { crouch: 0, k: 0, from: null, seen: seconds(), ...leap };
}

/** One frame of it, from step(), after ballFrame. */
function islandFrame(dt, reduced) {
  fadeFrame(dt);
  if (island.leap) leapFrame(dt, reduced); else if (island.out) outFrame();
}

/** Gone while it fades to the other place, else there: whatever ends the fade halfway brings it back. */
function fadeFrame(dt) {
  const I = island, to = I.leap?.fade ? 0 : 1;
  if (I.shown === to || (to && seconds() < I.dark) || circle.hidden) return; // hidden: a screenshot is being taken
  fadeTo(clamp01(I.shown + (to ? dt : -dt) / ISLAND.fade));
}

function fadeTo(share) {
  island.shown = share;
  root.style.opacity = share === 1 ? '' : share.toFixed(3);
}

function leapFrame(dt, reduced) {
  const L = island.leap;
  L.seen = seconds();
  if (L.fade) {
    if (dock.press || dock.drag || dock.lift) island.leap = null; // taken by hand meanwhile: it goes once it is let go
    else if (!island.shown) arrive(L);
    return;
  }
  if (L.up && st.w[0] < 0.9 && !reduced) return; // it melts into a drop first
  if (L.crouch < 1) {
    L.crouch = reduced ? 1 : Math.min(1, L.crouch + dt / (L.up ? ISLAND.crouch : ISLAND.hang));
    if (L.up) ball.breath -= 0.2 * smooth01(L.crouch);
    if (L.crouch < 1) return;
  }
  if (!L.from) leapOff(L);
  L.k = reduced ? 1 : Math.min(1, L.k + dt / L.time);
  const { from, to, k } = L, e = L.up ? k * (1.6 - 0.6 * k) : k * k; // thrown up it slows down, falling it speeds up
  moveTrailing(windowRound({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * e }), PET.trail);
  if (k === 1) splash(L);
}

function leapOff(L) {
  const { home } = dock, s = homeScreen(home)?.s || dpr();
  L.from = petPlace();
  L.to = L.up ? edgePlace(L.spot, ISLAND.touch * st.zoom) : { x: home.x + ANCHOR.x * s, y: home.y + ANCHOR.y * s };
  const dx = L.to.x - L.from.x, dy = L.to.y - L.from.y;
  L.time = leapTime(Math.hypot(dx, dy));
  Object.assign(ball.gaze, { x: Math.sign(dx) * Math.min(220, Math.abs(dx)), y: Math.sign(dy) * 160, next: st.t + L.time }); // it looks where it goes
  if (!L.up) return;
  jolt(Math.atan2(dy, dx), 0.9);
  layer('dock_layer', { on: true, home, focus: false }).catch(logError); // only now above the apps
}

function splash(L) {
  const c = ballCenter();
  jolt(Math.PI / 2, -1.3);
  ripple(c.x, c.y + (L.up ? -60 : 70), 0.8);
  st.wobble = Math.max(st.wobble, 0.4);
  if (!L.up) { islandLand(); return; }
  island.leap = null;
  dockTo(L.spot, false).catch(logError);
}

// ---------- its drops ----------

/** A click on the line (dock.js): it drips off the edge, small, with three drops round it. circle.js moves it there and runs them. */
function islandOut() {
  dropAll();
  island.away = true;
  island.out = { shown: false, until: 0 };
  dropOff(edgePlace(dock.spot, ISLAND.drop));
}

function outFrame() {
  const I = island, o = I.out, now = seconds();
  if (!o.shown) {
    if (search.coming) o.shown = true;
    if (!o.shown && !dockDrawn()) { o.shown = true; if (updateWaits()) updateAsk(); else go('menu'); }
    return;
  }
  if (st.mode !== 'ball' || update.on || now < o.until || circle.hidden || search.coming || search.called || search.reeling()) return; // still at it
  I.out = null;
  if (!I.due) islandLeap({ up: true, small: true, spot: screenFor(dock.spot) ? dock.spot : islandSpot() }); // else islandTick takes it home from here
}

// ---------- start and settings ----------

/** The first start with it: the place kept last may be the small ball's, half off the screen for the big one. It moves in from
 *  there. A spot on an edge from before it was not picked for the island: that starts in the middle of the top. */
async function islandInit() {
  const kept = localStorage.getItem(KEPT_KEY);
  if (KEPT.includes(kept)) { island.form = kept; return; }
  circle.leaving = true;
  keepForm('ball');
  await invoke('dock_spot', { spot: null, docked: false });
}

/** The panel turned it on or off (settings.js). On, the next islandTick does the rest. */
function islandSwitch() {
  const I = island;
  if (habits.island) return;
  I.due = false;
  const off = (I.leap || I.out) && !dock.on; // fading home it is still on the edge
  I.leap = I.out = null;
  if (off) { go('ball'); islandLand(); } else undock(null);
  I.away = false;
}
