// The Tutorial: every dial on the lamp, one at a time, and what each does to the view. Nothing to pass, no terms to know.
import { inFocus, focalDepth } from './optics.js';
import { focusFor } from './coach.js';

const START = { slitWidth: 1, slitHeight: 8, illumAngle: 45, magIndex: 1, aimX: 0, aimY: 0, filter: 0, brightness: 1, slitTurn: 0, slitTilt: 0 };
START.focus = focusFor(START, 'cornea');
const LENS = focusFor(START, 'lens');

// `part` is the lever (levers.js), `key` the control it moves. Each stop is a setting to try and what the eye shows there.
// The line under the eye is the stop nearest to where the learner has the dial, unless `see` reads the lamp itself.
export const DIALS = [
  { part: 'width', key: 'slitWidth', name: 'Slit width', does: 'Makes the beam thin or wide.', log: true, stops: [
    ['Thin', 0.1, 'Thin: a slice, so you can judge depth.'],
    ['Medium', 1.5, 'Medium: a block, so you see surface and depth.'],
    ['Wide', 8, 'Wide: lights a big area at once.'],
  ] },
  { part: 'height', key: 'slitHeight', name: 'Slit height', does: 'Makes the beam short or tall.', stops: [
    ['Short', 1, 'Short: a small spot of light.'],
    ['Medium', 4, 'Medium: part of the cornea is lit.'],
    ['Tall', 8, 'Tall: a long beam that shows how the cornea curves.'],
  ] },
  { part: 'angle', key: 'illumAngle', name: 'Light arm', does: 'Swings the light around the eye.', start: { slitWidth: 0.2 }, stops: [
    ['From the left', 45, 'From the left: the cornea and the iris light up in separate places, so you see depth.'],
    ['Straight on', 0, 'Straight on: it all lines up, so depth is hard to see.'],
    ['From the right', -45, 'From the right: the same view, the other way around.'],
  ] },
  { part: 'joystick', key: 'focus', name: 'Joystick, in and out', does: 'Moves the whole lamp closer or farther. This is how you focus.', start: { slitWidth: 0.3 }, stops: [
    ['Pulled back', 4], ['Middle', START.focus], ['Pushed in', LENS],
  ], see: (s) => {
    if (inFocus(s, 'cornea')) return 'The cornea is sharp. It is the clear front of the eye.';
    if (inFocus(s, 'lens')) return 'Deeper: the lens, behind the pupil, is sharp and the cornea is blurry.';
    return focalDepth(s.focus) < 0 ? 'Too far back: everything is blurry.' : 'Pushed in: the cornea blurs and deeper parts get sharper.';
  } },
  { part: 'joystick', key: 'aimX', name: 'Joystick, side to side', does: 'Slides the whole lamp across the eye.', stops: [
    ['Left', -4, 'Left: you are looking at the left side of the eye.'],
    ['Center', 0, 'Center: you are looking at the pupil.'],
    ['Right', 4, 'Right: you are looking at the right side of the eye.'],
  ] },
  { part: 'twist', key: 'aimY', name: 'Joystick ring', does: 'Raises or lowers the whole lamp.', stops: [
    ['Low', -4, 'Low: you are looking at the bottom of the eye.'],
    ['Center', 0, 'Center: you are level with the pupil.'],
    ['High', 4, 'High: you are looking at the top of the eye.'],
  ] },
  { part: 'mag', key: 'magIndex', name: 'Magnification', does: 'Zooms in or out.', stops: [
    ['6×', 0, 'Low: you see the whole eye. Start here.'],
    ['16×', 2, 'Medium: bigger, but you see less of the eye.'],
    ['40×', 4, 'High: a tiny area, very close. It blurs easily.'],
  ] },
  { part: 'brightness', key: 'brightness', name: 'Brightness', does: 'Makes the light brighter or dimmer.', stops: [
    ['Dim', 0.15, 'Dim: the beam is faint.'],
    ['Medium', 0.5, 'Medium: the beam is easier to see.'],
    ['Bright', 1, 'Bright: easiest to see, but harsh for the patient.'],
  ] },
  { part: 'filter', key: 'filter', name: 'Filter', does: 'Changes the color of the light.', start: { slitWidth: 8 }, stops: [
    ['Open', 0, 'Open: plain white light.'],
    ['Grey', 1, 'Grey: the same light, dimmer.'],
    ['Green', 2, 'Green, or red-free: red things, like blood vessels, look darker.'],
    ['Blue', 3, 'Cobalt blue: used with a dye that glows green. There is no dye here.'],
  ] },
  { part: 'swivel', key: 'slitTurn', name: 'Slit turn', does: 'Turns the beam from upright to flat.', stops: [
    ['Upright', 0, 'Upright: the usual way.'],
    ['Slanted', 45, 'Slanted: the beam leans.'],
    ['Flat', 90, 'Flat: the beam lies on its side.'],
  ] },
  { part: 'incline', key: 'slitTilt', name: 'Tilt', does: 'Tips the light so it comes from below.', start: { slitWidth: 6, illumAngle: 30 }, stops: [
    ['Level', 0, 'Level: the usual way. Look for the lamp’s small bright reflection.'],
    ['Tipped', 20, 'Tipped: the reflection moves down, out of your way.'],
  ] },
];

const EVERY = 1900; // ms on each stop in "Show me": the glide takes 0.6 s, the rest is for looking

/** What the view shows with this dial where it is. */
export function seen(dial, state) {
  if (dial.see) return dial.see(state);
  const at = dial.log ? Math.log : (v) => v;
  return dial.stops.reduce((a, b) => (Math.abs(at(b[1]) - at(state[dial.key])) < Math.abs(at(a[1]) - at(state[dial.key])) ? b : a))[2];
}

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

export function mount(root, api) {
  let i = 0; // the open dial. DIALS.length when it is finished
  let tried = false; // moved, by the learner or by "Show me"
  let timer = 0;
  let setting = true; // the lamp is being put in place, not worked
  const kept = api.load('tutorial', null);
  const known = new Set(Array.isArray(kept?.tried) ? kept.tried : []);

  const rows = DIALS.map((d, n) => {
    const name = el('button', { type: 'button', className: 'dial-name-btn', textContent: d.name, onclick: () => go(n) });
    const state = el('span', { className: 'step-state' });
    const stops = d.stops.map(([label, value]) => el('button', { type: 'button', className: 'secondary', textContent: label, onclick: () => { stop(); api.set({ [d.key]: value }); } }));
    const more = el('div', { className: 'dial-more' }, el('p', { className: 'help', textContent: d.does }), el('div', { className: 'dial-stops', role: 'group' }, ...stops));
    more.lastChild.setAttribute('aria-label', `Try: ${d.name}`);
    return { li: el('li', { className: 'step' }, el('div', { className: 'step-head' }, name, state), more), name, state, more, stops };
  });
  root.replaceChildren(
    el('h2', { textContent: 'Tutorial' }),
    el('ol', { className: 'steps dial-list' }, ...rows.map((r) => r.li)),
    el('p', { className: 'note', textContent: 'The eye is healthy and drawn by a simple model. How far the slit turn and tilt go is a guess with no source.' }),
  );

  /** The line under the eye, and which stop the dial is on. Follows the hand. */
  function look(state) {
    const d = DIALS[i];
    if (!d) return;
    api.setLine(seen(d, state), d.part);
    rows[i].stops.forEach((b, n) => b.setAttribute('aria-pressed', String(Math.abs(d.stops[n][1] - state[d.key]) < 0.02)));
  }

  function moved() {
    tried = true;
    known.add(DIALS[i].key);
    keep();
    draw();
  }
  const keep = () => api.save('tutorial', { at: i < DIALS.length ? DIALS[i].key : null, tried: [...known] });

  function draw() {
    const d = DIALS[i];
    rows.forEach((r, n) => {
      r.li.dataset.state = n === i ? 'current' : 'open';
      if (n === i) r.li.setAttribute('aria-current', 'step');
      else r.li.removeAttribute('aria-current');
      r.more.hidden = n !== i;
      r.state.textContent = n === i ? 'Now' : known.has(DIALS[n].key) ? 'Tried' : '';
    });
    if (!d) {
      api.setNow({ count: '', text: 'That is every dial on the lamp.', hint: 'Next, Teaching mode shows you how to use them together to examine an eye.', feedback: '', actions: [
        { label: 'Go to Teaching mode', id: 'toTeaching', primary: true, onClick: () => { location.hash = '#learn'; } },
        { label: 'Start again', id: 'tutorialAgain', onClick: () => go(0) },
      ] });
      return;
    }
    const last = i === DIALS.length - 1;
    api.setNow({
      count: `Dial ${i + 1} of ${DIALS.length}:`,
      text: `${d.name}. ${d.does}`,
      hint: timer ? 'Watch the eye.' : tried ? 'Keep playing with it, or go on.' : 'Move the part the arrow points at, or press Show me.',
      feedback: '',
      actions: [
        { label: timer ? 'Stop' : tried ? 'Show again' : 'Show me', id: 'showDial', primary: !tried, onClick: timer ? stop : play },
        { label: last ? 'Finish' : 'Next dial', id: 'nextDial', primary: tried, onClick: () => go(i + 1) },
      ],
    });
  }

  function stop() {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    draw();
  }

  /** Goes through the stops one by one, then back to the start, so the change is seen both ways. */
  function play() {
    const d = DIALS[i];
    const values = [...d.stops.map((s) => s[1]), { ...START, ...d.start }[d.key]];
    let n = 0;
    const next = () => {
      const more = n < values.length - 1;
      timer = more ? setTimeout(next, EVERY) : 0;
      api.set({ [d.key]: values[n++] });
      draw();
    };
    next();
  }

  function go(n) {
    stop();
    i = n;
    tried = false;
    setting = true;
    const d = DIALS[i];
    api.set({ ...START, ...d?.start });
    api.setFlags({ control: d?.part || null });
    if (d) look(api.get());
    else api.setLine(null);
    keep();
    draw();
    if (d) api.reveal(rows[i].li);
    setting = false;
  }

  // A hand on the lamp ends "Show me"
  const lamp = document.querySelector('.sim');
  const hand = (e) => { if (e.target.closest('.room, .sliders')) stop(); };
  lamp.addEventListener('pointerdown', hand);
  lamp.addEventListener('keydown', hand);

  const at = DIALS.findIndex((d) => d.key === kept?.at);
  go(Math.max(0, at));
  let last = api.get();
  const off = api.subscribe((s) => {
    const d = DIALS[i];
    const worked = !setting && d && s[d.key] !== last[d.key];
    last = s;
    if (worked && !tried) moved();
    if (!setting) look(s);
  });
  return {
    destroy() {
      clearTimeout(timer);
      off();
      lamp.removeEventListener('pointerdown', hand);
      lamp.removeEventListener('keydown', hand);
      api.setLine(null);
    },
  };
}
