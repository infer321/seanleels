// Can the learner really see this sign with the lamp set like this? And how should the lamp be set? Pure functions.
import { EYE, MAG_STEPS, magOf, focalDepth, dofHalf, beamCenter, inBeam, fieldOfView, sag, clamp, lensBackAt } from '../optics.js';
import { paramsOf, eyePatch, nasalSide, hyphemaHeight, corneaFront, corneaBack, redReflex, RETRO_ANGLE, DILATED } from './model.js';

const FOCUS_MARGIN = 0.1; // the same softness optics.inFocus lets through
const WHITE = (state) => Math.round(state.filter) <= 1; // open or grey
const BLUE = (state) => Math.round(state.filter) === 3;
const mag = (n) => MAG_STEPS.indexOf(n);

const sharp = (state, depth, slack = 0) => Math.abs(depth - focalDepth(state.focus)) <= dofHalf(magOf(state)) + FOCUS_MARGIN + slack + 1e-9;

/** Does the beam, at this depth, cover a fair part of the sign, and is it inside the field of view? */
function lit(state, { x, y, r, depth }) {
  const at = inBeam(x, y, depth, state);
  const dx = Math.abs(at.across);
  const dy = Math.abs(at.along);
  if (dx > state.slitWidth / 2 + r * 0.6 || dy > state.slitHeight / 2 + r * 0.6) return false;
  return Math.hypot(x - (state.aimX || 0), y - (state.aimY || 0)) <= fieldOfView(magOf(state)) / 2 + r * 0.3;
}

const bright = (state, min) => (state.brightness ?? 1) >= min;

const cornealSign = (state, p, r, slack = 0) => {
  const off = Math.hypot(p.x, p.y);
  const at = Math.hypot(state.aimX || 0, state.aimY || 0);
  // The view draws the cornea at the focus of the spot the lamp is aimed at, so that is where it has to be sharp
  return at <= EYE.irisRadius && sharp(state, corneaFront(at) + EYE.corneaThickness / 2, slack) && lit(state, { ...p, r, depth: corneaFront(off) });
};

const lensAt = (state, eye) => {
  const at = Math.hypot(state.aimX || 0, state.aimY || 0);
  return at <= eye.pupilRadius && sharp(state, eye.chamberDepth + sag(at, EYE.lensRadiusFront));
};

/** Is the focus anywhere from the front of the lens to `depth`? The center of the lens is thick, so any of it will do. */
const lensDownTo = (state, eye, depth) => {
  const f = focalDepth(state.focus);
  return Math.hypot(state.aimX || 0, state.aimY || 0) <= eye.pupilRadius && f > eye.chamberDepth && f <= depth + 1e-9;
};

/** Is the back of the lens sharp where the lamp is aimed? It is 4 mm behind the front, so one focus never shows both. */
const lensBack = (state, eye) => {
  const at = Math.hypot(state.aimX || 0, state.aimY || 0);
  return at <= eye.pupilRadius && sharp(state, lensBackAt(at));
};

// A chamber sign needs a short, narrow beam from the side. AAO: 45 to 60 degrees at 16x to 20x. SUN: 1 mm by 1 mm. The room allowed around that is UNSOURCED.
function chamberBeam(state) {
  const angle = Math.abs(state.illumAngle);
  if (!WHITE(state) || Math.round(state.filter) !== 0 || !bright(state, 0.6) || angle < 30) return false;
  if (state.slitWidth < 0.3 || state.slitWidth > 1.5 || state.slitHeight > 3) return false;
  const f = focalDepth(state.focus);
  // In front of the lens and against the dark pupil
  return f >= 2.9 && f <= 3.9 && Math.hypot(state.aimX || 0, state.aimY || 0) < 1.6 && Math.abs(beamCenter(3.3, state)) < 1.8;
}

const layerSign = (state, height) => {
  const top = -EYE.irisRadius + height;
  const y = (Math.max(-EYE.irisRadius, -5.5) + Math.min(top, EYE.irisRadius)) / 2;
  const depth = 3.4;
  return WHITE(state) && bright(state, 0.2) && sharp(state, depth, 0.7) && lit(state, { x: 0, y, r: Math.max(0.5, height / 2), depth });
};

const CHECKS = {
  abrasion: (s, p, flags) => BLUE(s) && !!flags.dye && magOf(s) >= 9.5 && bright(s, 0.3) && cornealSign(s, p, p.size / 2),
  dendrite: (s, p, flags) => BLUE(s) && !!flags.dye && magOf(s) >= 9.5 && bright(s, 0.3) && cornealSign(s, p, p.size / 2),
  foreignBody: (s, p) => WHITE(s) && magOf(s) >= 9.5 && bright(s, 0.2) && cornealSign(s, p, p.size),
  ulcer: (s, p, flags) => (WHITE(s) || (BLUE(s) && !!flags.dye)) && magOf(s) >= 9.5 && bright(s, 0.2) && cornealSign(s, p, p.size / 2, 0.1),
  kp: (s, p) => WHITE(s) && magOf(s) >= 15.5 && bright(s, 0.3) && cornealSign(s, p, 1),
  cells: (s, p) => p.grade > 0 && magOf(s) >= 15.5 && chamberBeam(s),
  flare: (s, p) => p.grade > 0 && magOf(s) >= 9.5 && chamberBeam(s),
  hypopyon: (s, p) => layerSign(s, p.size),
  hyphema: (s, p) => layerSign(s, hyphemaHeight(p)),
  narrowAngle: (s, p, flags) => {
    const x = s.aimX || 0;
    const at = Math.hypot(x, s.aimY || 0);
    const steep = Math.abs(s.illumAngle) >= 55 && Math.sign(s.illumAngle) === -Math.sign(x); // light from the side of that limbus
    return WHITE(s) && bright(s, 0.3) && steep && s.slitWidth <= 0.3 && at >= 4.6 && at <= 5.9 && Math.abs(s.aimY || 0) <= 1.5
      && sharp(s, corneaFront(at) + EYE.corneaThickness / 2, 0.4);
  },
  nuclear: (s, p, flags, eye) => {
    const depth = eye.chamberDepth + EYE.lensThickness / 2;
    const angle = Math.abs(s.illumAngle);
    return p.grade > 0 && Math.round(s.filter) === 0 && bright(s, 0.4) && magOf(s) >= 9.5 && angle >= 15 && angle <= 50 && s.slitWidth <= 1.5
      && (lensAt(s, eye) || lensDownTo(s, eye, depth)) && lit(s, { x: 0, y: 0, r: 2, depth }) && Math.abs(beamCenter(depth, s)) < eye.pupilRadius;
  },
  cortical: (s, p, flags, eye) => {
    if (!WHITE(s) || magOf(s) < 9.5 || !lensAt(s, eye)) return false;
    if (redReflex(s, eye.pupilRadius) > 0.4 && bright(s, 0.4)) return true;
    // In direct light the spokes near the pupil edge have to be in the beam
    const at = Math.hypot(beamCenter(eye.chamberDepth + 0.4, s), s.aimY || 0) + Math.min(s.slitWidth, s.slitHeight) / 2;
    return bright(s, 0.4) && at > 1.7 && at < eye.pupilRadius + 1;
  },
  psc: (s, p, flags, eye) => {
    if (!WHITE(s) || magOf(s) < 9.5 || !lensBack(s, eye)) return false;
    if (redReflex(s, eye.pupilRadius) > 0.4 && bright(s, 0.4)) return true;
    return bright(s, 0.6) && lit(s, { x: 0, y: 0, r: p.size / 2, depth: lensBackAt(0) - 0.1 });
  },
  pterygium: (s, p, flags) => {
    const x = nasalSide(flags) * (EYE.irisRadius - p.size * 0.3);
    return Math.round(s.filter) <= 2 && bright(s, 0.2) && sharp(s, corneaFront(Math.abs(x)), 0.6) && lit(s, { x, y: 0, r: p.size / 2, depth: corneaFront(Math.abs(x)) });
  },
  injection: (s, p) => {
    if (p.grade <= 0 || !WHITE(s) || !bright(s, 0.2) || !sharp(s, EYE.limbusDepth, 0.5)) return false;
    // Some of the beam has to land on the white just outside the limbus, between the lids
    const half = s.slitWidth / 2;
    const c = beamCenter(EYE.limbusDepth, s);
    const y = Math.abs(s.aimY || 0);
    return Math.abs(c) + half >= EYE.irisRadius + 0.8 && Math.abs(c) - half <= EYE.irisRadius + 2.5 && y < 4;
  },
};

const found = (id, flags) => (flags?.findings || []).find((f) => f.id === id);
const eyeOf = (id, p) => ({ chamberDepth: 3.6, pupilRadius: 2, ...eyePatch(id, p) });

/**
 * True when the controls are set so that a learner could really see this sign, if the eye has it. It reads the size and place from
 * `flags.findings`, or the defaults when the sign is not listed there.
 */
export function isVisible(id, state, flags = {}) {
  const check = CHECKS[id];
  if (!check) return false;
  const p = paramsOf(id, found(id, flags));
  return !!check(state, p, flags, eyeOf(id, p));
}

const base = { slitWidth: 1, slitHeight: 8, illumAngle: 40, focus: 0, magIndex: mag(10), aimX: 0, aimY: 0, filter: 0, brightness: 1, slitTurn: 0, slitTilt: 0 };
const focusOn = (depth) => EYE.corneaThickness / 2 - depth;
const onCornea = (x, y) => focusOn(corneaFront(Math.hypot(x, y)) + EYE.corneaThickness / 2);

const HOW = {
  abrasion: (p) => ({
    hint: 'Add fluorescein. Switch to blue light. Open the beam wide and focus on the cornea.', dye: true,
    setup: { slitWidth: 6, illumAngle: 30, filter: 3, aimX: p.x, aimY: p.y, focus: onCornea(p.x, p.y) },
  }),
  dendrite: (p) => ({
    hint: 'Add fluorescein. Switch to blue light. Open the beam, go to 16× and focus on the cornea.', dye: true,
    setup: { slitWidth: 6, illumAngle: 30, filter: 3, magIndex: mag(16), aimX: p.x, aimY: p.y, focus: onCornea(p.x, p.y) },
  }),
  foreignBody: (p) => ({
    hint: 'Use white light. Aim at the speck, go to 16× and focus on the cornea. Then narrow the beam to judge its depth.',
    setup: { slitWidth: 2.5, slitHeight: 6, magIndex: mag(16), aimX: p.x, aimY: p.y, focus: onCornea(p.x, p.y) },
  }),
  ulcer: (p) => ({
    hint: 'Use white light and a medium beam. Focus on the cornea. Then add fluorescein and blue light to see the bare surface.',
    setup: { slitWidth: 3, magIndex: mag(16), aimX: p.x, aimY: p.y, focus: onCornea(p.x, p.y) },
  }),
  kp: (p) => ({
    hint: 'Aim at the lower cornea. Use a 2 mm beam from the side at 16×. Focus on the back surface of the cornea.',
    setup: { slitWidth: 2.2, slitHeight: 7, illumAngle: 45, magIndex: mag(16), aimX: p.x, aimY: p.y, focus: focusOn(corneaBack(Math.hypot(p.x, p.y)) - 0.1) },
  }),
  cells: () => ({
    hint: 'Make a small bright beam, 1 mm by 1 mm. Swing it to 45° or more and go to 16×. Focus just in front of the lens, against the dark pupil.',
    setup: { slitWidth: 1, slitHeight: 1, illumAngle: 45, magIndex: mag(16), focus: focusOn(3.3) },
  }),
  flare: () => ({
    hint: 'Make a small bright beam, 1 mm by 1 mm. Swing it to 45° or more and go to 16×. Look for haze in the dark gap between the cornea and the lens.',
    setup: { slitWidth: 1, slitHeight: 1, illumAngle: 45, magIndex: mag(16), focus: focusOn(3.3) },
  }),
  hypopyon: (p) => ({
    hint: 'Aim low, at the bottom of the iris. Focus past the cornea. Look for a pale layer with a flat top.',
    setup: { slitWidth: 5, slitHeight: 6, aimY: Math.max(-4.2, -EYE.irisRadius + p.size), focus: focusOn(3.4) },
  }),
  hyphema: (p) => ({
    hint: 'Aim low, at the bottom of the iris. Focus past the cornea. Look for a red layer and measure its height from the lower limbus.',
    setup: { slitWidth: 5, slitHeight: 7, aimY: Math.max(-3.6, Math.min(0, -EYE.irisRadius + hyphemaHeight(p))), focus: focusOn(3.4) },
  }),
  narrowAngle: (p, side) => ({
    hint: 'Use a thin beam at 60° from the temporal side. Aim just inside the limbus. Compare the dark gap with the thickness of the cornea.',
    setup: { slitWidth: 0.2, slitHeight: 5, illumAngle: side * 60, aimX: side * -5.2, focus: onCornea(5.2, 0) },
  }),
  nuclear: () => ({
    hint: 'Use a narrow beam at about 35°. Focus on the lens. Look for yellow behind the clearer front layer.',
    setup: { slitWidth: 0.5, slitHeight: 5, illumAngle: 35, aimX: -0.6, focus: focusOn(3.6 + 0.2) },
  }),
  cortical: () => ({
    hint: 'Bring the light almost straight on. Aim near the edge of the pupil and focus on the lens. Look for dark spokes against the red glow.',
    setup: { slitWidth: 0.8, slitHeight: 2, illumAngle: 2, aimX: 0.9, focus: focusOn(3.6 + sag(0.9, EYE.lensRadiusFront)) },
  }),
  psc: (p) => ({
    hint: 'Bring the light almost straight on. Move it just beside the center and push in until the back of the lens is sharp. Look for a dark, grainy patch in the red glow.',
    setup: { slitWidth: 0.6, slitHeight: 2, illumAngle: 2, aimX: Math.min(DILATED - 1, p.size / 2 + 0.6), focus: focusOn(lensBackAt(Math.min(DILATED - 1, p.size / 2 + 0.6))) },
  }),
  pterygium: (p, side) => ({
    hint: 'Use a wide beam at low magnification. Aim at the nasal limbus and focus on the surface.',
    setup: { slitWidth: 7, illumAngle: side * -30, magIndex: mag(10), aimX: side * 4.8, focus: onCornea(4.8, 0) },
  }),
  injection: (p, side) => ({
    hint: 'Use a wide beam at the lowest magnification. Aim at the limbus and focus on the white of the eye.',
    setup: { slitWidth: 8, illumAngle: side * 30, magIndex: mag(6), aimX: side * -6, focus: focusOn(EYE.limbusDepth) },
  }),
};
export const RETRO_MAX_ANGLE = RETRO_ANGLE;

const STEP = { slitHeight: 0.5, slitWidth: 0.01 };
/** What to do in one or two plain lines, and the control values that do it. `flags` gives the eye and the size of the sign. */
export function howToSee(id, flags = {}) {
  const how = HOW[id];
  if (!how) return null;
  const { hint, setup, dye } = how(paramsOf(id, found(id, flags)), nasalSide(flags));
  const out = {};
  for (const [k, v] of Object.entries({ ...base, ...setup })) {
    const step = STEP[k] ?? (k === 'brightness' ? 0.05 : k === 'illumAngle' ? 1 : 0.1);
    out[k] = Number(clamp(k, k === 'magIndex' || k === 'filter' ? v : Math.round(v / step) * step).toFixed(2));
  }
  return dye ? { hint, setup: out, dye } : { hint, setup: out };
}
