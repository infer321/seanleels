// The lesson's targets and the view's caption must agree. Run from the repo root: node --test slitlamp/tests/lesson.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULTS, EYE, LIMITS, MAG_STEPS, focusPlace, isOpticSection, sectionSeparationPx, scale } from '../js/optics.js';
import { failure } from '../js/lessons.js';

const lesson = JSON.parse(await readFile(new URL('../lessons/optic-section.json', import.meta.url)));
const step = (id) => lesson.steps.find((s) => s.id === id);

for (const [id, words] of [['focus', 'cornea in focus'], ['lens-focus', 'lens front in focus']]) {
  test(`the caption and the "${id}" step agree at every focus and magnification`, () => {
    for (let magIndex = 0; magIndex < MAG_STEPS.length; magIndex++) {
      let hits = 0;
      for (let f = -50; f <= 50; f++) {
        const s = { ...DEFAULTS, magIndex, focus: f / 10 };
        const passes = failure(step(id).check, s) === null;
        assert.equal(passes, focusPlace(s) === words, `${MAG_STEPS[magIndex]}x focus ${s.focus}`);
        hits += passes;
      }
      assert.ok(hits > 0, `reachable at ${MAG_STEPS[magIndex]}x`);
    }
  });
}

test('the caption and the width step agree on what an optic section is', () => {
  for (let w = 5; w <= 100; w++) {
    const s = { ...DEFAULTS, illumAngle: 45, slitWidth: w / 100 };
    assert.equal(failure(step('width').check, s) === null, isOpticSection(s), `${s.slitWidth} mm`);
  }
});

test('the height step asks for a beam that covers at least half of the cornea', () => {
  assert.ok(step('height').check.slitHeight.min >= EYE.irisRadius);
});

test('every target passes its own check, and the starting controls do not meet any setup step', () => {
  for (const s of lesson.steps.filter((x) => x.check)) {
    assert.equal(failure(s.check, { ...DEFAULTS, ...s.target }), null, s.id);
    if (s.setup) assert.notEqual(failure(s.check, DEFAULTS), null, s.id);
  }
});

test('the slit opens no further than a real one (Haag-Streit BM 900: 8 mm wide, 8 mm tall)', () => {
  assert.equal(LIMITS.slitWidth.max, 8);
  assert.equal(LIMITS.slitHeight.max, 8);
});

test('the corneal section is as deep as refraction makes it', () => {
  for (const a of [30, 45, 60]) {
    const inside = Math.asin(Math.sin((a * Math.PI) / 180) / 1.3771);
    const mm = sectionSeparationPx(a, 10) / scale(10);
    assert.ok(Math.abs(mm - EYE.corneaThickness * Math.tan(inside)) < 1e-6, `${a}°: ${mm} mm`);
  }
});

test('the lens front is 3.6 mm behind the corneal apex, as in two published model eyes', () => {
  assert.ok(Math.abs(EYE.chamberDepth - 3.6) < 1e-9);
});
