// Lesson logic with no page in it: which steps are done, which are blocked, and what to say. lessons.js draws it.
import * as optics from './optics.js';

const { MAG_STEPS, EYE, FILTERS, inFocus, sag, focalDepth, dofHalf } = optics;

/** The lessons in teaching order. Each is lessons/<id>.json. */
export const ORDER = ['setup-and-find', 'optic-section', 'parallelepiped', 'cells-and-flare', 'van-herick', 'fluorescein', 'lens', 'full-exam'];

const NAMES = {
  magIndex: 'Magnification',
  illumAngle: 'The angle',
  slitWidth: 'The slit width',
  slitHeight: 'The slit height',
  brightness: 'The brightness',
  filter: 'The filter',
  aimX: 'The aim',
  aimY: 'The aim',
};
const SIDES = { aimX: ['left', 'right'], aimY: ['below', 'above'] };

// Aim is a position, so it reads as a side: "3.0 mm below the pupil center"
function place(key, v) {
  if (Math.abs(v) < 0.05) return 'at the pupil center';
  const side = SIDES[key][v > 0 ? 1 : 0];
  return `${Math.abs(v).toFixed(1)} mm ${key === 'aimX' ? `to the ${side} of` : side} the pupil center`;
}

function fmt(key, v) {
  if (key === 'magIndex') return `${MAG_STEPS[v]}×`;
  if (key === 'illumAngle') return `${Math.round(Math.abs(v))}°`;
  if (key === 'brightness') return `${Math.round(v * 100)}%`;
  if (key === 'filter') return FILTERS[v].name.toLowerCase();
  if (SIDES[key]) return place(key, v);
  return `${Number(v).toFixed(2)} mm`;
}

function rangeText(key, r) {
  if (key === 'magIndex') {
    const [lo, hi] = [MAG_STEPS[r.min ?? 0], MAG_STEPS[r.max ?? MAG_STEPS.length - 1]];
    return lo === hi ? `${lo}×` : `${lo}× to ${hi}×`;
  }
  if (key === 'filter') return FILTERS[r.min ?? r.max].name.toLowerCase();
  if (key === 'brightness') return `${Math.round(r.min * 100)}% or more`;
  if (SIDES[key]) {
    if (r.min != null && r.max != null) {
      if (r.min < 0 && r.max > 0) return `the middle, within ${Math.max(-r.min, r.max)} mm`;
      const near = Math.min(Math.abs(r.min), Math.abs(r.max));
      const far = Math.max(Math.abs(r.min), Math.abs(r.max));
      return `${near} to ${far} mm ${key === 'aimX' ? 'to the ' : ''}${SIDES[key][r.min >= 0 ? 1 : 0]}`;
    }
    const v = r.max ?? r.min;
    return `${Math.abs(v)} mm or more ${key === 'aimX' ? 'to the ' : ''}${SIDES[key][r.min != null ? 1 : 0]}`;
  }
  const u = key === 'illumAngle' ? '°' : ' mm';
  if (r.min != null && r.max != null) return `${r.min}${u} to ${r.max}${u}`;
  if (r.max != null) return `${r.max}${u} or less`;
  return `${r.min}${u} or more`;
}

/** Is the plane of focus on this part, where the lamp is aimed? The cornea and the lens front are judged by optics.inFocus. */
export function focusOn(state, where) {
  const off = Math.min(Math.hypot(state.aimX || 0, state.aimY || 0), EYE.irisRadius);
  const f = focalDepth(state.focus);
  const slack = dofHalf(MAG_STEPS[state.magIndex]) + 0.1;
  if (where === 'chamber') {
    const back = optics.corneaBackAt ? optics.corneaBackAt(off) : EYE.corneaThickness + sag(off, EYE.corneaRadiusBack);
    return f > back + 0.3 && f < EYE.chamberDepth + sag(off, EYE.lensRadiusFront) - 0.1;
  }
  const depth = where === 'iris' ? (optics.irisDepthAt ? optics.irisDepthAt(off) : EYE.irisDepth) : EYE.limbusDepth;
  return Math.abs(f - depth) <= slack;
}

const PLACE_NAMES = { chamber: 'space between the cornea and the lens', iris: 'iris', white: 'white of the eye' };

/**
 * Returns null if the state passes, or a sentence saying what is off.
 * `ctx` is what the controls don't hold: {flags, sees(id)}, where sees says whether a sign can be seen with the lamp as it is.
 */
export function failure(check, state, ctx = {}) {
  for (const [key, r] of Object.entries(check)) {
    if (key === 'inFocus') {
      if (!inFocus(state, r)) return `The ${r} is out of focus.`;
    } else if (key === 'focusOn') {
      if (!focusOn(state, r)) return `The focus is not on the ${PLACE_NAMES[r]}.`;
    } else if (key === 'dye') {
      if (!!ctx.flags?.dye !== r) return r ? 'There is no dye in the eye.' : 'There is still dye in the eye.';
    } else if (key === 'lightFrom') {
      // Temporal is the viewer's left for a right eye, and the viewer's right for a left eye
      const temporal = ctx.flags?.eye === 'OS' ? -1 : 1;
      if (Math.sign(state.illumAngle) !== (r === 'temporal' ? temporal : -temporal)) return `The light is not coming from the ${r} side.`;
    } else if (key === 'sees') {
      if (!ctx.sees?.(r)) return 'You cannot see the sign with the lamp set this way.';
    } else {
      // The arm swings to either side. How far it is from the microscope is what matters
      const v = key === 'illumAngle' ? Math.abs(state[key]) : state[key];
      if ((r.min != null && v < r.min) || (r.max != null && v > r.max)) {
        return `${NAMES[key]} is now ${fmt(key, v)}; this step needs ${rangeText(key, r)}.`;
      }
    }
  }
  return null;
}

export const isQuestion = (step) => step?.type === 'quiz' || step?.type === 'choice';

/** Marks an answer: null if right, or what to say. `given` is a value for a choice, or {marker: value} for matching. */
export function grade(step, given) {
  if (step.type === 'choice') {
    if (!given) return 'Pick an answer first.';
    if (given === step.answer) return null;
    return `Not yet. ${step.options.find((o) => o.value === given)?.why || step.hint}`;
  }
  const wrong = step.markers.filter((m) => given[m.id] !== m.answer).map((m) => m.id);
  return wrong.length ? `Not yet: check marker${wrong.length > 1 ? 's' : ''} ${wrong.join(', ')}. ${step.hint}` : null;
}

/** The signs on the eye at step i: the last ones a step (or the lesson) put there. */
export function sceneAt(lesson, i) {
  for (let j = Math.min(i, lesson.steps.length - 1); j >= 0; j--) if (lesson.steps[j].scene) return lesson.steps[j].scene;
  return lesson.scene || [];
}

/** Which lesson to do next: the first one not done, in teaching order, or null. */
export const nextUndone = (done, order = ORDER) => order.find((id) => !done?.[id]?.done) || null;

/** `context()` gives {flags, sees} at the moment of judging. */
export function createProgress(steps, context = () => ({})) {
  const done = steps.map(() => false);
  let sawCollapse = false;
  const fails = (check, state) => failure(check, state, context());

  const current = () => {
    const i = done.indexOf(false);
    return i === -1 ? steps.length : i;
  };

  // The earlier steps that step i depends on: the ones it lists, or every setup step before it
  const needed = (i) =>
    steps.map((s, j) => j).filter((j) => j < i && (steps[i]?.requires ? steps[i].requires.includes(steps[j].id) : steps[j].setup));

  /** Earlier steps the current one depends on that have since been undone. */
  function broken(state) {
    const i = current();
    if (i >= steps.length) return [];
    return needed(i)
      .filter((j) => steps[j].check)
      .map((j) => ({ index: j, why: fails(steps[j].check, state) }))
      .filter((b) => b.why);
  }

  const next = () => (current() < steps.length ? '' : 'Lesson complete.'); // the page shows the next step right below
  const blockedText = (b) => `Almost. Step ${b.index + 1} has changed: ${b.why}`;

  /** Judges a settled state. Steps already met complete together. Returns what to announce, or ''. */
  function evaluate(state) {
    const said = [];
    let advanced = false;
    while (current() < steps.length) {
      const i = current();
      const step = steps[i];
      const [undone] = broken(state);
      if (step.type === 'collapse') {
        if (undone) break;
        if (!sawCollapse && Math.abs(state.illumAngle) <= step.collapseMax) {
          sawCollapse = true;
          said.push(step.hintAfter);
        }
        if (!sawCollapse || fails(step.restore, state)) break;
      } else {
        if (isQuestion(step) || !step.check || fails(step.check, state)) break; // a question waits for its answer
        if (undone) {
          said.push(blockedText(undone));
          break;
        }
      }
      done[i] = true;
      advanced = true;
      said.push(step.done);
    }
    if (advanced) said.push(next());
    return said.filter(Boolean).join(' ');
  }

  /** Marks a question as answered correctly, if the setup it depends on still holds. */
  function answer(state) {
    const i = current();
    const step = steps[i];
    const [undone] = broken(state);
    if (undone) return { passed: false, say: blockedText(undone) };
    const own = step.check && fails(step.check, state);
    if (own) return { passed: false, say: `Almost. ${own}` };
    done[i] = true;
    const more = evaluate(state);
    return { passed: true, say: `${step.done} ${more || next()}`.trim() };
  }

  /** Control values that meet the current step and the earlier ones it depends on. */
  function solution() {
    const i = current();
    // Aim back at the pupil with no filter, so the lesson's targets show what they should
    const patch = { aimX: 0, aimY: 0, filter: 0 };
    for (const k of steps[i].keep || []) delete patch[k]; // the aim is what this lesson is about, so leave it where it is
    for (const j of needed(i)) Object.assign(patch, steps[j].target);
    Object.assign(patch, steps[i].target);
    if (steps[i].type === 'collapse') patch.illumAngle = sawCollapse ? 45 : 0;
    return patch;
  }

  /** What else has to be true for the current step: {dye: true} once the dye is in. */
  function solutionFlags() {
    const i = current();
    return Object.assign({}, ...needed(i).map((j) => steps[j].flags), steps[i].flags);
  }

  /** Goes back to where the learner left off: the first `n` steps are done. Returns the lamp settings and flags those steps left. */
  function resume(n) {
    done.fill(false).fill(true, 0, n);
    const before = needed(n).map((j) => steps[j]);
    return { patch: Object.assign({}, ...before.map((s) => s.target)), flags: Object.assign({}, ...steps.slice(0, n).map((s) => s.flags)) };
  }

  function restart() {
    done.fill(false);
    sawCollapse = false;
  }

  return { current, broken, evaluate, answer, solution, solutionFlags, resume, restart, isDone: (i) => done[i], sawCollapse: () => sawCollapse };
}
