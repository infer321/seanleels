// Run from the repo root: node --test slitlamp/tests/motion.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spring } from '../js/motion.js';
import { magOf } from '../js/optics.js';

const run = (fps, pace, seconds) => {
  let s = { x: 0, v: 0 };
  const path = [];
  for (let i = 0; i < Math.round(seconds * fps); i++) path.push((s = spring(s.x, s.v, 1, pace, 1 / fps)).x);
  return path;
};

test('the spring never overshoots', () => {
  for (const pace of [12, 24, 60]) assert.ok(run(60, pace, 2).every((x) => x <= 1));
});

test('it moves the same on slow and fast screens', () => {
  assert.ok(Math.abs(run(30, 12, 0.5).at(-1) - run(120, 12, 0.5).at(-1)) < 1e-9);
});

test('magnification passes smoothly between drum steps', () => {
  assert.equal(magOf({ magIndex: 1 }), 10);
  assert.equal(magOf({ magIndex: 4 }), 40);
  let last = 6;
  for (let i = 0.01; i <= 4; i += 0.01) {
    const m = magOf({ magIndex: Math.min(4, i) });
    assert.ok(m >= last && m / last < 1.01);
    last = m;
  }
});
