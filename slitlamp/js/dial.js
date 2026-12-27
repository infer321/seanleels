// The dial beside the lamp: one large copy of the part you clicked, that turns, swings or slides the way the part does.
// It holds the only number in the room. levers.js says which part is open and how a step changes it.
import { get, set, settleSoon, subscribe } from './state.js';
import { LIMITS, MAG_STEPS, FILTERS, focusLean } from './optics.js';

const RAD = Math.PI / 180;
const SIZE = 140; // the drawing's own units
const MID = SIZE / 2;
const frac = (key, v) => (v - LIMITS[key].min) / (LIMITS[key].max - LIMITS[key].min);
const snap = (key, v) => Number((Math.round(v / LIMITS[key].step) * LIMITS[key].step).toFixed(2));
const line = (x1, y1, x2, y2, cls = 'd-line') => `<line class="${cls}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
const words = (x, y, text) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}">${text}</text>`;

/** A round knob that turns 270 degrees over its range, clockwise for more. `marks` are the numbers around it. */
function knob(key, marks, label = (v) => v) {
  const turn = (v) => (frac(key, v) - 0.5) * 270;
  const at = (deg, r) => [MID + Math.sin(deg * RAD) * r, MID - Math.cos(deg * RAD) * r];
  const scale = marks.map((v) => line(...at(turn(v), 46), ...at(turn(v), 51)) + words(...at(turn(v), 61), label(v))).join('');
  const grip = Array.from({ length: 24 }, (_, i) => line(...at(i * 15, 36), ...at(i * 15, 41), 'd-grip')).join('');
  const angle = ({ x, y }) => Math.atan2(x - MID, MID - y) / RAD;
  return {
    svg: `${scale}<g data-move><circle class="d-body" cx="${MID}" cy="${MID}" r="42"/>${grip}${line(MID, 60, MID, 34, 'd-mark')}</g>`,
    pose: (g, s) => g.setAttribute('transform', `rotate(${turn(s[key]).toFixed(1)} ${MID} ${MID})`),
    tap: (s, p) => ({ [key]: snap(key, Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, (angle(p) / 270 + 0.5) * (LIMITS[key].max - LIMITS[key].min) + LIMITS[key].min))) }),
    // Adds up small turns, so it can go past the bottom without a jump
    drag: (s) => {
      let v = s[key];
      return (p, last) => {
        const by = ((angle(p) - angle(last) + 540) % 360) - 180;
        v = Math.min(LIMITS[key].max, Math.max(LIMITS[key].min, v + (by / 270) * (LIMITS[key].max - LIMITS[key].min)));
        return { [key]: snap(key, v) };
      };
    },
  };
}

/** A wheel seen from its rim. Push it up for more. `place` gives where a value sits on the rim, `value` goes back. */
function wheel(key, marks, label, place, value) {
  const rim = Array.from({ length: 80 }, (_, i) => line(44, (i - 40) * 8, 50, (i - 40) * 8, 'd-grip') + line(90, (i - 40) * 8, 96, (i - 40) * 8, 'd-grip')).join('');
  return {
    svg: `<clipPath id="dialRim"><rect x="43" y="6" width="54" height="128"/></clipPath><rect class="d-body" x="42" y="5" width="56" height="130" rx="2"/>
      <g clip-path="url(#dialRim)"><g data-move>${rim}${marks.map((v) => words(MID, place(v), label(v))).join('')}</g></g>${line(28, MID, 42, MID, 'd-mark')}${line(98, MID, 112, MID, 'd-mark')}`,
    pose: (g, s) => g.setAttribute('transform', `translate(0 ${(MID - place(s[key])).toFixed(1)})`),
    tap: (s, p) => ({ [key]: value(place(s[key]) + p.y - MID) }),
    drag: (s, from) => (p) => ({ [key]: value(place(s[key]) + from.y - p.y) }),
  };
}
const W = LIMITS.slitWidth;
const widthPlace = (v) => (Math.log(v / W.min) / Math.log(W.max / W.min)) * 240;

/** The light arm from above: the patient at the top, you at the bottom. */
function arm() {
  const [X, Y, R] = [MID, 26, 80];
  const at = (deg, r) => [X - Math.sin(deg * RAD) * r, Y + Math.cos(deg * RAD) * r];
  const [a, b] = [at(60, R), at(-60, R)];
  const angle = ({ x, y }) => Math.atan2(X - x, y - Y) / RAD;
  return {
    svg: `<path class="d-line" d="M ${a.join(' ')} A ${R} ${R} 0 0 0 ${b.join(' ')}"/>${[-60, -30, 0, 30, 60].map((d) => line(...at(d, R), ...at(d, R + 6))).join('')}
      ${words(10, 48, '60°')}${words(130, 48, '60°')}${words(X, 126, '0°')}<circle class="d-body" cx="${X}" cy="${Y}" r="9"/>${words(X, 9, 'Patient')}
      <g data-move>${line(X, Y + 9, X, Y + R - 12, 'd-mark')}<rect class="d-body" x="${X - 12}" y="${Y + R - 26}" width="24" height="26" rx="2"/></g>`,
    pose: (g, s) => g.setAttribute('transform', `rotate(${s.illumAngle.toFixed(1)} ${X} ${Y})`),
    tap: (s, p) => ({ illumAngle: Math.round(angle(p)) }),
    drag: (s, from) => (p) => ({ illumAngle: Math.round(s.illumAngle + ((angle(p) - angle(from) + 540) % 360) - 180) }),
  };
}

/** The filter lever and its four stops. Goes to the stop under the hand. */
function lever() {
  const [X, Y, R] = [MID, 128, 84];
  const turn = (i) => (i - 1.5) * 24;
  const at = (i, r) => [X + Math.sin(turn(i) * RAD) * r, Y - Math.cos(turn(i) * RAD) * r];
  const nearest = ({ x, y }) => Math.min(3, Math.max(0, Math.round(Math.atan2(x - X, Y - y) / RAD / 24 + 1.5)));
  return {
    svg: `${FILTERS.map((f, i) => line(...at(i, R + 4), ...at(i, R + 10)) + words(...at(i, R + 20), f.name.match(/green|blue|^\w+/i)[0].replace('Red', 'Green').replace('Cobalt', 'Blue'))).join('')}<g data-move>${line(X, Y, X, Y - R + 12, 'd-mark')}<circle class="d-body" cx="${X}" cy="${Y - R + 12}" r="13"/></g><circle class="d-body" cx="${X}" cy="${Y}" r="8"/>`,
    pose: (g, s) => g.setAttribute('transform', `rotate(${turn(s.filter)} ${X} ${Y})`),
    tap: (s, p) => ({ filter: nearest(p) }),
    drag: () => (p) => ({ filter: nearest(p) }),
  };
}

/** The joystick from above: away from you is toward the patient. */
function pad() {
  const TRAVEL = 32;
  const HAND = 0.6; // the stick moves less than the hand, for finer focus
  const per = (key) => (LIMITS[key].max / TRAVEL) * HAND;
  return {
    svg: `<circle class="d-pad" cx="${MID}" cy="${MID}" r="51"/>${line(MID, 26, MID, 114, 'd-grip')}${line(26, MID, 114, MID, 'd-grip')}${words(MID, 9, 'Patient')}${words(MID, 132, 'You')}
      <g data-move><circle class="d-body" cx="${MID}" cy="${MID}" r="14"/><circle class="d-dot" cx="${MID}" cy="${MID}" r="4"/></g>`,
    pose: (g, s) => g.setAttribute('transform', `translate(${((s.aimX / LIMITS.aimX.max) * TRAVEL).toFixed(1)} ${(focusLean(s.focus) * TRAVEL).toFixed(1)})`),
    drag: (s, from) => (p) => ({ aimX: snap('aimX', s.aimX + (p.x - from.x) * per('aimX')), focus: snap('focus', s.focus + (p.y - from.y) * per('focus')) }),
  };
}

const LESS_MORE = [['ArrowDown', '−', 'Less'], ['ArrowUp', '+', 'More']];
const DIALS = {
  height: { ...knob('slitHeight', [1, 2, 3, 4, 5, 6, 7, 8]), keys: LESS_MORE },
  swivel: { ...knob('slitTurn', [-90, -45, 0, 45, 90], (v) => `${Math.abs(v)}°`), keys: [['ArrowDown', '↺', 'Turn left'], ['ArrowUp', '↻', 'Turn right']] },
  incline: { ...knob('slitTilt', [0, 5, 10, 15, 20], (v) => `${v}°`), keys: LESS_MORE },
  twist: { ...knob('aimY', [-6, -3, 0, 3, 6], (v) => `${v < 0 ? '−' : ''}${Math.abs(v)}`), keys: [['ArrowDown', '↓', 'Lower'], ['ArrowUp', '↑', 'Higher']] },
  brightness: { ...knob('brightness', [0.1, 0.4, 0.7, 1], (v) => Math.round(v * 100)), keys: LESS_MORE },
  width: { ...wheel('slitWidth', [0.05, 0.1, 0.2, 0.5, 1, 2, 4, 8], (v) => v, widthPlace, (y) => W.min * Math.pow(W.max / W.min, Math.min(1, Math.max(0, y / 240)))), keys: LESS_MORE },
  mag: { ...wheel('magIndex', MAG_STEPS.map((_, i) => i), (i) => `${MAG_STEPS[i]}×`, (i) => i * 40, (y) => Math.min(MAG_STEPS.length - 1, Math.max(0, Math.round(y / 40)))), keys: LESS_MORE },
  angle: { ...arm(), keys: [['ArrowLeft', '←', 'Swing left'], ['ArrowRight', '→', 'Swing right']] },
  filter: { ...lever(), keys: [['ArrowDown', '←', 'Previous filter'], ['ArrowUp', '→', 'Next filter']] },
  joystick: { ...pad(), keys: [['ArrowLeft', '←', 'Slide left'], ['ArrowUp', '↑', 'Push in, toward the patient'], ['ArrowDown', '↓', 'Pull back'], ['ArrowRight', '→', 'Slide right']] },
};

/**
 * The dial in `box`. `step(lever, key)` moves a lever as its arrow key does, `text(lever)` is its number, and
 * `onClose` runs when the learner closes it.
 */
export function createDial(box, { step, text, onClose }) {
  box.innerHTML = `<div class="dial-head"><p><span class="dial-name"></span><span class="dial-value"></span></p><button type="button" class="dial-btn" aria-label="Close the dial">×</button></div>
    <svg class="dial-face" viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true"></svg><div class="dial-keys"></div>`;
  const $ = (cls) => box.querySelector(`.${cls}`);
  const face = $('dial-face');
  let l = null;
  let part = null;

  function show(state) {
    if (!l) return;
    DIALS[l.name].pose(part, state);
    $('dial-value').textContent = text(l);
  }
  subscribe(show);
  $('dial-btn').addEventListener('click', onClose);

  // `b` is where the drawing was when the hand took hold, so nothing that shifts it can move the control
  const point = (e, b) => {
    return { x: ((e.clientX - b.left) / b.width) * SIZE, y: ((e.clientY - b.top) / b.height) * SIZE };
  };
  let held = null;
  const put = (patch) => {
    if (Object.entries(patch).some(([k, v]) => v !== get()[k])) set(patch, { settled: false, pace: l.stepped ? 'step' : 'track' });
  };
  face.addEventListener('pointerdown', (e) => {
    if (e.button || held) return;
    e.preventDefault();
    face.setPointerCapture(e.pointerId);
    const b = face.getBoundingClientRect();
    const from = point(e, b);
    const start = { ...get() };
    held = { id: e.pointerId, b, from, start, last: from, moved: false, move: DIALS[l.name].drag(start, from) };
    face.classList.add('is-held');
  });
  face.addEventListener('pointermove', (e) => {
    if (e.pointerId !== held?.id) return;
    const p = point(e, held.b);
    if (!held.moved && Math.hypot(p.x - held.from.x, p.y - held.from.y) < 3) return;
    held.moved = true;
    put(held.move(p, held.last));
    held.last = p;
  });
  // A click on a number goes to it
  face.addEventListener('pointerup', (e) => {
    if (e.pointerId !== held?.id || held.moved) return;
    const { tap } = DIALS[l.name];
    if (tap) set(tap(held.start, held.from), { settled: false, pace: l.stepped ? 'step' : 'glide' });
  });
  // Also runs when the button is let go outside the window, or the browser takes the pointer away
  face.addEventListener('lostpointercapture', () => {
    if (!held) return;
    held = null;
    face.classList.remove('is-held');
    settleSoon();
  });

  // Hold a button to keep going
  let again = 0;
  const letGo = () => clearInterval(again);
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, letGo);
  const drop = () => {
    letGo();
    if (!held) return;
    held = null;
    face.classList.remove('is-held');
    settleSoon();
  };

  return {
    open(lever) {
      if (l === lever) return;
      drop();
      const had = box.contains(document.activeElement);
      l = lever;
      box.hidden = false;
      box.setAttribute('aria-label', `${l.label} dial`);
      $('dial-name').textContent = l.label;
      face.innerHTML = DIALS[l.name].svg;
      part = face.querySelector('[data-move]');
      $('dial-keys').replaceChildren(...DIALS[l.name].keys.map(([key, sign, label]) => {
        const b = document.createElement('button');
        Object.assign(b, { type: 'button', className: 'dial-btn', textContent: sign, ariaLabel: `${l.label}: ${label.toLowerCase()}` });
        b.addEventListener('click', () => step(l, key));
        b.addEventListener('pointerdown', (e) => {
          if (e.button) return;
          const t0 = performance.now();
          letGo();
          if (!l.stepped) again = setInterval(() => { if (performance.now() - t0 > 400) step(l, key); }, 60);
        });
        b.addEventListener('pointerleave', letGo);
        return b;
      }));
      // The buttons were just replaced, so give the keyboard its place back
      if (had) $('dial-keys').firstChild.focus({ preventScroll: true });
      show(get());
    },
    close() {
      drop();
      l = null;
      box.hidden = true;
    },
    lever: () => l,
  };
}
