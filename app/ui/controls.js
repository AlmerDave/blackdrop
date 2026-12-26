// The control panel: one row for every habit. It keeps nothing itself: it shows what the settings file says (settings.rs)
// and sends every change there.
'use strict';

const app = window.__TAURI__;
const ask = (cmd, args) => app.core.invoke(cmd, args);
const FIDGETS = ['bounce', 'peek', 'burp', 'roll', 'coil', 'chase', 'drip'];

/** Looks for a new version. The widget asks whether it may eat it (update.js); here it only says what was found. */
async function lookForUpdate(tell) {
  tell('Looking...');
  try {
    const version = await ask('update_look');
    tell(version ? `Version ${version} is here, and Blackdrop wants to eat it.` : 'This is the newest one.');
  } catch { tell('It could not look. Is there internet?'); } // the app logs why
}

/** What the file says a row holds, by its name: 'life.acts.nap'. */
const held = (settings, key) => key.split('.').reduce((o, k) => o[k], settings);

/** One switch for several settings: true or false when they agree, null when some are on and some off. */
const mixed = (values) => (values.every(Boolean) ? true : values.some(Boolean) ? null : false);

const act = (name, label, help) => ({ key: 'life.acts.' + name, label, help });
// A row is a switch (key), a switch for several settings (keys), a choice of three (key and choices) or a button (run).
const SECTIONS = [
  ['Game mode', [
    { button: 'Turn on', label: 'Game mode', help: 'Closes everything but the tray icon, so your game gets the memory. Right-click that icon to come back.', run: () => ask('game_mode') },
  ]],
  ['Body', [
    { key: 'body.locked', label: 'Lock in place', help: 'Dragging does nothing. A click still opens the menu.' },
    { button: 'Move', label: 'Move back to the corner', help: 'The bottom right of your main screen.', run: () => ask('move_to_corner') },
  ]],
  ['Island', [
    { key: 'touch.island', label: 'Island in your apps', help: 'In an app it is a thin line at the top: pull it for the time and your music, click it for its drops. At the desktop it is the big widget.' },
    { key: 'touch.fade', label: 'Fade there and back', help: 'It fades out where it is and in at its new place. Off, it leaps up to the top and falls back down.' },
  ]],
  ['Circle', [
    { key: 'touch.floats', label: 'Float above your apps', help: 'Only with the island off. Small, at the side of the screen. A click opens three drops, the next click or the wheel the next three.' },
    { key: 'touch.double', label: 'Double click', choices: [['search', 'Search', 'Opens the search bar.'], ['screenshot', 'Screenshot', 'Into Pictures, Screenshots.'], ['apps', 'Apps', 'Shows all your open windows.']] },
    { key: 'touch.hold', label: 'Press and hold', choices: [['screenshot', 'Screenshot', 'Into Pictures, Screenshots.'], ['desktop', 'Desktop', 'Shows the desktop, and your windows again.'], ['lock', 'Lock', 'Locks the PC.']] },
  ]],
  ['Life', [
    { key: 'life.lively', label: 'How lively', choices: [['calm', 'Calm', '3 to 5 minutes between its acts.'], ['normal', 'Normal', '1 to 2 minutes between its acts.'], ['lively', 'Lively', '30 to 60 seconds between its acts.']] },
    { key: 'life.climb', label: 'Climbs your windows', help: 'Now and then it leaps up onto one. Not while it floats.' },
    { key: 'life.eatCursor', label: 'Eats your cursor', help: 'Rest the mouse too close and it gets swallowed. Not while it floats.' },
    act('shake', 'Sound hit', 'It convulses, bursts and pulls itself together.'),
    act('snack', 'Snack', 'It throws, lassos and eats one of its own blobs.'),
    act('split', 'Split', 'Three small drops, then one again.'),
    act('nap', 'Nap', 'A puddle, with Zs floating up.'),
    act('mimic', 'Icon disguise', 'It passes for a desktop icon. Right-click still asks for it.'),
    act('frog', 'Frog', 'It pours itself into a goo frog.'),
    { keys: FIDGETS.map((name) => 'life.acts.' + name), label: 'Little fidgets', help: 'Bounce, peek, burp, roll, honey, chase and drip.', some: 'Some are off in the settings file.' },
  ]],
  ['Voice', [
    { key: 'voice.talks', label: 'Let it talk', help: 'It stays quiet in calls and fullscreen anyway.' },
    { key: 'voice.often', label: 'How often', choices: [['rarely', 'Rarely', 'Out of nowhere every 1 to 2 hours.'], ['normal', 'Normal', 'Out of nowhere every 20 to 40 minutes.'], ['often', 'Often', 'Out of nowhere every 8 to 15 minutes.']] },
    { key: 'voice.volume', label: 'How loud', choices: [['soft', 'Soft', 'A growl from the next room.'], ['medium', 'Medium', 'A growl beside you.'], ['full', 'Full', 'As it was recorded.']] },
  ]],
  ['Music', [
    { key: 'music.bass', label: 'Bass reaction', choices: [['off', 'Off', 'It does not feel the beat.'], ['soft', 'Soft', 'Half as strong.'], ['full', 'Full', 'It throbs with every kick.']] },
  ]],
  ['System', [
    { button: 'Look now', label: 'Updates', help: 'It looks for a new version by itself, and asks before it eats one.', run: lookForUpdate },
    { key: 'system.startWithWindows', label: 'Start with Windows', help: 'It wakes up when you sign in.' },
    { key: 'system.pauseFullscreen', label: 'Pause in fullscreen', help: 'It stands still while a game or video fills the screen.' },
    { key: 'system.reducedMotion', label: 'Reduced motion', choices: [['system', 'Windows', 'As Windows says, in its Animation effects switch.'], ['on', 'On', 'The goo holds still.'], ['off', 'Off', 'It moves, whatever Windows says.']] },
  ]],
];

// ---------- the page ----------

const byId = (id) => document.getElementById(id);
const rows = []; // { show(settings) } for every row that shows something
let view = null; // what the app said last

function make(tag, props = {}, ...kids) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
}

/** Something went wrong: said in the panel, and everything shown as the file has it. */
function complain(e) {
  byId('error').textContent = String(e?.message || e);
  byId('trouble').hidden = false;
  if (view) rows.forEach((r) => r.show(view.settings));
}

const change = (keys, value) => ask('change_settings', { changes: keys.map((key) => [key, value]) }).catch(complain);

const words = (label, help, id) => make('span', { className: 'words' }, make('b', { textContent: label }), make('small', { textContent: help || '', id: 'help-' + id }));

function switchRow(r, id) {
  const keys = r.keys || [r.key], box = make('input', { type: 'checkbox', id });
  const row = make('label', { className: 'row' }, words(r.label, r.help, id), make('span', { className: 'groove' }, box, make('i')));
  if (r.key) box.setAttribute('role', 'switch');
  box.setAttribute('aria-describedby', 'help-' + id);
  box.addEventListener('change', () => change(keys, box.checked));
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter') box.click(); });
  rows.push({ show(settings) {
    const on = mixed(keys.map((key) => held(settings, key)));
    box.checked = on === true;
    box.indeterminate = on === null;
    if (r.some) row.querySelector('small').textContent = on === null ? r.some : r.help;
  } });
  return row;
}

function choiceRow(r, id) {
  const groove = make('span', { className: 'groove three' }, make('i')), text = words(r.label, '', id);
  const row = make('div', { className: 'row tall' }, text, groove);
  row.setAttribute('role', 'radiogroup');
  row.setAttribute('aria-label', r.label);
  row.setAttribute('aria-describedby', 'help-' + id);
  const picks = r.choices.map(([value, name]) => {
    const pick = make('input', { type: 'radio', name: id, value });
    pick.addEventListener('change', () => change([r.key], value));
    groove.append(make('label', {}, pick, make('span', { textContent: name })));
    return pick;
  });
  rows.push({ show(settings) {
    const at = r.choices.findIndex(([value]) => value === held(settings, r.key));
    picks[at].checked = true;
    groove.style.setProperty('--at', at);
    text.querySelector('small').textContent = r.choices[at][2];
  } });
  return row;
}

function buttonRow(r, id) {
  const button = make('button', { className: 'plain', textContent: r.button, type: 'button' });
  button.setAttribute('aria-label', r.label);
  const text = words(r.label, r.help, id), small = text.querySelector('small');
  small.setAttribute('role', 'status'); // an answer is read out
  button.addEventListener('click', () => r.run((said) => { small.textContent = said; }).catch(complain));
  return make('div', { className: 'row' }, text, button);
}

function build() {
  byId('rows').append(...SECTIONS.map(([name, list], s) => make('section', {}, make('h2', { textContent: name }),
    ...list.map((r, i) => (r.run ? buttonRow(r, `r${s}-${i}`) : r.choices ? choiceRow(r, `r${s}-${i}`) : switchRow(r, `r${s}-${i}`))))));
}

/** Shows what the app says. A broken file greys the rows out, so a click can't wipe out the hand edit. */
function show(now) {
  view = now;
  byId('error').textContent = now.error ? now.error + ' Blackdrop is using the last good settings.' : '';
  byId('trouble').hidden = !now.error;
  byId('warnings').replaceChildren(...now.warnings.map((text) => make('li', { textContent: text })));
  byId('rows').disabled = !!now.error;
  const motion = now.settings.system.reducedMotion;
  document.body.classList.toggle('still', motion === 'on' || (motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches));
  rows.forEach((r) => r.show(now.settings));
  document.body.classList.add('ready');
}

/** Asks before it resets: the footer turns into the question. */
function asking(on) {
  byId('sure').hidden = !on;
  byId('foot').hidden = on;
  if (on) byId('question').textContent = view?.error ? 'Reset every setting? This replaces the broken settings file.' : 'Reset every setting to how Blackdrop came? This rewrites your settings file.';
  byId(on ? 'no' : 'reset').focus();
}

function start() {
  const close = () => app.window.getCurrentWindow().close().catch(complain), openFile = () => ask('open_settings_file').catch(complain);
  build();
  byId('close').addEventListener('click', close);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (byId('sure').hidden) close(); else asking(false); } });
  byId('file').addEventListener('click', openFile);
  byId('fix').addEventListener('click', openFile);
  byId('reset').addEventListener('click', () => asking(true));
  byId('no').addEventListener('click', () => asking(false));
  byId('yes').addEventListener('click', () => { asking(false); ask('reset_settings').catch(complain); });
  addEventListener('pointermove', (e) => { // the eyes in the title follow the mouse
    if (document.body.classList.contains('still')) return;
    const r = byId('eyes').getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2, far = Math.max(1, Math.hypot(x, y));
    const reach = Math.min(1, far / 160);
    byId('eyes').style.translate = `${(x / far) * 5 * reach}px ${(y / far) * 4 * reach}px`;
  });
  app.app.getVersion().then((v) => { byId('version').textContent = 'v' + v; }).catch(complain);
  app.event.listen('settings', ({ payload }) => show(payload)).then(() => ask('get_settings')).then(show).catch(complain);
}
if (app) start();
