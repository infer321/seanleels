// The coach must never send a learner the wrong way: following it always ends at a pass, and it speaks exactly when the test says no.
// Run from the repo root: node --test slitlamp/tests/coach.test.js
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DEFAULTS, LIMITS, clamp } from '../js/optics.js';
import { ORDER, createProgress, isQuestion, sceneAt } from '../js/lesson-core.js';
import { advise, adviseHealthy, adviseSign, changes, changesForSign, whyMissed } from '../js/coach.js';
import { FINDINGS, applyFindings, howToSee, isVisible } from '../js/findings/index.js';
import { getFlags, setFlags } from '../js/state.js';
import { createCase } from '../js/case-core.js';

after(() => { applyFindings([]); setFlags({ eye: 'OD', dye: false }); });

// The same "random" lamps every run
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
function anyLamp() {
  const s = {};
  for (const k of Object.keys(DEFAULTS)) {
    const { min, max, step } = LIMITS[k];
    // One in four sits on an end stop
    const v = rnd() < 0.25 ? (rnd() < 0.5 ? min : max) : min + rnd() * (max - min);
    s[k] = clamp(k, k === 'slitWidth' ? Math.round(v * 100) / 100 : min + Math.round((v - min) / step) * step);
  }
  return s;
}
const lamps = [DEFAULTS, ...Array.from({ length: 60 }, anyLamp)];

// What each sentence tells the hand to do: the control, and up or down
const SAYS = [
  [/brightness up/, 'brightness', 1], [/brightness down/, 'brightness', -1], [/Turn the filter to/, 'filter', 0],
  [/joystick right/, 'aimX', 1], [/joystick left/, 'aimX', -1], [/ring up/, 'aimY', 1], [/ring down/, 'aimY', -1],
  [/magnification up/, 'magIndex', 1], [/magnification down/, 'magIndex', -1], [/light arm/, 'illumAngle', 0],
  [/Open the slit/, 'slitWidth', 1], [/Narrow the slit/, 'slitWidth', -1], [/taller/, 'slitHeight', 1], [/shorter/, 'slitHeight', -1],
  [/joystick back/, 'focus', 1], [/joystick in/, 'focus', -1],
];

/** Does what the coach says, one line at a time. */
function follow(start, target, passes, place, say, note) {
  let s = { ...start };
  for (let n = 0; n < 14; n++) {
    const text = say(s);
    if (passes(s)) return assert.doesNotMatch(text, /Turn|Push|Pull|Swing|Open the slit|Narrow|Make it/, `${note}: nothing left to do`);
    const hit = SAYS.find(([re]) => re.test(text));
    assert.ok(hit, `${note}: it says what to do, not "${text}"`);
    const [, key, way] = hit;
    const [first] = changes(s, target, passes, place);
    assert.equal(first.key, key, `${note}: "${text}"`);
    if (way) assert.equal(Math.sign(first.to - s[key]), way, `${note}: "${text}" moves the right way`);
    if (key === 'illumAngle') {
      const [a, b] = [s.illumAngle, first.to];
      if (a * b < 0) assert.match(text, b > 0 ? /to your left/ : /to your right/, note);
      else assert.match(text, Math.abs(b) > Math.abs(a) ? /arm out/ : /arm in/, note);
    }
    s = { ...s, [key]: first.goal };
  }
  assert.fail(`${note}: following the coach never got there`);
}

for (const id of ORDER) {
  const lesson = JSON.parse(await readFile(new URL(`../lessons/${id}.json`, import.meta.url)));
  test(`coach: following it passes every step of ${id}, from any lamp`, () => {
    lesson.steps.forEach((step, i) => {
      applyFindings(sceneAt(lesson, i));
      const flags = { ...getFlags(), eye: 'OD', dye: false };
      for (const past of [false, true]) {
        if (past && step.type !== 'collapse') continue;
        const p = createProgress(lesson.steps, () => ({ flags, sees: (sign, state) => isVisible(sign, state, flags) }));
        p.resume(i);
        flags.dye = !!p.solutionFlags().dye;
        if (past) p.evaluate({ ...DEFAULTS, ...p.solution() }); // straight on once, so now it is the way back
        for (const lamp of lamps) {
          const say = (s) => advise(s, p.solution(), p.passes, { place: p.place(), done: isQuestion(step) ? 'Now answer the question.' : '' });
          follow(lamp, p.solution(), p.passes, p.place(), say, `${id}/${step.id}`);
        }
      }
    });
  });
}

test('coach: following it brings every sign into view, in either eye', () => {
  for (const eye of ['OD', 'OS']) {
    for (const id of Object.keys(FINDINGS)) {
      setFlags({ eye });
      applyFindings([{ id }]);
      const how = howToSee(id);
      assert.match(how.dye ? adviseSign(id, how.setup, { ...getFlags(), dye: false }, isVisible, how) : 'Add fluorescein', /Add fluorescein/);
      const flags = { ...getFlags(), dye: !!how.dye };
      for (const lamp of lamps) follow(lamp, how.setup, (s) => isVisible(id, s, flags), null, (s) => adviseSign(id, s, flags, isVisible, how), `${id} ${eye}`);
    }
  }
});

test('coach: on a healthy eye it centers the pupil, then the focus, and then says so', () => {
  const at = (patch) => adviseHealthy({ ...DEFAULTS, focus: 0, ...patch });
  assert.equal(at({}), 'Centered, and the cornea is sharp.');
  assert.equal(at({ aimX: -3 }), 'You are too far left. Push the joystick right.');
  assert.equal(at({ aimX: 1.4 }), 'You are too far right. Push the joystick left a little.');
  assert.equal(at({ aimY: -4 }), 'You are too low. Turn the joystick ring up.');
  assert.equal(at({ focus: 0.7 }), 'The cornea is blurry. Push the joystick in a little.');
  assert.equal(at({ focus: -2.6 }), 'The front of the lens is blurry. Push the joystick in a little.');
  assert.equal(at({ focus: -6.6 }), 'The back of the lens is blurry. Push the joystick in a little.');
  assert.equal(at({ focus: -8 }), 'The back of the lens is blurry. Pull the joystick back a little.');
  assert.equal(at({ brightness: 0.1 }), 'The light is too dim. Turn the brightness up a little.');
  for (const lamp of lamps) {
    let s = lamp;
    for (let n = 0; n < 8 && !/^Centered/.test(adviseHealthy(s)); n++) {
      const [, key, way] = SAYS.find(([re]) => re.test(adviseHealthy(s)));
      const goal = key === 'focus' ? null : key === 'brightness' ? 1 : 0;
      if (goal === null) { while (!/^Centered/.test(adviseHealthy(s)) && Math.abs(s.focus) <= 9) s = { ...s, focus: s.focus + way * 0.05 }; }
      else s = { ...s, [key]: goal };
    }
    assert.match(adviseHealthy(s), /^Centered/);
  }
});

test('coach: a blurry view is focused before it is magnified, a sharp one is just magnified', () => {
  setFlags({ eye: 'OD', dye: false });
  applyFindings([{ id: 'foreignBody' }]);
  const { setup } = howToSee('foreignBody');
  const keys = (patch) => changesForSign('foreignBody', { ...setup, ...patch }, getFlags(), isVisible, howToSee('foreignBody')).map((c) => c.key);
  assert.deepEqual(keys({ magIndex: 0, focus: 2 }), ['focus', 'magIndex']);
  assert.deepEqual(keys({ magIndex: 0 }), ['magIndex']);
  assert.deepEqual(keys({ magIndex: 0, focus: setup.focus + 0.4 }), ['magIndex', 'focus'], 'sharp at low power, so magnify and then touch up the focus');
});

test('coach: a light that may come from either side is not sent across', () => {
  const list = changes({ ...DEFAULTS, illumAngle: -20 }, { illumAngle: 45 }, (s) => Math.abs(s.illumAngle) >= 35 && Math.abs(s.illumAngle) <= 55);
  assert.deepEqual([list[0].key, Math.round(list[0].to)], ['illumAngle', -35]);
});

test('coach: it stays quiet when it has no setting that passes', () => {
  assert.equal(advise(DEFAULTS, {}, () => false), '');
});

test('case feedback: a missed sign says what the closest look still lacked', () => {
  setFlags({ eye: 'OD', dye: false });
  applyFindings([{ id: 'kp' }]);
  const run = createCase({ signs: [{ id: 'kp', key: true }] });
  const { setup } = howToSee('kp');
  const look = (patch) => run.look({ ...setup, ...patch }, getFlags(), isVisible, howToSee);
  look({ magIndex: 1, filter: 3, brightness: 0.05, aimX: 5, focus: 3 });
  assert.match(whyMissed(run.get().near.kp), /never close/);
  look({ magIndex: 1 });
  look({ magIndex: 1, filter: 3 }); // a worse look later doesn't replace the best one
  assert.equal(whyMissed(run.get().near.kp), 'You were close. Your best look still needed more magnification (16×).');
  assert.deepEqual(run.get().seen, []);
  assert.deepEqual(createCase({ signs: [] }, JSON.parse(JSON.stringify(run.get()))).get().near, run.get().near, 'kept after a reload');
  assert.match(whyMissed(undefined), /never close/, 'never looked');
  look({});
  assert.deepEqual(run.get().seen, ['kp']);
});

test('case feedback: dye and the filter are named', () => {
  applyFindings([{ id: 'abrasion' }]);
  const how = howToSee('abrasion');
  assert.equal(whyMissed(changesForSign('abrasion', { ...how.setup, filter: 0 }, { ...getFlags(), dye: false }, isVisible, how)), 'You were close. Your best look still needed fluorescein dye and the cobalt blue filter.');
});

test('case feedback: "close" is only said when it was', () => {
  const near = (key, from, to, extra = {}) => ({ key, from, to, gap: Math.abs(to - from), up: to > from, ...extra });
  assert.match(whyMissed([near('magIndex', 1, 2)]), /^You were close/);
  assert.equal(whyMissed([near('illumAngle', -45, 40)]), 'Your best look still needed the light from the other side.');
  for (const far of [near('magIndex', 0, 3), near('aimX', -5, 0), near('focus', 3, -1), near('illumAngle', 0, 45), near('slitWidth', 8, 0.2)]) {
    assert.match(whyMissed([far]), /^Your best look still needed/, far.key);
  }
  assert.equal(whyMissed(null), '', 'saved before the closest look was kept: say nothing rather than guess');
});

test('case feedback: an older saved case gets no made-up reason', () => {
  const old = { stage: 'feedback', parts: [], seen: [], dye: false, note: {}, dx: '', plan: '', reason: '' };
  assert.equal(createCase({ signs: [{ id: 'kp' }] }, old).get().near, null);
});
