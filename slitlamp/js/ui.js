// Wires the page together: the lamp and its levers, sliders, view, anatomy key and the lesson.
import { get, set, settleSoon, reset, subscribe, getFlags, setFlags, subscribeFlags } from './state.js';
import { LIMITS, MAG_STEPS, FILTERS } from './optics.js';
import { createView } from './view2d.js';
import { createLamp } from './lamp.js';
import { createMotion } from './motion.js';
import { createLevers } from './levers.js';
import { createLesson } from './lessons.js';

const $ = (id) => document.getElementById(id);

// The width slider is logarithmic, so the fine end (thin slits) gets most of its travel
const W = LIMITS.slitWidth;
const widthFromSlider = (v) => W.min * Math.pow(W.max / W.min, v / 100);
const sliderFromWidth = (w) => (100 * Math.log(w / W.min)) / Math.log(W.max / W.min);

const shifted = (v, more, less) => (Math.abs(v) < 0.05 ? 'Centered' : `${Math.abs(v).toFixed(1)} mm ${v > 0 ? more : less}`);

const CONTROLS = [
  {
    key: 'slitWidth',
    id: 'cWidth',
    toState: widthFromSlider,
    toSlider: sliderFromWidth,
    text: (v) => `${v.toFixed(2)} mm`,
  },
  { key: 'slitHeight', id: 'cHeight', text: (v) => `${v.toFixed(1)} mm` },
  { key: 'illumAngle', id: 'cAngle', text: (v) => `${Math.round(v)}°` },
  {
    key: 'focus',
    id: 'cFocus',
    text: (v) => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`),
    aria: (v) => (Math.abs(v) < 0.05 ? 'centered' : `${Math.abs(v).toFixed(1)} ${v > 0 ? 'back, away from the patient, focusing in front' : 'forward, toward the patient, focusing deeper'}`),
  },
  { key: 'magIndex', id: 'cMag', text: (v) => `${MAG_STEPS[v]}×` },
  { key: 'aimX', id: 'cAimX', text: (v) => shifted(v, 'right', 'left') },
  { key: 'aimY', id: 'cAimY', text: (v) => shifted(v, 'up', 'down') },
  { key: 'filter', id: 'cFilter', text: (v) => FILTERS[v].name },
];
const STEPPED = ['magIndex', 'filter'];

function bindControls() {
  for (const c of CONTROLS) {
    const input = $(c.id);
    const out = $(`${c.id}Out`);
    let fromInput = false;
    // The first move after a press may be a click far along the track, so it glides. After that the drawing stays with the hand
    let pressed = false;
    input.addEventListener('pointerdown', () => { pressed = true; });
    input.addEventListener('input', () => {
      const raw = Number(input.value);
      fromInput = true;
      const pace = STEPPED.includes(c.key) ? 'step' : pressed ? 'glide' : 'track';
      pressed = false;
      set({ [c.key]: c.toState ? c.toState(raw) : raw }, { settled: false, pace });
      fromInput = false;
    });
    // Fires when a drag ends, and after each key press
    input.addEventListener('change', settleSoon);
    c.sync = (state) => {
      const v = state[c.key];
      const sv = c.toSlider ? c.toSlider(v) : v;
      // Leave the slider alone while the user is moving it, so it never snaps back
      if (!fromInput) input.value = sv;
      out.textContent = c.text(v);
      input.setAttribute('aria-valuetext', c.aria ? c.aria(v) : c.text(v));
    };
  }
  subscribe((state) => CONTROLS.forEach((c) => c.sync(state)));
  $('resetBtn').addEventListener('click', () => reset());
}

function bindView() {
  const canvas = $('ocular');
  const caption = $('viewCaption');
  const view = createView(canvas, {
    onDescribe: (text) => {
      if (caption.textContent !== text) caption.textContent = text;
    },
  });
  // The flat diagram until the 3D lamp is ready, and for good if it can't run
  let lamp = createLamp($('lamp'));
  // One loop draws the view and the lamp in the same frame, so they can't drift apart
  const motion = createMotion(get(), (shown) => {
    view.draw(shown, getFlags(), get());
    lamp(shown, get());
  });
  createLevers({ getText: (key) => CONTROLS.find((c) => c.key === key).text(get()[key]) }).then(
    (draw) => {
      lamp = draw;
      motion.redraw();
    },
    () => {
      // No WebGL, or the lamp was turned off with ?flat: the diagram and the sliders do the job
      document.documentElement.classList.add('flat');
      $('sliders').open = true;
    },
  );
  new ResizeObserver(() => view.resize()).observe(canvas);
  view.resize();
  subscribe((state, pace) => motion.to(state, pace));
  subscribeFlags(() => motion.redraw());

  // Phone: the current step pins under the view, so it needs to know how tall the view is
  const stage = document.querySelector('.stage');
  new ResizeObserver(() => document.documentElement.style.setProperty('--stage-h', `${Math.ceil(stage.getBoundingClientRect().height)}px`)).observe(stage);

  const key = $('keyBtn');
  key.addEventListener('click', () => {
    const on = key.getAttribute('aria-pressed') !== 'true';
    key.setAttribute('aria-pressed', String(on));
    key.textContent = on ? 'Hide anatomy key' : 'Show anatomy key';
    setFlags({ anatomyKey: on });
  });
  subscribeFlags((flags) => {
    $('keyNote').hidden = !flags.anatomyKey || flags.markers;
    $('markerNote').hidden = !flags.markers;
    // Naming the parts is a test, so nothing on the page gives the answers away
    key.disabled = flags.markers;
    $('refLabels').style.display = flags.markers ? 'none' : '';
  });
}

async function bindLesson() {
  const els = {
    title: $('lessonTitle'),
    intro: $('lessonIntro'),
    updated: $('lessonUpdated'),
    list: $('steps'),
    feedback: $('feedback'),
    showMe: $('showMe'),
    restart: $('restart'),
    progress: $('progress'),
    now: $('now'),
    nowCount: $('nowCount'),
    nowText: $('nowText'),
    nowHint: $('nowHint'),
    coach: $('coach'),
    tryNext: $('tryNext'),
  };
  try {
    const res = await fetch('lessons/optic-section.json');
    if (!res.ok) throw new Error(res.status);
    createLesson(await res.json(), els);
  } catch {
    els.feedback.textContent = 'The lesson could not load. The controls and the view still work. Try reloading the page.';
  }
}

bindControls();
bindView();
bindLesson();
