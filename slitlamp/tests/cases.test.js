// Case tests: the rules and the content, with no page. Run: node --test slitlamp/tests/cases.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as optics from '../js/optics.js';
import { get, set, reset, getFlags, setFlags } from '../js/state.js';
import { FINDINGS, applyFindings, isVisible, howToSee } from '../js/findings/index.js';
import { PARTS, NEEDED, createCase, finish, judge, lookAt, nextCase, noteText, partsInView, statusOf, isDue, DUE_DAYS } from '../js/case-core.js';

const data = JSON.parse(await readFile(new URL('../cases/cases.json', import.meta.url), 'utf8'));
const { cases } = data;

/** Puts a case's eye on the lamp, the way the screen does. */
function putEye(c) {
  reset();
  setFlags({ eye: c.eye, dye: false });
  applyFindings(c.signs.map((s) => ({ id: s.id, ...s.params })));
}
/** Goes through a case the way a careful learner would. */
function perfect(c) {
  putEye(c);
  const run = createCase(c);
  for (const p of PARTS) {
    set(lookAt(p));
    run.look(get(), getFlags(), isVisible);
  }
  for (const s of c.signs) {
    const how = howToSee(s.id);
    if (how.dye) setFlags({ dye: true });
    set(how.setup);
    run.look(get(), getFlags(), isVisible);
  }
  run.put({ note: { ...c.note }, dx: c.dx.answer, plan: c.plan.answer, reason: c.plan.reasonAnswer, stage: 'feedback' });
  return run;
}

test('the set covers the planned cases, with two healthy eyes and both sides', () => {
  const ids = cases.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...new Set(cases.map((c) => c.dx.answer))].sort(), ['abrasion', 'cortical', 'dendrite', 'foreignBody', 'hyphema', 'narrow', 'normal', 'nuclear', 'psc', 'pterygium', 'ulcer', 'uveitis']);
  assert.equal(cases.filter((c) => c.signs.length === 0).length, 2);
  assert.ok(cases.filter((c) => c.eye === 'OD').length >= 5 && cases.filter((c) => c.eye === 'OS').length >= 5);
});

for (const c of cases) {
  test(`${c.id}: every sign can be seen through howToSee, and none by standing still`, () => {
    putEye(c);
    for (const s of c.signs) {
      assert.ok(FINDINGS[s.id], `unknown sign ${s.id}`);
      assert.equal(isVisible(s.id, get(), getFlags()), false, `${s.id} shows before the learner moves`);
      const how = howToSee(s.id);
      setFlags({ dye: !!how.dye });
      set(how.setup);
      assert.equal(isVisible(s.id, get(), getFlags()), true, `${s.id} is not visible after howToSee`);
      reset();
      setFlags({ dye: false });
    }
  });

  test(`${c.id}: can be solved`, () => {
    const run = perfect(c);
    assert.ok(run.canAnswer());
    const r = run.result();
    assert.deepEqual(run.get().parts, PARTS);
    assert.equal(r.status, 'solved');
    assert.deepEqual([r.missed, r.skipped, r.noteRight, r.reasonRight], [[], [], PARTS.length, true]);
  });

  test(`${c.id}: every set of choices holds the answer once, and healthy is always an option`, () => {
    const { options, answer } = c.dx;
    assert.equal(options.filter((o) => o === answer).length, 1);
    assert.equal(new Set(options).size, options.length);
    assert.ok(options.length >= 4 && options.includes('normal'));
    options.forEach((o) => assert.ok(data.diagnoses[o], o));
    assert.ok(data.plans.some((p) => p.id === c.plan.answer));
    (c.plan.alsoOk || []).forEach((p) => assert.ok(p !== c.plan.answer && data.plans.some((x) => x.id === p)));
    assert.ok(c.plan.reasons[c.plan.reasonAnswer]);
    for (const p of PARTS) assert.equal(data.choices[p].filter((x) => x.id === c.note[p]).length, 1, p);
  });

  test(`${c.id}: sources are present and every number points at one`, () => {
    assert.ok(c.sources.length);
    for (const s of c.sources) assert.ok(s.label && /^https:\/\//.test(s.url));
    const used = [...c.whyDx, ...c.whyPlan].flatMap((s) => s.src);
    used.forEach((n) => assert.ok(c.sources[n - 1]));
    assert.equal(new Set(used).size, c.sources.length);
    assert.ok(c.whyPlan.some((s) => s.src.length));
  });

  test(`${c.id}: the title, history and address give no diagnosis away, and there is no name`, () => {
    const words = /abrasion|scratch|foreign body|metal(lic)? speck|ulcer|keratitis|infiltrate|hypopyon|herpes|dendrit|HSV|uveitis|iritis|hyphema|blood in|cataract|cloudy lens|narrow|angle|glaucoma|pterygium|growth|normal|healthy|infection|cells|flare/i;
    const h = c.history;
    const text = [c.id, c.title, h.complaint, h.symptoms].join(' ');
    assert.doesNotMatch(text, words);
    assert.deepEqual(Object.keys(h).filter((k) => !['age', 'sex', 'complaint', 'symptoms', 'vision', 'pressure'].includes(k)), []);
  });
}

test('answers are not always in the same place', () => {
  assert.ok(new Set(cases.map((c) => c.dx.options.indexOf(c.dx.answer))).size >= 4);
  assert.equal(new Set(cases.map((c) => c.plan.reasonAnswer)).size, 3);
});

test('the screen text has no em dashes', () => {
  assert.doesNotMatch(JSON.stringify(data), /\u2014/);
});

test('urgent things are urgent, and the known traps are named', () => {
  const by = (a) => cases.find((c) => c.dx.answer === a);
  for (const a of ['ulcer', 'dendrite', 'uveitis', 'hyphema']) assert.equal(by(a).plan.answer, 'urgent', a);
  const says = (a, re) => assert.match(by(a).whyPlan.map((s) => s.text).join(' '), re);
  says('abrasion', /Do not patch.*Contact lens.*never a patch/);
  says('dendrite', /No steroid drops/);
  says('ulcer', /No steroid drops/);
  says('hyphema', /No aspirin or NSAIDs/);
  says('narrow', /Dilating drops can set off an attack/);
});

test('a case can not be answered before the cornea and the chamber were in focus, and help always gets there', () => {
  for (const c of cases) {
    putEye(c);
    const run = createCase(c);
    run.look(get(), getFlags(), isVisible);
    assert.equal(run.canAnswer(), false);
    for (const p of NEEDED) {
      set(lookAt(p));
      run.look(get(), getFlags(), isVisible);
    }
    assert.equal(run.canAnswer(), true, c.id);
  }
});

test('each help setting looks at its own part, in every eye', () => {
  for (const c of cases) {
    putEye(c);
    for (const p of PARTS) {
      set(lookAt(p));
      assert.ok(partsInView(get()).includes(p), `${c.id} ${p}`);
    }
  }
  applyFindings([]);
});

test('a dark lamp sees nothing', () => {
  applyFindings([]);
  assert.deepEqual(partsInView({ ...optics.DEFAULTS, ...lookAt('cornea'), brightness: 0.1 }), []);
});

test('the count of parts does not depend on the signs', () => {
  const c = cases.find((x) => x.dx.answer === 'ulcer');
  applyFindings([]);
  const run = createCase(c);
  run.look({ ...optics.DEFAULTS, ...lookAt('cornea') }, getFlags(), () => true);
  assert.deepEqual(run.get().parts, ['cornea']);
  assert.equal(run.get().seen.length, c.signs.length);
});

test('scoring: a missed main sign, a missed small sign, a wrong diagnosis, a fair next step', () => {
  const c = cases.find((x) => x.dx.answer === 'dendrite');
  const good = perfect(c).get();
  assert.equal(judge(c, { ...good, seen: ['injection'] }).status, 'missed');
  assert.equal(judge(c, { ...good, seen: ['dendrite'] }).status, 'solved');
  assert.deepEqual(judge(c, { ...good, seen: ['dendrite'] }).missed, ['injection']);
  assert.equal(judge(c, { ...good, dx: 'ulcer' }).status, 'retry');
  assert.equal(judge(c, { ...good, plan: 'treat' }).status, 'solved');
  assert.equal(judge(c, { ...good, plan: 'treat' }).planBest, false);
  assert.equal(judge(c, { ...good, plan: 'routine' }).status, 'retry');
});

test('progress is saved as plain data and picked up again', () => {
  const c = cases[0];
  const run = perfect(c);
  const kept = JSON.parse(JSON.stringify(finish(null, run.result().status, run.get(), '2026-01-01')));
  assert.equal(statusOf(kept), 'solved');
  assert.deepEqual(createCase(c, kept.draft).result(), run.result());
  // Half done
  assert.equal(statusOf(undefined), 'new');
  assert.equal(statusOf({ draft: { stage: 'exam' } }), 'started');
  // A worse second try does not take the solved mark away
  assert.equal(statusOf(finish(kept, 'missed', run.get(), '2026-01-02')), 'solved');
  assert.equal(statusOf(finish(finish(null, 'missed', {}, ''), 'solved', {}, '')), 'solved');
});

test('next unknown case: new ones first, then unsolved ones, then none', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.equal(nextCase(list, {}), 'a');
  assert.equal(nextCase(list, { a: { best: 'solved' } }, 'a'), 'b');
  assert.equal(nextCase(list, { a: { best: 'solved' }, b: { status: 'missed' }, c: { best: 'solved' } }), 'b');
  assert.equal(nextCase(list, { a: { best: 'solved' }, b: { best: 'solved' }, c: { best: 'solved' } }), null);
});

test('the model note names every part, the eye, the assessment and the plan', () => {
  for (const c of cases) {
    const text = noteText(c, data.choices, data.diagnoses[c.dx.answer]);
    for (const w of ['Conjunctiva', 'Cornea', 'Anterior chamber', 'Iris', 'Lens', 'Assessment', 'Plan', `(${c.eye})`]) assert.ok(text.includes(w), `${c.id} ${w}`);
    assert.doesNotMatch(text, /undefined/);
  }
});

test('a case with something missed comes back a few days later', () => {
  const at = '2026-01-01T00:00:00Z';
  const later = (days) => Date.parse(at) + days * 864e5;
  for (const [status, missed] of [['missed', 0], ['retry', 0], ['solved', 1]]) {
    const r = finish(null, status, {}, at, missed);
    assert.equal(isDue(r, later(DUE_DAYS - 1)), false, status);
    assert.equal(isDue(r, later(DUE_DAYS)), true, status);
  }
  const clean = finish(null, 'solved', {}, at, 0);
  assert.equal(isDue(clean, later(30)), false);
  // Practising it again and getting everything clears it
  assert.equal(isDue(finish(finish(null, 'missed', {}, at, 1), 'solved', {}, at, 0), later(30)), false);
  assert.equal(isDue(undefined, later(30)), false);
});
