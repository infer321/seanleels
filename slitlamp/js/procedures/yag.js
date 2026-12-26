// YAG capsulotomy: the simulation, with no DOM. Places in mm on the capsule, planes in µm behind it, energy in mJ.
import { focalDepth } from '../optics.js';

export const CAPSULE_DEPTH = 4.8; // mm behind the corneal apex (UNSOURCED)
export const CAPSULE_CURVE = 40; // mm radius: the edge sits a little nearer than the middle (UNSOURCED)
export const OPTIC_R = 3; // mm, half of a 6 mm artificial lens (UNSOURCED)
export const EDGE_MM = 1; // stay this far inside the lens edge
export const GOAL_R = 1.5; // a clear 3 mm middle is the pass mark
export const CONE_DEG = 16; // angle of the aiming cone without a contact lens
export const DOT_GAIN = 6; // the two dots are drawn this much farther apart than real, so you can see them (UNSOURCED)
export const PIT_UM = 100; // a pulse centered nearer the lens than this marks it (UNSOURCED)
export const MAX_PLANE = 500; // farther back than this, the pulse does nothing to the capsule (UNSOURCED)
export const MAX_PITS = 4; // marks before the simulator stops you (UNSOURCED)
export const TOTAL_MJ = 60;
export const OFFSET = [200, 300];
export const ENERGY = [1, 2];

/** Each eye needs a slightly different energy, so you have to start low and step up (range UNSOURCED). */
export const newCapsule = (rng = Math.random) => ({ need: Math.round((1 + rng() * 0.6) * 10) / 10, seed: Math.floor(rng() * 1e6), base: Math.round(13 + rng() * 5) });

export const capsuleDepthAt = (x, y) => CAPSULE_DEPTH - (x * x + y * y) / (2 * CAPSULE_CURVE);
/** How far the point of focus is behind the capsule, in µm. Negative is in front, inside the lens. */
export const focusError = (focus, x, y) => (focalDepth(focus) - capsuleDepthAt(x, y)) * 1000;
/** Distance between the two aiming dots in mm, before the drawing gain. */
export const dotGap = (errUm) => 2 * (Math.abs(errUm) / 1000) * Math.tan((CONE_DEG / 2) * (Math.PI / 180));
export const merged = (errUm) => Math.abs(errUm) <= 60;
export const holeRadius = (mj) => Math.min(0.45, 0.18 + 0.06 * mj); // UNSOURCED

/** One pulse. Returns {kind: 'cut'|'pit'|'weak'|'far', plane, x, y, mj, r}. */
export function pulse(capsule, { x, y, focus, offset, energy }) {
  const plane = focusError(focus, x, y) + offset;
  // Strong pulses damage a wider zone, so they need more room (UNSOURCED)
  const room = PIT_UM + Math.max(0, energy - 2) * 80;
  let kind;
  if (plane < room) kind = 'pit';
  else if (plane > MAX_PLANE) kind = 'far';
  else kind = energy + 1e-9 >= capsule.need + Math.max(0, plane - 300) / 250 ? 'cut' : 'weak';
  return { kind, plane: Math.round(plane), x, y, mj: energy, r: kind === 'cut' ? holeRadius(energy) : 0 };
}

function hull(points) {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list) => {
    const out = [];
    for (const q of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

/**
 * Cuts that join up open as one hole: the capsule is under tension, so the flaps between them pull back. Drawn as the
 * outline around each joined group, which is a teaching shortcut (UNSOURCED).
 */
export function openings(shots) {
  const cuts = shots.filter((s) => s.kind === 'cut');
  const seen = new Set();
  const groups = [];
  for (const first of cuts) {
    if (seen.has(first)) continue;
    const group = [];
    const queue = [first];
    seen.add(first);
    while (queue.length) {
      const a = queue.pop();
      group.push(a);
      for (const b of cuts) if (!seen.has(b) && Math.hypot(a.x - b.x, a.y - b.y) <= a.r + b.r + 0.12) { seen.add(b); queue.push(b); }
    }
    groups.push({ outline: hull(group), r: Math.min(...group.map((g) => g.r)), size: group.length });
  }
  return groups.sort((a, b) => b.size - a.size);
}

function segment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
}
export function isOpen(groups, x, y) {
  return groups.some(({ outline: o, r }) => {
    let inside = o.length > 2;
    let near = Infinity;
    for (let i = 0; i < o.length; i++) {
      const a = o[i], b = o[(i + 1) % o.length];
      near = Math.min(near, segment(x, y, a, b));
      if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < 0) inside = false;
    }
    return inside || near <= r;
  });
}

/** Share (0 to 1) of the middle circle that is clear. */
export function cleared(shots, radius = GOAL_R) {
  const groups = openings(shots);
  let n = 0, open = 0;
  for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
    if (i * i + j * j > 100) continue;
    n++;
    if (isOpen(groups, (i / 10) * radius, (j / 10) * radius)) open++;
  }
  return open / n;
}
/** Widest clear circle around the middle, as a diameter in mm. */
export function clearWidth(shots) {
  const groups = openings(shots);
  for (let r = 0; r <= OPTIC_R; r += 0.1) {
    for (let a = 0; a < 36; a++) if (!isOpen(groups, r * Math.cos(a / 5.73), r * Math.sin(a / 5.73))) return Math.max(0, 2 * (r - 0.1));
  }
  return 2 * OPTIC_R;
}
export const totalEnergy = (shots) => Math.round(shots.reduce((sum, s) => sum + s.mj, 0) * 10) / 10;
export const pits = (shots) => shots.filter((s) => s.kind === 'pit').length;
export const nearEdge = (x, y) => Math.hypot(x, y) > OPTIC_R - EDGE_MM + 0.05;
export const isDone = (shots) => cleared(shots) >= 0.95;

/** Suggested places, in order. */
export function pattern(name) {
  if (name === 'circle') return Array.from({ length: 26 }, (_, i) => {
    const a = -Math.PI * 2 / 3 - (i / 26) * Math.PI * 2; // from about 7 o'clock, clockwise
    return { x: 1.7 * Math.cos(a), y: 1.7 * Math.sin(a) };
  });
  const line = [2, 1.5, 1, 0.5, 0, -0.5, -1, -1.5, -2];
  return [...line.map((y) => ({ x: 0, y })), ...line.filter(Boolean).map((v) => ({ x: -v, y: 0 }))];
}

/** Pressure an hour later (sizes of the rise are UNSOURCED; the 5 mmHg rule is sourced). */
export const pressureAfter = (capsule, shots, prepped) => capsule.base + (prepped ? 2 : 7) + (totalEnergy(shots) > TOTAL_MJ ? 5 : 0);

export const SYMPTOMS = [
  { id: 'floaters', text: 'A sudden burst of floaters', yes: true, why: 'Sudden floaters need urgent care. A few floaters for some weeks are expected.' },
  { id: 'flashes', text: 'Flashing lights', yes: true, why: 'Flashing lights need urgent care.' },
  { id: 'loss', text: 'Loss of vision', yes: true, why: 'Loss of vision needs urgent care.' },
  { id: 'pain', text: 'Bad pain or growing redness', yes: true, why: 'Bad pain or growing redness needs urgent care.' },
  { id: 'blur', text: 'Blur for a few hours from the drops', yes: false, why: 'Blur for about 4 hours comes from the widening drops. It is expected.' },
  { id: 'gritty', text: 'A slightly gritty eye that day', yes: false, why: 'A slightly gritty eye that day is expected.' },
];

export function summarize({ shots, prepped, errors = [], stopped = false }) {
  const good = [], fix = [];
  const total = totalEnergy(shots), marks = pits(shots), width = clearWidth(shots);
  if (isDone(shots)) good.push(`The middle is clear, about ${width.toFixed(1)} mm wide.`);
  else fix.push('The middle was not fully clear.');
  if (marks) fix.push(`You marked the lens ${marks} ${marks === 1 ? 'time' : 'times'}. Merge the dots on the capsule and keep the offset behind it.`);
  else good.push('No marks on the lens.');
  if (total > TOTAL_MJ) fix.push(`Total energy was ${total} mJ. Aim for under ${TOTAL_MJ} mJ.`);
  else good.push(`Total energy was ${total} mJ, under ${TOTAL_MJ} mJ.`);
  if (shots.some((s) => s.mj > ENERGY[1])) fix.push('Some pulses were over 2 mJ. Use the lowest energy that opens the capsule.');
  if (shots.some((s) => nearEdge(s.x, s.y))) fix.push('Some pulses were too close to the lens edge. Stay 1 mm inside it.');
  if (!prepped) fix.push('You skipped the pressure-lowering drop.');
  if (errors.includes('pressure')) fix.push('The pressure question needed a second try.');
  if (errors.includes('symptoms')) fix.push('The warning signs needed a second try.');
  return { passed: !stopped && isDone(shots) && marks < MAX_PITS, good, fix };
}
