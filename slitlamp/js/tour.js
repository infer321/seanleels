// The first-visit tour: a few short steps in the page. It takes no focus on its own and blocks nothing.
import { load, save } from './store.js';

const STEPS = [
  { at: ['.stage'], text: 'This is what you see through the oculars. It changes as you work the lamp.' },
  // The 3D lamp's width knob, or its slider when the 3D lamp is off
  { at: ['#scene:not([hidden]) #lever-width:not([data-hidden])', '#scene:not([hidden])', '#sliders'], text: 'Click a ring on the lamp to open that part’s dial, or drag it. Try the slit width.', flat: 'These sliders work the lamp. Try the slit width.' },
  { at: ['#now'], text: 'This strip tells you what to do next. It stays in sight on every screen.' },
  { at: ['#places'], text: 'Start with a lesson in Learn. Cases, Procedures and Free practice are here too.' },
];

export function createTour() {
  const $ = (id) => document.getElementById(id);
  const box = $('tour');
  let i = -1;
  let ringed = null;
  let back = null;

  function ring(el) {
    ringed?.classList.remove('tour-target');
    ringed = el;
    ringed?.classList.add('tour-target');
  }

  function show(n, scroll) {
    i = n;
    const step = STEPS[n];
    const el = step.at.map((s) => document.querySelector(s)).find(Boolean);
    box.hidden = false;
    $('tourCount').textContent = `Tour, ${n + 1} of ${STEPS.length}:`;
    $('tourText').textContent = step.flat && el?.id === 'sliders' ? step.flat : step.text;
    const last = n === STEPS.length - 1;
    $('tourNext').textContent = last ? 'Done' : 'Next';
    $('tourSkip').hidden = last;
    document.documentElement.classList.add('touring');
    ring(el);
    if (scroll) el?.scrollIntoView({ block: 'nearest' });
  }

  function end(remember = true) {
    if (i < 0) return;
    const hadFocus = box.contains(document.activeElement);
    i = -1;
    ring(null);
    box.hidden = true;
    document.documentElement.classList.remove('touring');
    if (remember) save('tour', 'done');
    if (hadFocus) (back || $('screenTitle')).focus({ preventScroll: true });
    back = null;
  }

  $('tourNext').addEventListener('click', () => (i === STEPS.length - 1 ? end() : show(i + 1, true)));
  $('tourSkip').addEventListener('click', () => end());
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') end();
  });

  return {
    /** On a first visit only. */
    offer() {
      if (load('tour') !== 'done') show(0, false);
    },
    replay(returnTo) {
      back = returnTo;
      show(0, true);
      $('tourNext').focus({ preventScroll: true });
    },
    /** Moving on to a lesson or a case ends the tour; it has done its job. */
    end,
  };
}
