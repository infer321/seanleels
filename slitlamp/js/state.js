// Single source of truth for the controls. The view, the lamp diagram, the sliders and the lesson all read from here.
import { DEFAULTS, clamp } from './optics.js';

let state = { ...DEFAULTS };
const listeners = new Set();

export const get = () => state;

export function set(patch) {
  const next = { ...state };
  for (const [k, v] of Object.entries(patch)) next[k] = clamp(k, Number(v));
  next.magIndex = Math.round(next.magIndex);
  state = next;
  listeners.forEach((fn) => fn(state));
}

export const reset = () => set(DEFAULTS);

export function subscribe(fn) {
  listeners.add(fn);
  fn(state);
  return () => listeners.delete(fn);
}

// UI-only flags that are not controls (anatomy key, which lesson markers to show)
let flags = { anatomyKey: false, markers: false };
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
