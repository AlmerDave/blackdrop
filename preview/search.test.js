// Logic checks for app/ui/search.js, the bar that opens things: node preview/search.test.js (dev only, never shipped).
// search.js loads like the page loads it, a plain script sharing globals, with goo.js's few globals stubbed here.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

/** A fresh search.js. saved: what an earlier run left in the page's storage; opens: what Windows says to open_item, codes: to open_code. */
function load({ saved = null, opens = async () => {}, codes = async () => false, items = [], front = async () => {} } = {}) {
  const ctx = vm.createContext({ console, saved, opens, codes, items, front });
  vm.runInContext(`
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const store = new Map(saved === null ? [] : [['blackdrop-picks', saved]]), sent = [], errors = [];
    const localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    const el = () => ({ style: {}, value: '', attrs: {}, rows: [], on: {}, addEventListener(n, f) { this.on[n] = f; }, focus() { this.focused = true; },
      setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; }, replaceChildren(...r) { this.rows = r; }, append(...r) { this.rows.push(...r); } });
    const els = {}, $ = (id) => els[id] ||= el(), document = { createElement: el };
    const window = { addEventListener(n, f) { this[n] = f; } };
    const BALL_R = 84, ANCHOR = { x: 300, y: 270 }, st = { mode: 'ball', t: 0, w: [1, 0, 0, 0, 0, 0], wobble: 0, busy: false };
    const gfx = { gooQ: {} }, ball = { ev: null }, dock = { on: false, spot: { edge: 'top' }, byHand: true }, island = { leap: null }, circle = {};
    const dockDrawn = () => st.w[5] > 0.01, layer = (cmd, args) => invoke(cmd, args), undock = () => { dock.leaving = true; }, dockTo = async (spot) => { sent.push(['dockTo', spot]); };
    const go = (mode) => { st.mode = mode; if (mode === 'search') searchEnter(); };
    const hush = () => {}, logError = (e) => errors.push(e);
    const spring = (s, target, k, c, dt) => { s.v += (k * (target - s.x) - c * s.v) * dt; s.x += s.v * dt; };
    const invoke = async (cmd, args) => { sent.push([cmd, args]); return cmd === 'items' ? ITEMS : cmd === 'come_forward' ? front() : (cmd === 'open_code' ? codes : opens)(args); };
    let ITEMS = items;
  `, ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/ui/search.js'), 'utf8'), ctx, { filename: 'search.js' });
  vm.runInContext('searchInit()', ctx);
  const g = vm.runInContext('({ find, search, setItems, searchFrame, searchPlace, searchGaze, overSearch, summon: globalThis.summon, go, st, gfx, ball, dock, $, els, store, sent, errors, window, give: (i) => { ITEMS = i; } })', ctx);
  g.type = (text) => { g.$('q').value = text; g.$('q').on.input(); };
  g.key = (key) => { let kept = true; g.$('q').on.keydown({ key, preventDefault() { kept = false; } }); return kept; };
  g.run = (secs, reduced) => { for (let i = 0; i < secs * 60; i++) { if (!reduced) g.st.t += 1 / 60; g.searchFrame(1 / 60, !!reduced); } };
  return g;
}
const app = (name) => ({ name, kind: 'app', id: 'id:' + name });
const APPS = ['Adobe Photoshop 2021', 'Character Map', 'Google Chrome', 'Microsoft Teams', 'Notepad', 'Phone Link', 'Photos', 'Spotify',
  'TEKKEN 7', 'Tenorshare 4DDiG', 'Terminal', 'Visual Studio Code', 'VLC media player', 'OBS Studio (64bit)'].map(app);
const MORE = [{ name: 'Bluetooth', kind: 'setting', id: 'ms-settings:bluetooth' }, { name: 'Wi-Fi', kind: 'setting', id: 'ms-settings:network-wifi' },
  { name: 'bato-express', kind: 'folder', id: 'C:\\sandbox\\bato-express' }, { name: 'love_letter_app', kind: 'folder', id: 'C:\\sandbox\\love_letter_app' }];
/** Names found for some letters; picks: { name: times opened }. */
const found = (text, picks = {}, items = [...APPS, ...MORE]) => {
  const g = load({ saved: JSON.stringify(Object.fromEntries(Object.entries(picks).map(([n, c]) => ['id:' + n, c]))) });
  g.setItems(items);
  return Array.from(g.find(text), (i) => i.name);
};
const settled = () => new Promise((r) => setImmediate(r)); // lets the stubbed Windows answer

const checks = [];
const check = (name, fn) => checks.push([name, fn]);

// ---------- finding ----------

check('names that start with the letters come first, then words inside a name', () => {
  assert.deepStrictEqual(found('pho'), ['Photos', 'Phone Link', 'Adobe Photoshop 2021']);
});
check('capitals and spaces around the letters do not matter', () => {
  assert.deepStrictEqual(found('  SPOT '), ['Spotify']);
});
check('initials find a name', () => {
  assert.deepStrictEqual(found('vs'), ['Visual Studio Code']);
  assert.deepStrictEqual(found('vsc'), ['Visual Studio Code']);
});
check('letters in the middle of a word count last', () => {
  assert.deepStrictEqual(found('te', {}, APPS), ['TEKKEN 7', 'Terminal', 'Tenorshare 4DDiG', 'Microsoft Teams', 'Notepad']);
});
check('several words may come from different places in the name', () => {
  assert.deepStrictEqual(found('adobe 2021'), ['Adobe Photoshop 2021']);
  assert.deepStrictEqual(found('photo spotify'), []);
});
check('dashes and underscores are found with and without them', () => {
  for (const text of ['wifi', 'wi-fi', 'wi fi']) assert.deepStrictEqual(found(text), ['Wi-Fi'], text);
  for (const text of ['express', 'bato-ex', 'bato ex']) assert.deepStrictEqual(found(text), ['bato-express'], text);
  assert.deepStrictEqual(found('letter'), ['love_letter_app']);
});
check('what was opened before goes above other names that fit as well', () => {
  assert.deepStrictEqual(found('ch'), ['Character Map', 'Google Chrome']);
  assert.deepStrictEqual(found('ch', { 'Google Chrome': 1 }), ['Google Chrome', 'Character Map']);
  assert.strictEqual(found('te', { Notepad: 50 }, APPS).at(-1), 'Notepad'); // but not above a better fit
});
check('nothing typed, only signs, or no such name finds nothing', () => {
  for (const text of ['', '   ', '-', '()', 'zzz', '\\', '.*', '[']) assert.deepStrictEqual(found(text), [], JSON.stringify(text));
});
check('at most five rows', () => {
  assert.strictEqual(found('a', {}, Array.from({ length: 20 }, (_, i) => app('App ' + i))).length, 5);
});

// ---------- the bar ----------

/** The bar open with the list in, and these letters typed. */
async function open(text = '', opts) {
  const g = load(opts);
  g.give([...APPS, ...MORE]);
  g.go('search');
  await settled();
  if (text) g.type(text);
  return g;
}
const names = (g) => Array.from(g.$('found').rows, (r) => r.rows[0].textContent); // Array.from: lists made inside the vm have other prototypes
const lit = (g) => g.$('found').rows.findIndex((r) => r.attrs['aria-selected'] === 'true');
const opened = (g) => Array.from(g.sent.filter(([cmd]) => cmd === 'open_item'), ([, a]) => a.id);

check('opening the bar takes the keyboard at once, before the stretch is done', async () => {
  const g = load();
  g.go('search');
  assert.ok(g.$('q').focused);
  assert.strictEqual(g.$('search').style.visibility, 'visible'); // a hidden box can't take it
});
check('letters typed before the list has come are searched when it does', async () => {
  const g = load();
  g.give(APPS);
  g.go('search');
  g.type('spo');
  assert.deepStrictEqual(names(g), []);
  await settled();
  assert.deepStrictEqual(names(g), ['Spotify']);
});
check('typing lists the names with the first one lit', async () => {
  const g = await open('pho');
  assert.deepStrictEqual(names(g), ['Photos', 'Phone Link', 'Adobe Photoshop 2021']);
  assert.strictEqual(lit(g), 0);
});
check('the arrows move the light and go round at the ends', async () => {
  const g = await open('pho');
  assert.strictEqual(g.key('ArrowDown'), false); // the caret stays put
  assert.strictEqual(lit(g), 1);
  g.key('ArrowDown'); g.key('ArrowDown');
  assert.strictEqual(lit(g), 0);
  g.key('ArrowUp');
  assert.strictEqual(lit(g), 2);
});
check('new letters put the light back on the first row', async () => {
  const g = await open('ph');
  g.key('ArrowDown');
  g.type('pho');
  assert.strictEqual(lit(g), 0);
});
check('a list that comes back later keeps the light on the same name', async () => {
  const g = await open('pho');
  g.key('ArrowDown');
  g.setItems([app('Phoenix'), ...APPS]);
  assert.strictEqual(names(g)[lit(g)], 'Phone Link');
});
check('Enter opens the lit row, counts it and folds the bar', async () => {
  const g = await open('pho');
  g.key('ArrowDown'); g.key('Enter');
  await settled();
  assert.deepStrictEqual(opened(g), ['id:Phone Link']);
  assert.strictEqual(g.st.mode, 'ball');
  assert.deepStrictEqual(JSON.parse(g.store.get('blackdrop-picks')), { 'id:Phone Link': 1 });
});
check('a click on a row opens it', async () => {
  const g = await open('pho');
  g.$('found').rows[2].on.click();
  await settled();
  assert.deepStrictEqual(opened(g), ['id:Adobe Photoshop 2021']);
});
check('Enter twice opens it once', async () => {
  const g = await open('spo');
  g.key('Enter'); g.key('Enter');
  await settled();
  assert.strictEqual(opened(g).length, 1);
});
check('Enter with nothing found shakes its head and keeps the letters', async () => {
  const g = await open('zzz');
  g.key('Enter');
  await settled();
  assert.deepStrictEqual(opened(g), []);
  assert.strictEqual(g.st.mode, 'search');
  assert.strictEqual(g.$('q').value, 'zzz');
  assert.strictEqual(g.$('q').attrs['aria-invalid'], 'true');
  let far = 0;
  for (let i = 0; i < 30; i++) { g.run(1 / 60); far = Math.max(far, Math.abs(g.search.shape[3])); }
  assert.ok(far > 4, 'moved ' + far + ' px');
  g.run(2);
  assert.ok(Math.abs(g.search.shape[3]) < 0.1, 'still again');
  g.type('zz');
  assert.strictEqual(g.$('q').attrs['aria-invalid'], undefined);
});
/** The codes the page asked about. */
const tried = (g) => Array.from(g.sent.filter(([cmd]) => cmd === 'open_code'), ([, a]) => a.code);
check('a right code folds the bar, shows nothing before Enter and leaves no trace', async () => {
  const g = await open(' OpenSesame ', { codes: async ({ code }) => code === 'OpenSesame' });
  assert.deepStrictEqual(names(g), []);
  assert.deepStrictEqual(tried(g), []);
  g.key('Enter'); g.key('Enter');
  await settled();
  assert.deepStrictEqual(tried(g), ['OpenSesame']);
  assert.strictEqual(g.st.mode, 'ball');
  assert.strictEqual(g.$('q').attrs['aria-invalid'], undefined);
  assert.strictEqual(g.store.size, 0);
  assert.strictEqual(g.errors.length, 0);
});
check('a name that is found is never tried as a code', async () => {
  const g = await open('spotify', { codes: async () => true });
  g.key('Enter');
  await settled();
  assert.deepStrictEqual(tried(g), []);
  assert.deepStrictEqual(opened(g), ['id:Spotify']);
});
check('a code that cannot be opened shakes its head, and can be tried again', async () => {
  const g = await open('zzz', { codes: async () => { throw new Error('gone'); } });
  g.key('Enter');
  await settled();
  assert.strictEqual(g.st.mode, 'search');
  assert.strictEqual(g.$('q').attrs['aria-invalid'], 'true');
  assert.strictEqual(g.errors.length, 1);
  g.key('Enter');
  await settled();
  assert.strictEqual(tried(g).length, 2);
});
check('Enter with nothing typed does nothing', async () => {
  const g = await open();
  g.key('Enter');
  await settled();
  assert.deepStrictEqual(tried(g), []);
  assert.strictEqual(g.$('q').attrs['aria-invalid'], undefined);
});
check('something Windows cannot open shakes its head, stays open and is not counted', async () => {
  const g = await open('spo', { opens: async () => { throw new Error('gone'); } });
  g.key('Enter');
  await settled();
  assert.strictEqual(g.st.mode, 'search');
  assert.strictEqual(g.$('q').attrs['aria-invalid'], 'true');
  assert.strictEqual(g.errors.length, 1);
  assert.strictEqual(g.store.get('blackdrop-picks'), undefined);
  g.key('Enter'); // and it can be tried again
  await settled();
  assert.strictEqual(opened(g).length, 2);
});
check('a click outside folds the bar, and only the bar', async () => {
  const g = await open('pho');
  g.window.blur();
  assert.strictEqual(g.st.mode, 'ball');
  g.go('clock');
  g.window.blur();
  assert.strictEqual(g.st.mode, 'clock');
});
check('it opens empty every time', async () => {
  const g = await open('pho');
  g.go('ball');
  g.go('search');
  assert.strictEqual(g.$('q').value, '');
  assert.deepStrictEqual(names(g), []);
});
check('the list is read once at the start, so the first opening has it at once', async () => {
  const g = load({ items: APPS });
  await settled();
  g.go('search'); g.type('spo'); // Windows has not answered this opening yet
  assert.deepStrictEqual(names(g), ['Spotify']);
});
check('the list is read again each time it opens', async () => {
  const g = await open();
  const before = g.sent.filter(([cmd]) => cmd === 'items').length;
  g.go('ball'); g.go('search');
  assert.strictEqual(g.sent.filter(([cmd]) => cmd === 'items').length, before + 1);
});
check('broken or odd saved counts are ignored', () => {
  for (const saved of ['{oops', 'null', '[]', '"x"', '{"id:Google Chrome":"many"}']) {
    const g = load({ saved });
    g.setItems(APPS);
    assert.deepStrictEqual(Array.from(g.find('ch'), (i) => i.name), ['Character Map', 'Google Chrome'], saved);
  }
});

check('settings and folders say what they are, and the lit row says Enter', async () => {
  const g = await open('b');
  const tags = Object.fromEntries(Array.from(g.$('found').rows, (r) => [r.rows[0].textContent, r.rows[1].textContent]));
  assert.strictEqual(tags.Bluetooth, 'Settings · Enter');
  assert.strictEqual(tags['bato-express'], 'Folder');
  assert.strictEqual(tags['Adobe Photoshop 2021'], ''); // an app needs no word
});
check('the mouse is caught by the goo only: the bar, its eyes and the sheet while it is out', async () => {
  const g = await open('pho');
  g.run(2);
  for (const [x, y] of [[0, 0], [-215, 0], [205, 10], [0, 100]]) assert.ok(g.overSearch(x, y), x + ',' + y);
  for (const [x, y] of [[0, -45], [260, 0], [0, 170], [-215, 60]]) assert.ok(!g.overSearch(x, y), x + ',' + y);
  g.type('zzz'); g.run(2);
  assert.ok(!g.overSearch(0, 100), 'the sheet is gone');
});
check('it looks along the letters and down at the lit row', async () => {
  const g = await open('p');
  const a = g.searchGaze();
  g.type('pho'); g.key('ArrowDown');
  const b = g.searchGaze();
  assert.ok(b.x > a.x && b.y > a.y);
});

// ---------- the stretch ----------

check('it stretches past its length, settles, then fills in, all within 1.5 s', async () => {
  const g = await open();
  let most = 0;
  for (let i = 0; i < 90; i++) { g.run(1 / 60); most = Math.max(most, g.search.shape[0]); }
  assert.ok(most > 1.02 && most < 1.2, 'overshoot ' + most);
  assert.ok(Math.abs(g.search.shape[0] - 1) < 0.03, 'length ' + g.search.shape[0]);
  assert.ok(g.search.shape[1] > 0.95, 'filled ' + g.search.shape[1]);
});
check('the sheet grows with the rows and drains with them', async () => {
  const g = await open('pho');
  g.run(2);
  const three = g.search.shape[2];
  g.type('spo'); g.run(2);
  assert.ok(three > 100 && g.search.shape[2] > 40 && g.search.shape[2] < three - 50, three + ' then ' + g.search.shape[2]);
  g.type('zzz'); g.run(2);
  assert.ok(g.search.shape[2] < 1, 'drained ' + g.search.shape[2]);
});
check('leaving pulls it back into the ball in under a second, also half way through the stretch', async () => {
  for (const secs of [0.25, 2]) {
    const g = await open('pho');
    g.run(secs);
    g.go('ball');
    assert.ok(g.search.reeling(), 'keeps its shape while it folds');
    g.run(0.9);
    assert.ok(!g.search.reeling(), 'folded after ' + secs);
  }
});
check('the words wait for the goo and leave before it does', async () => {
  const g = await open('pho');
  g.searchPlace();
  assert.strictEqual(Number(g.$('search').style.opacity), 0);
  g.run(1.2); g.searchPlace();
  assert.ok(g.$('search').style.opacity > 0.95, 'shown ' + g.$('search').style.opacity);
  g.go('ball'); g.run(0.3); g.searchPlace();
  assert.ok(g.$('search').style.opacity < 0.3, 'gone ' + g.$('search').style.opacity);
  g.run(1); g.searchPlace();
  assert.strictEqual(g.$('search').style.visibility, 'hidden'); // and it no longer catches the mouse
});
check('under reduced motion the bar is just there', async () => {
  const g = await open('pho');
  g.run(1 / 60, true);
  assert.deepStrictEqual(Array.from(g.search.shape.slice(0, 2)), [1, 1]);
  assert.ok(g.search.shape[2] > 100);
  g.type('zzz'); g.key('Enter'); g.run(0.2, true);
  assert.strictEqual(g.search.shape[3], 0);
});

// ---------- the keyboard shortcut ----------

const asked = (g, cmd) => g.sent.filter(([c]) => c === cmd).map(([, a]) => a);
/** Pressed while it is this form; the form's weight goes the way goo.js eases it. */
async function called(mode = 'ball', opts) {
  const g = load({ items: APPS, ...opts });
  await settled();
  const i = ['ball', 'menu', 'music', 'clock', 'search', 'dock'].indexOf(mode);
  Object.assign(g.st, { mode, w: [0, 0, 0, 0, 0, 0].map((_, k) => (k === i ? 1 : 0)) });
  g.summon();
  return g;
}

check('the shortcut brings it in front as the bar, with the keyboard, and a second press folds it', async () => {
  const g = await called();
  assert.strictEqual(g.st.mode, 'search');
  assert.ok(g.$('q').focused);
  assert.strictEqual(asked(g, 'come_forward').length, 1);
  g.run(0.1); assert.strictEqual(asked(g, 'step_back').length, 0);
  g.summon(); g.run(0.1);
  assert.strictEqual(g.st.mode, 'ball');
  assert.strictEqual(asked(g, 'step_back').length, 1);
  assert.strictEqual(asked(g, 'step_back')[0].giveBack, true); // the keyboard goes back to the app you were in
});
check('from another form it is the ball first, and letters typed meanwhile are kept', async () => {
  for (const [mode, i] of [['music', 2], ['clock', 3]]) {
    const g = await called(mode);
    assert.strictEqual(g.st.mode, 'ball');
    assert.ok(g.$('q').focused);
    g.searchPlace(); assert.strictEqual(g.$('search').style.visibility, 'visible'); // hidden, it would lose the keyboard
    g.type('spo'); g.run(0.1);
    assert.strictEqual(g.st.mode, 'ball', 'not while the light shader copy cannot draw the ' + mode);
    g.st.w[i] = 0.001; g.run(0.1);
    assert.strictEqual(g.st.mode, 'search');
    assert.strictEqual(g.$('q').value, 'spo');
    assert.deepStrictEqual(names(g), ['Spotify']);
  }
});
check('afterwards it turns back into what it was', async () => {
  const g = await called('music');
  g.st.w[2] = 0; g.run(0.1); g.st.w[4] = 1;
  g.go('ball'); g.run(0.1);
  assert.strictEqual(g.st.mode, 'ball', 'the bar folds first');
  g.st.w[4] = 0; g.run(0.1);
  assert.strictEqual(g.st.mode, 'music');
  g.go('ball'); g.run(1); assert.strictEqual(g.st.mode, 'ball', 'only once');
});
check('it does not turn back if you do something else with it first', async () => {
  const g = await called('clock');
  g.st.w[3] = 0; g.run(0.1); g.st.w[4] = 1; g.go('ball'); g.run(0.1);
  g.go('menu'); g.st.w[4] = 0; g.run(0.1); g.go('ball'); g.run(0.1);
  assert.strictEqual(g.st.mode, 'ball');
});
check('on an edge it comes home first, and clings there again afterwards', async () => {
  const g = load({ items: APPS });
  await settled();
  g.st.mode = 'dock'; g.st.w = [0, 0, 0, 0, 0, 1]; g.dock.on = true;
  g.summon(); g.run(0.1);
  assert.ok(g.dock.leaving);
  assert.strictEqual(asked(g, 'come_forward').length, 0, 'coming home puts it behind the apps: only after that');
  g.dock.on = g.dock.leaving = false; g.go('ball'); g.st.w = [1, 0, 0, 0, 0, 0]; g.run(0.1);
  assert.strictEqual(asked(g, 'come_forward').length, 1);
  assert.strictEqual(g.st.mode, 'search');
  g.go('ball'); g.run(0.1);
  assert.strictEqual(asked(g, 'dockTo').length, 1);
});
check('pressed again while it still leaves the edge, it goes back there', async () => {
  const g = load({ items: APPS });
  await settled();
  g.st.mode = 'dock'; g.st.w = [0, 0, 0, 0, 0, 1]; g.dock.on = true;
  g.summon(); g.run(0.1); g.summon(); g.run(0.1);
  g.dock.on = g.dock.leaving = false; g.go('ball'); g.st.w = [1, 0, 0, 0, 0, 0]; g.run(0.1);
  assert.strictEqual(asked(g, 'come_forward').length, 0);
  assert.strictEqual(asked(g, 'dockTo').length, 1);
});
check('the Windows key folds it at once and gives the keyboard back: the D of Win+D comes right after', async () => {
  const g = await called('ball');
  g.key('Meta'); g.run(1 / 60);
  assert.strictEqual(g.st.mode, 'ball');
  assert.strictEqual(asked(g, 'step_back').length, 1);
});
check('if Windows does not let it come in front, it folds', async () => {
  const g = await called('ball', { front: async () => { throw new Error('a fullscreen app has just started'); } });
  await settled(); g.run(0.1);
  assert.strictEqual(g.st.mode, 'ball');
  assert.strictEqual(g.errors.length, 1);
});
check('an app opened from it keeps the keyboard', async () => {
  const g = await called();
  g.type('spo'); g.key('Enter'); await settled(); g.run(0.1);
  assert.strictEqual(g.st.mode, 'ball');
  assert.strictEqual(asked(g, 'step_back')[0].giveBack, false);
  g.summon(); g.go('ball'); g.run(0.1);
  assert.strictEqual(asked(g, 'step_back')[1].giveBack, true, 'the next time is a new one');
});
check('pressed again, or clicked away, before the bar is there: it stays what it was', async () => {
  for (const away of [(g) => g.summon(), (g) => g.window.blur()]) {
    const g = await called('music');
    away(g); g.st.w[2] = 0; g.run(0.1);
    assert.strictEqual(asked(g, 'step_back').length, 1);
    assert.strictEqual(g.st.mode, 'music');
  }
});
check('it stays away from a fullscreen app, and until its shader copy is ready it only wobbles', async () => {
  for (const [key, value] of [['busy', true], ['gooQ', null]]) {
    const g = load();
    (key === 'busy' ? g.st : g.gfx)[key] = value;
    g.summon(); g.run(0.1);
    assert.strictEqual(g.st.mode, 'ball', key);
    assert.strictEqual(asked(g, 'come_forward').length, 0, key);
  }
});
check('a bar opened from its pod stays on its own layer', async () => {
  const g = await open('pho');
  g.go('ball'); g.run(0.1);
  assert.strictEqual(asked(g, 'come_forward').length + asked(g, 'step_back').length, 0);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of checks) {
    try { await fn(); console.log('ok   ' + name); } catch (e) { failed += 1; console.log('FAIL ' + name + '\n     ' + e.message.split('\n').slice(0, 12).join('\n     ')); }
  }
  console.log(failed ? failed + ' of ' + checks.length + ' failed' : 'all ' + checks.length + ' passed');
  process.exitCode = failed ? 1 : 0;
})();
