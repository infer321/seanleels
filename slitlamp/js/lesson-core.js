// Lesson logic with no page in it: which steps are done, which are blocked, and what to say. lessons.js draws it.
import { MAG_STEPS, inFocus } from './optics.js';

const NAMES = {
  magIndex: 'Magnification',
  illumAngle: 'The angle',
  slitWidth: 'The slit width',
  slitHeight: 'The slit height',
};

function fmt(key, v) {
  if (key === 'magIndex') return `${MAG_STEPS[v]}×`;
  if (key === 'illumAngle') return `${Math.round(v)}°`;
  return `${Number(v).toFixed(2)} mm`;
}

function rangeText(key, r) {
  if (key === 'magIndex') return `${MAG_STEPS[r.min ?? 0]}× to ${MAG_STEPS[r.max ?? MAG_STEPS.length - 1]}×`;
  const u = key === 'illumAngle' ? '°' : ' mm';
  if (r.min != null && r.max != null) return `${r.min}${u} to ${r.max}${u}`;
  if (r.max != null) return `${r.max}${u} or less`;
  return `${r.min}${u} or more`;
}

/** Returns null if the state passes, or a sentence saying what is off. */
export function failure(check, state) {
  for (const [key, r] of Object.entries(check)) {
    if (key === 'inFocus') {
      if (!inFocus(state, r)) return `The ${r} is out of focus.`;
      continue;
    }
    const v = state[key];
    if ((r.min != null && v < r.min) || (r.max != null && v > r.max)) {
      return `${NAMES[key]} is now ${fmt(key, v)}; this step needs ${rangeText(key, r)}.`;
    }
  }
  return null;
}

export function createProgress(steps) {
  const done = steps.map(() => false);
  let sawCollapse = false;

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
      .map((j) => ({ index: j, why: failure(steps[j].check, state) }))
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
        if (!sawCollapse && state.illumAngle <= step.collapseMax) {
          sawCollapse = true;
          said.push(step.hintAfter);
        }
        if (!sawCollapse || failure(step.restore, state)) break;
      } else {
        if (!step.check || failure(step.check, state)) break;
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
    return said.join(' ');
  }

  /** Marks a quiz step as answered correctly, if the setup it depends on still holds. */
  function answer(state) {
    const i = current();
    const [undone] = broken(state);
    if (undone) return { passed: false, say: blockedText(undone) };
    done[i] = true;
    const more = evaluate(state);
    return { passed: true, say: `${steps[i].done} ${more || next()}`.trim() };
  }

  /** Control values that meet the current step and the earlier ones it depends on. */
  function solution() {
    const i = current();
    // Aim back at the pupil with no filter, so the lesson's targets show what they should
    const patch = { aimX: 0, aimY: 0, filter: 0 };
    for (const j of needed(i)) Object.assign(patch, steps[j].target);
    Object.assign(patch, steps[i].target);
    if (steps[i].type === 'collapse') patch.illumAngle = sawCollapse ? 45 : 0;
    return patch;
  }

  function restart() {
    done.fill(false);
    sawCollapse = false;
  }

  return { current, broken, evaluate, answer, solution, restart, isDone: (i) => done[i], sawCollapse: () => sawCollapse };
}
