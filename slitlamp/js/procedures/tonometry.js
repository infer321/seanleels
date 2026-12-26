// Goldmann tonometry: the simulation, with no DOM. mm, mmHg. Sources and unsourced values are listed in data.js.
import { focalDepth, sag, EYE } from '../optics.js';

export const TIP_MM = 3.06; // flattened width at which grams × 10 = mmHg
export const IDEAL_MIRE = TIP_MM / 10; // the green band should be about a tenth of the flattened width
export const DYE = { little: 0.12, right: 0.3, lot: 0.6 }; // mm of green band (UNSOURCED for little and lot)
export const MIRE_GAIN = 10; // mmHg of error per mm of band away from ideal (UNSOURCED: only the direction is sourced)
export const PULSE_MMHG = 2; // peak to trough
export const PRESS_MM = 1; // how far the arm gives before it reaches its stop (UNSOURCED)
export const CENTER_MM = 0.2; // a tip this close to center counts as lined up (UNSOURCED)
export const SLIDE_MM = 1.5; // sliding this far while touching is an error (UNSOURCED)
export const TOLERANCE = 2; // mmHg that counts as a good reading (UNSOURCED)

/** A new patient: hidden pressure, and a tip that starts off center. */
export function newEye(rng = Math.random) {
  const off = () => (rng() < 0.5 ? -1 : 1) * (0.6 + Math.round(rng() * 6) / 10);
  return { iop: Math.round(8 + rng() * 26), aimX: off(), aimY: off() };
}

/** Where the tip is, from the joystick. push > 0 means it is against the cornea. */
export function contact(state) {
  const push = focalDepth(state.focus) - sag(Math.hypot(state.aimX, state.aimY), EYE.corneaRadiusFront);
  return { push, where: push < 0 ? 'off' : push > PRESS_MM ? 'over' : 'on' };
}

export const mireError = (width) => (width - IDEAL_MIRE) * MIRE_GAIN;
export const pulseAt = (iop, seconds, bpm = 60) => iop + (PULSE_MMHG / 2) * Math.sin((seconds * bpm * Math.PI) / 30);

/** Width of the flattened circle. Imbert-Fick: pressure = force / area, and the drum shows grams, so mmHg = drum × 10. */
export function flatWidth(drum, iop, mire = IDEAL_MIRE) {
  return TIP_MM * Math.sqrt(Math.max(0, drum * 10) / Math.max(1, iop + mireError(mire)));
}

/**
 * Gap between the inner edges of the two half circles, in mm. The prism shifts the halves apart by 3.06 mm.
 * Positive: apart (too little force). Zero: just touching. Negative: overlapping (too much force).
 * `offY` is how far the circle sits above or below the split. The split then cuts a shorter chord, so more force is needed.
 */
export function innerGap(drum, iop, mire = IDEAL_MIRE, offY = 0) {
  const r = flatWidth(drum, iop, mire) / 2;
  return TIP_MM - 2 * Math.sqrt(Math.max(0, r * r - offY * offY));
}

/** What the drum × 10 says when the inner edges just touch. */
export function readingAtTouch(iop, mire = IDEAL_MIRE, offY = 0) {
  return (iop + mireError(mire)) * (1 + (4 * offY * offY) / (TIP_MM * TIP_MM));
}

export const lampReady = (s) => s.filter === 3 && s.slitWidth >= 4 && s.illumAngle >= 40 && s.magIndex === 1;

/** Which way to move, in words: go toward the bigger half. */
export function alignHint(state) {
  const parts = [];
  if (Math.abs(state.aimY) > CENTER_MM) parts.push(state.aimY > 0 ? 'down' : 'up');
  if (Math.abs(state.aimX) > CENTER_MM) parts.push(state.aimX > 0 ? 'left' : 'right');
  return parts.join(' and ');
}

/** Score one reading. */
export function judge({ iop, entered, drum, mire = IDEAL_MIRE, offX = 0, offY = 0, slid = 0, where = 'on', stops = [] }) {
  const good = [];
  const fix = [];
  const diff = entered - iop;
  const close = Math.abs(diff) <= TOLERANCE;
  const gap = innerGap(drum, iop, mire, offY);
  if (close) good.push('Your reading is within 2 mmHg of the true pressure.');
  else fix.push(`You read ${Math.abs(Math.round(diff))} mmHg too ${diff > 0 ? 'high' : 'low'}.`);

  if (Math.abs(entered - drum * 10) > 1) fix.push(`The drum showed ${drum.toFixed(1)}. Multiply by 10 to get ${Math.round(drum * 10)} mmHg.`);
  else good.push('You read the drum and multiplied by 10.');

  if (where !== 'on') fix.push('The tip was not resting on the cornea properly when you read the drum.');
  if (Math.abs(gap) <= 0.16) good.push('The inner edges were just touching.');
  else fix.push(gap > 0 ? 'The inner edges were still apart. More force was needed.' : 'The half circles overlapped. Less force was needed.');

  const err = mireError(mire);
  if (err > 0.5) fix.push('The green bands were thick. Thick bands read too high. Pull back and dry the tip.');
  else if (err < -0.5) fix.push('The green bands were thin. Thin bands read too low. Ask for a few blinks, then repeat.');
  else good.push('The green bands had the right width.');

  if (Math.abs(offY) > CENTER_MM) fix.push('The halves were unequal in height. In this model that reads high. Move toward the bigger half.');
  else if (Math.abs(offX) > CENTER_MM) fix.push('The half circles were off to one side. Center them first.');
  else good.push('The tip was centered.');
  if (slid > SLIDE_MM) fix.push('You slid the tip across the cornea. That can scratch it. Pull back for big moves.');
  if (stops.includes('numb')) fix.push('You touched the cornea before the numbing drop.');
  if (stops.includes('over')) fix.push('You pushed in too far. Pull back until the half circles shrink.');
  return { passed: close && where === 'on' && slid <= SLIDE_MM, diff, good, fix };
}
