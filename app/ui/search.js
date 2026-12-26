// The search form: the ball stretches into a bar that opens apps, Windows settings pages and project folders by name.
// apps.rs lists and opens them. Here: what the letters find, the keys, and the goo's stretch (searchS in shaders.js).
'use strict';

const ROWS = 5;                      // results shown at once
const ROW_H = 33, SHEET_PAD = 23;    // px: a row, and the sheet's room around them (#found in index.html lines up with it)
const PICKS_KEY = 'blackdrop-picks'; // the page's storage: how often each thing was opened. Nothing typed is kept
const TAGS = { setting: 'Settings', folder: 'Folder' };
// The bar, px from ANCHOR: the eyes' end (head) and the far end (tail) with their radii, the slab between them (its
// middle, half length, half height) and the sheet of results (its middle, top edge, half width).
const BAR = { head: -182, headR: 38, tail: 186, tailR: 25, slab: [4, 206, 27], sheet: [14, 24, 184] };
const SHAKE = { px: 11, speed: 34, fade: 5 }; // the "no": how far, rad/s, how fast it dies down

const search = {
  items: [], found: [], at: 0, opening: false, noAt: -99,
  coming: false, called: false, opened: false, back: null, // the shortcut: on its way to being the bar, in front of the apps for it, opened something, the form it was
  out: { x: 0, v: 0 }, fill: 0, sheet: { x: 0, v: 0 },
  shape: new Float32Array(4), // for the shader: stretched 0..1, filled 0..1, the sheet's height px, the shake px
  reeling: () => st.mode !== 'search' && search.out.x > 0.06, // folding: it keeps this shape until it is a ball again
};

// ---------- finding ----------

let picks = {};
const picked = (item) => Number(picks[item.id]) || 0;

const SIGNS = /[^\p{L}\p{N}]+/gu;
const spaced = (text) => text.toLowerCase().replace(SIGNS, ' ').trim();

/** How well letters fit a name: 3 a word starts with them, 2 they are its initials, 1 they are somewhere in it, 0 not at all. */
function fits({ keys, initials }, letters) {
  if (keys.some((k) => (' ' + k).includes(' ' + letters))) return 3;
  if (letters.length > 1 && initials.startsWith(letters)) return 2;
  return keys.some((k) => k.includes(letters)) ? 1 : 0;
}

/** The best names for what was typed: the better fit first, then what was opened most, then names that start with it. */
function find(text) {
  const letters = spaced(text), starts = (i) => i.keys.some((k) => k.startsWith(letters));
  if (!letters) return [];
  return search.items
    .map((i) => [Math.max(fits(i, letters), Math.min(...letters.split(' ').map((word) => fits(i, word)))), i])
    .filter(([fit]) => fit)
    .sort(([a, i], [b, j]) => b - a || picked(j) - picked(i) || starts(j) - starts(i) || i.name.length - j.name.length)
    .slice(0, ROWS)
    .map(([, i]) => i);
}

/** Takes in a fresh list from Windows; what is typed already is searched again, the light stays on the same name. */
function setItems(items) {
  search.items = items.map((i) => {
    const words = spaced(i.name), joined = i.name.toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ''); // "Wi-Fi" is "wi fi" and "wifi"
    return { ...i, keys: [words, joined], initials: words.split(' ').map((w) => w[0]).join('') };
  });
  const lit = search.found[search.at]?.id;
  search.found = find($('q').value);
  search.at = Math.max(0, search.found.findIndex((i) => i.id === lit));
  showFound();
}

const readItems = () => invoke('items').then(setItems).catch(logError); // about a second, never waited on

// ---------- typing and opening ----------

function showFound() {
  $('found').replaceChildren(...search.found.map((item, i) => {
    const row = document.createElement('li'), name = document.createElement('span'), tag = document.createElement('small');
    name.textContent = item.name;
    tag.textContent = [TAGS[item.kind], i === search.at && 'Enter'].filter(Boolean).join(' · ');
    row.id = 'found-' + i;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(i === search.at));
    row.addEventListener('click', () => openFound(i));
    row.append(name, tag);
    return row;
  }));
  $('q').setAttribute('aria-expanded', String(search.found.length > 0));
  $('q').setAttribute('aria-activedescendant', search.found.length ? 'found-' + search.at : '');
}

function typed() {
  search.found = find($('q').value);
  search.at = 0;
  $('q').removeAttribute('aria-invalid');
  showFound();
}

/** It shakes its head: nothing goes by that name, or Windows could not open it. The letters stay. */
function refuse() {
  search.noAt = st.t;
  $('q').setAttribute('aria-invalid', 'true');
}

async function openFound(i) {
  const item = search.found[i], code = $('q').value.trim();
  if (st.mode !== 'search' || search.opening || !(item || code)) return;
  search.opening = true;
  try {
    if (item) await invoke('open_item', { id: item.id });
    else if (!(await invoke('open_code', { code }))) return refuse(); // no such name: it may be a code (apps.rs), and nothing says so
    search.opened = true;
    if (st.mode === 'search') go('ball');
    if (!item) return;
    picks = { ...picks, [item.id]: picked(item) + 1 };
    localStorage.setItem(PICKS_KEY, JSON.stringify(picks));
  } catch (e) {
    logError(e);
    refuse();
  } finally {
    search.opening = false;
  }
}

function searchEnter() {
  hush(); // it doesn't talk while you type
  if (!search.coming) takeLetters();
  search.coming = false;
}

function takeLetters() {
  $('q').value = '';
  typed();
  $('search').style.visibility = 'visible'; // a hidden box can't take the keyboard, and letters typed during the stretch must not get lost
  $('q').focus();
  readItems();
}

function searchKey(e) {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], n = search.found.length;
  if (e.key === 'Enter') openFound(search.at);
  if (e.key === 'Escape') search.coming = false; // goo.js folds the bar
  if (e.key === 'Meta') searchLeave(); // before the D of Win+D: with the bar in front, Windows forgets which windows to bring back
  if (!step) return;
  e.preventDefault(); // the caret stays at the end of the letters
  if (n) search.at = (search.at + step + n) % n;
  showFound();
}

/** goo.js calls this once everything it needs is there. */
function searchInit() {
  readItems();
  try { picks = { ...JSON.parse(localStorage.getItem(PICKS_KEY)) }; } catch (e) { logError(e); } // unreadable: start counting again
  $('q').addEventListener('input', typed);
  $('q').addEventListener('keydown', searchKey);
  $('root').addEventListener('mousedown', (e) => { if (st.mode === 'search' && e.target !== $('q')) e.preventDefault(); }); // a click on the goo leaves the keyboard in the box
  window.addEventListener('blur', searchLeave); // clicked somewhere else
}

function searchLeave() {
  search.coming = false;
  if (st.mode === 'search') go('ball');
}

// ---------- the keyboard shortcut ----------

/** Alt+Space in any app (summon.rs): it comes in front of the apps as the bar. Pressed again, it folds. */
function summon() {
  const s = search;
  if (s.coming || st.mode === 'search') { searchLeave(); return; }
  if (st.busy) return;
  if (!gfx.gooQ) { st.wobble = 1; return; } // only right after the very first start
  Object.assign(s, { coming: true, opened: false });
  if (island.leap) Object.assign(island, { leap: null, due: island.where === 'desk' }); // called on its way (island.js): it stops here, and goes on after it
  if (['music', 'clock', 'dock'].includes(st.mode)) s.back = st.mode;
  if (st.mode === 'dock') undock(null);
  else if (s.back === st.mode) go('ball');
  takeLetters();
  summonFrame();
}

/** Its way there and back. The bar's light shader copy draws only the ball and the menu besides: other forms melt first. */
function summonFrame() {
  const s = search, melted = st.w[2] + st.w[3] < 0.01 && !dockDrawn();
  if (s.coming && !s.called && !dock.on) { // coming off an edge puts it behind the apps: in front only after that
    s.called = true;
    layer('come_forward').catch((e) => { logError(e); searchLeave(); });
  }
  if (s.coming && s.called && melted) go('search');
  if (s.coming || st.mode === 'search') return;
  if (s.called) {
    s.called = false;
    circle.keys = null; // come_forward gave it the keyboard: circleFrame says anew whether it may have it
    layer('step_back', { giveBack: !s.opened }).catch(logError);
  }
  if (!s.back || dock.leaving || (st.mode === 'ball' && st.w[4] > 0.001)) return; // the bar folds first
  const form = s.back;
  s.back = null;
  if (st.mode !== 'ball') return; // you did something else with it
  if (form !== 'dock') go(form); else if (!island.due) dockTo(dock.spot, dock.byHand).catch(logError); // else you are at the desktop by now: it goes home (island.js)
}

// ---------- the stretch, per frame ----------

function searchFrame(dt, reduced) {
  summonFrame();
  const open = st.mode === 'search', { out, sheet } = search;
  const rows = open && search.found.length ? search.found.length * ROW_H + SHEET_PAD : 0;
  if (reduced) {
    out.x = search.fill = open ? 1 : 0;
    sheet.x = rows;
    out.v = sheet.v = 0;
  } else {
    if (open) spring(out, 1, 60, 9, dt); else spring(out, 0, 160, 22, dt); // pulled like taffy, whipped back faster
    search.fill += ((open && out.x > 0.75 ? 1 : 0) - search.fill) * (1 - Math.exp(-dt * (open ? 6 : 12)));
    spring(sheet, search.fill > 0.6 ? rows : 0, 170, 18, dt);
  }
  const age = st.t - search.noAt;
  const shake = open && !reduced && age < 1.5 ? SHAKE.px * Math.sin(age * SHAKE.speed) * Math.exp(-age * SHAKE.fade) : 0;
  search.shape.set([Math.max(0, out.x), search.fill, Math.max(0, sheet.x), shake]);
}

/** Where its eyes sit: [x, y, radius]. They ride on the front end. */
function searchFace() {
  const [out, , , shake] = search.shape;
  return [BAR.head * out + shake, 0, BALL_R + (BAR.headR - BALL_R) * Math.min(1, out)];
}

/** Where it looks while no cursor is near, from its eyes: along the letters, down at the lit row. */
function searchGaze() {
  return { x: 90 + Math.min(180, 12 * $('q').value.length), y: search.found.length ? 49 + ROW_H * search.at : 0 };
}

/** Whether (x, y), px from ANCHOR, is on the bar, its eyes' end or the sheet. */
function overSearch(x, y) {
  const [mid, half, high] = BAR.slab, [sheetX, top, wide] = BAR.sheet;
  return Math.hypot(x - BAR.head, y) < BAR.headR + 4 || (Math.abs(x - mid) < half + 6 && Math.abs(y) < high + 6)
    || (Math.abs(x - sheetX) < wide && y > 0 && y < top + search.shape[2]);
}

/** The words lie on the goo: they come once it has filled in and go before it folds. */
function searchPlace() {
  const s = $('search').style, o = clamp01((search.fill - 0.5) / 0.3), open = st.mode === 'search';
  s.transform = 'translate(' + (ANCHOR.x + search.shape[3]) + 'px,' + ANCHOR.y + 'px)';
  s.opacity = o;
  s.visibility = open || search.coming || o > 0.01 ? 'visible' : 'hidden'; // coming, it is typed into already
  s.pointerEvents = open ? 'auto' : 'none';
}
