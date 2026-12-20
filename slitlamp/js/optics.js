// Optics model: control state -> what the view should draw. Pure functions, no DOM, so it can be tested.
// Simplified teaching model. Refraction inside the eye is ignored: a point d mm deep appears d x sin(angle) to the side. Values marked ASSUMPTION are teaching
// defaults that a clinician has not checked yet (see slitlamp/README in the PR and DESIGN.md).

export const MAG_STEPS = [6, 10, 16, 25, 40]; // typical five-step drum (ASSUMPTION)

export const EYE = {
  corneaThickness: 0.55, // mm, central (ASSUMPTION)
  corneaRadiusFront: 7.8, // mm (ASSUMPTION)
  corneaRadiusBack: 6.5, // mm (ASSUMPTION)
  chamberDepth: 3.1, // mm, cornea front to lens front (ASSUMPTION)
  lensRadiusFront: 10, // mm (ASSUMPTION)
  irisDepth: 3.3, // mm behind the corneal apex; the pupil margin rests on the lens front (ASSUMPTION)
  pupilRadius: 2.0, // mm (ASSUMPTION)
  irisRadius: 5.9, // mm, to the limbus (ASSUMPTION)
  fissureHalfWidth: 15, // mm, half the width of the lid opening (ASSUMPTION)
  upperLid: 4.8, // mm above the pupil center: covers the top of the iris (ASSUMPTION)
  lowerLid: -5.9, // mm: the lower lid sits near the bottom of the iris (ASSUMPTION)
};

export const LIMITS = {
  slitWidth: { min: 0.05, max: 10, step: 0.05 },
  slitHeight: { min: 1, max: 10, step: 0.5 },
  illumAngle: { min: 0, max: 60, step: 1 },
  focus: { min: -5, max: 5, step: 0.1 },
  magIndex: { min: 0, max: MAG_STEPS.length - 1, step: 1 },
};

export const DEFAULTS = { slitWidth: 1.0, slitHeight: 8, illumAngle: 30, focus: 1.2, magIndex: 0 };

const BASE_SCALE = 24; // px per mm at 10x for a 480px field (the view rescales to its real size)
const DEFOCUS_GAIN = 2.4; // px of blur per mm out of focus at 10x, for a 480px field
const DOF_10X = 0.5; // total depth of field at 10x, in mm; it shrinks as magnification rises (ASSUMPTION)

export const magOf = (state) => MAG_STEPS[state.magIndex];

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

/** Sideways shift of a point at `depth` mm behind the surface, seen from the microscope. */
export function lateralShift(depth, angleDeg) {
  return depth * Math.sin((angleDeg * Math.PI) / 180);
}

/** Gap between the front and back corneal surface lines in an optic section, in px. */
export function sectionSeparationPx(angleDeg, mag, fieldPx = 480, thickness = EYE.corneaThickness) {
  return lateralShift(thickness, angleDeg) * scale(mag, fieldPx);
}

/**
 * The joystick moves the whole microscope, so it moves the plane of focus.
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
  return blurPx(depth - focalDepth(state.focus), MAG_STEPS[state.magIndex], fieldPx);
}

/** Where the plane of focus sits, in words (for the caption). */
export function focusPlace(state) {
  const f = focalDepth(state.focus);
  const tol = dofHalf(MAG_STEPS[state.magIndex]) + 0.1;
  const cornea = EYE.corneaThickness / 2;
  if (Math.abs(f - cornea) <= tol + EYE.corneaThickness / 2) return 'cornea in focus';
  if (Math.abs(f - EYE.chamberDepth) <= tol) return 'lens front in focus';
  if (f < 0) return 'focused in front of the cornea';
  if (f < EYE.chamberDepth) return 'focused in the anterior chamber';
  return 'focused behind the lens front';
}

/** Depth of a spherical surface below its apex at height y (the sagitta). */
export function sag(y, radius) {
  const r2 = radius * radius - y * y;
  return r2 > 0 ? radius - Math.sqrt(r2) : radius;
}

/** Is the beam narrow enough to separate the front and back surfaces (an optic section)? */
export function isOpticSection(state) {
  return state.slitWidth < EYE.corneaThickness * Math.sin((state.illumAngle * Math.PI) / 180) + 0.001;
}

/**
 * Everything the renderer needs, in millimetres relative to the corneal apex (x to the right, y up).
 * Light comes from the viewer's left, so deeper points shift to the right.
 */
export function viewModel(state, fieldPx = 480) {
  const mag = magOf(state);
  const s = scale(mag, fieldPx);
  const angle = state.illumAngle;
  const half = state.slitHeight / 2;
  const sin = Math.sin((angle * Math.PI) / 180);
  return {
    mag,
    pxPerMm: s,
    fieldMm: fieldPx / s,
    angle,
    sin,
    slitWidth: state.slitWidth,
    halfHeight: half,
    blurCornea: blurAt(EYE.corneaThickness / 2, state, fieldPx),
    blurLens: blurAt(EYE.chamberDepth + 0.15, state, fieldPx),
    blurIris: blurAt(EYE.irisDepth, state, fieldPx),
    separationPx: sectionSeparationPx(angle, mag, fieldPx),
    opticSection: isOpticSection(state),
    // x position (mm) of the beam's left edge at depth d behind the apex, at height y
    xAt: (depth) => depth * sin,
  };
}

export function clamp(key, value) {
  const l = LIMITS[key];
  return Math.min(l.max, Math.max(l.min, value));
}
