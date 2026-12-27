// Case logic with no page in it: what was looked at, what was seen, and how an answer is judged. cases.js draws it.
import { changesForSign } from './coach.js';
import { EYE, inFocus, focalDepth, hitsCornea, corneaBackAt, irisDepthAt } from './optics.js';

export const PARTS = ['conjunctiva', 'cornea', 'chamber', 'iris', 'lens'];
export const PART_NAMES = { conjunctiva: 'Conjunctiva', cornea: 'Cornea', chamber: 'Anterior chamber', iris: 'Iris', lens: 'Lens' };
export const NEEDED = ['cornea', 'chamber']; // looked at before the case can be answered

const DEEP_MARGIN = 0.5; // mm of focus either side of the iris and the white of the eye that counts as looking there (a teaching default)

/** Which parts of the eye this settled view looks at. It depends on the lamp only, so it can't give a sign away. */
export function partsInView(state) {
  const parts = [];
  if (state.brightness != null && state.brightness < 0.2) return parts;
  const f = focalDepth(state.focus);
  const x = Math.abs(state.aimX || 0);
  const y = Math.abs(state.aimY || 0);
  const off = Math.hypot(x, y);
  // A turned slit covers more side to side and less up and down
  const turn = ((state.slitTurn || 0) * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const halfW = (state.slitWidth * cos + state.slitHeight * sin) / 2;
  const halfH = (state.slitHeight * cos + state.slitWidth * sin) / 2;
  const nearest = Math.hypot(Math.max(0, x - halfW), Math.max(0, y - halfH));
  const farthest = Math.hypot(x + halfW, y + halfH);
  if (x + halfW > EYE.irisRadius && Math.abs(f - EYE.limbusDepth) <= DEEP_MARGIN * 2) parts.push('conjunctiva');
  if (hitsCornea(state) && inFocus(state, 'cornea')) parts.push('cornea');
  const iris = irisDepthAt(Math.min(off, EYE.irisRadius));
  const inChamber = off < EYE.irisRadius && f > corneaBackAt(off) + 0.2 && f < iris - 0.2;
  // Judging the gap beside the limbus with a thin beam from far to the side also looks at the chamber
  const atLimbus = off > 4 && off < EYE.irisRadius && Math.abs(state.illumAngle) >= 50 && state.slitWidth <= 1 && inFocus(state, 'cornea');
  if (inChamber || atLimbus) parts.push('chamber');
  if (nearest < EYE.irisRadius && farthest > EYE.pupilRadius && Math.abs(f - iris) <= DEEP_MARGIN) parts.push('iris');
  if (nearest < EYE.pupilRadius && (inFocus(state, 'lens') || (off < EYE.pupilRadius && f > EYE.chamberDepth))) parts.push('lens');
  return parts;
}

/** Lamp settings that look at one part. Used when a learner asks for help, so nobody gets stuck. */
export function lookAt(part) {
  const base = { slitWidth: 1, slitHeight: 6, illumAngle: 35, magIndex: 1, aimX: 0, aimY: 0, filter: 0, brightness: 1, slitTurn: 0, slitTilt: 0 };
  const at = (depth) => Math.round((EYE.corneaThickness / 2 - depth) * 10) / 10;
  if (part === 'conjunctiva') return { ...base, slitWidth: 3, slitHeight: 8, magIndex: 0, aimX: 5.5, focus: at(EYE.limbusDepth) };
  if (part === 'cornea') return { ...base, focus: 0 };
  if (part === 'chamber') return { ...base, focus: at((EYE.corneaThickness + EYE.irisDepth) / 2) };
  if (part === 'iris') return { ...base, aimX: 3.5, focus: at(irisDepthAt(3.5)) };
  return { ...base, slitWidth: 0.5, focus: at(EYE.chamberDepth + 0.1) };
}

/** Every value has one home: the parts looked at, the signs seen, the answers. Plain data, so it can be saved as it is. */
export function createCase(data, saved = null) {
  let s = { stage: 'history', parts: [], seen: [], near: {}, dye: false, note: {}, dx: '', plan: '', reason: '', ...(saved || {}) };

  // Saved before the closest look was kept: there is nothing to say about it
  if (saved && !saved.near) s.near = null;

  const canAnswer = () => NEEDED.every((p) => s.parts.includes(p));

  /** Records one settled view, and for each sign not seen yet the closest look so far. Returns true when something new was added. */
  function look(state, flags, isVisible, howToSee) {
    const parts = PARTS.filter((p) => s.parts.includes(p) || partsInView(state).includes(p));
    const seen = data.signs.map((x) => x.id).filter((id) => s.seen.includes(id) || isVisible(id, state, flags));
    const near = { ...s.near };
    let closer = false;
    for (const { id } of howToSee ? data.signs : []) {
      const lacks = !seen.includes(id) && changesForSign(id, state, flags, isVisible, howToSee(id));
      if (!lacks || lacks.length > (near[id]?.length ?? Infinity)) continue;
      closer ||= lacks.length < (near[id]?.length ?? Infinity);
      near[id] = lacks;
    }
    const fresh = closer || parts.length > s.parts.length || seen.length > s.seen.length;
    s = { ...s, parts, seen, near };
    return fresh;
  }

  function put(patch) {
    s = { ...s, ...patch };
  }

  return { get: () => s, put, look, canAnswer, result: () => judge(data, s) };
}

/** Four plain checks: the signs, the note, the diagnosis and the next step. No points off for looking twice. */
export function judge(data, s) {
  const missed = data.signs.filter((x) => !s.seen.includes(x.id));
  const note = PARTS.map((part) => ({ part, given: s.note[part] || '', answer: data.note[part], right: s.note[part] === data.note[part] }));
  const dxRight = s.dx === data.dx.answer;
  const planBest = s.plan === data.plan.answer;
  const planRight = planBest || (data.plan.alsoOk || []).includes(s.plan);
  const keyMissed = missed.some((x) => x.key);
  const answered = dxRight && planRight;
  return {
    seen: data.signs.filter((x) => s.seen.includes(x.id)).map((x) => x.id),
    missed: missed.map((x) => x.id),
    skipped: PARTS.filter((p) => !s.parts.includes(p)),
    note,
    noteRight: note.filter((n) => n.right).length,
    dxRight,
    planBest,
    planRight,
    reasonRight: s.reason === data.plan.reasonAnswer,
    status: keyMissed ? 'missed' : answered ? 'solved' : 'retry',
  };
}

export const STATUS = { solved: 'Solved', missed: 'Missed signs', retry: 'Try again', started: 'In progress', new: 'Not started' };

/** What the list shows. A solved case stays solved, even while it is being practiced again. */
export function statusOf(record) {
  if (!record) return 'new';
  if (record.best === 'solved') return 'solved';
  return record.status || (record.draft ? 'started' : 'new');
}

/** The record to store when a case is finished. `missed` is how many signs were not seen. */
export function finish(record, status, draft, at, missed = 0) {
  return { status, best: record?.best === 'solved' ? 'solved' : status, draft, at, again: status !== 'solved' || missed > 0 };
}

export const DUE_DAYS = 2; // how long before a case with something missed is offered again (a teaching default)
export const isDue = (record, now = Date.now()) => !!record?.again && now - Date.parse(record.at) >= DUE_DAYS * 864e5;

/** The next case nobody has started, then the next one not solved. Returns null when all are solved. */
export function nextCase(cases, records, after = null) {
  const start = cases.findIndex((c) => c.id === after) + 1;
  const order = [...cases.slice(start), ...cases.slice(0, start)].filter((c) => c.id !== after);
  return (order.find((c) => statusOf(records[c.id]) === 'new') || order.find((c) => statusOf(records[c.id]) !== 'solved'))?.id || null;
}

/** The model exam note as plain text, ready to paste. */
export function noteText(data, choices, dxLabel) {
  const eye = data.eye === 'OD' ? 'right eye (OD)' : 'left eye (OS)';
  const line = (label, value) => `${label}: ${value}`;
  const abbr = { conjunctiva: 'C', cornea: 'K', chamber: 'AC', iris: 'I', lens: 'L' };
  return [
    `Slit lamp exam, ${eye}`,
    `Patient: ${data.history.age}, ${data.history.sex}. Fictional practice case.`,
    line('Complaint', data.history.complaint),
    line('Vision', data.history.vision),
    ...(data.history.pressure ? [line('Eye pressure', data.history.pressure)] : []),
    line('Lids and lashes (L/L)', 'not part of this simulator'),
    ...PARTS.map((p) => line(`${PART_NAMES[p]} (${abbr[p]})`, data.modelNote?.[p] || choices[p].find((c) => c.id === data.note[p]).label.toLowerCase())),
    line('Other eye', 'not part of this simulator; always examine both'),
    line('Assessment', dxLabel),
    line('Plan', data.planNote),
  ].join('\n');
}
