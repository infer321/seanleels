// Optics model: control state -> what the view should draw. Pure functions, no DOM, so it can be tested.
// Simplified teaching model: a flat slit beam bends once at the cornea and once at the aqueous, and the microscope looks straight in.
// Values marked UNSOURCED are teaching defaults with no reference behind them yet. A clinician should check them.
//   [1] Gullstrand-Le Grand schematic eye, relaxed. Visual Optics Lab, University of Arizona, "Schematic Eyes, Ametropia" (class notes)
//   [2] Sridhar MS. Anatomy of cornea and ocular surface. Indian J Ophthalmol 2018;66(2):190-194
//   [3] Haag-Streit BM 900 data sheet
//   [4] Eye model of Drasdo and Fowler, table in Transl Vis Sci Technol 2020;9(10):15

export const MAG_STEPS = [6, 10, 16, 25, 40]; // 10, 16, 25 and 40 from [3]; many lamps start near 6

export const N_CORNEA = 1.3771; // [1]
export const N_AQUEOUS = 1.3374; // [1]

export const EYE = {
  corneaThickness: 0.55, // mm, central [1], [2]
  corneaRadiusFront: 7.8, // mm [1], [2]
  corneaRadiusBack: 6.5, // mm [1], [2]
  chamberDepth: 3.6, // mm, corneal apex to lens front: 0.55 + 3.05 in [1], 3.6 in [4]
  lensRadiusFront: 10.2, // mm [1]
  irisDepth: 3.8, // mm behind the corneal apex: the pupil margin rests on the lens front (chamberDepth plus the lens curve at the pupil edge)
  pupilRadius: 2.0, // mm (UNSOURCED)
  irisRadius: 5.85, // mm, to the limbus: half of 11.71 mm white-to-white [2]
  limbusDepth: 2.65, // mm behind the apex: the front corneal curve at the limbus
  fissureHalfWidth: 15, // mm, half the width of the lid opening (UNSOURCED)
  upperLid: 4.8, // mm above the pupil center: covers the top of the iris (UNSOURCED)
  lowerLid: -5.9, // mm: the lower lid sits near the bottom of the iris (UNSOURCED)
};

export const LIMITS = {
  slitWidth: { min: 0.05, max: 8, step: 0.01 }, // max from [3]
  slitHeight: { min: 1, max: 8, step: 0.5 }, // range from [3]
  illumAngle: { min: 0, max: 60, step: 1 },
  focus: { min: -5, max: 5, step: 0.1 },
  magIndex: { min: 0, max: MAG_STEPS.length - 1, step: 1 },
};

/** The widest slit that counts as an optic section. The lesson and the caption both use it (UNSOURCED). */
export const SECTION_MAX_WIDTH = 0.2;

export const DEFAULTS = { slitWidth: 1.0, slitHeight: 2, illumAngle: 30, focus: 1.2, magIndex: 0 };

const BASE_SCALE = 24; // px per mm at 10x for a 480px field (the view rescales to its real size)
const DEFOCUS_GAIN = 2.4; // px of blur per mm out of focus at 10x, for a 480px field (UNSOURCED)
const DOF_10X = 0.5; // total depth of field at 10x, in mm; it shrinks as magnification rises (UNSOURCED)
const FOCUS_MARGIN = 0.1; // mm of softness that still counts as in focus, too little to see (UNSOURCED)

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

const RAD = Math.PI / 180;
const slopeIn = (angleDeg, n) => Math.tan(Math.asin(Math.sin(angleDeg * RAD) / n));

/**
 * How far to the side the beam has travelled when it reaches `depth` mm behind the corneal apex, at height `y`.
 * It crosses air, then bends toward the microscope axis in the cornea and again slightly in the aqueous.
 */
export function lateralShift(depth, angleDeg, y = 0) {
  const front = sag(y, EYE.corneaRadiusFront);
  const back = EYE.corneaThickness + sag(y, EYE.corneaRadiusBack);
  const air = Math.min(depth, front) * Math.tan(angleDeg * RAD);
  const cornea = Math.max(0, Math.min(depth, back) - front) * slopeIn(angleDeg, N_CORNEA);
  const aqueous = Math.max(0, depth - back) * slopeIn(angleDeg, N_AQUEOUS);
  return air + cornea + aqueous;
}

/**
 * Center of the beam at `depth`, in mm from the center of the view. The light and the microscope share one base and one
 * focal point, so the beam always crosses the center of the view at the depth that is in focus.
 */
export function beamCenter(depth, state, y = 0) {
  return lateralShift(depth, state.illumAngle, y) - lateralShift(focalDepth(state.focus), state.illumAngle);
}

/** Gap between the front and back corneal surface lines in an optic section, in px. */
export function sectionSeparationPx(angleDeg, mag, fieldPx = 480, thickness = EYE.corneaThickness) {
  return thickness * slopeIn(angleDeg, N_CORNEA) * scale(mag, fieldPx);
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

const FOCUS_ON = { cornea: EYE.corneaThickness / 2, lens: EYE.chamberDepth };

/** Is this structure in focus? The caption and the lesson both ask here, so they can't disagree. */
export function inFocus(state, where) {
  return Math.abs(FOCUS_ON[where] - focalDepth(state.focus)) <= dofHalf(magOf(state)) + FOCUS_MARGIN + 1e-9;
}

/** Where the plane of focus sits, in words (for the caption). */
export function focusPlace(state) {
  if (inFocus(state, 'cornea')) return 'cornea in focus';
  if (inFocus(state, 'lens')) return 'lens front in focus';
  const f = focalDepth(state.focus);
  if (f < 0) return 'focused in front of the cornea';
  if (f <= EYE.corneaThickness) return 'focused near the cornea';
  if (f < EYE.chamberDepth) return 'focused in the anterior chamber';
  return 'focused behind the lens front';
}

/** Depth of a spherical surface below its apex at height y (the sagitta). */
export function sag(y, radius) {
  const r2 = radius * radius - y * y;
  return r2 > 0 ? radius - Math.sqrt(r2) : radius;
}

/** Is the beam thin enough, and angled enough, to separate the front and back surfaces (an optic section)? */
export function isOpticSection(state) {
  const separation = EYE.corneaThickness * slopeIn(state.illumAngle, N_CORNEA);
  return state.slitWidth <= SECTION_MAX_WIDTH && state.slitWidth < separation;
}

/** Does any of the beam land on the cornea? */
export function hitsCornea(state) {
  return Math.abs(beamCenter(0, state)) - state.slitWidth / 2 < EYE.irisRadius;
}

/** Everything the renderer needs, in millimetres from the center of the pupil (x to the right, y up). Light comes from the viewer's left. */
export function viewModel(state, fieldPx = 480) {
  const mag = magOf(state);
  const s = scale(mag, fieldPx);
  return {
    mag,
    pxPerMm: s,
    fieldMm: fieldPx / s,
    slitWidth: state.slitWidth,
    halfHeight: state.slitHeight / 2,
    blurCornea: blurAt(FOCUS_ON.cornea, state, fieldPx),
    blurLens: blurAt(FOCUS_ON.lens, state, fieldPx),
    blurIris: blurAt(EYE.irisDepth, state, fieldPx),
    opticSection: isOpticSection(state),
    // x position (mm) of the middle of the beam at depth d behind the apex, at height y
    xAt: (depth, y = 0) => beamCenter(depth, state, y),
    // Sideways distance (mm) the beam covers per mm of depth, inside the eye
    slope: slopeIn(state.illumAngle, N_AQUEOUS),
  };
}

export function clamp(key, value) {
  const l = LIMITS[key];
  return Math.min(l.max, Math.max(l.min, value));
}
