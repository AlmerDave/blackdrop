'use strict';
// node site/goo.test.js
const assert = require('node:assert');
const { spring, shove, pace } = require('./goo.js');

// A spring arrives and stops there, also with the longest step the page takes (40 ms in 4).
const o = { v: 0, s: 0 };
for (let i = 0; i < 400; i++) spring(o, 100, 240, 21, 0.01);
assert(Math.abs(o.v - 100) < 0.01 && Math.abs(o.s) < 0.01);

// A letter is left alone where it rests, however big the goo is, and pushed only by goo that touches it.
assert.equal(shove(200, 194, 500), 0);
assert.equal(shove(120, 194, 100), 0);
assert.equal(shove(120, 194, 150), 30);

// Late frames cost pixels; it never climbs back to what was too slow, and never goes blurry.
const slow = pace({ q: 1.2, max: 1.5 }, 30);
assert(slow.q < 1.2 && slow.max < 1.2);
let s = slow;
for (let i = 0; i < 20; i++) s = pace(s, 16.7);
assert(s.q < 1.2 && s.q > slow.q);
for (let i = 0; i < 20; i++) s = pace(s, 60);
assert.equal(s.q, 0.42);
console.log('site goo: ok');
