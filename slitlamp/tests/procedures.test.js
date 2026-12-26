// The three procedures: a clean run and each mistake. No browser. From the repo root: node --test slitlamp/tests/procedures.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/procedures/tonometry.js';
import * as F from '../js/procedures/foreign-body.js';
import * as Y from '../js/procedures/yag.js';
import { PROCEDURES } from '../js/procedures/data.js';
import { DEFAULTS } from '../js/optics.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, msg || `${a} is not within ${tol} of ${b}`);
const at = (patch) => ({ ...DEFAULTS, ...patch });

// ---------- Tonometry
test('tonometry: at the true pressure the flattened circle is 3.06 mm and the inner edges just touch', () => {
  for (const iop of [8, 15, 34]) {
    near(T.flatWidth(iop / 10, iop), 3.06, 1e-9);
    near(T.innerGap(iop / 10, iop), 0, 1e-9);
    assert.ok(T.innerGap(iop / 10 - 0.3, iop) > 0, 'too little force leaves a gap');
    assert.ok(T.innerGap(iop / 10 + 0.3, iop) < 0, 'too much force overlaps');
  }
});
test('tonometry: thick bands read high, thin bands read low, uneven halves read high', () => {
  assert.ok(T.readingAtTouch(16, T.DYE.lot) > 17);
  assert.ok(T.readingAtTouch(16, T.DYE.little) < 15);
  near(T.readingAtTouch(16), 16, 1e-9);
  const r = T.readingAtTouch(16, T.IDEAL_MIRE, 0.5);
  assert.ok(r > 16);
  near(T.innerGap(r / 10, 16, T.IDEAL_MIRE, 0.5), 0, 1e-9, 'touch reading and gap agree');
});
test('tonometry: the joystick decides contact', () => {
  assert.equal(T.contact(at({ focus: 1.2 })).where, 'off');
  assert.equal(T.contact(at({ focus: 0 })).where, 'on');
  assert.equal(T.contact(at({ focus: -2 })).where, 'over');
});
test('tonometry: the pulse swings 2 mmHg around the mean', () => {
  const v = Array.from({ length: 100 }, (_, i) => T.pulseAt(16, i / 100));
  near(Math.max(...v) - Math.min(...v), 2, 0.01);
  near(v.reduce((a, b) => a + b) / 100, 16, 0.01);
});
test('tonometry: a new eye has a pressure from 8 to 34 and an off-center tip', () => {
  for (const r of [0, 0.5, 0.999]) {
    const e = T.newEye(() => r);
    assert.ok(e.iop >= 8 && e.iop <= 34);
    assert.ok(Math.abs(e.aimY) > T.CENTER_MM);
  }
});
test('tonometry: move toward the bigger half', () => {
  assert.equal(T.alignHint(at({ aimX: 0, aimY: -0.8 })), 'up');
  assert.equal(T.alignHint(at({ aimX: 0.8, aimY: 0 })), 'left');
  assert.equal(T.alignHint(at({})), '');
});
test('tonometry: a clean run passes with nothing to fix', () => {
  const r = T.judge({ iop: 18, entered: 18, drum: 1.8 });
  assert.equal(r.passed, true);
  assert.deepEqual(r.fix, []);
});
test('tonometry: each mistake is named', () => {
  const says = (o, re) => assert.match(T.judge({ iop: 18, entered: 18, drum: 1.8, ...o }).fix.join(' '), re);
  says({ entered: 2 }, /Multiply by 10/);
  says({ drum: 1.2, entered: 12 }, /still apart/);
  says({ drum: 2.6, entered: 26 }, /overlapped/);
  says({ mire: T.DYE.lot }, /too high/);
  says({ mire: T.DYE.little }, /too low/);
  says({ offY: 0.6 }, /unequal/);
  says({ offX: 0.6 }, /one side/);
  says({ slid: 2 }, /slid/);
  says({ stops: ['numb'] }, /numbing/);
  says({ stops: ['over'] }, /too far/);
  says({ where: 'off' }, /not resting/);
  assert.equal(T.judge({ iop: 18, entered: 26, drum: 2.6 }).passed, false);
  assert.equal(T.judge({ iop: 18, entered: 18, drum: 1.8, slid: 2 }).passed, false);
});

// ---------- Foreign body
const shallow = F.newCase('shallow', -1, () => 0.5);
const goodPose = { x: shallow.x - shallow.r, y: shallow.y, angle: 10, depth: shallow.depth + 20, side: 1 };
test('foreign body: the particle sits on the temporal side of either eye', () => {
  assert.ok(F.newCase('shallow', -1).x < -2);
  assert.ok(F.newCase('shallow', 1).x > 2);
});
test('foreign body: focus, then a thin angled beam, shows the depth', () => {
  const s = at({ aimX: shallow.x, aimY: shallow.y, magIndex: 2, focus: F.focusFor(shallow) });
  assert.equal(F.found(s, shallow), true);
  assert.equal(F.found({ ...s, focus: 3 }, shallow), false);
  assert.equal(F.depthSeen(s, shallow), false, 'a wide beam does not');
  assert.equal(F.depthSeen({ ...s, slitWidth: 0.1, illumAngle: 45 }, shallow), true);
  assert.equal(F.depthSeen({ ...s, slitWidth: 0.1, illumAngle: 45, aimX: shallow.x + 2 }, shallow), false);
});
test('foreign body: a clean run', () => {
  assert.equal(F.tryLift(shallow, 'needle', goodPose, true).code, 'out');
  assert.equal(F.tryLift(shallow, 'spud', goodPose, true).ok, true);
  let bed = { rust: 1, bed: shallow.depth };
  while (bed.rust > F.TRACE) bed = F.rustPass(bed);
  assert.equal(bed.stop, false);
  assert.equal(bed.extra, 0);
  const s = F.summarize(shallow, [], bed);
  assert.equal(s.passed, true);
  assert.deepEqual(s.fix, []);
});
test('foreign body: each mistake is caught', () => {
  const code = (patch, tool = 'needle', focused = true) => F.tryLift(shallow, tool, { ...goodPose, ...patch }, focused).code;
  assert.equal(code({}, 'needle', false), 'focus');
  assert.equal(code({ side: -1 }), 'side');
  assert.equal(code({}, 'swab'), 'swab');
  assert.equal(code({ x: shallow.x - 1.5 }), 'miss');
  assert.equal(code({ angle: 35 }), 'steep');
  assert.equal(code({ depth: 20 }), 'shallow');
  assert.equal(code({ depth: shallow.depth + 100 }), 'dig');
  assert.equal(code({ angle: 80 }), 'stop');
  assert.equal(code({ depth: 320 }), 'stop');
});
test('foreign body: the same depth is safe flat and unsafe steep', () => {
  assert.equal(F.mustStop({ depth: 120, angle: 10 }), false);
  assert.equal(F.mustStop({ depth: 120, angle: 80 }), true);
  assert.equal(F.mustStop({ depth: 0, angle: 80 }), false, 'not touching yet');
});
test('foreign body: scraping on goes deeper and is counted', () => {
  let bed = { rust: 1, bed: 120 };
  for (let i = 0; i < 5; i++) bed = F.rustPass(bed);
  assert.ok(bed.extra > 0);
  for (let i = 0; i < 5; i++) bed = F.rustPass(bed);
  assert.equal(bed.stop, true);
});
test('foreign body: the deep central one must be referred', () => {
  const deep = F.newCase('deep');
  assert.ok(Math.hypot(deep.x, deep.y) < 1 && deep.depth > F.STOP_UM);
  assert.equal(F.tryLift(deep, 'needle', { x: deep.x, y: deep.y, angle: 5, depth: deep.depth, side: 1 }, true).stop, true);
  assert.equal(F.summarize(deep, []).passed, true);
  assert.equal(F.summarize(deep, ['removeDeep']).passed, false);
});
test('multiple-answer questions', () => {
  assert.equal(F.scoreTicks(F.AFTERCARE, ['antibiotic', 'review']).right, true);
  assert.deepEqual(F.scoreTicks(F.AFTERCARE, ['antibiotic', 'review', 'numb']).wrong.map((o) => o.id), ['numb']);
  assert.equal(F.scoreTicks(Y.SYMPTOMS, ['floaters', 'flashes', 'loss', 'pain']).right, true);
});

// ---------- YAG
const cap = { need: 1.3, seed: 1, base: 15 };
const FOCUS = 0.275 - Y.CAPSULE_DEPTH; // on the capsule at the middle
const run = (points, patch = {}) => points.map((p) => Y.pulse(cap, { ...p, focus: FOCUS, offset: 250, energy: 1.6, ...patch }));
test('yag: the dots merge only on the capsule', () => {
  near(Y.focusError(FOCUS, 0, 0), 0, 1e-6);
  assert.equal(Y.merged(Y.focusError(FOCUS, 0, 0)), true);
  assert.equal(Y.merged(Y.focusError(FOCUS - 0.2, 0, 0)), false);
  assert.ok(Y.dotGap(300) > Y.dotGap(100));
});
test('yag: a clean cross and a clean circle both clear the middle', () => {
  for (const name of ['cross', 'circle']) {
    const shots = run(Y.pattern(name));
    assert.ok(shots.every((s) => s.kind === 'cut'), name);
    const s = Y.summarize({ shots, prepped: true });
    assert.equal(s.passed, true, name);
    assert.deepEqual(s.fix, [], name);
    assert.ok(shots.length >= 15 && shots.length <= 50);
  }
});
test('yag: one line is not enough', () => {
  const shots = run(Y.pattern('cross').slice(0, 9));
  assert.equal(Y.isDone(shots), false);
  assert.ok(Y.clearWidth(shots) < 1);
});
test('yag: the opening grows as you add pulses', () => {
  const p = Y.pattern('cross');
  const share = [3, 9, 13, 17].map((n) => Y.cleared(run(p.slice(0, n))));
  for (let i = 1; i < share.length; i++) assert.ok(share[i] >= share[i - 1]);
});
test('yag: each mistake', () => {
  const kind = (patch) => run([{ x: 0, y: 0 }], patch)[0].kind;
  assert.equal(kind({ offset: 0 }), 'pit', 'no offset marks the lens');
  assert.equal(kind({ focus: FOCUS + 0.4 }), 'pit', 'focus in front marks the lens');
  assert.equal(kind({ focus: FOCUS - 0.5 }), 'far');
  assert.equal(kind({ energy: 0.6 }), 'weak');
  assert.equal(kind({ energy: 5 }), 'pit', 'strong pulses need more room');
});
test('yag: the summary names what to fix', () => {
  const s = Y.summarize({ shots: [...run(Y.pattern('cross'), { energy: 2.4, offset: 300 }), ...run([{ x: 2.6, y: 0 }]), ...run([{ x: 0, y: 0 }], { offset: 0 })], prepped: false, errors: ['pressure', 'symptoms'] });
  const text = s.fix.join(' ');
  for (const re of [/marked the lens 1 time\b/, /over 2 mJ/, /lens edge/, /pressure-lowering/, /pressure question/, /warning signs/]) assert.match(text, re);
  const heavy = run([...Y.pattern('cross'), ...Y.pattern('cross'), ...Y.pattern('cross')]);
  assert.match(Y.summarize({ shots: heavy, prepped: true }).fix.join(' '), /Total energy/);
});
test('yag: pressure rises more without the drop', () => {
  const shots = run(Y.pattern('cross'));
  assert.ok(Y.pressureAfter(cap, shots, false) - cap.base >= 5);
  assert.ok(Y.pressureAfter(cap, shots, true) - cap.base < 5);
});

// ---------- Text
test('every procedure has sources, a list of unsourced values and no em dashes', () => {
  assert.deepEqual(PROCEDURES.map((p) => p.id), ['tonometry', 'foreign-body', 'yag-capsulotomy']);
  for (const p of PROCEDURES) {
    assert.ok(p.sources.length >= 3 && p.sources.every((s) => s.label && /^https:\/\//.test(s.url)));
    assert.ok(p.unsourced.length);
    assert.equal(/—/.test(JSON.stringify(p)), false);
  }
});
