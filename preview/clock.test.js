// Checks that the clock gives the mouse back after eating it: node preview/clock.test.js (dev only, never shipped).
// clock.js loads like the page loads it, a plain script sharing globals, with goo.js's few globals stubbed here.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

const ctx = vm.createContext({ console, Float32Array });
vm.runInContext(`
  const ANCHOR = { x: 300, y: 270 }, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), clamp01 = (v) => clamp(v, 0, 1);
  const els = {}, $ = (id) => els[id] ||= { style: {} };
  const habits = { eatCursor: true }, ripple = () => {}, updateClickThrough = () => {};
  const st = { mode: 'clock', t: 0, mouse: { x: 100, y: 40 }, reach: { x: 1, v: 0 }, peek: { x: 1, v: 0 }, peekX: { x: 40 }, peekUntil: 0, reachCalm: 0 };
`, ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/ui/clock.js'), 'utf8'), ctx, { filename: 'clock.js' });
const g = vm.runInContext('({ ACT, clk, st, $, eatStart, eatStop, eatFrame })', ctx);
const drawn = () => g.$('fakecur').style.display === 'block', hidden = () => g.$('cursorveil').style.display === 'block';

/** Runs one act to its end, or until stop(age) says so, and answers whether both arrows ever showed at once. */
function eat(stop = () => false) {
  let both = false;
  g.eatStart();
  for (let i = 0; g.clk.eat.on && i < 1000 && !stop(g.st.t - g.clk.eat.t0); i++) {
    g.st.t += 1 / 72;
    g.eatFrame();
    both ||= drawn() && !hidden();
  }
  return both;
}

const both = eat();
assert.ok(!g.clk.eat.on, 'the act ends');
assert.ok(!hidden(), 'the real cursor is back');
assert.ok(!drawn(), 'the drawn arrow is gone once the act is over');
assert.ok(!both, 'never two arrows at once');

for (const when of [0.7, 1.2, 2, 3, 3.5]) { // clicked away at any moment of it
  eat((age) => age > when);
  g.eatStop();
  assert.ok(!drawn() && !hidden(), 'cut short at ' + when + ' s, only the real cursor is left');
}
console.log('clock: all checks pass');
