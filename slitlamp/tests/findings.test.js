// Run from the repo root: node --test slitlamp/tests/findings.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as optics from '../js/optics.js';
import { getFlags, setFlags } from '../js/state.js';
import { FINDINGS, applyFindings, isVisible, howToSee, needsAnimation } from '../js/findings/index.js';
import { createPainter } from '../js/findings/painters.js';
import { cellCount, hyphemaHeight, eyePatches } from '../js/findings/model.js';

const IDS = ['abrasion', 'foreignBody', 'ulcer', 'hypopyon', 'dendrite', 'cells', 'flare', 'kp', 'hyphema', 'nuclear', 'cortical', 'psc', 'narrowAngle', 'pterygium', 'injection'];
const flagsFor = (id, more = {}) => ({ eye: 'OD', dye: false, findings: [{ id }], ...more });
const setUp = (id, flags) => {
  const how = howToSee(id, flags);
  return [{ ...optics.DEFAULTS, ...how.setup }, { ...flags, dye: !!how.dye }];
};

test('every sign has plain data and sources', () => {
  assert.deepEqual(Object.keys(FINDINGS).sort(), [...IDS].sort());
  for (const id of IDS) {
    const f = FINDINGS[id];
    assert.equal(f.id, id);
    assert.ok(f.name && f.site && f.description.length > 40, id);
    assert.ok(f.sources.length > 0, `${id} has no source`);
    for (const s of f.sources) assert.ok(s.label && /^https:\/\//.test(s.url), `${id}: ${s.url}`);
    assert.ok(Array.isArray(f.unsourced));
    assert.doesNotMatch(f.description + howToSee(id).hint, /—|!/);
  }
});

test('the advised settings are allowed and show the sign, in either eye', () => {
  for (const id of IDS) {
    for (const eye of ['OD', 'OS']) {
      const [state, flags] = setUp(id, flagsFor(id, { eye }));
      for (const [k, v] of Object.entries(howToSee(id, flags).setup)) assert.ok(v >= optics.LIMITS[k].min && v <= optics.LIMITS[k].max, `${id} ${k} ${v}`);
      assert.equal(isVisible(id, state, flags), true, `${id} ${eye}`);
    }
  }
});

test('the advice follows the size, place and grade of the sign', () => {
  const lists = [
    { id: 'abrasion', x: -2.5, y: 2, size: 1 }, { id: 'ulcer', x: 3, y: -2, size: 1 }, { id: 'foreignBody', x: 3.5, y: 0 }, { id: 'hypopyon', size: 0.6 }, { id: 'hypopyon', size: 3 },
    ...[1, 2, 3, 4].flatMap((grade) => ['hyphema', 'nuclear', 'cortical', 'cells', 'flare', 'injection'].map((id) => ({ id, grade }))),
    { id: 'narrowAngle', grade: 2 }, { id: 'pterygium', size: 1.5 }, { id: 'pterygium', size: 4 }, { id: 'kp', type: 'muttonfat' }, { id: 'injection', diffuse: true }, { id: 'psc', size: 1 },
  ];
  for (const f of lists) {
    const [state, flags] = setUp(f.id, flagsFor(f.id, { findings: [f] }));
    assert.equal(isVisible(f.id, state, flags), true, JSON.stringify(f));
  }
});

test('the lamp as it starts, on the cornea and in focus, shows nothing that needs special light', () => {
  for (const state of [optics.DEFAULTS, { ...optics.DEFAULTS, focus: 0 }, { ...optics.DEFAULTS, focus: 0, magIndex: 2 }]) {
    for (const id of ['abrasion', 'dendrite', 'cells', 'flare', 'kp', 'nuclear', 'cortical', 'psc', 'narrowAngle']) {
      assert.equal(isVisible(id, state, flagsFor(id)), false, id);
      assert.equal(isVisible(id, state, flagsFor(id, { dye: true })), false, `${id} with dye`);
    }
  }
  for (const id of IDS) assert.equal(isVisible(id, optics.DEFAULTS, flagsFor(id)), false, `${id} out of focus`);
});

test('taking away what a sign needs hides it', () => {
  const without = (id, patch, flagPatch = {}) => {
    const [state, flags] = setUp(id, flagsFor(id));
    return isVisible(id, { ...state, ...patch }, { ...flags, ...flagPatch });
  };
  for (const id of ['abrasion', 'dendrite']) {
    assert.equal(without(id, {}, { dye: false }), false, 'no dye');
    assert.equal(without(id, { filter: 0 }), false, 'white light');
  }
  assert.equal(without('ulcer', { filter: 0 }), true, 'an ulcer shows without dye');
  for (const id of ['cells', 'flare']) {
    assert.equal(without(id, { slitWidth: 5, slitHeight: 8 }), false, 'too wide');
    assert.equal(without(id, { illumAngle: 0 }), false, 'light straight on');
    assert.equal(without(id, { illumAngle: -45 }), true, 'from the other side');
    assert.equal(without(id, { focus: 0 }), false, 'focused on the cornea');
    assert.equal(without(id, { brightness: 0.1 }), false, 'too dim');
  }
  assert.equal(without('cells', { magIndex: 0 }), false);
  assert.equal(without('narrowAngle', { illumAngle: 30 }), false);
  for (const id of ['cortical', 'psc']) assert.equal(without(id, { focus: 0 }), false);
  for (const patch of [{}, { illumAngle: 20, slitWidth: 1, slitHeight: 5, aimX: 0 }]) {
    assert.equal(without('psc', { ...patch, focus: -3.4 }), false, 'the front of the lens is not where this cataract sits');
    assert.equal(without('psc', { ...patch, focus: patch.aimX === 0 ? -7.3 : -7.1 }), true, 'the back of the lens is');
  }
  for (const focus of [-3.5, -4.3, -5.3]) assert.equal(without('nuclear', { focus }), true, `the center of the lens is thick: ${focus}`);
  assert.equal(without('nuclear', { focus: -8 }), false);
  for (const id of IDS) {
    assert.equal(without(id, { focus: 5 }), false, `${id} out of focus`);
    assert.equal(without(id, { aimY: 6, slitHeight: 1 }), false, `${id} beam elsewhere`);
  }
});

test('sharp corneal signs agree with optics.inFocus', () => {
  for (const id of ['abrasion', 'dendrite', 'foreignBody', 'kp']) {
    const [state, flags] = setUp(id, flagsFor(id));
    for (let focus = optics.LIMITS.focus.min; focus <= 5; focus += 0.1) {
      const s = { ...state, focus };
      if (isVisible(id, s, flags)) assert.equal(optics.inFocus(s, 'cornea'), true, `${id} ${focus}`);
    }
  }
});

test('asking changes nothing', () => {
  const eye = { ...optics.EYE };
  const flags = Object.freeze(flagsFor('psc', { findings: Object.freeze([Object.freeze({ id: 'psc' })]) }));
  for (const id of IDS) { howToSee(id, flags); isVisible(id, Object.freeze({ ...optics.DEFAULTS }), flags); }
  assert.deepEqual({ ...optics.EYE }, eye);
  assert.equal(isVisible('nothing', optics.DEFAULTS, flags), false);
  assert.equal(howToSee('nothing', flags), null);
});

test('applyFindings sets the eye and the flags, and an empty list is a healthy eye again', () => {
  const normal = { ...optics.EYE };
  const list = [{ id: 'narrowAngle' }, { id: 'nuclear' }];
  applyFindings(list);
  assert.equal(getFlags().findings, list);
  assert.ok(optics.EYE.chamberDepth < normal.chamberDepth && optics.EYE.pupilRadius > normal.pupilRadius);
  if (optics.vanHerickRatio) assert.ok(optics.vanHerickRatio() < 0.25, `van Herick ${optics.vanHerickRatio()}`);
  applyFindings([]);
  assert.deepEqual({ ...optics.EYE }, normal);
  assert.deepEqual(getFlags().findings, []);
  assert.throws(() => applyFindings([{ id: 'typo' }]), /Unknown finding/);
  setFlags({ findings: [] });
});

test('van Herick grades match the published ratios', () => {
  if (!optics.vanHerickRatio) return;
  const ratio = (grade) => { optics.setEye(eyePatches([{ id: 'narrowAngle', grade }])); const r = optics.vanHerickRatio(); optics.setEye(); return r; };
  assert.ok(ratio(1) > 0 && ratio(1) < 0.25, String(ratio(1)));
  assert.ok(Math.abs(ratio(2) - 0.25) < 0.04, String(ratio(2)));
  assert.ok(optics.vanHerickRatio() >= 0.95, 'a normal eye is open');
});

test('grades follow the published ranges', () => {
  for (const [g, lo, hi] of [[0.5, 1, 5], [1, 6, 15], [2, 16, 25], [3, 26, 50], [4, 51, 1e3]]) assert.ok(cellCount(g) >= lo && cellCount(g) <= hi, `cells ${g}`);
  const share = (grade) => hyphemaHeight({ grade }) / (optics.EYE.irisRadius * 2);
  assert.ok(share(1) < 1 / 3 && share(2) >= 1 / 3 && share(2) <= 0.5 && share(3) > 0.5 && share(3) < 1 && share(4) === 1);
});

test('only cells keep the view moving', () => {
  assert.equal(needsAnimation([]), false);
  assert.equal(needsAnimation([{ id: 'flare' }]), false);
  assert.equal(needsAnimation([{ id: 'kp' }, { id: 'cells' }]), true);
});

// A stand-in canvas: it records calls and refuses anything a real one would throw on, or silently drop
class FakePath {
  constructor() { for (const m of ['moveTo', 'lineTo', 'quadraticCurveTo', 'arc', 'rect']) this[m] = (...a) => numbers(m, a); this.closePath = () => {}; }
}
function numbers(name, args) {
  for (const v of args) if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`${name}(${args})`);
  if (name === 'arc' && args[2] < 0) throw new Error('negative radius');
}
function fakeContext(log) {
  const colorOK = (c) => { if (typeof c === 'string' && /NaN|undefined|-\d/.test(c)) throw new Error(c); };
  const stops = () => ({ addColorStop(at, c) { if (!(at >= 0 && at <= 1)) throw new Error(`stop ${at}`); colorOK(c); } });
  const own = {
    globalCompositeOperation: 'screen', depth: 0,
    save() { this.depth++; }, restore() { this.depth--; },
    createLinearGradient: (...a) => { numbers('linear', a); return stops(); },
    createRadialGradient: (...a) => { numbers('radial', a); if (a[2] < 0 || a[5] < 0) throw new Error('radius'); return stops(); },
  };
  return new Proxy(own, {
    get: (t, k) => (k in t ? t[k] : (...a) => { numbers(String(k), a); log.push(k); }),
    set: (t, k, v) => { colorOK(v); t[k] = v; return true; },
  });
}
function paint(list, state, flags = {}, time = 0) {
  optics.setEye(eyePatches(list));
  const size = 480;
  const vm = optics.viewModel(state, size);
  const s = vm.pxPerMm;
  const log = [];
  const layers = { eye: fakeContext(log), cornea: fakeContext(log), lens: fakeContext(log), deep: fakeContext(log), aqueous: fakeContext(log) };
  const env = {
    time,
    X: (x) => size / 2 + (x - vm.aimX) * s, Y: (y) => size / 2 - (y - vm.aimY) * s, s, vm, state, flags: { eye: 'OD', dye: false, findings: list, ...flags }, EYE: optics.EYE, size, layers,
    rgba: (c, a) => `rgba(${c}, ${a})`,
    lit(c, depthAt, fn) {
      for (const y of [vm.aimY - vm.halfHeight, vm.aimY, vm.aimY + vm.halfHeight]) assert.ok(Number.isFinite(vm.xAt(depthAt(y), y)));
      c.save(); fn(c); c.restore();
    },
  };
  const p = createPainter(list);
  p('base', env);
  p('light', env);
  optics.setEye();
  for (const c of Object.values(layers)) {
    assert.equal(c.depth, 0, 'every save is restored');
    assert.equal(c.globalCompositeOperation, 'screen', 'blending is put back');
  }
  return log.length;
}

test('the beam holds as many cells as the grade says, wherever a learner may count them', () => {
  globalThis.Path2D ??= FakePath;
  const RANGE = { 0.5: [1, 5], 1: [6, 15], 2: [16, 25], 3: [26, 50], 4: [51, 200] }; // SUN
  for (const [grade, [lo, hi]] of Object.entries(RANGE)) {
    const { setup } = howToSee('cells');
    const counts = [];
    for (const magIndex of [2, 3]) for (const illumAngle of [45, 60, -50]) for (const focus of [-2.7, -2.9, setup.focus]) for (const time of [0, 7, 40]) {
      const s = { ...optics.DEFAULTS, ...setup, magIndex, illumAngle, focus };
      const drawn = (list) => paint(list, s, {}, time);
      // Each cell is drawn with three calls: beginPath, arc, fill
      counts.push((drawn([{ id: 'cells', grade: +grade }]) - drawn([])) / 3);
    }
    const mean = counts.reduce((a, b) => a + b) / counts.length;
    assert.ok(mean >= lo && mean <= hi, `grade ${grade} holds ${mean.toFixed(1)}: ${counts}`);
    if (+grade === 2) for (const n of counts) assert.ok(n >= lo && n <= hi, `the lesson asks for this grade, so every look has to count right: ${counts}`);
  }
});

test('the painter draws without error at the extremes', () => {
  globalThis.Path2D ??= FakePath;
  const { min, max } = Object.fromEntries(['min', 'max'].map((e) => [e, Object.fromEntries(Object.entries(optics.LIMITS).map(([k, l]) => [k, l[e]]))]));
  const states = [optics.DEFAULTS, min, max, { ...max, illumAngle: 0 }, { ...min, illumAngle: 0, aimX: 0, aimY: 0 }, { ...max, filter: 2.5, magIndex: 1.5, aimX: -6 }];
  for (const id of IDS) {
    for (const f of [{ id }, { id, grade: 0 }, { id, grade: 4, size: 0.1 }, { id, size: 8, x: 5, y: -5, type: 'muttonfat', diffuse: true }]) {
      for (const state of states) for (const eye of ['OD', 'OS']) for (const dye of [false, true]) {
        try { paint([f], state, { eye, dye }); } catch (e) { e.message = `${JSON.stringify(f)} ${JSON.stringify(state)}: ${e.message}`; throw e; }
      }
    }
    const [state, flags] = setUp(id, flagsFor(id));
    if (id !== 'narrowAngle') assert.ok(paint([{ id }], state, flags) > paint([], state, flags), `${id} draws something`);
  }
  paint(IDS.map((id) => ({ id })), optics.DEFAULTS);
});
