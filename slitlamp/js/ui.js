// Wires the page together: sliders, view, lamp diagram, anatomy key and the lesson.
import { get, set, settleSoon, reset, subscribe, getFlags, setFlags, subscribeFlags } from './state.js';
import { LIMITS, MAG_STEPS, magOf } from './optics.js';
import { createView } from './view2d.js';
import { createLamp } from './lamp.js';
import { createLesson } from './lessons.js';

const $ = (id) => document.getElementById(id);

// The width slider is logarithmic, so the fine end (thin slits) gets most of its travel
const W = LIMITS.slitWidth;
const widthFromSlider = (v) => W.min * Math.pow(W.max / W.min, v / 100);
const sliderFromWidth = (w) => (100 * Math.log(w / W.min)) / Math.log(W.max / W.min);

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
];

function bindControls() {
  for (const c of CONTROLS) {
    const input = $(c.id);
    const out = $(`${c.id}Out`);
    let fromInput = false;
    input.addEventListener('input', () => {
      const raw = Number(input.value);
      fromInput = true;
      set({ [c.key]: c.toState ? c.toState(raw) : raw }, { settled: false });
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
  new ResizeObserver(() => view.resize()).observe(canvas);
  view.resize();
  subscribe((state) => view.request(state, getFlags()));
  subscribeFlags((flags) => view.request(get(), flags));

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

function bindLamp() {
  const update = createLamp($('lamp'));
  subscribe((state) => update(state, magOf(state)));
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
bindLamp();
bindLesson();
