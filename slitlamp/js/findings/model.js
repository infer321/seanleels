// Where each sign sits and how big it is. Pure: no DOM, and nothing here changes the eye on the lamp.
import * as optics from '../optics.js';

const { EYE, sag } = optics;

// Normal values the signs are measured from. EYE itself may be set to another eye while a sign is shown.
const CHAMBER = 3.6;
const PUPIL = 2;
export const DILATED = 3.2; // mm radius, for the lens signs: a cataract is examined with the pupil dilated (size UNSOURCED)

export const DEFAULT_PARAMS = {
  abrasion: { x: 0.6, y: -0.5, size: 2.6 },
  foreignBody: { x: -1.9, y: -1.9, size: 0.45 },
  ulcer: { x: 0.9, y: -1.1, size: 2 },
  dendrite: { x: -0.4, y: 0.1, size: 3.4 },
  kp: { x: 0, y: -2.9, grade: 2, type: 'fine' }, // or 'muttonfat'
  cells: { grade: 2 },
  flare: { grade: 2 },
  hypopyon: { size: 1.5 }, // mm high, from the lower limbus
  hyphema: { grade: 1 }, // or size, in mm
  narrowAngle: { grade: 1 }, // van Herick grade, 1 or 2
  nuclear: { grade: 2 },
  cortical: { grade: 2 },
  psc: { size: 2.4 },
  pterygium: { size: 2.4 }, // mm past the limbus onto the cornea
  injection: { grade: 2, diffuse: false },
};
export const IDS = Object.keys(DEFAULT_PARAMS);

/**
 * A mild and a severe version of each sign; the usual one is DEFAULT_PARAMS. Grades follow the sign's own scale where it has one
 * (SUN for cells and flare, thirds of the chamber for hyphema, van Herick). Every size in mm here is UNSOURCED.
 */
export const SEVERITY = {
  abrasion: [{ size: 1.4 }, { size: 4.5 }],
  foreignBody: [{ size: 0.3 }, { size: 0.8 }],
  ulcer: [{ size: 1 }, { size: 3.5 }],
  dendrite: [{ size: 2 }, { size: 5 }],
  kp: [{ grade: 1 }, { grade: 3, type: 'muttonfat' }],
  cells: [{ grade: 1 }, { grade: 4 }],
  flare: [{ grade: 1 }, { grade: 4 }],
  hypopyon: [{ size: 0.6 }, { size: 3 }],
  hyphema: [{ grade: 1, size: 1.2 }, { grade: 3 }],
  narrowAngle: [{ grade: 2 }, { grade: 1 }],
  nuclear: [{ grade: 1 }, { grade: 4 }],
  cortical: [{ grade: 1 }, { grade: 4 }],
  psc: [{ size: 1.4 }, { size: 3.5 }],
  pterygium: [{ size: 1 }, { size: 4 }],
  injection: [{ grade: 1 }, { grade: 4 }],
};

export function paramsOf(id, found) {
  const p = { ...DEFAULT_PARAMS[id] };
  for (const [k, v] of Object.entries(found || {})) if (v !== undefined && v !== null) p[k] = v;
  return p;
}

/** 1 when the nose is to the viewer's right (a right eye), -1 for a left eye. */
export const nasalSide = (flags) => (flags?.eye === 'OS' ? -1 : 1);

/** Height of the blood, in mm. EyeWiki: grade 1 under a third of the chamber, 2 to a half, 3 over a half, 4 full. */
export function hyphemaHeight(p) {
  const full = EYE.irisRadius * 2;
  return p.size ?? full * [0, 0.2, 0.42, 0.7, 1][Math.max(0, Math.min(4, Math.round(p.grade)))];
}

/** What a sign changes about the eye itself, as a patch for optics.setEye. */
export function eyePatch(id, p) {
  if (id === 'narrowAngle') {
    // The corneal thickness along the line of sight here is about 0.9 mm, so these leave under a quarter, and about a quarter
    const chamberDepth = p.grade >= 2 ? 2.5 : 2.2;
    return { chamberDepth, irisDepth: chamberDepth + sag(PUPIL, EYE.lensRadiusFront), limbalGap: p.grade >= 2 ? 0.23 : 0.12 };
  }
  if (id === 'nuclear' || id === 'cortical' || id === 'psc') {
    const pupilRadius = p.pupil ?? DILATED;
    return { pupilRadius, irisDepth: CHAMBER + sag(pupilRadius, EYE.lensRadiusFront) };
  }
  return {};
}

/** Adds up the eye changes of several signs. The shallowest chamber wins, and the iris stays on the lens. */
export function eyePatches(list) {
  const out = {};
  for (const { id, ...found } of list) {
    for (const [k, v] of Object.entries(eyePatch(id, paramsOf(id, found)))) out[k] = k === 'chamberDepth' ? Math.min(out[k] ?? v, v) : v;
  }
  if (out.chamberDepth || out.pupilRadius) {
    out.irisDepth = (out.chamberDepth ?? CHAMBER) + sag(out.pupilRadius ?? PUPIL, EYE.lensRadiusFront);
  }
  return out;
}

export const corneaFront = (r) => sag(Math.min(r, EYE.irisRadius), EYE.corneaRadiusFront);
export const corneaBack = (r) => (optics.corneaBackAt ? optics.corneaBackAt(r) : EYE.corneaThickness + sag(Math.min(r, EYE.irisRadius), EYE.corneaRadiusBack));
export const irisDepth = (r) => (optics.irisDepthAt ? optics.irisDepthAt(r) : EYE.irisDepth);

/** How strongly the retina glows back through the pupil: light almost straight on, going in through the pupil. 0 to 1 (limit UNSOURCED). */
export const RETRO_ANGLE = 8;
export function redReflex(state, pupilRadius = EYE.pupilRadius) {
  const angle = Math.max(0, 1 - (Math.abs(state.illumAngle) / RETRO_ANGLE) ** 2);
  const x = optics.beamCenter(EYE.irisDepth, state);
  const off = Math.max(0, Math.abs(x) - state.slitWidth / 2);
  const offY = Math.max(0, Math.abs(state.aimY || 0) - state.slitHeight / 2);
  const enters = Math.hypot(off, offY) < pupilRadius ? 1 : 0;
  // A broad beam drowns the glow in its own glare
  return angle * enters * Math.min(1, state.slitWidth / 0.6);
}

/** SUN steps for cells in a 1 mm by 1 mm beam, taken near the middle of each published range. */
export function cellCount(grade) {
  const steps = [[0, 0], [0.5, 3], [1, 10], [2, 20], [3, 38], [4, 65]];
  for (let i = 1; i < steps.length; i++) {
    const [g0, n0] = steps[i - 1];
    const [g1, n1] = steps[i];
    if (grade <= g1) return n0 + ((n1 - n0) * Math.max(0, grade - g0)) / (g1 - g0);
  }
  return 65;
}

/** The same drawing every time: a small seeded random source. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
