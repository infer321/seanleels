// The things that make the eye and lamp more like the real ones: slit turn and tilt, lid flip, eye colors, signs of different sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, EYE, LIMITS, beamCenter, beamPoint, inBeam, hitsCornea, focalDepth, viewModel } from '../js/optics.js';
import { partsInView } from '../js/case-core.js';
import { isVisible } from '../js/findings/visibility.js';
import { DEFAULT_PARAMS, SEVERITY, IDS } from '../js/findings/model.js';

const at = (patch) => ({ ...DEFAULTS, ...patch });

test('an upright, level slit is where it always was', () => {
  const s = at({ aimX: 1, aimY: -0.5 });
  const [x, y] = beamPoint(0.7, 0, 2, s);
  assert.equal(y, -0.5 + 0.7);
  assert.equal(x, beamCenter(2, s, y));
});

test('turning the slit lays it on its side', () => {
  const s = at({ slitTurn: 90 });
  const [a, b] = [beamPoint(-2, 0, 0.3, s), beamPoint(2, 0, 0.3, s)];
  assert.ok(Math.abs(b[1] - a[1]) < 1e-9, 'level');
  assert.ok(Math.abs(b[0] - a[0] - 4) < 1e-9, '4 mm across');
  assert.ok(Math.abs(beamPoint(2, 0, 0.3, at({ slitTurn: 45 }))[1] - Math.SQRT2) < 1e-9);
});

test('a point and its place against the slit agree, at any turn and tilt', () => {
  for (const slitTurn of [-90, -35, 0, 60, 90]) {
    for (const slitTilt of [0, 20]) {
      const s = at({ slitTurn, slitTilt, aimX: 1.5, aimY: 1, illumAngle: -45 });
      const [x, y] = beamPoint(1.3, -0.2, 3, s);
      const back = inBeam(x, y, 3, s);
      // Across a turned slit the cornea's curve shifts the light a hair, so this is close rather than exact
      assert.ok(Math.abs(back.along - 1.3) < 0.02 && Math.abs(back.across + 0.2) < 0.02, `${slitTurn} ${slitTilt} ${JSON.stringify(back)}`);
    }
  }
});

test('a tipped beam rises behind the focus and keeps the focus point', () => {
  const s = at({ slitTilt: 20 });
  const f = focalDepth(s.focus);
  assert.equal(beamPoint(0, 0, f, s)[1], 0);
  assert.ok(beamPoint(0, 0, f + 3, s)[1] > 1);
  assert.ok(viewModel(s).reflexY < 0, 'the reflection drops');
});

test('a flat slit reaches what an upright one misses', () => {
  const flat = at({ slitTurn: 90, slitHeight: 8, slitWidth: 0.2, aimX: 8.5, focus: -2.4 });
  assert.equal(hitsCornea({ ...flat, slitTurn: 0 }), false);
  assert.equal(hitsCornea(flat), true);
  const side = at({ slitTurn: 90, slitHeight: 8, slitWidth: 0.2, aimX: 3, focus: -2 });
  assert.ok(partsInView(side).join() !== '', 'the case sees what the turned slit covers');
});

test('every sign has a mild and a severe version, and none is the same as the other', () => {
  for (const id of IDS) {
    const [mild, severe] = SEVERITY[id];
    assert.ok(mild && severe, id);
    assert.notDeepEqual(mild, severe, id);
    assert.ok(Object.keys({ ...mild, ...severe }).every((k) => k in DEFAULT_PARAMS[id] || k === 'size' || k === 'type'), id);
  }
});

test('turn and tilt stay inside their limits', () => {
  assert.deepEqual([LIMITS.slitTurn.min, LIMITS.slitTurn.max, LIMITS.slitTilt.max], [-90, 90, 20]);
  assert.equal(typeof isVisible('cells', at({ slitTurn: 90 }), {}), 'boolean');
});
