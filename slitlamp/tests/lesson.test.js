// The lesson's targets and the view's caption must agree. Run from the repo root: node --test slitlamp/tests/lesson.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { DEFAULTS, EYE, LIMITS, MAG_STEPS, clamp, focusPlace, isOpticSection, sectionSeparationPx, scale } from '../js/optics.js';
import { ORDER, createProgress, failure, grade, isQuestion, nextUndone, sceneAt } from '../js/lesson-core.js';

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

test('hints hold wherever the lamp is, and each control has one name', async () => {
  for (const id of ORDER) {
    const text = await readFile(new URL(`../lessons/${id}.json`, import.meta.url), 'utf8');
    for (const { hint, hintBefore, hintAfter } of JSON.parse(text).steps) {
      for (const t of [hint, hintBefore, hintAfter]) if (t) assert.doesNotMatch(t, /You are too|You are in too/i, `${id}: which way to move is the coach's job`);
    }
    assert.doesNotMatch(text, /height ring/i, id);
  }
});

test('the lens front is 3.6 mm behind the corneal apex, as in two published model eyes', () => {
  assert.ok(Math.abs(EYE.chamberDepth - 3.6) < 1e-9);
});

// Every lesson
const lessons = await Promise.all(ORDER.map(async (id) => JSON.parse(await readFile(new URL(`../lessons/${id}.json`, import.meta.url)))));
// The real signs when they are there. Without them a stand-in that sees whatever is on the eye
const real = await import('../js/findings/index.js').catch(() => null);
const steady = (id, state, flags) => flags.findings.some((f) => f.id === id);
const isVisible = real?.isVisible || steady;

/** Works a lesson the way the page does, without the page. */
function play(lesson) {
  const w = { state: { ...DEFAULTS, ...lesson.start }, flags: { eye: 'OD', dye: false, findings: [] } };
  w.progress = createProgress(lesson.steps, () => ({ flags: w.flags, sees: (id) => isVisible(id, w.state, w.flags) }));
  w.dress = () => {
    const scene = sceneAt(lesson, w.progress.current());
    real?.applyFindings(scene);
    w.flags = { ...w.flags, findings: scene };
  };
  w.set = (patch) => {
    w.state = { ...w.state };
    for (const [k, v] of Object.entries(patch)) w.state[k] = clamp(k, v);
    return w.progress.evaluate(w.state);
  };
  w.solve = () => {
    const step = lesson.steps[w.progress.current()];
    w.flags = { ...w.flags, ...w.progress.solutionFlags() };
    const say = w.set(w.progress.solution());
    return isQuestion(step) ? w.progress.answer(w.state).say : say;
  };
  w.dress();
  return w;
}

test('the list names every lesson file, and each file its own id', async () => {
  const files = (await readdir(new URL('../lessons/', import.meta.url))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
  assert.deepEqual(files.sort(), [...ORDER].sort());
  assert.deepEqual(lessons.map((l) => l.id), ORDER);
});

for (const l of lessons) {
  test(`${l.id}: words, sources and steps are complete`, () => {
    for (const k of ['title', 'purpose', 'intro', 'updated']) assert.ok(l[k], k);
    assert.ok(l.minutes > 0 && l.next.length && l.steps.length >= 4 && l.steps.length <= 8);
    assert.ok(l.sources.length);
    for (const src of l.sources) assert.ok(src.label && /^https:\/\//.test(src.url), JSON.stringify(src));
    const cited = new Set(l.introSrc);
    assert.equal(new Set(l.steps.map((x) => x.id)).size, l.steps.length, 'ids are unique');
    l.steps.forEach((x, i) => {
      assert.ok(x.text && x.done && (x.hint || x.hintBefore), x.id);
      assert.ok(x.src?.length || x.basis === 'simulator', `${x.id} says where it comes from`);
      (x.src || []).forEach((n) => cited.add(n));
      for (const r of x.requires || []) assert.ok(l.steps.findIndex((y) => y.id === r) < i && l.steps.some((y) => y.id === r), `${x.id} requires ${r}`);
      if (x.type === 'choice') {
        assert.ok(x.options.some((o) => o.value === x.answer));
        for (const o of x.options) if (o.value !== x.answer) assert.ok(o.why, `${x.id}: ${o.value} explains itself`);
      }
    });
    assert.deepEqual([...cited].sort((a, b) => a - b), l.sources.map((_, i) => i), 'every source is used, and every number has a source');
    assert.doesNotMatch(JSON.stringify(l), /\u2014/, 'no em dashes');
  });

  test(`${l.id}: Show me completes each step, one at a time`, () => {
    const w = play(l);
    assert.equal(w.progress.evaluate(w.state), '', 'nothing passes before the learner acts');
    for (let i = 0; i < l.steps.length; i++) {
      assert.equal(w.progress.current(), i, `at step ${l.steps[i].id}`);
      const says = [w.solve()];
      if (l.steps[i].type === 'collapse') says.push(w.solve());
      assert.equal(w.progress.current(), i + 1, `${l.steps[i].id}: ${says.join(' / ')}`);
      assert.deepEqual(w.progress.broken(w.state), [], `after ${l.steps[i].id}`);
      w.dress();
      assert.equal(w.progress.evaluate(w.state), '', `the step after ${l.steps[i].id} waits for the learner`);
    }
    real?.applyFindings([]);
  });
}

test('the light may come from either side, except where the side matters', () => {
  const angle = step('angle').check;
  assert.equal(failure(angle, { ...DEFAULTS, illumAngle: -45 }), null);
  assert.match(failure(angle, { ...DEFAULTS, illumAngle: -10 }), /is now 10°/);
  const vh = lessons.find((l) => l.id === 'van-herick').steps.find((x) => x.id === 'angle').check;
  const at = (illumAngle, eye) => failure(vh, { ...DEFAULTS, illumAngle }, { flags: { eye } });
  assert.equal(at(60, 'OD'), null);
  assert.match(at(-60, 'OD'), /temporal/);
  assert.equal(at(-60, 'OS'), null);
});

test('the 0 degree demo does not count a lamp swung to the far side', () => {
  const p = createProgress([step('collapse')]);
  assert.equal(p.evaluate({ ...DEFAULTS, illumAngle: -40 }), '');
  assert.equal(p.sawCollapse(), false);
  p.evaluate({ ...DEFAULTS, illumAngle: 0 });
  assert.equal(p.sawCollapse(), true);
});

test('a dye check, a sign check and an aim check each say what is wrong', () => {
  assert.match(failure({ dye: true }, DEFAULTS, { flags: { dye: false } }), /no dye/);
  assert.match(failure({ sees: 'cells' }, DEFAULTS, { sees: () => false }), /cannot see/);
  assert.match(failure({ aimY: { min: -0.5, max: 0.5 } }, { ...DEFAULTS, aimY: -3 }), /3\.0 mm below the pupil center; this step needs the middle, within 0\.5 mm/);
  assert.match(failure({ aimX: { min: -5, max: -3 } }, DEFAULTS), /at the pupil center; this step needs 3 to 5 mm to the left/);
  assert.match(failure({ aimX: { max: -5.8 } }, DEFAULTS), /5\.8 mm or more to the left/);
});

test('a question waits for the right answer and for the lamp to be right', () => {
  const l = lessons.find((x) => x.id === 'cells-and-flare');
  const w = play(l);
  for (let i = 0; i < 4; i++) { w.solve(); w.dress(); }
  const q = l.steps[4];
  assert.match(grade(q, undefined), /Pick/);
  assert.match(grade(q, '3'), /^Not yet\. 3\+ is 26 to 50/);
  assert.equal(grade(q, '2'), null);
  w.set({ slitHeight: 8 });
  assert.equal(w.progress.answer(w.state).passed, false);
  w.set({ slitHeight: 1 });
  assert.equal(w.progress.answer(w.state).passed, true);
  real?.applyFindings([]);
});

test('Continue goes to the first lesson not done', () => {
  assert.equal(nextUndone({}), ORDER[0]);
  assert.equal(nextUndone({ [ORDER[0]]: { done: true }, [ORDER[2]]: { done: true } }), ORDER[1]);
  assert.equal(nextUndone(Object.fromEntries(ORDER.map((id) => [id, { done: true }]))), null);
});

test('the SUN question teaches the published cell bands', () => {
  // Jabs et al. 2005, table 3 (PMC8935739)
  const q = lessons.find((x) => x.id === 'cells-and-flare').steps.find((x) => x.id === 'grade-cells');
  for (const band of ['0.5+ is 1 to 5', '1+ is 6 to 15', '2+ is 16 to 25', '3+ is 26 to 50', '4+ is more than 50']) assert.ok(q.hint.includes(band), band);
});

test('the two van Herick eyes have the gaps the answers say', { skip: !real && 'the signs are not built' }, async () => {
  const { vanHerickRatio } = await import('../js/optics.js');
  const l = lessons.find((x) => x.id === 'van-herick');
  const ratio = (id) => {
    real.applyFindings(sceneAt(l, l.steps.findIndex((x) => x.id === id)));
    return vanHerickRatio();
  };
  assert.ok(ratio('normal') >= 1, 'grade 4');
  assert.ok(ratio('narrow') < 0.25, 'grade 1');
  real.applyFindings([]);
});

test('every lesson starts with a made-up patient and why, and every exam goal keeps the settings to itself', async () => {
  for (const id of ORDER) {
    const l = JSON.parse(await readFile(new URL(`../lessons/${id}.json`, import.meta.url)));
    assert.ok(l.patient && l.why, id);
    for (const s of l.steps.filter((x) => !isQuestion(x))) assert.ok(s.goal && !/\d|×|°|\bmm\b/.test(s.goal), `${id} ${s.id}: ${s.goal}`);
  }
});
