// Run from the repo root: node --test slitlamp/tests/optics.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  scale, sectionSeparationPx, blurPx, beamWidthPx, isOpticSection, fieldOfView, sag, DEFAULTS,
} from '../js/optics.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('angle 0 collapses the optic section', () => {
  assert.equal(sectionSeparationPx(0, 10), 0);
});

test('separation follows the sine of the angle', () => {
  const r = sectionSeparationPx(60, 10) / sectionSeparationPx(30, 10);
  close(r, Math.sin(Math.PI / 3) / Math.sin(Math.PI / 6));
  assert.ok(sectionSeparationPx(60, 10) > sectionSeparationPx(30, 10));
});

test('doubling magnification doubles scale and separation', () => {
  close(scale(20) / scale(10), 2);
  close(sectionSeparationPx(45, 20) / sectionSeparationPx(45, 10), 2);
  assert.ok(fieldOfView(40) < fieldOfView(6));
});

test('defocus blurs, more at high magnification', () => {
  assert.equal(blurPx(0, 10), 0);
  assert.ok(blurPx(1, 10) > 0);
  assert.ok(blurPx(1, 40) > blurPx(1, 6));
  close(blurPx(-2, 16), blurPx(2, 16));
});

test('beam width scales linearly', () => {
  close(beamWidthPx(2, 10) / beamWidthPx(1, 10), 2);
});

test('optic section needs a narrow beam and an angle', () => {
  assert.equal(isOpticSection({ ...DEFAULTS, slitWidth: 0.2, illumAngle: 45 }), true);
  assert.equal(isOpticSection({ ...DEFAULTS, slitWidth: 3, illumAngle: 45 }), false);
  assert.equal(isOpticSection({ ...DEFAULTS, slitWidth: 0.2, illumAngle: 0 }), false);
});

test('sagitta is zero at the apex and grows outward', () => {
  assert.equal(sag(0, 7.8), 0);
  assert.ok(sag(3, 7.8) > sag(1, 7.8));
});
