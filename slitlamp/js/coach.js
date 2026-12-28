// The coach: one line under the eye that says what is off and which way to move. Pure functions, no page in here.
// It never has rules of its own. It takes the test that decides (a lesson step, or whether a sign can be seen) and one lamp setting that passes it.
import { EYE, FILTERS, FOCUS_MARGIN, MAG_STEPS, dofHalf, focalDepth, magOf } from './optics.js';
import { focusBand } from './lesson-core.js';

// The order to fix things in: enough light, find the spot, set the beam, and focus last, because everything before it can change the focus.
// One exception: a blurry view is brought into focus before it is magnified (see focusFirst)
const ORDER = ['brightness', 'filter', 'slitTurn', 'slitTilt', 'aimX', 'aimY', 'magIndex', 'illumAngle', 'slitWidth', 'slitHeight', 'focus'];
// Closer than this to passing, and it says "a little" (teaching defaults, not clinical values). The drum and the filter click, so they never are
const LITTLE = { slitTurn: 15, slitTilt: 5, aimX: 0.7, aimY: 0.7, illumAngle: 8, slitWidth: 0.3, slitHeight: 1, focus: 0.5, brightness: 0.15 };

/** The joystick position that focuses on a place where this lamp is aimed. */
export function focusFor(state, place) {
  const { min, max } = focusBand(state, place);
  return EYE.corneaThickness / 2 - (min + max) / 2;
}

/**
 * The fewest controls to change, in the order to fix them: [{key, from, to, goal, up, gap}], or null when even `target` doesn't pass.
 * `passes(state)` is the test. `target` holds settings that pass it. `place` is what has to be sharp, so the focus can follow the aim.
 */
export function changes(state, target, passes, place = null) {
  if (passes(state)) return [];
  const refocus = (s) => (place ? { ...s, focus: focusFor(s, place) } : s);
  let goal = { ...state, ...target };
  // The light can come from either side, unless the test says otherwise. Don't send it across for nothing
  const mirrored = { ...goal, illumAngle: -goal.illumAngle };
  if (goal.illumAngle * state.illumAngle < 0 && passes(mirrored)) goal = mirrored;
  if (!passes(goal)) return null;
  if (passes(refocus(goal))) goal = refocus(goal);
  else place = null;

  const keys = [];
  for (const key of ORDER) {
    if (state[key] === goal[key]) continue;
    const kept = { ...goal, [key]: state[key] };
    const next = key === 'focus' ? kept : refocus(kept);
    if (passes(next)) goal = next; // this one is fine where the learner has it
    else keys.push(key);
  }
  return focusFirst(keys, state, goal).map((key) => {
    // `to` is the nearest setting that would do, so "a little" means a little
    let [bad, good] = [state[key], goal[key]];
    const up = good > bad;
    const change = { key, from: bad, goal: good, up };
    if (key === 'filter') return { ...change, to: good, gap: 1 };
    if (key === 'magIndex') {
      let v = bad;
      do v += up ? 1 : -1; while (v !== good && !passes({ ...goal, magIndex: v }));
      return { ...change, to: v, gap: Math.abs(v - bad) };
    }
    for (let i = 0; i < 16; i++) {
      const mid = (bad + good) / 2;
      if (passes({ ...goal, [key]: mid })) good = mid;
      else bad = mid;
    }
    return { ...change, to: good, gap: Math.abs(good - state[key]) };
  });
}

/** At a real lamp you find the focus at low power, then magnify. Turning up a blurry view only makes a bigger blur. */
function focusFirst(keys, state, goal) {
  if (!keys.includes('focus') || !keys.includes('magIndex') || goal.magIndex < state.magIndex) return keys;
  const blurry = Math.abs(goal.focus - state.focus) > dofHalf(magOf(state)) + FOCUS_MARGIN;
  return blurry ? keys.filter((k) => k !== 'focus').flatMap((k) => (k === 'magIndex' ? ['focus', k] : [k])) : keys;
}

/** The part of the lamp that each control is worked with (see levers.js), so the lit part and the dial can match what the coach says. */
export const PART = {
  brightness: 'brightness', filter: 'filter', slitTurn: 'swivel', slitTilt: 'incline', aimX: 'joystick', aimY: 'twist', magIndex: 'mag',
  illumAngle: 'angle', slitWidth: 'width', slitHeight: 'height', focus: 'joystick',
};

const SHARP = { cornea: 'cornea', lens: 'front of the lens', lensBack: 'back of the lens', iris: 'iris', white: 'white of the eye' };
const filterName = (v) => (v === 0 ? 'open' : FILTERS[v].name.toLowerCase());

/** What is off, then what to do about it. */
export function line(change, state, place = null) {
  const { key, to, up, gap } = change;
  const little = gap <= LITTLE[key] ? ' a little' : '';
  switch (key) {
    case 'brightness': return up ? `The light is too dim. Turn the brightness up${little}.` : `The light is too bright. Turn the brightness down${little}.`;
    case 'slitTurn': return to ? `Turn the slit to ${Math.abs(to)}° with the top to your ${to > 0 ? 'right' : 'left'}.` : 'The slit is turned. Turn it back upright.';
    case 'slitTilt': return to ? `Tip the light to ${to}°.` : 'The light is tipped. Set the tilt back to zero.';
    case 'filter': return `This needs a different light. Turn the filter to ${filterName(to)}.`;
    case 'aimX': return up ? `You are too far left. Push the joystick right${little}.` : `You are too far right. Push the joystick left${little}.`;
    case 'aimY': return up ? `You are too low. Turn the joystick ring up${little}.` : `You are too high. Turn the joystick ring down${little}.`;
    case 'magIndex': return up ? `You need a closer look. Turn the magnification up to ${MAG_STEPS[to]}×.` : `You are in too close. Turn the magnification down to ${MAG_STEPS[to]}×.`;
    case 'illumAngle':
      if (state.illumAngle * to < 0) return `The light is on the wrong side. Swing the light arm to your ${to > 0 ? 'left' : 'right'}.`;
      return Math.abs(to) > Math.abs(state.illumAngle) ? `The light is too close to the microscope. Swing the light arm out${little}.` : `The light is too far to the side. Swing the light arm in${little}.`;
    case 'slitWidth': return up ? `The beam is too thin. Open the slit${little}.` : `The beam is too wide. Narrow the slit${little}.`;
    case 'slitHeight': return up ? `The beam is too short. Make it${little} taller.` : `The beam is too tall. Make it${little} shorter.`;
    default: {
      const see = SHARP[place] ? `The ${SHARP[place]} is blurry.` : `You are focused ${up ? 'too deep' : 'too shallow'}.`;
      return up ? `${see} Pull the joystick back${little}.` : `${see} Push the joystick in${little}.`;
    }
  }
}

/** One line: the first thing to fix, `done` when nothing is, or '' when it has nothing true to say. */
export function advise(state, target, passes, { place = null, done = '', onFirst } = {}) {
  const list = changes(state, target, passes, place);
  if (!list) return '';
  if (list.length) onFirst?.(PART[list[0].key]);
  return list.length ? line(list[0], state, place) : done;
}

// Free practice on a healthy eye: the pupil in the middle and something sharp

const CENTERED = 1; // mm from the middle of the pupil that still counts as centered (a teaching default)

/** `onFirst` hears which part of the lamp the line is about, for the arrow. */
export function adviseHealthy(state, onFirst) {
  const centered = { ...state, aimX: 0, aimY: 0 };
  // Whichever is nearer to where the focus is now: nobody has said which one to look at
  const f = focalDepth(state.focus);
  const off = (place) => {
    const { min, max } = focusBand(centered, place);
    return Math.max(min - f, f - max, 0);
  };
  const place = ['cornea', 'lens', 'lensBack'].reduce((a, b) => (off(b) < off(a) ? b : a));
  const passes = (s) => {
    const { min, max } = focusBand(s, place);
    const at = focalDepth(s.focus);
    return s.brightness >= 0.2 && Math.abs(s.aimX) <= CENTERED && Math.abs(s.aimY) <= CENTERED && at >= min - 1e-9 && at <= max + 1e-9;
  };
  return advise(state, { aimX: 0, aimY: 0, brightness: 1, focus: focusFor(centered, place) }, passes, { place, onFirst, done: `Centered, and the ${SHARP[place]} is sharp.` });
}

// Signs: in Free practice, and in the feedback after a case

/** What has to change to see a sign. `how` is howToSee(id). Dye comes first, because nothing else helps without it. */
export function changesForSign(id, state, flags, isVisible, how) {
  if (isVisible(id, state, flags)) return [];
  const withDye = { ...flags, dye: flags.dye || !!how.dye };
  const list = changes(state, how.setup, (s) => isVisible(id, s, withDye));
  if (!list) return null;
  return withDye.dye !== !!flags.dye ? [{ key: 'dye' }, ...list] : list;
}

export function adviseSign(id, state, flags, isVisible, how, onFirst) {
  const list = changesForSign(id, state, flags, isVisible, how);
  if (!list) return '';
  if (list.length) onFirst?.(PART[list[0].key]); // dye is not a part of the lamp, so it gets no arrow
  if (!list.length) return 'Got it. It is in view.';
  return list[0].key === 'dye' ? 'There is no dye in the eye. Add fluorescein.' : line(list[0], state);
}

const LACK = {
  dye: () => 'fluorescein dye',
  brightness: (c) => (c.up ? 'more light' : 'less light'),
  slitTurn: (c) => (c.to ? 'a turned slit' : 'an upright slit'),
  slitTilt: (c) => (c.to ? 'a tipped light' : 'the light level'),
  filter: (c) => (c.to === 0 ? 'the filter open' : `the ${filterName(c.to)} filter`),
  aimX: (c) => `the lamp farther ${c.up ? 'right' : 'left'}`,
  aimY: (c) => `the lamp ${c.up ? 'higher' : 'lower'}`,
  magIndex: (c) => `${c.up ? 'more' : 'less'} magnification (${MAG_STEPS[c.to]}×)`,
  illumAngle: (c) => (c.from * c.to < 0 ? 'the light from the other side' : Math.abs(c.to) > Math.abs(c.from) ? 'the light farther to the side' : 'the light closer to the microscope'),
  slitWidth: (c) => (c.up ? 'a wider beam' : 'a thinner beam'),
  slitHeight: (c) => (c.up ? 'a taller beam' : 'a shorter beam'),
  focus: (c) => (c.up ? 'a shallower focus' : 'a deeper focus'),
};
const CLOSE = 3; // more things off than this, and it wasn't a near miss
// Off by more than this, or with the light on the wrong side, and it wasn't near either (teaching defaults, not clinical values)
const FAR = { slitTurn: 30, slitTilt: 10, aimX: 2, aimY: 2, focus: 1.5, illumAngle: 20, slitWidth: 2, slitHeight: 3, magIndex: 1, brightness: 0.4 };
const far = (c) => c.gap > FAR[c.key] || (c.key === 'illumAngle' && c.from * c.to < 0);

/** For the feedback after a case: what the closest look at a missed sign still lacked. `list` is from changesForSign. */
export function whyMissed(list) {
  if (list === null) return ''; // no record of the closest look
  if (!list?.length || list.length > CLOSE) return 'The lamp was never close to the settings that show it.';
  const parts = list.map((c) => LACK[c.key](c));
  const all = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return `${list.some(far) ? '' : 'You were close. '}Your best look still needed ${all}.`;
}
