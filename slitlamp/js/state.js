// Single source of truth for the controls. The view, the lamp diagram, the sliders and the lesson all read from here.
import { DEFAULTS, clamp } from './optics.js';

let state = { ...DEFAULTS };
const listeners = new Set();

export const get = () => state;

// "Settled" means the learner has stopped moving a control. The view follows every change; the lesson only judges settled ones,
// so sliding past a target doesn't count as reaching it.
const settleListeners = new Set();
const SETTLE_MS = 300;
let settleTimer = 0;

export function settle() {
  clearTimeout(settleTimer);
  settleListeners.forEach((fn) => fn(state));
}
export function settleSoon() {
  clearTimeout(settleTimer);
  settleTimer = setTimeout(settle, SETTLE_MS);
}
export function onSettle(fn) {
  settleListeners.add(fn);
  return () => settleListeners.delete(fn);
}

/** `pace` says how the drawing should follow: 'track' a drag, 'step' the drum, or 'glide' (see motion.js). */
export function set(patch, { settled = true, pace = 'glide' } = {}) {
  clearTimeout(settleTimer);
  const next = { ...state };
  for (const [k, v] of Object.entries(patch)) if (Number.isFinite(Number(v))) next[k] = clamp(k, Number(v));
  next.magIndex = Math.round(next.magIndex);
  next.filter = Math.round(next.filter);
  next.slitWidth = Math.round(next.slitWidth * 100) / 100; // what the page shows is what the lesson checks
  next.brightness = Math.round(next.brightness * 100) / 100;
  state = next;
  listeners.forEach((fn) => fn(state, pace));
  if (settled) settle();
}

export const reset = () => set(DEFAULTS);

export function subscribe(fn) {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}

// UI-only flags that are not controls (anatomy key, which lesson markers to show)
let flags = { anatomyKey: false, markers: false, control: null, eye: 'OD', dye: false, findings: [], look: 0, everted: false }; // control: the lever the current step needs
const flagListeners = new Set();
export const getFlags = () => flags;
export function setFlags(patch) {
  flags = { ...flags, ...patch };
  flagListeners.forEach((fn) => fn(flags));
}
export function subscribeFlags(fn) {
  flagListeners.add(fn);
  return () => flagListeners.delete(fn);
}
