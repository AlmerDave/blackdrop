'use strict';
// Blackdrop talks: picks a line (lines.js) for what is happening, plays its clip and acts it out. The skin shivers with
// the voice's loudness and the eyes play the mood; there is no text. Loaded before goo.js and run from its step(); shares
// its state (st, media, ball) and helpers (jolt, ripple, ballCenter, clamp01, logError) as ball.js does.

const TALK_LATER = 60;      // s before it tries again when that moment was a bad one
const TALK_GAP = 3 * 60;    // s of quiet after a line before it reacts to anything again
const TALK_MAX = 45;        // s after which a line is given up on: all but the introduction take under 35, so its sound has stalled
const TAP_CHANCE = 1 / 2;   // clicks are many: only this share of them counts as something to react to
const INTRO_AFTER = 2;      // s as a calm ball before it introduces itself, every time it is opened
const MUMBLE = 0.8;         // s it mumbles on when a click gags its introduction
const MUFFLED = -7200;      // cents the voice's lowpass comes down for that: six octaves, from all of the sound to about 375 Hz
const AWAY_AFTER = 10 * 60; // s without the cursor moving: you were away
const POKES = 3, POKE_SPAN = 6; // this many touches in this many s is poking
const BASS_KICKS = 16;      // kicks into a song before it has something to say about the bass
const NEAR_FOR = 1.2;       // s a cursor hangs about in the tendrils' reach before it is spoken to
const DRAG_REST = 2;        // s without moving before a drag counts as a new one
const VOICE_FULL = 0.22;    // the clips' loudest stretches (RMS), which shake it the most
const SYLLABLE_GAP = 0.14;  // s between two jolts: about one a syllable
const COWER = 0.17;         // how much flatter it makes itself when frightened, its base staying put
const SHIVER = [4, 25];     // px of standing waves on the skin: as soon as it speaks, and more at its loudest

const wall = () => Date.now() / 1000; // real time: st.t stands still in fullscreen and under reduced motion

const voice = {
  met: false, meet: 0, // it has begun to introduce itself since it was opened; how long it could have by now
  quiet: false, // told to keep quiet (main.rs): switched off in the tray, the PC muted or the microphone in use
  line: null, queue: [], playing: false, t0: 0, // the line being said, its clips still to come, when it started
  lastAt: -Infinity, nextAt: wall() + anyIn(habits.often.every), used: new Set(),
  ctx: null, meter: null, out: null, src: null, mouth: null, gagged: 0, // when a click gagged it
  buf: new Float32Array(1024),
  level: 0, slow: 0, act: 0, sylAt: -9, hushed: 0, side: 1, // loudness now and lately (0..1), how far it is into acting
  was: {}, near: 0, clock: 0, pokes: [], kicks: 0, kickAt: -9, song: '', dragAt: -9, mouse: null, movedAt: 0,
};

/** A line for one of these moments, at random, none twice until all of them have been said. */
function pickLine(moments) {
  const all = LINES.filter((l) => moments.includes(l.on));
  let fresh = all.filter((l) => !voice.used.has(l.id));
  if (!fresh.length) { all.forEach((l) => voice.used.delete(l.id)); fresh = all; }
  return fresh[Math.floor(Math.random() * fresh.length)];
}

/** Whether it may open its (missing) mouth: never in fullscreen, in a call, muted, on an edge, while you search, or while it passes for an icon. */
function mayTalk() {
  const posing = ball.ev?.name === 'mimic' && ball.ev.end < 0;
  return !voice.quiet && !voice.line && !st.busy && !posing && !update.on && st.mode !== 'dock' && st.mode !== 'search' && wall() - voice.lastAt > TALK_GAP;
}

/** Something happened: now and then it has a word about it. */
function react(...moments) {
  if (voice.met && Math.random() < habits.often.chance && mayTalk()) say(pickLine(moments));
}

/** Every time it is opened, but not back from game mode (asleep.rs): as soon as you can hear it, it says who it is, also from behind a maximized window. Nothing else is said before. */
function introduce(dt) {
  const v = voice, ready = gfx.gl && st.mode === 'ball' && !ball.ev && !ball.eat.on && !st.pointer && !dock.restore;
  v.meet = ready && mayTalk() ? v.meet + dt : 0;
  if (v.meet < INTRO_AFTER) return;
  v.met = true; // begun counts: cut off by a game, a minute of speech right after the game would be too much
  say(LINES.find((l) => l.on === 'first'));
}

/** Its introduction or a long talk. Meanwhile the ball starts no acts of its own and leaves the cursor alone (ball.js), and a click gags it (goo.js). */
function telling() { return voice.line?.on === 'first' || !!voice.line?.long; }

/** A click on the ball gags its introduction or a talk: it mumbles on for a moment, gives up and sulks (voiceFrame). Says whether there was one to skip. */
function skipIntro() {
  const v = voice;
  if (v.line?.on === 'gagged' && v.queue.length) return true; // the silence before it sulks
  if (!telling()) return false;
  if (!v.gagged) {
    v.gagged = wall();
    v.mouth?.detune.setTargetAtTime(MUFFLED, v.ctx.currentTime, 0.02);
  }
  return true;
}

function say(line) {
  hush();
  voice.used.add(line.id);
  Object.assign(voice, { line, queue: line.beats || [[line.id, 0, 1]], t0: wall(), lastAt: wall(), hushed: 0 });
}

/** Stops talking at once. The sound output is let go too: held open, it would keep the speakers' capture running. */
function hush() {
  voice.src?.stop();
  Object.assign(voice, { line: null, queue: [], playing: false, src: null, mouth: null, gagged: 0 });
  voice.ctx?.suspend().catch(logError);
}

/** Sets up the sound while the page loads (goo.js): done at the first line, it froze the ball for half a second. */
function voiceInit() {
  const ctx = new AudioContext(), meter = ctx.createAnalyser(), out = new GainNode(ctx, { gain: habits.volume });
  meter.fftSize = voice.buf.length;
  meter.connect(out).connect(ctx.destination); // after the meter: turned down, it still shivers in full
  ctx.suspend().catch(logError);
  Object.assign(voice, { ctx, meter, out, met: !!globalThis.woken });
}

/** Plays one clip. Not through an <audio> tag: Windows takes one over 5 s for a media player, and the keyboard's play key
 *  would then pause Blackdrop instead of Spotify. */
async function playClip([id, , speed]) {
  const v = voice, { t0 } = v, still = () => v.line && v.t0 === t0; // not hushed, nor on to another line, meanwhile
  v.playing = true;
  try {
    const r = await fetch('voice/' + id + '.ogg');
    if (!r.ok) throw new Error(`voice/${id}.ogg: ${r.status}`);
    const buffer = await v.ctx.decodeAudioData(await r.arrayBuffer());
    if (!still()) return;
    const src = new AudioBufferSourceNode(v.ctx, { buffer, playbackRate: speed }); // faster is higher: the split's little drops
    src.onended = () => { if (v.src === src) v.playing = false; };
    const mouth = new BiquadFilterNode(v.ctx, { frequency: v.ctx.sampleRate / 2, detune: v.gagged ? MUFFLED : 0 }); // a lowpass, wide open: it changes nothing until gagged
    src.connect(mouth).connect(v.meter);
    Object.assign(v, { src, mouth });
    v.ctx.resume().catch(logError);
    src.start();
  } catch (e) {
    if (still()) hush();
    logError(e);
  }
}

/** Every frame: watches for something to talk about, plays the line's clips on time and acts them out. */
function voiceFrame(dt, reduced) {
  watchMoments(dt);
  const v = voice;
  if (!v.met) introduce(dt);
  if (v.gagged && wall() - v.gagged > MUMBLE) say(LINES.find((l) => l.on === 'gagged'));
  if (v.line && wall() - v.t0 > (v.line.max || TALK_MAX)) hush();
  if (v.line && !v.playing && !v.gagged) {
    if (!v.queue.length) hush();
    else if (wall() - v.t0 >= v.queue[0][1]) { playClip(v.queue[0]); v.queue = v.queue.slice(1); }
  }
  let raw = 0;
  if (v.playing) {
    v.meter.getFloatTimeDomainData(v.buf);
    raw = clamp01(Math.sqrt(v.buf.reduce((s, x) => s + x * x, 0) / v.buf.length) / VOICE_FULL);
  }
  v.level += (raw - v.level) * (raw > v.level ? 0.5 : 0.2);
  v.slow += (raw - v.slow) * 0.08;
  v.act += ((v.line ? 1 : 0) - v.act) * (1 - Math.exp(-dt * 6));
  if (!reduced && v.act > 0.01) actOut(raw);
}

/** The body and face while it talks, as in docs/mockups/talking-voice.mp4. The ball's own acts keep the eyes. */
function actOut(raw) {
  const v = voice, { level, act } = v;
  const mood = v.gagged ? 'fright' : v.line?.moods?.findLast(([at]) => wall() - v.t0 >= at)[1] ?? v.line?.mood;
  const syllable = raw - v.slow > 0.15 && st.t - v.sylAt > SYLLABLE_GAP;
  if (syllable) v.sylAt = st.t;
  st.bass = Math.max(st.bass, 0.7 * level); // the rim glows with it
  if (st.mode !== 'ball' || st.w[0] < 0.99) { // a card or the clock's puddle only ripples
    if (syllable) ripple(0, st.mode === 'clock' ? PUDDLE.y - 20 : 0, 0.3 * level);
    return;
  }
  const c = ballCenter(), fright = mood === 'fright';
  ball.shock[0] = Math.max(ball.shock[0], (SHIVER[0] * clamp01(level * 6) + SHIVER[1] * level) * (fright ? 2 : 1));
  if (syllable) {
    ripple(c.x, c.y + BALL_R * 0.3, 0.2 + 0.4 * level);
    jolt(Math.PI / 2, (fright ? -0.9 : 0.35) * level);
  }
  if (ball.ev || ball.eat.on) return;
  if (fright) { st.face.surprise = Math.max(st.face.surprise, 0.9 * act); ball.breath -= COWER * act; }
  if (mood === 'threat') ball.squint = Math.max(ball.squint, 0.42 * act);
  if (mood !== 'look' || !v.line) return;
  if (level > 0.08) v.hushed = 0;
  else if (v.hushed === 0) { v.hushed = 1; v.side = -v.side; } // a glance the other way at every pause
  Object.assign(ball.gaze, { x: v.side * 190, y: -30, next: st.t + 0.6 });
}

// ---------- what it talks about ----------

/** True the moment something becomes so (not when it already was at the start). */
function turned(key, is) {
  const was = voice.was[key];
  voice.was[key] = is;
  return is && was === false;
}

function watchMoments(dt) {
  const v = voice, E = ball.ev, name = E?.name, a = E ? st.t - E.t0 : 0, going = !!E && E.end < 0;
  if (turned('hit', name === 'shake' && going && a > SHOCK.rise)) react('hit');
  if (turned('melt', name === 'nap' && going && a > 1.2)) react('melt');
  if (turned('wake', name === 'nap' && !going && st.t - E.end > 0.5)) react(...(E.bored ? ['wake'] : ['wake', 'woken']));
  if (turned('caught', name === 'mimic' && !!E.fired.plop && !E.bored)) react('caught');
  if (turned('snack', name === 'snack' && going && a > SNACK.caught)) react('snack');
  if (turned('split', name === 'split' && going && a > 0.3)) react('split');
  if (turned('ate', !!ball.eat.fired.spit)) react('ate');
  v.clock = st.mode === 'clock' ? v.clock + dt : 0; // not st.t: it stands still under reduced motion
  if (turned('clock', v.clock > 2.5)) react('clock');
  v.near = st.mode === 'ball' && !E && st.tend.x > 0.8 ? v.near + dt : 0; // mid-act it has other things on its mind
  if (turned('near', v.near > NEAR_FOR)) react('near');
  if (turned('touch', st.mode === 'ball' && st.dent.x >= 0.35)) {
    v.pokes = [...v.pokes.filter((t) => wall() - t < POKE_SPAN), wall()];
    if (v.pokes.length >= POKES) { v.pokes = []; react('poke'); }
  }
  watchMusic();
  watchYou();
  if (wall() > v.nextAt) speakUp();
}

/** A bass-heavy song gets one chance at a comment. */
function watchMusic() {
  const v = voice, song = media.track ? media.track.title + media.track.artist : '';
  if (song !== v.song) Object.assign(v, { song, kicks: 0 });
  if (st.lastKick === v.kickAt) return;
  v.kickAt = st.lastKick;
  v.kicks += 1;
  if (v.kicks === BASS_KICKS) react('bass');
}

/** You come back to the PC: the cursor moves after a long rest. */
function watchYou() {
  const v = voice, m = st.mouse;
  if (v.mouse && m.x === v.mouse.x && m.y === v.mouse.y) return;
  const first = !v.mouse, gone = wall() - v.movedAt, h = new Date().getHours(), morning = h >= 5 && h < 11;
  Object.assign(v, { mouse: { x: m.x, y: m.y }, movedAt: wall() });
  if (!first && gone > AWAY_AFTER) react(morning ? 'morning' : 'back');
}

/** Fullscreen is over (goo.js). No frames ran meanwhile, so it only looks as if you had been away. */
function voiceBack() {
  Object.assign(voice, { movedAt: wall(), nextAt: Math.max(voice.nextAt, wall() + TALK_LATER) });
}

/** A line out of nowhere: only as a calm ball, with you there and no song to talk over. */
function speakUp() {
  const v = voice, now = new Date(), h = now.getHours();
  const calm = st.mode === 'ball' && !ball.ev && !ball.eat.on && !st.pointer && !media.playing && wall() - v.movedAt < AWAY_AFTER;
  if (!v.met || !calm || !mayTalk()) { v.nextAt = wall() + TALK_LATER; return; }
  v.nextAt = wall() + anyIn(habits.often.every);
  say(pickLine(['idle', (h >= 23 || h < 5) && 'late', h === 12 && 'noon', now.getDay() === 5 && 'friday']));
}

/** The window is being moved (goo.js): a new drag may get a word. */
function voiceDrag() {
  const fresh = wall() - voice.dragAt > DRAG_REST;
  voice.dragAt = wall();
  if (fresh) react('drag');
}

/** You clicked the ball (goo.js), and there was nothing to gag. */
function voiceTap() {
  if (Math.random() < TAP_CHANCE) react('tap');
}

/** You pressed a button on the music card (goo.js), after it took effect. */
function voicePress(cmd) {
  if (cmd === 'next') react('skip');
  if (cmd === 'toggle' && !media.playing) react('pause');
}
