// Fake window.__TAURI__ for the browser preview (dev only, never shipped).
// Sends what main.rs sends: cursor, media, art, busy, unseen, bands. Driven by preview/shell.js, whose page plays the screen.
'use strict';
(() => {
  const listeners = {};
  const moved = [];
  const emit = (name, payload) => (listeners[name] || []).forEach((cb) => cb({ payload }));
  const TRACKS = [
    { title: 'Towards Home', artist: 'Sharon Wills', duration: 203, colors: ['#ff7a3d', '#ffd36b', '#2a0f3a'] },
    { title: 'Arcane Tide', artist: 'Ryn Taubert', duration: 236, colors: ['#1fb6ff', '#7b4dff', '#05131f'] },
    { title: 'Moss Hour', artist: 'Velvet Static', duration: 188, colors: ['#4fe08a', '#d4ff5a', '#08200f'] },
  ];
  const LONG = {
    title: 'An Extremely Long Song Title That Never Fits On The Card (Extended Mix)',
    artist: 'Someone With A Very Long Artist Name, And Friends', duration: 412, colors: ['#ff4f9a', '#ffd0e4', '#1a0612'],
  };
  // What apps.rs would list, made up: enough names to try the search with.
  const ITEMS = [
    ...['Adobe Photoshop', 'Calculator', 'Calendar', 'Character Map', 'File Explorer', 'Google Chrome', 'Microsoft Teams', 'Notepad', 'Paint',
      'Phone Link', 'Photos', 'Snipping Tool', 'Spotify', 'Task Manager', 'Terminal', 'Visual Studio Code', 'VLC media player',
      'An App With A Name So Long That It Never Fits In One Row Of The List'].map((name) => ({ name, kind: 'app', id: 'app:' + name })),
    ...['Bluetooth', 'Display', 'Sound', 'Wi-Fi', 'Windows Update'].map((name) => ({ name, kind: 'setting', id: 'ms-settings:' + name })),
    ...['bato-express', 'blackdrop', 'photo_booth'].map((name) => ({ name, kind: 'folder', id: 'C:\\projects\\' + name })),
  ];
  const BANDS = 12;
  const s = { i: 0, track: TRACKS[0], playing: true, pos: 37, at: performance.now(), none: false, busy: false, unseen: false, bands: true, clickThrough: null, down: false, layer: false, home: null, spot: null, docked: false };

  const now = () => performance.now();
  const position = () => Math.min(s.track.duration, s.pos + (s.playing ? (now() - s.at) / 1000 : 0));
  const seekTo = (sec) => { s.pos = Math.max(0, Math.min(s.track.duration, sec)); s.at = now(); };
  const sendMedia = () => emit('media', s.none ? null : {
    title: s.track.title, artist: s.track.artist, playing: s.playing, position: position(), duration: s.track.duration,
  });

  /** An abstract album cover drawn on a canvas, so the preview needs no image files. */
  function cover([a, b, bg]) {
    const c = document.createElement('canvas');
    c.width = c.height = 240;
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, 240, 240);
    const sun = g.createLinearGradient(0, 40, 0, 200);
    sun.addColorStop(0, b);
    sun.addColorStop(1, a);
    g.fillStyle = sun;
    g.beginPath();
    g.arc(120, 128, 78, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = bg;
    for (let k = 0; k < 6; k++) g.fillRect(0, 150 + k * 13, 240, 3 + k);
    for (let k = 0; k < 2400; k++) {
      g.fillStyle = 'rgba(255,255,255,' + Math.random() * 0.06 + ')';
      g.fillRect(Math.random() * 240, Math.random() * 240, 1, 1);
    }
    return c.toDataURL('image/jpeg', 0.9);
  }
  const sendArt = () => emit('art', s.none ? '' : cover(s.track.colors));

  function setTrack(t) {
    s.track = t;
    s.none = false;
    seekTo(0);
    sendArt();
    sendMedia();
  }

  const commands = {
    toggle() { seekTo(position()); s.playing = !s.playing; },
    next() { s.i = (s.i + 1) % TRACKS.length; setTrack(TRACKS[s.i]); },
    prev() {
      if (position() > 3) return seekTo(0);
      s.i = (s.i + TRACKS.length - 1) % TRACKS.length;
      setTrack(TRACKS[s.i]);
    },
    seek({ position: p }) {
      if (typeof p !== 'number' || !Number.isFinite(p)) throw new Error('seek needs a position in seconds');
      seekTo(p);
    },
  };

  // What settings.rs does, without a file: the settings live here, and both pages are told of every change.
  let rules = null;
  const view = { settings: null, warnings: [], error: null };
  const readRules = async () => {
    rules ||= await (await fetch('/app/settings.json')).json();
    view.settings ||= structuredClone(rules.defaults);
  };
  const front = () => !!view.settings?.touch.floats && !view.settings.touch.island; // it floats: above the apps
  const tellSettings = () => { emit('settings', structuredClone(view)); shell()?.layer(!!s.up || front()); };
  const settingsCommands = {
    get_settings: () => { shell()?.layer(!!s.up || front()); return structuredClone(view); },
    change_settings({ changes }) {
      if (view.error) throw new Error(view.error);
      for (const [key, value] of changes) {
        const names = key.split('.'), last = names.pop(), group = names.reduce((o, k) => o[k], view.settings);
        if (typeof group[last] !== typeof value || (rules.choices[key] && !rules.choices[key].includes(value))) throw new Error('stub: ' + key + ' cannot be ' + value);
        group[last] = value;
      }
      tellSettings();
    },
    reset_settings() { Object.assign(view, { settings: structuredClone(rules.defaults), warnings: [], error: null }); tellSettings(); },
    open_settings_file() { s.opened = 'the settings file'; },
    move_to_corner() { const { w, h } = shell().size(), r = devicePixelRatio; if (front()) emit('corner', [(w - 624) * r, (h - 604) * r]); else shell().corner(); },
  };

  async function invoke(cmd, args = {}) {
    if (cmd in settingsCommands) { await readRules(); return settingsCommands[cmd](args); }
    if (cmd === 'set_click_through') { s.clickThrough = !!args.on; shell()?.through(s.clickThrough); return; }
    if (cmd === 'dock_layer') { s.up = !!args.on; s.layer = s.up || front(); if (args.home) s.home = args.home; shell()?.layer(s.layer); return; }
    if (cmd === 'take_keys') { s.keys = args.on; return; }
    if (cmd === 'keep_place') return;
    if (cmd === 'game_mode') { shell().controls(false); location.reload(); return; } // no tray here: asleep and woken at once
    if (cmd === 'act') { (s.acted ||= []).push(args.name); if (args.name === 'desktop') shell().desktop(); return; } // no Windows to press keys in: kept for the checks
    if (cmd === 'windows') return shell().windows();
    if (cmd === 'perch_hold') { shell().hold(args.hold); return; }
    if (cmd === 'dock_spot') { s.spot = args.spot; s.docked = !!args.docked; return; }
    if (cmd === 'dock_saved') return null;
    if (cmd === 'come_forward' || cmd === 'step_back') { s.layer = cmd === 'come_forward' || !!s.up || front(); s.keyboard = args.giveBack; shell()?.layer(s.layer); return; }
    if (cmd === 'send_art') { sendArt(); return; }
    if (cmd === 'carry') { if (s.down) drag = { ...at }; return; }
    if (cmd === 'right_click') { if (args.climb) emit('climb'); else if (args.mimic) emit('mimic'); return; } // no menu here: straight up onto a window
    if (cmd === 'items') return ITEMS;
    if (cmd === 'open_item') { // nothing opens here: the name is kept for the shell and the checks. Notepad plays an app that is gone
      const item = ITEMS.find((i) => i.id === args.id);
      if (!item || item.name === 'Notepad') throw new Error('stub: Windows cannot open ' + args.id);
      s.opened = item.name;
      return;
    }
    if (cmd === 'open_code') { // one made-up code, to see what a right one does
      const right = args.code.toLowerCase() === 'opensesame';
      if (right) s.opened = 'a code';
      return right;
    }
    if (cmd === 'update_look') { await new Promise((done) => { setTimeout(done, 700); }); s.badUpdate = false; emit('update', { version: nextVersion(), now: true }); return nextVersion(); }
    if (cmd === 'update_fetch') { // comes in over 7 s; the bad one breaks off halfway
      for (let i = 1; i <= 20; i++) {
        await new Promise((done) => { setTimeout(done, 350); });
        if (s.badUpdate && i > 10) throw new Error('stub: the update broke off');
        emit('update_share', i / 20);
      }
      return;
    }
    if (cmd === 'update_install') { localStorage.setItem('stub-version', nextVersion()); location.reload(); return; }
    if (cmd !== 'media') throw new Error('stub: no command ' + cmd);
    const run = commands[args.cmd];
    if (!run) throw new Error('unknown media command: ' + args.cmd);
    run(args);
    sendMedia();
  }

  // An update here only counts the version up, kept over the reload.
  const version = () => localStorage.getItem('stub-version') || '0.1.0', nextVersion = () => '0.1.' + (Number(version().split('.')[2]) + 1);

  // Fake music: a 118 BPM kick on every beat, a snare on 2 and 4, hats on the eighths.
  function fakeBands(t) {
    const beat = 60 / 118, ph = (t % beat) / beat, n = Math.floor(t / beat) % 4;
    const kick = Math.exp(-ph * 9), snare = n % 2 ? Math.exp(-ph * 7) : 0;
    const hat = Math.exp(-((t % (beat / 2)) / (beat / 2)) * 14);
    return Array.from({ length: BANDS }, (_, i) => {
      const f = i / (BANDS - 1);
      const body = 0.3 + 0.25 * Math.sin(t * 1.3 + i * 0.8) * Math.sin(t * 0.37 + i);
      const v = kick * Math.max(0, 1 - f * 3) + snare * 0.7 * Math.exp(-((f - 0.45) ** 2) / 0.03)
        + hat * 1.2 * Math.max(0, f - 0.6) + body * (1 - f * 0.5) * 0.6 + Math.random() * 0.05;
      return Math.min(1, Math.max(0, v));
    });
  }

  // The preview page is the screen. mouse() plays the real mouse on it: (x, y) in page px, stopped by the page's edges
  // like the screen's. While it is dragged, the window follows it.
  const shell = () => window.parent.__shell;
  let drag = null, at = { x: 0, y: 0 };
  const tell = () => {
    const w = shell().at(), r = window.devicePixelRatio;
    emit('cursor', [at.x - w.x, at.y - w.y, s.down, at.x * r, at.y * r]);
  };
  function mouse(x, y, down = s.down) {
    const page = shell().size();
    at = { x: Math.max(0, Math.min(page.w - 1, x)), y: Math.max(0, Math.min(page.h - 1, y)) };
    s.down = down;
    if (drag) shell().moveBy(at.x - drag.x, at.y - drag.y);
    drag = drag && down ? { ...at } : null;
    tell();
  }
  ['mousemove', 'mousedown', 'mouseup'].forEach((name) => window.addEventListener(name, (e) => {
    const w = shell().at();
    mouse(w.x + e.clientX, w.y + e.clientY, (e.buttons & 1) === 1);
  }));
  window.addEventListener('error', (e) => window.parent.__shell?.error(e.message));

  window.__TAURI__ = {
    core: { invoke },
    app: { getVersion: async () => version() },
    event: { listen: async (name, cb) => { (listeners[name] ||= []).push(cb); return () => {}; } },
    window: {
      PhysicalPosition: class { constructor(x, y) { this.x = x; this.y = y; } },
      availableMonitors: async () => {
        const { w, h, bar } = shell().size(), r = window.devicePixelRatio, position = { x: 0, y: 0 };
        const size = { width: Math.round(w * r), height: Math.round(h * r) };
        return [{ position, size, scaleFactor: r, workArea: { position, size: { ...size, height: Math.round((h - bar) * r) } } }];
      },
      getCurrentWindow: () => ({
        onMoved: async (cb) => { moved.push(cb); return () => {}; },
        setPosition: async ({ x, y }) => { const r = window.devicePixelRatio; shell().moveTo(x / r, y / r); },
        outerPosition: async () => { const w = shell().at(), r = window.devicePixelRatio; return { x: Math.round(w.x * r), y: Math.round(w.y * r) }; },
      }),
    },
  };

  /** What the preview shell can do to this page. */
  window.__stub = {
    state: s,
    mouse,
    cursor: (x, y) => { const w = shell().at(); at = { x: w.x + x, y: w.y + y }; tell(); }, // (x, y) in window px, also off the page
    moved: (x, y) => moved.forEach((cb) => cb({ payload: { x, y } })),
    control(action) {
      if (action === 'toggle' || action === 'next' || action === 'prev') commands[action]();
      if (action === 'none') { s.none = !s.none; sendArt(); }
      if (action === 'long') setTrack(s.track === LONG ? TRACKS[s.i] : LONG);
      if (action === 'busy') { s.busy = !s.busy; emit('busy', s.busy); }
      if (action === 'broken') { // a slip in the file: first a wrong value, then broken, then fixed
        const step = view.error ? 0 : view.warnings.length ? 2 : 1;
        view.warnings = step === 1 ? ['life.lively: "wild" is not one of calm, normal, lively; using normal'] : [];
        view.error = step === 2 ? 'The settings file has an error at line 12, column 5.' : null;
        tellSettings();
      }
      if (action === 'summon') emit('summon'); // Alt+Space
      if (action === 'update' || action === 'update-bad') { s.badUpdate = action === 'update-bad'; emit('update', { version: nextVersion(), now: true }); }
      if (action === 'unseen') { s.unseen = !s.unseen; emit('unseen', s.unseen); } // covered by a maximized app, hidden, or the PC locked
      if (action === 'bands') s.bands = !s.bands;
      sendMedia();
    },
  };

  setInterval(sendMedia, 1000);
  setInterval(() => emit('beat'), 2000);
  // Where you are, as place.rs tells it: the same answer four looks in a row. The app here is maximized: behind it nobody sees the widget.
  let sure = null, maybe = null, looks = 0;
  setInterval(() => {
    const now = shell().where();
    looks = now === maybe ? looks + 1 : 1;
    maybe = now;
    if (looks >= 4) sure = now;
    emit('where', sure);
    emit('unseen', s.unseen || (shell().maximized() && !s.layer));
  }, 250);
  setInterval(() => {
    if (s.playing && !s.none && s.bands) emit('bands', fakeBands(now() / 1000));
  }, 1000 / 60);
  // The real app sends the first track and cover right after the page loads.
  setTimeout(() => { sendArt(); sendMedia(); }, 300);
})();
