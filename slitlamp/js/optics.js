// Optics model: control state -> what the view should draw. Pure functions, no DOM, so it can be tested.
// Simplified teaching model: a flat slit beam bends once at the cornea and once at the aqueous, and the microscope looks straight in.
// Values marked UNSOURCED are teaching defaults with no reference behind them yet. A clinician should check them.
//   [1] Gullstrand-Le Grand schematic eye, relaxed. Visual Optics Lab, University of Arizona, "Schematic Eyes, Ametropia" (class notes)
//   [2] Sridhar MS. Anatomy of cornea and ocular surface. Indian J Ophthalmol 2018;66(2):190-194
//   [3] Haag-Streit BM 900 data sheet
//   [4] Eye model of Drasdo and Fowler, table in Transl Vis Sci Technol 2020;9(10):15
//   [5] Van Herick grades, University of Iowa EyeRounds: grade 4 is a gap at least as deep as the cornea is thick, grade 2 a quarter
//       https://webeye.ophth.uiowa.edu/gonioscopy/cases/van-herick/van-herick-angle-depth-estimation.htm

export const MAG_STEPS = [6, 10, 16, 25, 40]; // 10, 16, 25 and 40 from [3]; many lamps start near 6

export const N_CORNEA = 1.3771; // [1]
export const N_AQUEOUS = 1.3374; // [1]

export const EYE = {
  corneaThickness: 0.55, // mm, central [1], [2]
  corneaEdgeThickness: 0.63, // mm at the limbus, across the tissue: 0.612 to 0.640 [2]
  corneaRadiusFront: 7.8, // mm [1], [2]
  corneaRadiusBack: 6.5, // mm at the center [1], [2]; corneaBackAt flattens it toward the limbus
  chamberDepth: 3.6, // mm, corneal apex to lens front: 0.55 + 3.05 in [1], 3.6 in [4]
  lensRadiusFront: 10.2, // mm [1]
  lensThickness: 4, // mm, front to back in the middle [1]
  lensRadiusBack: 6, // mm; the back of the lens bulges away from the examiner [1]
  irisDepth: 3.8, // mm behind the corneal apex: the pupil margin rests on the lens front (chamberDepth plus the lens curve at the pupil edge)
  pupilRadius: 2.0, // mm (UNSOURCED)
  irisRadius: 5.85, // mm, to the limbus: half of 11.71 mm white-to-white [2]
  // mm along the line of sight from the back of the cornea to the iris, just inside the limbus (see LIMBAL_R). This is what an
  // unbowed iris at irisDepth leaves; it makes a van Herick grade 4 [5]. The figure in mm itself is UNSOURCED
  limbalGap: 0.94,
  limbusDepth: 2.65, // mm behind the apex: the front corneal curve at the limbus
  fissureHalfWidth: 15, // mm, half the width of the lid opening (UNSOURCED)
  upperLid: 4.8, // mm above the pupil center: covers the top of the iris (UNSOURCED)
  lowerLid: -5.9, // mm: the lower lid sits near the bottom of the iris (UNSOURCED)
};

const NORMAL_EYE = { ...EYE };
/** Gives the eye on the lamp different anatomy (a small pupil, a shallow chamber). Everything not named goes back to normal. */
export const setEye = (patch = {}) => Object.assign(EYE, NORMAL_EYE, patch);

export const LIMITS = {
  slitWidth: { min: 0.05, max: 8, step: 0.01 }, // max from [3]
  slitHeight: { min: 1, max: 8, step: 0.5 }, // range from [3]
  illumAngle: { min: -60, max: 60, step: 1 }, // positive: light from the viewer's left; negative: from the right. Many lamps go further: the BM 900 manual gives 90 each way
  focus: { min: -8, max: 5, step: 0.1 }, // far enough in to reach the back of the lens, 7.6 mm behind the cornea
  magIndex: { min: 0, max: MAG_STEPS.length - 1, step: 1 },
  aimX: { min: -6, max: 6, step: 0.1 }, // mm the joystick has moved the lamp to the examiner's right of the pupil center
  aimY: { min: -6, max: 6, step: 0.1 }, // mm above the pupil center
  filter: { min: 0, max: 3, step: 1 },
  // Degrees the slit is turned from upright: above zero the top goes to the viewer's right (range and step UNSOURCED)
  slitTurn: { min: -90, max: 90, step: 5 },
  // Degrees the light is tipped to come from below (range and step UNSOURCED)
  slitTilt: { min: 0, max: 20, step: 5 },
  brightness: { min: 0.1, max: 1, step: 0.05 },
};

/**
 * Filters. The BM 900 and BQ 900 list grey (10%), red-free (green) and blue. `tint` multiplies the drawn light; screens are not
 * linear, so 10% of the light is drawn at 0.35. The green and blue tints are drawn by eye (UNSOURCED).
 */
export const FILTERS = [
  { name: 'Open', tint: [1, 1, 1] },
  { name: 'Grey, 10%', tint: [0.35, 0.35, 0.35] },
  { name: 'Red-free (green)', tint: [0.2, 0.85, 0.35] },
  { name: 'Cobalt blue', tint: [0.14, 0.3, 1] },
];

/** The widest slit that counts as an optic section. The lesson and the caption both use it (UNSOURCED). */
export const SECTION_MAX_WIDTH = 0.2;

export const DEFAULTS = { slitWidth: 1.0, slitHeight: 2, illumAngle: 30, focus: 1.2, magIndex: 0, aimX: 0, aimY: 0, filter: 0, brightness: 1, slitTurn: 0, slitTilt: 0 };

const BASE_SCALE = 24; // px per mm at 10x for a 480px field (the view rescales to its real size)
const DEFOCUS_GAIN = 2.4; // px of blur per mm out of focus at 10x, for a 480px field (UNSOURCED)
const DOF_10X = 0.5; // total depth of field at 10x, in mm; it shrinks as magnification rises (UNSOURCED)
export const FOCUS_MARGIN = 0.1; // mm of softness that still counts as in focus, too little to see (UNSOURCED)

/** Magnification at a drum position. Between two steps (while the view is moving) it is evenly scaled between them. */
export function magOf(state) {
  const i = Math.floor(state.magIndex);
  const part = state.magIndex - i;
  return part ? MAG_STEPS[i] * Math.pow(MAG_STEPS[i + 1] / MAG_STEPS[i], part) : MAG_STEPS[i];
}

/** 10x is 1. Doubling magnification doubles everything on screen. */
export function magFactor(mag) {
  return mag / 10;
}

/** Pixels per millimetre, for a view whose field is `fieldPx` wide. */
export function scale(mag, fieldPx = 480) {
  return BASE_SCALE * magFactor(mag) * (fieldPx / 480);
}

/** Diameter of tissue visible in the eyepiece, in mm. */
export function fieldOfView(mag) {
  return 480 / scale(mag, 480);
}

/** Width of the slit on the corneal surface, in px. */
export function beamWidthPx(slitWidth, mag, fieldPx = 480) {
  return slitWidth * scale(mag, fieldPx);
}

/**
 * How much of full light a brightness setting draws. Screens are not linear, so this follows the grey filter: 10% of the light
 * is drawn at 0.35 (UNSOURCED).
 */
export const lightGain = (brightness = 1) => Math.pow(brightness, Math.log(0.35) / Math.log(0.1));

const RAD = Math.PI / 180;
const slopeIn = (angleDeg, n) => Math.tan(Math.asin(Math.sin(angleDeg * RAD) / n));

/**
 * How far to the viewer's right the beam has travelled (to the left, so below zero, for a negative angle) when it reaches `depth` mm behind the corneal apex, `off` mm from the middle of the
 * cornea (the cornea curves back, so off center the beam crosses more air first).
 * It crosses air, then bends toward the microscope axis in the cornea and again slightly in the aqueous.
 */
export function lateralShift(depth, angleDeg, off = 0) {
  const front = sag(off, EYE.corneaRadiusFront);
  const back = corneaBackAt(off);
  const air = Math.min(depth, front) * Math.tan(angleDeg * RAD);
  const cornea = Math.max(0, Math.min(depth, back) - front) * slopeIn(angleDeg, N_CORNEA);
  const aqueous = Math.max(0, depth - back) * slopeIn(angleDeg, N_AQUEOUS);
  return air + cornea + aqueous;
}

/** Where the peripheral gap is judged, in mm from the pupil center: just inside the limbus, where the iris is still in view (UNSOURCED). */
export const LIMBAL_R = 5.2;

/**
 * Depth of the back of the cornea behind the apex, `r` mm from the middle. Its curve is the published radius in the center. Two
 * plain spheres would make the edge far too thick, so it flattens outward to meet the measured thickness at the limbus.
 */
export function corneaBackAt(r) {
  const R = EYE.irisRadius;
  const slant = Math.sqrt(1 - (R / EYE.corneaRadiusFront) ** 2); // the thickness runs across the tissue; depth runs along the view
  const excess = EYE.corneaThickness + sag(R, EYE.corneaRadiusBack) - sag(R, EYE.corneaRadiusFront) - EYE.corneaEdgeThickness / slant;
  const at = Math.min(Math.abs(r), R);
  return EYE.corneaThickness + sag(at, EYE.corneaRadiusBack) - excess * (at / R) ** 6;
}

/** Depth of the iris behind the corneal apex, `r` mm from the pupil center. It runs from the pupil edge to `limbalGap` behind the cornea. */
export function irisDepthAt(r) {
  const edge = corneaBackAt(LIMBAL_R) + EYE.limbalGap;
  const u = Math.max(0, (Math.abs(r) - EYE.pupilRadius) / (LIMBAL_R - EYE.pupilRadius));
  // A narrow angle bows the iris forward: most of the rise is near the pupil, then it lies along the cornea
  const depth = EYE.irisDepth + (edge - EYE.irisDepth) * Math.sin((Math.min(1, u) * Math.PI) / 2);
  return Math.max(depth, corneaBackAt(r)); // it can touch the cornea, never cross it
}

/** Van Herick: the dark gap between cornea and iris just inside the limbus, as a fraction of the corneal thickness there. */
export function vanHerickRatio() {
  return (irisDepthAt(LIMBAL_R) - corneaBackAt(LIMBAL_R)) / (corneaBackAt(LIMBAL_R) - sag(LIMBAL_R, EYE.corneaRadiusFront));
}

/** How far from the middle of the pupil the lamp is aimed, in mm. */
const aimOff = (state) => Math.hypot(state.aimX || 0, state.aimY || 0);

/**
 * Center of the beam at `depth` and height `y`, in mm from the center of the pupil. The light and the microscope share one base
 * and one focal point, so the beam always crosses the center of the view at the depth that is in focus.
 */
export function beamCenter(depth, state, y = state.aimY || 0) {
  const off = Math.hypot(state.aimX || 0, y);
  return (state.aimX || 0) + lateralShift(depth, state.illumAngle, off) - lateralShift(focalDepth(state.focus), state.illumAngle, aimOff(state));
}

/** How far a tipped beam has risen, in mm, by `depth` mm behind the apex. It crosses the view's middle where the focus is, as before. */
export const liftAt = (depth, state) => (depth - focalDepth(state.focus)) * Math.tan((state.slitTilt || 0) * RAD);

/** The point `along` mm up the slit and `across` mm to its right, at `depth`. A turned slit leans; the light still comes from the side. */
export function beamPoint(along, across, depth, state) {
  const a = (state.slitTurn || 0) * RAD;
  const y = (state.aimY || 0) + along * Math.cos(a) - across * Math.sin(a);
  return [beamCenter(depth, state, y) + along * Math.sin(a) + across * Math.cos(a), y + liftAt(depth, state)];
}

/** The reverse: where a point at `depth` sits against the slit. */
export function inBeam(x, y, depth, state) {
  const a = (state.slitTurn || 0) * RAD;
  const flat = y - liftAt(depth, state);
  const u = x - beamCenter(depth, state, flat);
  const v = flat - (state.aimY || 0);
  return { along: u * Math.sin(a) + v * Math.cos(a), across: u * Math.cos(a) - v * Math.sin(a) };
}

/** Gap between the front and back corneal surface lines in an optic section, in px. */
export function sectionSeparationPx(angleDeg, mag, fieldPx = 480, thickness = EYE.corneaThickness) {
  return thickness * slopeIn(Math.abs(angleDeg), N_CORNEA) * scale(mag, fieldPx);
}

/**
 * The joystick moves the light and the microscope together, so it moves the plane of focus and the beam.
 * Joystick 0 focuses in the middle of the cornea; pushing toward the patient (negative) focuses deeper.
 * Returns the depth of the focal plane in mm behind the corneal apex.
 */
export function focalDepth(focus) {
  return EYE.corneaThickness / 2 - focus;
}

/** Half the depth of field, in mm. Higher magnification has less depth of field. */
export function dofHalf(mag) {
  return DOF_10X / 2 / magFactor(mag);
}

/**
 * Blur radius in px for something `defocusMm` in front of or behind the focal plane.
 * Inside the depth of field it is sharp; beyond it, blur grows with distance and with magnification.
 */
export function blurPx(defocusMm, mag, fieldPx = 480) {
  const out = Math.max(0, Math.abs(defocusMm) - dofHalf(mag));
  return out * DEFOCUS_GAIN * magFactor(mag) * (fieldPx / 480);
}

/** Blur of a structure at `depth` mm, given the joystick position. */
export function blurAt(depth, state, fieldPx = 480) {
  return blurPx(depth - focalDepth(state.focus), magOf(state), fieldPx);
}

/** Depth of a structure where the lamp is aimed. Off center the cornea and lens curve away, so you have to push in to refocus. */
export function depthOf(where, state) {
  const off = aimOff(state);
  if (where === 'lensBack') return lensBackAt(off);
  return where === 'cornea' ? EYE.corneaThickness / 2 + sag(off, EYE.corneaRadiusFront) : EYE.chamberDepth + sag(off, EYE.lensRadiusFront);
}

/** Depth of the back of the lens, `r` mm from the middle. */
export const lensBackAt = (r) => EYE.chamberDepth + EYE.lensThickness - sag(Math.min(Math.abs(r), EYE.irisRadius), EYE.lensRadiusBack);

/** How far the joystick leans, from -1 (all the way in) to 1 (all the way back). It goes farther in than back. */
export const focusLean = (focus) => focus / (focus < 0 ? -LIMITS.focus.min : LIMITS.focus.max);

/** Is this structure in focus? The caption and the lesson both ask here, so they can't disagree. */
export function inFocus(state, where) {
  if (aimOff(state) > (where === 'cornea' ? EYE.irisRadius : EYE.pupilRadius)) return false;
  return Math.abs(depthOf(where, state) - focalDepth(state.focus)) <= dofHalf(magOf(state)) + FOCUS_MARGIN + 1e-9;
}

/** Where the plane of focus sits, in words (for the caption). */
export function focusPlace(state) {
  if (inFocus(state, 'cornea')) return 'cornea in focus';
  if (inFocus(state, 'lens')) return 'lens front in focus';
  if (inFocus(state, 'lensBack')) return 'lens back in focus';
  const f = focalDepth(state.focus) - sag(aimOff(state), EYE.corneaRadiusFront);
  if (f < 0) return 'focused in front of the cornea';
  if (f <= EYE.corneaThickness) return 'focused near the cornea';
  if (f < EYE.chamberDepth) return 'focused in the anterior chamber';
  return focalDepth(state.focus) < depthOf('lensBack', state) ? 'focused inside the lens' : 'focused behind the lens';
}

/** Depth of a spherical surface below its apex at height y (the sagitta). */
export function sag(y, radius) {
  const r2 = radius * radius - y * y;
  return r2 > 0 ? radius - Math.sqrt(r2) : radius;
}

/** Is the beam thin enough, and angled enough, to separate the front and back surfaces (an optic section)? */
export function isOpticSection(state) {
  const separation = EYE.corneaThickness * slopeIn(Math.abs(state.illumAngle), N_CORNEA);
  return state.slitWidth <= SECTION_MAX_WIDTH && state.slitWidth < separation;
}

/** Does any of the beam land on the cornea? */
export function hitsCornea(state) {
  if (state.slitTurn) {
    const depth = sag(Math.min(aimOff(state), EYE.irisRadius), EYE.corneaRadiusFront);
    const h = state.slitHeight / 2;
    return Array.from({ length: 33 }, (_, i) => beamPoint(-h + (i / 16) * h, 0, depth, state))
      .some(([x, y]) => Math.hypot(x, y) - state.slitWidth / 2 < EYE.irisRadius);
  }
  const y = Math.max(0, Math.abs(state.aimY || 0) - state.slitHeight / 2);
  const x = Math.max(0, Math.abs(beamCenter(sag(Math.min(aimOff(state), EYE.irisRadius), EYE.corneaRadiusFront), state)) - state.slitWidth / 2);
  return Math.hypot(x, y) < EYE.irisRadius;
}

/** Everything the renderer needs, in millimetres from the center of the pupil (x to the right, y up). Light comes from the viewer's left, or the right for a negative angle. */
export function viewModel(state, fieldPx = 480) {
  const mag = magOf(state);
  const s = scale(mag, fieldPx);
  return {
    mag,
    pxPerMm: s,
    lightSide: Math.sign(state.illumAngle), // 1: light from the viewer's left
    // Where the mirror image of the lamp sits on the cornea: halfway between the light and the microscope
    reflexX: -EYE.corneaRadiusFront * Math.sin((state.illumAngle * RAD) / 2),
    reflexY: -EYE.corneaRadiusFront * Math.sin(((state.slitTilt || 0) * RAD) / 2),
    slitTurn: state.slitTurn || 0,
    // The point of the lit slit at `along`/`across`, and the reverse
    point: (along, across, depth) => beamPoint(along, across, depth, state),
    local: (x, y, depth) => inBeam(x, y, depth, state),
    fieldMm: fieldPx / s,
    slitWidth: state.slitWidth,
    halfHeight: state.slitHeight / 2,
    aimX: state.aimX || 0,
    aimY: state.aimY || 0,
    blurCornea: blurAt(depthOf('cornea', state), state, fieldPx),
    blurLens: blurAt(depthOf('lens', state), state, fieldPx),
    blurLensBack: blurAt(depthOf('lensBack', state), state, fieldPx),
    blurIris: blurAt(irisDepthAt(Math.min(aimOff(state), EYE.irisRadius)), state, fieldPx), // where the lamp is aimed
    opticSection: isOpticSection(state),
    // x position (mm) of the middle of the beam at depth d behind the apex, at height y
    xAt: (depth, y) => beamCenter(depth, state, y),
    // Sideways distance (mm) the beam covers per mm of depth, inside the eye. Below zero when the light comes from the right
    slope: slopeIn(state.illumAngle, N_AQUEOUS),
  };
}

export function clamp(key, value) {
  const l = LIMITS[key];
  return Math.min(l.max, Math.max(l.min, value));
}

/** How bright everything outside the beam is, 0 to 1: enough to know it is an eye, never close to the beam (UNSOURCED). */
export const roomLight = (state) => (0.32 + Math.min(state.slitWidth, 4) * 0.02) * (0.8 + 0.2 * lightGain(state.brightness ?? 1)) * (1 - 0.4 * Math.max(0, (state.filter || 0) - 2)); // blue light leaves the rest darker
