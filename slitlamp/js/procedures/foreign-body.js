// Corneal foreign body removal: the simulation, with no DOM. Depths in µm, places in mm from the pupil center.
import { EYE, focalDepth, sag, dofHalf, magOf, isOpticSection, beamCenter } from '../optics.js';

export const CORNEA_UM = EYE.corneaThickness * 1000;
export const STOP_UM = 300; // the simulator stops you here, a little over half way (UNSOURCED)
export const MAX_ANGLE = 25; // degrees from the corneal surface that still counts as tangential (UNSOURCED)
export const JUMP_UM = 250; // how far the tip would run on along its own line if the eye moved (UNSOURCED)
export const UNDER_UM = 60; // how much deeper than the particle still counts as "just under" (UNSOURCED)
export const NEAR_MM = 0.3; // tip this close to the edge of the particle counts as on it (UNSOURCED)
export const TRACE = 0.2; // share of rust that is fine to leave (UNSOURCED number; leaving a trace is sourced)
export const TOOLS = { needle: 'needle', spud: 'spud', swab: 'cotton swab' };

/** temporal is -1 (viewer's left, right eye) or +1. */
export function newCase(kind = 'shallow', temporal = -1, rng = Math.random) {
  return kind === 'deep'
    ? { kind, x: 0.3 * temporal, y: 0.2, r: 0.24, depth: 380 }
    : { kind, x: temporal * (2.4 + rng() * 0.5), y: -0.7 - rng() * 0.7, r: 0.22, depth: Math.round(90 + rng() * 40) };
}

/** Joystick depth that brings the particle into focus. */
export const focusFor = (c) => EYE.corneaThickness / 2 - (sag(Math.hypot(c.x, c.y), EYE.corneaRadiusFront) + c.depth / 2000);
export function particleFocused(state, c) {
  return Math.abs(focalDepth(state.focus) - focalDepth(focusFor(c))) <= dofHalf(magOf(state)) + 0.1 + 1e-9;
}
export const particleCentered = (state, c) => Math.hypot(state.aimX - c.x, state.aimY - c.y) <= 1;
export const found = (state, c) => particleFocused(state, c) && particleCentered(state, c) && state.magIndex >= 2;

/** A thin angled beam that crosses the particle shows how deep it sits. */
export function depthSeen(state, c) {
  const d = sag(Math.hypot(c.x, c.y), EYE.corneaRadiusFront);
  return (
    isOpticSection(state) && Math.abs(state.illumAngle) >= 30 && particleFocused(state, c) &&
    Math.abs(beamCenter(d, state, c.y) - c.x) <= c.r + 0.25 && Math.abs(state.aimY - c.y) <= state.slitHeight / 2
  );
}

/** The deepest the tip could get if the eye moved now. A flat tool skims; a steep one digs. */
export const reach = (depth, angle) => depth + JUMP_UM * Math.sin((angle * Math.PI) / 180);

/** Share of the cornea, 0 to 100. */
export const percentDeep = (um) => Math.round((100 * um) / CORNEA_UM);

/** Is this pose already dangerous? */
export const mustStop = (pose) => pose.depth > 0 && reach(pose.depth, pose.angle) >= STOP_UM;

/** Try to flick the particle out. pose: {x, y, angle, depth, side}. side is +1 when the tool comes from the temporal side. */
export function tryLift(c, tool, pose, focused) {
  const say = (code, text, stop = false) => ({ ok: code === 'out', code, text, stop });
  if (mustStop(pose)) return say('stop', 'Stop. The tip is too steep or too deep and could go through the cornea.', true);
  if (!focused) return say('focus', 'The tip is out of focus, so you can’t judge it. Focus on the particle first.');
  if (pose.side < 0) return say('side', 'The tool crosses the line of sight. Come in from the temporal side.');
  if (tool === 'swab') return say('swab', 'The particle is stuck in the cornea. A swab only rubs off the surface around it.');
  if (Math.hypot(pose.x - c.x, pose.y - c.y) > c.r + NEAR_MM) return say('miss', 'The tip is not at the particle. Bring it to the edge.');
  if (pose.angle > MAX_ANGLE) return say('steep', 'Too steep. Lay the tool flatter, along the surface.');
  if (pose.depth < c.depth) return say('shallow', 'The tip slid over the top. Go just under the particle.');
  if (pose.depth > c.depth + UNDER_UM) return say('dig', 'You are digging into healthy cornea. Come up a little.');
  return say('out', 'The particle is out. A brown ring of rust is left behind.');
}

/** One pass over the rust. Each pass takes some rust and some cornea (both rates UNSOURCED). */
export function rustPass({ rust, bed, extra = 0 }) {
  const next = { rust: rust * 0.55, bed: bed + 25, extra: extra + (rust <= TRACE ? 1 : 0) };
  return { ...next, stop: next.bed >= STOP_UM };
}

export const AFTERCARE = [
  { id: 'antibiotic', text: 'Antibiotic drops or ointment', yes: true, why: 'An antibiotic covers the open surface until it heals.' },
  { id: 'review', text: 'See the eye again in about 24 hours', yes: true, why: 'A check at about 24 hours looks for healing, infection and leftover rust.' },
  { id: 'numb', text: 'Numbing drops to use at home', yes: false, why: 'Do not send numbing drops home.' },
  { id: 'steroid', text: 'Steroid drops from a non-specialist', yes: false, why: 'Steroid drops are not a routine first treatment here.' },
];

/** Compare ticked boxes with the right ones. Used by all multiple-answer questions. */
export function scoreTicks(options, ticked) {
  const wrong = options.filter((o) => o.yes !== ticked.includes(o.id));
  return { right: wrong.length === 0, wrong };
}

export const LABELS = {
  stop: 'The tool got too steep or too deep.',
  focus: 'You used the tool while it was out of focus.',
  side: 'The tool crossed the line of sight.',
  swab: 'A swab does not lift a stuck particle.',
  miss: 'You flicked before the tip reached the particle.',
  steep: 'The tool was too steep.',
  shallow: 'The tip slid over the top.',
  dig: 'The tip went deeper than it needed to.',
  removeDeep: 'You chose to remove a deep, central particle. That one goes to an eye surgeon.',
  overRust: 'You kept scraping after only a trace of rust was left.',
  numb: 'You went on before the numbing drop.',
  dye: 'You misread the dye check the first time.',
  aftercare: 'The aftercare list needed a second try.',
};

export function summarize(c, errors, { rust = 0 } = {}) {
  const good = [];
  const has = (k) => errors.includes(k);
  if (c.kind === 'deep') {
    if (!has('removeDeep')) good.push('You saw that it was deep and central, and you referred it.');
    good.push('You left it in place. That is the safe choice here.');
  } else {
    if (!has('focus')) good.push('You kept the tip in focus.');
    if (!has('steep') && !has('stop')) good.push('You kept the tool flat to the cornea.');
    if (!has('dig') && !has('stop')) good.push('You went no deeper than you had to.');
    if (!has('overRust')) good.push(rust > TRACE ? 'You left the rest of the rust for the next visit. That is allowed.' : 'You stopped when only a trace of rust was left.');
    if (!has('dye')) good.push('You checked for a leak with dye.');
  }
  if (!has('aftercare') && c.kind !== 'deep') good.push('You knew the aftercare.');
  return { passed: !has('stop') && !has('removeDeep'), good, fix: [...new Set(errors)].map((k) => LABELS[k]).filter(Boolean) };
}
