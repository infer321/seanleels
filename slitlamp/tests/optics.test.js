// Run from the repo root: node --test slitlamp/tests/optics.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  scale, sectionSeparationPx, blurPx, blurAt, focalDepth, focusPlace, dofHalf, beamWidthPx, isOpticSection, fieldOfView, sag, DEFAULTS, EYE,
} from '../js/optics.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('angle 0 collapses the optic section', () => {
  assert.equal(sectionSeparationPx(0, 10), 0);
});

test('separation grows with the angle', () => {
  assert.ok(sectionSeparationPx(60, 10) > sectionSeparationPx(30, 10));
});

test('doubling magnification doubles scale and separation', () => {
  close(scale(20) / scale(10), 2);
  close(sectionSeparationPx(45, 20) / sectionSeparationPx(45, 10), 2);
  assert.ok(fieldOfView(40) < fieldOfView(6));
});

test('defocus blurs, more at high magnification', () => {
  assert.equal(blurPx(0, 10), 0);
  assert.equal(blurPx(dofHalf(10) * 0.9, 10), 0, 'inside the depth of field stays sharp');
  assert.ok(blurPx(1, 10) > 0);
  assert.ok(blurPx(1, 40) > blurPx(1, 6));
  close(blurPx(-2, 16), blurPx(2, 16));
});

test('the joystick moves the plane of focus through the eye', () => {
  close(focalDepth(0), EYE.corneaThickness / 2);
  assert.ok(focalDepth(-3) > 0, 'toward the patient focuses deeper');
  const corneaSharp = { ...DEFAULTS, focus: 0, magIndex: 2 };
  assert.equal(blurAt(EYE.corneaThickness / 2, corneaSharp), 0);
  assert.ok(blurAt(EYE.chamberDepth, corneaSharp) > 5, 'the lens is blurred when the cornea is sharp');
  const lensSharp = { ...corneaSharp, focus: EYE.corneaThickness / 2 - EYE.chamberDepth };
  assert.equal(blurAt(EYE.chamberDepth, lensSharp), 0);
  assert.ok(blurAt(EYE.corneaThickness / 2, lensSharp) > 5, 'and the other way round');
  assert.equal(focusPlace(corneaSharp), 'cornea in focus');
  assert.equal(focusPlace(lensSharp), 'lens front in focus');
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

test('aiming the joystick off center moves the beam with the lamp, and the cornea needs refocusing', async () => {
  const o = await import('../js/optics.js');
  const s = { ...o.DEFAULTS, magIndex: 2, slitWidth: 0.1, illumAngle: 45, focus: 0 };
  for (const [aimX, aimY] of [[0, 0], [3, 0], [-4, 2], [0, -5]]) {
    const at = { ...s, aimX, aimY };
    assert.ok(Math.abs(o.beamCenter(o.focalDepth(at.focus), at) - aimX) < 1e-9, 'the beam crosses the middle of the view at the depth in focus');
  }
  assert.equal(o.inFocus(s, 'cornea'), true);
  assert.equal(o.inFocus({ ...s, aimX: 4 }, 'cornea'), false, 'the cornea curves away');
  assert.equal(o.inFocus({ ...s, aimX: 4, focus: -o.sag(4, o.EYE.corneaRadiusFront) }, 'cornea'), true, 'pushing in by the curve brings it back');
  assert.equal(o.inFocus({ ...s, aimX: 4, focus: -3.3 }, 'lens'), false, 'the iris hides the lens there');
  assert.equal(o.hitsCornea({ ...s, slitHeight: 1, aimX: 6, aimY: 6 }), false);
});
