// Checks how make.mjs finds each line in a recording: node voice/make.test.mjs (dev only, never shipped).
import assert from 'node:assert';
import { placeByWords } from './make.mjs';

const texts = ['Tremble. / It never does.', 'Ha ha. / Sorry.', 'We are ticklish.'];
const parts = [[0, 1], [2, 3], [4, 4.2], [5, 6], [6.5, 6.6], [7, 9]]; // 4 to 4.2 is the laugh, 6.5 to 6.6 a breath
const heard = [['Tremble.', 0.2, 1], ['It', 2.1, 2.2], ['never', 2.2, 2.6], ['does.', 2.6, 3], ['Sorry.', 5.1, 6], ['We', 7.1, 7.3], ['are', 7.3, 7.6], ['tech-lish.', 7.7, 9]];
assert.deepStrictEqual(placeByWords(parts, heard, texts), [[0, 3], [4, 6], [7, 9]], 'the laugh, which nobody writes down, goes to its line, the breath to none, and a misheard word changes nothing');
assert.throws(() => placeByWords(parts.slice(0, 2), heard.slice(0, 4), texts), /never heard/);
console.log('ok   every line is cut where its words were heard');
