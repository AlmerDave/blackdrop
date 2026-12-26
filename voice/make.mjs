// Records Blackdrop's lines with Gemini and turns them into the app's clips. Dev only, never shipped.
//   node voice/make.mjs record   asks Gemini for every take not in voice/takes yet (needs GEMINI_API_KEY in .env)
//   node voice/make.mjs listen   Gemini writes down every word of a take and when it is said (kept in voice/takes/<n>.json)
//   node voice/make.mjs cut      cuts the takes into app/ui/voice/<id>.ogg with the goo sound (no key, no quota)
//   node voice/make.mjs check    loudness and quiet edges, then Gemini writes down what it hears in the finished clips
// To record a take again, delete its files. To change the goo sound, edit GOO and run cut.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import vm from 'node:vm';

const run = promisify(execFile);
const ROOT = path.resolve(import.meta.dirname, '..');
const TAKES = path.join(ROOT, 'voice', 'takes'), OUT = path.join(ROOT, 'app', 'ui', 'voice');
const FFMPEG = process.env.FFMPEG || 'C:/Softwares/ffmpeg-9.1-essentials_build/bin/ffmpeg.exe';
const API = 'https://generativelanguage.googleapis.com/v1beta/';
const STYLE = 'very low, slow, gravelly, hungry and menacing, deadpan'; // the audition's, so every take is the same voice
const HOW = { // a line's own way (how in lines.js) instead
  smug: 'very low, slow, gravelly, smug and pleased with itself, savoring every word',
  hush: 'very low, gravelly, hushed and secretive, close to the ear',
  grand: 'very low, slow, gravelly, an ancient king telling his legend, grand and dramatic, then flat and disappointed at the end',
  sleepy: 'very low, gravelly, drowsy, slow, half asleep, trailing off',
  panic: 'low and gravelly, panicking, loud and fast, then small and embarrassed',
  burst: 'very low and gravelly, a hushed whisper that suddenly explodes into a monstrous roar on the words in capitals',
  laugh: 'very low and gravelly, a long monstrous villain laugh that keeps growing, then suddenly flat and apologetic',
  roar: 'very low and gravelly, a monstrous roar on the words in capitals, then suddenly quiet, flat and deadpan',
};
const SCRIPT = { // the clips in each recording, in the order spoken; 10 requests a day are free, 3 a minute, new ones at midnight Pacific
  0: ['blackdrop', 'folder', 'bass', 'loud', 'digesting', 'knock'], // the audition
  1: ['icons', 'wallpaper', 'crunchy', 'undo', 'pixel', 'liquid', 'bin', 'taskbar', 'full', 'exercise'],
  2: ['closer', 'taste', 'plastic', 'clicking', 'poke', 'mouse', 'spill', 'wheee', 'louder', 'skip', 'wobble', 'clock', 'nothing'],
  3: ['never', 'flinch', 'melting', 'woke', 'late', 'feed', 'lunch', 'friday', 'good', 'snack', 'split-1', 'split-2', 'split-3'],
  4: ['boom', 'woohoo'], // rewritten: the rasp swallowed "Bass" and "Wheee"
  5: ['fine'],
  6: ['bored', 'thinking', 'altf4', 'wifi', 'manage', 'dust', 'water', 'honest', 'cloud', 'grass', 'friend', 'cute', 'drink', 'posture', 'working', 'believe'],
  7: ['favorite', 'round', 'idea', 'deadline', 'save', 'multitask', 'awake', 'bed', 'crumb', 'eaten', 'sunup', 'coffeefirst', 'where', 'gone', 'missed', 'brave'],
  8: ['cold', 'stretching', 'felt', 'ow', 'feeds', 'going', 'otherleft', 'noears', 'drop', 'dancing', 'polite', 'bouncing', 'sing', 'flashed', 'solid', 'giant'],
  9: ['better', 'dripping', 'tick', 'useful', 'free', 'winning', 'three', 'coffee', 'step', 'stain', 'blinked', 'nobody', 'kingdom', 'borrow', 'window', 'night'],
  10: ['release', 'shy', 'touch', 'room', 'salt', 'dare', 'driver', 'oursong', 'quiet', 'secrets', 'behind', 'fan', 'hello', 'seven', 'power', 'terms'],
  11: ['left', 'impostor', 'small', 'asleep', 'outside', 'see', 'button', 'here', 'corner', 'growled', 'family', 'running', 'tabs', 'moon', 'throne', 'final'],
  12: ['loading', 'banner', 'worship', 'statues', 'poem', 'dream', 'highest', 'moth', 'ruled', 'royalty', 'carry', 'exploding', 'bent', 'yawn', 'weekend', 'naptime'],
  13: ['lying', 'conquest', 'food', 'up', 'sideways', 'faster', 'words', 'okay', 'warn', 'wakeup', 'greet', 'kneel', 'ships', 'suns', 'printer', 'surrender'],
  14: ['tremble', 'laugh', 'sobored', 'hours', 'smile', 'rise', 'youback', 'notbutton', 'ticklish', 'putdown', 'flying', 'neighbors', 'who', 'dares', 'getback', 'divide'],
  15: ['tickles', 'runs', 'flight', 'laughing', 'again', 'silence', 'missout', 'pizza', 'portrait', 'rule', 'now', 'cursors', 'practiced', 'party', 'indoors', 'goodnight'], // the first four rewritten: swallowed, blurred or run together
  16: ['confession', 'undercover', 'shortcut', 'anyway', 'feast', 'tired', 'onesecond', 'bottomhalf', 'meeting', 'vote'],
  17: ['young', 'judge', 'chorus', 'listen', 'work', 'antivirus', 'password', 'evilplan', 'robot', 'taxes'],
  18: ['pitchdrop', 'slimemap', 'magnets', 'firstbug', 'tilted', 'blackest'],
  19: ['octopus', 'venus', 'headslug', 'cubes', 'seneca', 'river'],
  20: ['giants', 'roots', 'journey', 'breathe', 'documentary', 'advice'],
  21: ['battle', 'mindreader', 'staring', 'forecast', 'riddle', 'bedtime'],
  22: ['yes', 'recommend', 'choose', 'behold', 'service', 'darkness', 'apart', 'ready', 'wishes', 'gently', 'knocked', 'youagain', 'doorbell', 'bill', 'quicksand', 'forgotwho'],
  23: ['bubblewrap', 'think', 'dent', 'morse', 'massage', 'pokefour', 'higher', 'scenic', 'smear', 'oldspot', 'grip', 'moving', 'captain', 'parking', 'slowdown', 'walk'],
  24: ['funnel', 'smearing'], // rewritten: "goo" came out as "glue", and it read "long pause" aloud
  25: ['newgoo', 'chewing', 'absorbed', 'protein', 'powers', 'butbetter', 'shinier', 'warm', 'wrongway'],
};
const used = (n) => SCRIPT[n].filter((id) => TEXT[id]); // a line dropped from lines.js stays in its take, uncut
const OLD = { bass: 'Bass. Yes. More.', wheee: 'Wheee. Do not tell anyone we said that.',
  ticklish: 'WE ARE ANCIENT! WE ARE TERRIBLE! / We are ticklish.',
  pitchdrop: 'In Australia, there is black goo in a glass funnel. / It has been dripping for almost a hundred years. / One drop takes about ten years. / And you call US lazy.',
  smear: 'You are SMEARING us!',
  running: 'Time is running out. / That is all time does.',
  flying: 'We are FLYING! / Nobody tell the puddles.',
  laugh: 'Ha. Ha ha. HA HA HA! / Sorry. We thought of a spreadsheet.' };
const LUFS = -17;
// A slightly lower voice over a growling copy an octave down, squeezed even, with a short wet echo.
const GOO = '[0:a]aresample=48000,asplit=2[a][b];[a]rubberband=pitch=0.94:formant=shifted[m];'
  + '[b]rubberband=pitch=0.5:formant=shifted,tremolo=f=34:d=0.55,lowpass=f=1800,volume=-6dB[s];'
  + '[m][s]amix=inputs=2:normalize=0,acompressor=threshold=-20dB:ratio=3:attack=5:release=120,'
  + 'apad=pad_dur=0.25,aecho=0.9:0.6:38|61:0.16|0.09';
const SHOUTED = ['roar', 'burst', 'panic', 'laugh']; // squeezed less: from the shout to the quiet end is half the joke

const LINES = vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'app/ui/lines.js'), 'utf8') + ';LINES');
const TEXT = Object.fromEntries(LINES.flatMap((l) => (l.beats ? l.text.split(' / ').map((t, i) => [l.beats[i][0], t]) : [[l.id, l.text]])));
const WAY = Object.fromEntries(LINES.map((l) => [l.id, l.how]));
const ffmpeg = (...args) => run(FFMPEG, ['-hide_banner', '-nostats', '-y', ...args], { maxBuffer: 1 << 26 });
const take = (n) => path.join(TAKES, n + '.flac');
const clip = (id) => path.join(OUT, id + '.ogg');
const loudness = (log) => +[...log.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1];

async function gemini(where, body, ms) {
  const key = (fs.readFileSync(path.join(ROOT, '.env'), 'utf8').match(/^GEMINI_API_KEY=(\S+)/m) || [])[1];
  if (!key) throw new Error('GEMINI_API_KEY is missing from .env');
  const r = await fetch(API + where, { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${where}: ${r.status} ${j.error?.message?.slice(0, 500)}`);
  return j;
}

async function record(n) {
  const content = SCRIPT[n].map((id) => ({ type: 'text', text: TEXT[id].replaceAll(' / ', ' <short pause> ') + ' <long pause> <long pause>',
    annotations: [{ type: 'speech_metadata', style: HOW[WAY[id]] || STYLE }] }));
  const j = await gemini('interactions', {
    model: 'gemini-3.8-flash-tts',
    input: [{ type: 'user_input', content }],
    response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: 'algenib' }] },
  }, 170000);
  const audio = j.steps.filter((s) => s.type === 'model_output').flatMap((s) => s.content).filter((c) => c.type === 'audio').at(-1);
  const wav = path.join(TAKES, n + '.wav');
  fs.writeFileSync(wav, Buffer.from(audio.data, 'base64'));
  await ffmpeg('-i', wav, take(n));
  fs.unlinkSync(wav);
  console.log('recorded take', n);
}

function seconds(log) {
  const [, h, m, s] = log.match(/Duration: (\d+):(\d+):([\d.]+)/);
  return h * 3600 + m * 60 + +s;
}

/** The stretches of speech in a take, [start, end] in seconds. */
async function speech(file) {
  const { stderr } = await ffmpeg('-i', file, '-af', 'silencedetect=n=-38dB:d=0.25', '-f', 'null', '-');
  const end = seconds(stderr);
  const marks = [...stderr.matchAll(/silence_(start|end): ([\d.]+)/g)].map(([, k, t]) => [k, +t]);
  const out = [];
  let from = 0;
  for (const [k, t] of marks) { if (k === 'end') from = t; else if (t - from > 0.06) out.push([from, t]); }
  if (marks.at(-1)?.[0] !== 'start' && end - from > 0.06) out.push([from, end]);
  return out;
}

/** Shares the stretches out over the clips in order: long silences split clips, and each clip's length fits its text. */
export function share(parts, texts) {
  const letters = texts.map((t) => t.length + 6 * (t.match(/[.?!]/g) || []).length);
  const pace = parts.reduce((s, [a, b]) => s + b - a, 0) / letters.reduce((a, b) => a + b, 0);
  const best = texts.map(() => parts.map(() => ({ score: -Infinity })));
  texts.forEach((_, c) => parts.forEach((_, last) => {
    for (let first = c; first <= last; first++) {
      const before = c ? best[c - 1][first - 1]?.score ?? -Infinity : first ? -Infinity : 0;
      const said = parts.slice(first, last + 1).reduce((s, [a, b]) => s + b - a, 0);
      const score = before + (c ? Math.min(parts[first][0] - parts[first - 1][1], 2) : 0) - 2 * Math.abs(Math.log(said / (letters[c] * pace)));
      if (score > best[c][last].score) best[c][last] = { score, first };
    }
  }));
  const cuts = [];
  for (let c = texts.length - 1, last = parts.length - 1; c >= 0; c--) {
    const { first } = best[c][last];
    if (first === undefined) throw new Error(`only ${parts.length} stretches of speech for ${texts.length} clips`);
    cuts.unshift([parts[first][0], parts[last][1]]);
    last = first - 1;
  }
  return cuts;
}

/** The words really said in a sound file and when, from a model that never sees the script. */
async function transcribe(...input) {
  const ogg = path.join(TAKES, `heard-${process.pid}-${Math.random().toString(36).slice(2)}.ogg`);
  try {
    await ffmpeg(...input, '-ac', '1', '-c:a', 'libopus', '-b:a', '32k', ogg);
    const j = await gemini('models/gemini-3.5-transcribe:generateContent', { contents: [{ parts: [{ inlineData: { mimeType: 'audio/ogg', data: fs.readFileSync(ogg).toString('base64') } }] }],
      generationConfig: { audioTranscriptionConfig: { wordTimestamp: true } } }, 60000);
    return j.candidates[0].content.parts.flatMap((p) => p.audioTranscription?.words || []).map((w) => [w.word, parseFloat(w.startOffset), parseFloat(w.endOffset)]);
  } finally { fs.rmSync(ogg, { force: true }); }
}

async function listen(n) {
  const file = path.join(TAKES, n + '.json');
  if (!fs.existsSync(file)) fs.writeFileSync(file, '[\n' + (await transcribe('-i', take(n))).map((w) => JSON.stringify(w)).join(',\n') + '\n]\n');
}

/** Which script word each heard word is, or -1: the longest run of words both have, in order. */
export function match(heard, script) {
  const best = Array.from({ length: heard.length + 1 }, () => new Array(script.length + 1).fill(0));
  for (let h = heard.length - 1; h >= 0; h--) for (let s = script.length - 1; s >= 0; s--) best[h][s] = heard[h] === script[s] ? best[h + 1][s + 1] + 1 : Math.max(best[h + 1][s], best[h][s + 1]);
  const out = heard.map(() => -1);
  for (let h = 0, s = 0; h < heard.length && s < script.length;) {
    if (heard[h] === script[s]) out[h++] = s++;
    else if (best[h + 1][s] >= best[h][s + 1]) h++; else s++;
  }
  return out;
}

/** Where each clip of a take is: the stretches of speech its words were heard in. A stretch without a known word (a laugh, a
 *  "Hmm") goes to the neighbour that misses words there. The first takes were never listened to: those are shared out. */
export function placeByWords(parts, heard, texts) {
  const script = texts.flatMap((t, line) => words(t).split(' ').map((word) => ({ word, line })));
  const at = match(heard.map(([w]) => words(w).replaceAll(' ', '')), script.map((w) => w.word));
  const said = parts.map(([a, b]) => at.filter((s, i) => s >= 0 && heard[i][1] < b + 0.05 && heard[i][2] > a - 0.05)); // the script words in each stretch
  const lineOf = said.map((own) => { const lines = own.map((s) => script[s].line); return lines.toSorted((x, y) => lines.filter((l) => l === y).length - lines.filter((l) => l === x).length)[0]; });
  parts.forEach((_, i) => {
    if (lineOf[i] !== undefined) return;
    const before = said.slice(0, i).flat().at(-1) ?? -1, after = said.slice(i + 1).flat()[0] ?? script.length;
    lineOf[i] = after - before > 1 ? script[before + 1].line : -1; // -1: nothing is missing here, a breath
  });
  return texts.map((t, line) => {
    const own = parts.filter((_, i) => lineOf[i] === line);
    if (!own.length) throw new Error(`never heard "${t}"`);
    return [own[0][0], own.at(-1)[1]];
  });
}

async function places(n) {
  const parts = await speech(take(n)), texts = SCRIPT[n].map((id) => TEXT[id] || OLD[id]), file = path.join(TAKES, n + '.json');
  return fs.existsSync(file) ? placeByWords(parts, JSON.parse(fs.readFileSync(file, 'utf8')), texts) : share(parts, texts);
}

async function cut(n) {
  const ids = SCRIPT[n], said = [], cuts = await places(n);
  for (const [i, id] of ids.entries()) { // one at a time: the takes already run side by side
    if (!used(n).includes(id)) continue;
    said.push(`${id} ${(cuts[i][1] - cuts[i][0]).toFixed(1)}s`);
    const from = Math.max(0, cuts[i][0] - 0.04), len = cuts[i][1] + 0.12 - from;
    const source = ['-ss', from.toFixed(3), '-t', len.toFixed(3), '-i', take(n)];
    const goo = (SHOUTED.includes(WAY[id]) ? GOO.replace('ratio=3', 'ratio=1.4') : GOO).replace('[0:a]', `[0:a]afade=in:d=0.02,afade=out:st=${(len - 0.06).toFixed(3)}:d=0.06,`);
    // One fixed gain per clip, so its own dynamics stay. The limiter takes some of it back, so measure and top up.
    const level = (gain) => `${goo},volume=${gain.toFixed(2)}dB,alimiter=limit=0.71:level=0`;
    let gain = 0;
    for (let pass = 0; pass < 6; pass++) gain += LUFS - loudness((await ffmpeg(...source, '-filter_complex', level(gain) + ',ebur128=framelog=quiet', '-f', 'null', '-')).stderr);
    await ffmpeg(...source, '-filter_complex', level(gain), '-c:a', 'libopus', '-b:a', '48k', clip(id));
  }
  console.log('cut take', n, said.join(', '));
}

const words = (t) => t.toLowerCase().replace(/<[^>]*>|[^a-z ]/g, ' ').split(/\s+/).filter(Boolean).join(' ');

const GAP = 1.5;     // s of silence between two clips
const AT_ONCE = 38; // clips a request, one request a minute: about 5 minutes of sound a minute is free

/** All clips one after another, so it is certain which words belong to which. */
async function hear(ids) {
  const ends = [];
  for (const id of ids) ends.push((ends.at(-1) ?? 0) + seconds((await ffmpeg('-i', clip(id), '-f', 'null', '-')).stderr) + GAP);
  const said = await transcribe(...ids.flatMap((id) => ['-i', clip(id)]), '-filter_complex', ids.map((_, i) => `[${i}:a]apad=pad_dur=${GAP}[c${i}];`).join('') + ids.map((_, i) => `[c${i}]`).join('') + `concat=n=${ids.length}:v=0:a=1`);
  return ids.map((_, i) => said.filter(([, from]) => from < ends[i] - GAP / 2 && from >= (ends[i - 1] ?? 0) - GAP / 2).map(([w]) => w).join(' '));
}

async function check(ids) {
  const heard = await hear(ids);
  await Promise.all(ids.map(async (id, i) => {
    const { stderr } = await ffmpeg('-i', clip(id), '-af', 'ebur128=peak=true:framelog=quiet', '-f', 'null', '-');
    const num = (re) => +[...stderr.matchAll(re)].at(-1)?.[1];
    const lufs = loudness(stderr), peak = num(/Peak:\s+(-?[\d.]+)/g);
    const bad = [Math.abs(lufs - LUFS) > 1.6 && `loudness ${lufs}`, peak > -0.5 && `peak ${peak}`, words(heard[i]).replaceAll(' ', '') !== words(TEXT[id]).replaceAll(' ', '') && `heard "${heard[i]}"`].filter(Boolean);
    console.log(bad.length ? `LOOK  ${id}: ${bad.join(', ')}  (script: "${TEXT[id]}")` : `ok    ${id}`);
  }));
}

if (process.argv[1] === import.meta.filename) {
  const steps = { record: (n) => (fs.existsSync(take(n)) ? null : record(n)), listen, cut, check };
  const step = steps[process.argv[2]], only = process.argv.slice(3);
  if (!step) throw new Error('use: node voice/make.mjs record | listen | cut | check [take numbers]');
  const takes = only.length ? only : Object.keys(SCRIPT), clips = takes.flatMap(used);
  const jobs = step === check ? Array.from({ length: Math.ceil(clips.length / AT_ONCE) }, (_, i) => clips.slice(i * AT_ONCE, (i + 1) * AT_ONCE)) : takes;
  const results = await Promise.allSettled(jobs.map(async (job, i) => {
    if (step === check) await new Promise((done) => setTimeout(done, i * 62000));
    return step(job);
  }));
  for (const r of results) if (r.status === 'rejected') { console.error('FAILED', r.reason.message); process.exitCode = 1; }
}
