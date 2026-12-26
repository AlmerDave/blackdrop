// The habits as the control panel and the settings file have them (settings.rs), in the numbers the rest of the page uses.
// Loaded before the scripts that ask; until the app has answered, the defaults hold (settings.json).
'use strict';

const LIVELY = { calm: [180, 300], normal: [60, 120], lively: [30, 60] }; // s between rare acts, picked at random in this range
const CLIMBS = { calm: [20 * 60, 40 * 60], normal: [8 * 60, 15 * 60], lively: [3 * 60, 6 * 60] }; // s between climbs (pet.js)
const BASS = { off: 0, soft: 0.5, full: 1 };
const VOLUME = { soft: 0.3, medium: 0.6, full: 1 };
const OFTEN = { // s between lines said out of nowhere, and the share of the moments it could react to that it does
  rarely: { every: [60 * 60, 120 * 60], chance: 1 / 8 },
  normal: { every: [20 * 60, 40 * 60], chance: 1 / 3 },
  often: { every: [8 * 60, 15 * 60], chance: 2 / 3 },
};

const habits = { locked: false, island: true, fade: true, floats: false, double: 'search', hold: 'screenshot', gap: LIVELY.normal, acts: {}, eatCursor: true, climb: true, climbs: CLIMBS.normal, bass: 1, often: OFTEN.normal, volume: 1, motion: 'system' };

const actOn = (name) => habits.acts[name] !== false;

/** Reduced motion: as Windows says, unless the panel says otherwise. */
const lessMotion = () => (habits.motion === 'system' ? reduce.matches : habits.motion === 'on');

const anyIn = ([lo, hi]) => lo + Math.random() * (hi - lo);

/** The one place settings come in, all of them at once, already checked by the app. */
function applySettings({ body, touch, life, voice: talk, music: song, system }) {
  const { gap, often, climbs, floats, island: was } = habits;
  Object.assign(habits, { locked: body.locked, ...touch, floats: touch.floats && !touch.island, gap: LIVELY[life.lively], acts: life.acts, eatCursor: life.eatCursor, climb: life.climb, climbs: CLIMBS[life.lively],
    bass: BASS[song.bass], often: OFTEN[talk.often], volume: VOLUME[talk.volume], motion: system.reducedMotion });
  if (habits.gap !== gap && st.t > EV_FIRST) ball.nextEv = st.t + anyIn(habits.gap);
  if (habits.often !== often) voice.nextAt = Date.now() / 1000 + anyIn(habits.often.every);
  if (habits.climbs !== climbs) pet.next = seconds() + anyIn(habits.climbs);
  if (habits.floats !== floats) circleSwitch();
  if (habits.island !== was) islandSwitch();
  if (!habits.climb && pet.on) petHome();
  if (!habits.eatCursor) {
    if (ball.eat.on) gobbleStop();
    if (clk.eat.on) eatStop();
  }
  if (voice.out) voice.out.gain.value = habits.volume;
}
