// What the simulator remembers, on this device only. Never patient data. If storage is off, everything still works for this visit.
const PREFIX = 'slitlamp:';
const visit = new Map();

export function load(key, fallback) {
  if (visit.has(key)) return visit.get(key);
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) ?? fallback);
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  visit.set(key, value);
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {}
}

export function clearAll() {
  visit.clear();
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch {}
}
