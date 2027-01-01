// Wires the page together: the instrument that is always there (lamp, view, sliders), and the screen that changes with the address.
import { get, set, settleSoon, reset, subscribe, onSettle, getFlags, setFlags, subscribeFlags } from './state.js';
import { LIMITS, MAG_STEPS, FILTERS, setEye } from './optics.js';
import { createView, setPainter, setOverlay } from './view2d.js';
import { createLife } from './life.js';
import { createLamp } from './lamp.js';
import { createMotion } from './motion.js';
import { createLevers, pointAt } from './levers.js';
import { load, save, clearAll } from './store.js';
import { HOME, PLACES, address, pageTitle, startRouter } from './router.js';
import { createTour } from './tour.js';
import { ORDER, nextUndone } from './lesson-core.js';
import { isDue } from './case-core.js';

const $ = (id) => document.getElementById(id);

// The width slider is logarithmic, so the fine end (thin slits) gets most of its travel
const W = LIMITS.slitWidth;
const widthFromSlider = (v) => W.min * Math.pow(W.max / W.min, v / 100);
const sliderFromWidth = (w) => (100 * Math.log(w / W.min)) / Math.log(W.max / W.min);

const shifted = (v, more, less) => (Math.abs(v) < 0.05 ? 'Centered' : `${Math.abs(v).toFixed(1)} mm ${v > 0 ? more : less}`);

// Positive is light from the viewer's left
const angleText = (v) => {
  const n = Math.abs(Math.round(v));
  return `${n} degree${n === 1 ? '' : 's'}, ${n ? `from the ${v > 0 ? 'left' : 'right'}` : 'straight on'}`;
};

const CONTROLS = [
  {
    key: 'slitWidth',
    id: 'cWidth',
    toState: widthFromSlider,
    toSlider: sliderFromWidth,
    text: (v) => `${v.toFixed(2)} mm`,
  },
  { key: 'slitHeight', id: 'cHeight', text: (v) => `${v.toFixed(1)} mm` },
  { key: 'illumAngle', id: 'cAngle', text: angleText, short: (v) => (Math.round(v) ? `${Math.abs(Math.round(v))}° from ${v > 0 ? 'left' : 'right'}` : '0°') },
  {
    key: 'focus',
    id: 'cFocus',
    text: (v) => (Math.abs(v) < 0.05 ? '0.0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`),
    aria: (v) => (Math.abs(v) < 0.05 ? 'centered' : `${Math.abs(v).toFixed(1)} ${v > 0 ? 'back, away from the patient, focusing in front' : 'forward, toward the patient, focusing deeper'}`),
  },
  { key: 'slitTurn', id: 'cTurn', text: (v) => (v ? `${Math.abs(v)}°, top to the ${v > 0 ? 'right' : 'left'}` : 'Upright') },
  { key: 'slitTilt', id: 'cTilt', text: (v) => `${v}°` },
  { key: 'magIndex', id: 'cMag', text: (v) => `${MAG_STEPS[v]}×` },
  { key: 'aimX', id: 'cAimX', text: (v) => shifted(v, 'right', 'left') },
  { key: 'aimY', id: 'cAimY', text: (v) => shifted(v, 'up', 'down') },
  { key: 'brightness', id: 'cBright', text: (v) => `${Math.round(v * 100)}%` },
  { key: 'filter', id: 'cFilter', text: (v) => FILTERS[v].name },
];
const STEPPED = ['magIndex', 'filter'];

function bindControls() {
  for (const c of CONTROLS) {
    const input = $(c.id);
    if (!c.toState) Object.assign(input, { min: LIMITS[c.key].min, max: LIMITS[c.key].max, step: LIMITS[c.key].step });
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
  createLevers({
    getText: (key) => {
      const c = CONTROLS.find((x) => x.key === key);
      return (c.short || c.text)(get()[key]);
    },
  }).then(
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

  // Phone: the current step pins under the view, and jumps must clear both, so the page needs to know how tall they are
  for (const [el, name] of [[document.querySelector('.stage'), '--stage-h'], [$('now'), '--now-h'], [$('tour'), '--tour-h']]) {
    new ResizeObserver(() => document.documentElement.style.setProperty(name, `${Math.ceil(el.getBoundingClientRect().height)}px`)).observe(el);
  }

  const stillBtn = $('stillBtn');
  let still = !!load('still', false);
  const life = createLife((eye) => view.live(eye), { still, busy: () => location.hash.startsWith('#/procedure') });
  const showStill = () => {
    stillBtn.setAttribute('aria-pressed', String(still));
    stillBtn.textContent = still ? 'Let the eye move' : 'Hold eye still';
  };
  stillBtn.addEventListener('click', () => {
    still = !still;
    save('still', still);
    life.hold(still);
    showStill();
  });
  showStill();
  // With reduced motion the eye never moves, so there is nothing to hold
  stillBtn.hidden = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const flip = $('flipBtn');
  flip.addEventListener('click', () => setFlags({ everted: !getFlags().everted }));

  const key = $('keyBtn');
  key.addEventListener('click', () => {
    setFlags({ anatomyKey: !getFlags().anatomyKey });
  });
  const showFlags = (flags) => {
    key.setAttribute('aria-pressed', String(!!flags.anatomyKey));
    flip.setAttribute('aria-pressed', String(!!flags.everted));
    flip.textContent = flags.everted ? 'Put the lid back' : 'Flip upper lid';
    key.textContent = flags.anatomyKey ? 'Hide anatomy key' : 'Show anatomy key';
    $('eyeName').textContent = `${flags.eye === 'OS' ? 'Left' : 'Right'} eye${flags.dye ? ', dye in' : ''}`;
    $('keyNote').hidden = !flags.anatomyKey || flags.markers;
    $('markerNote').hidden = !flags.markers;
    // Naming the parts is a test, so nothing on the page gives the answers away
    key.disabled = !!flags.markers;
  };
  subscribeFlags(showFlags);
  showFlags(getFlags());
  return { canvas, redraw: () => motion.redraw() };
}

// An email the learner reads and sends themselves. It says where they were and how the lamp was set, so the mistake can be found again
$('wrongLink').addEventListener('click', () => {
  const s = Object.entries(get()).map(([k, v]) => `${k} ${Math.round(v * 100) / 100}`).join(', ');
  const body = `What looks wrong:\n\n\nWhere: ${location.href}\nStep: ${$('nowText').textContent}\nEye: ${getFlags().eye}${getFlags().dye ? ', dye in' : ''}\nLamp: ${s}`;
  $('wrongLink').href = `mailto:slee0339@usc.edu?subject=${encodeURIComponent('Slit lamp simulator: this looks wrong')}&body=${encodeURIComponent(body)}`;
});

// ---- Screens ----

const MODULES = { start: './start.js', tutorial: './tutorial.js', learn: './lessons.js', cases: './cases.js', procedures: './procedures/index.js', practice: './practice.js' };
const CHOOSE = {
  start: 'What do you want to learn?',
  tutorial: 'See what each dial does.',
  learn: 'Choose a lesson. Each one takes a few minutes.',
  cases: 'Choose a case. Find the sign, then say what it is.',
  procedures: 'Choose a procedure and go through it step by step.',
  practice: 'Move any part of the lamp.',
};
const root = $('screen');
let open = null; // the screen on the page: { destroy }
let visit = 0; // goes up with every change of place, so a slow module can't open over a newer screen
let retries = 0;
let now = {};

/** Fills the strip. Only what is named changes. `work` says what the hand needs next, 'panel' or 'lamp': it comes first on a narrow page. `actions` is a list of { label, onClick, primary, id }: at most two. */
function setNow(patch) {
  now = { ...now, ...patch };
  const put = (id, text) => {
    const v = text == null ? '' : String(text);
    if ($(id).textContent !== v) $(id).textContent = v;
  };
  // "Step 3 of 8" reads as a label for the text after it
  put('nowCount', now.count ? String(now.count).replace(/([^.:!?])$/, '$1:') : '');
  put('nowText', now.text);
  put('nowHint', now.hint);
  put('feedback', now.feedback);
  document.documentElement.dataset.work = now.work || 'lamp';
  if ('actions' in patch) drawActions(patch.actions || []);
}

/** Scrolls the panel, when it scrolls by itself, so this part of it is in sight. Never moves the page. */
function reveal(el) {
  const box = root.getBoundingClientRect();
  if (root.scrollHeight <= root.clientHeight + 1) return;
  const at = el.getBoundingClientRect();
  if (at.top >= box.top && at.bottom <= box.bottom) return;
  root.scrollTop += at.top - box.top - 24;
}

/** Puts `el` where the learner is looking after a change of step: in the panel, or, on a narrow page, just under what is pinned. */
function bring(el) {
  reveal(el);
  const pinned = getComputedStyle($('now')).position === 'sticky' ? $('now').getBoundingClientRect().height + (innerWidth < 960 ? document.querySelector('.stage').getBoundingClientRect().height : 0) : 0;
  const top = el.getBoundingClientRect().top;
  if (top < Math.max(0, pinned) || top > innerHeight * 0.7) scrollBy(0, top - pinned - 16);
}

/** The coach's line under the eye. A screen gives its words, or null where there is no coach. Lessons start with it on, Free practice with it off. */
let coachText = null;
let coachPart = null;
const coachOn = (place) => load('coach', {})[place] ?? place === 'learn';
function setCoach(text, part = null) {
  coachText = text;
  const on = text !== null && coachOn(route.place);
  $('coachField').hidden = text === null;
  $('coachSwitch').setAttribute('aria-checked', String(on));
  $('coachSwitch').querySelector('.state').textContent = on ? 'on' : 'off';
  coachPart = part;
  // The arrow on the lamp goes with the words
  pointAt(on ? part : null);
  $('coach').hidden = !on;
  $('stage').classList.toggle('coached', on);
  const say = on ? text : '';
  if ($('coach').textContent !== say) $('coach').textContent = say;
}

/** A line under the eye that is always there, with its arrow: for Learn the lamp. The Tutor has a switch; this has none. */
function setLine(text, part = null) {
  $('coach').hidden = text === null;
  $('stage').classList.toggle('coached', text !== null);
  pointAt(part);
  if ($('coach').textContent !== (text ?? '')) $('coach').textContent = text ?? '';
}

function drawActions(actions) {
  const box = $('nowActions');
  const at = [...box.children].indexOf(document.activeElement);
  actions.forEach((a, i) => {
    let b = box.children[i];
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      box.append(b);
    }
    b.className = a.primary ? 'primary' : 'secondary';
    b.id = a.id || '';
    b.textContent = a.label;
    b.disabled = !!a.disabled;
    b.onclick = a.onClick;
  });
  while (box.children.length > actions.length) box.lastChild.remove();
  // Never drop the focus on the floor when the button that has it goes away
  if (at >= actions.length) (box.lastChild || $('screenTitle')).focus({ preventScroll: true });
}

function setTitle(route, name) {
  const title = route.id ? name : PLACES[route.place];
  $('screenTitle').textContent = title;
  $('printTitle').textContent = title;
  document.title = pageTitle(route, name);
}

/** What a screen gets. Anything it subscribes to is also dropped when it closes, in case it forgets. */
function createApi(route, view) {
  const offs = new Set();
  let live = true;
  const own = (subscribeTo) => (fn) => {
    const off = subscribeTo(fn);
    const drop = () => {
      offs.delete(drop);
      off();
    };
    offs.add(drop);
    return drop;
  };
  const api = {
    get, set, reset, getFlags, setFlags, load, view,
    save: (key, value) => {
      save(key, value);
      showPlaces();
    },
    subscribe: own(subscribe),
    onSettle: own(onSettle),
    subscribeFlags: own(subscribeFlags),
    setNow: (patch) => live && setNow(patch),
    setCoach: (text, part) => live && setCoach(text, part),
    setLine: (text, part) => live && setLine(text, part),
    reveal: (node) => live && reveal(node),
    bring: (node) => live && bring(node),
    setTitle: (name) => live && setTitle(route, name),
    home: address({ place: route.place }),
  };
  const close = () => {
    live = false;
    [...offs].forEach((off) => off());
  };
  return { api, close };
}

/** A healthy right eye, no dye, and the controls where they start. */
function restInstrument() {
  setPainter(null);
  setOverlay(null);
  setEye();
  setFlags({ anatomyKey: false, markers: false, control: null, eye: 'OD', dye: false, findings: [], look: 0, everted: false });
  reset();
}

function message(text, button) {
  const p = document.createElement('p');
  p.className = 'screen-message';
  p.textContent = text;
  root.replaceChildren(p);
  if (!button) return;
  p.setAttribute('role', 'alert');
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'secondary';
  b.id = 'retry';
  b.textContent = button.label;
  b.addEventListener('click', button.onClick);
  root.append(b);
}

async function show(route, view) {
  const mine = ++visit;
  const leaving = open;
  open = null;
  if (leaving) {
    try {
      leaving.destroy();
    } catch (e) {
      console.error(e);
    }
    restInstrument();
  }

  // Someone who followed a link to a case has found the other places already
  if (!FIRST.includes(route.place) && !allOpen()) save('open', true);
  showPlaces();
  const name = route.id ? route.id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()) : PLACES[route.place];
  document.documentElement.dataset.layout = route.id || route.place === 'tutorial' ? 'do' : 'choose';
  document.documentElement.dataset.place = route.place;
  document.querySelectorAll('#places a').forEach((a) => {
    if (a.getAttribute('href') === `#${route.place}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  $('backLink').hidden = !route.id;
  $('backLink').href = address({ place: route.place });
  $('backLink').textContent = route.place === 'learn' ? 'All lessons' : `All ${PLACES[route.place].toLowerCase()}`;
  setTitle(route, name);
  setNow({ count: '', text: route.id ? 'Loading…' : CHOOSE[route.place], hint: '', feedback: '', actions: [], work: 'lamp' });
  setCoach(null);
  root.scrollTop = 0;
  message('Loading…');

  let session;
  try {
    // A new address on a retry, because some browsers remember that a module failed
    const mod = await import(MODULES[route.place] + (retries ? `?retry=${retries}` : ''));
    if (mine !== visit) return;
    session = createApi(route, view);
    const box = document.createElement('div');
    box.className = 'screen-root';
    root.replaceChildren(box);
    const screen = await mod.mount(box, session.api, route.id);
    const destroy = () => {
      try {
        screen?.destroy?.();
      } finally {
        session.close();
      }
    };
    // The learner moved on while this was loading
    if (mine !== visit) return void destroy();
    open = { destroy };
    if (now.text === 'Loading…') setNow({ text: '' });
    if (route.id && box.querySelector(`.item a[href^="#${route.place}/"]`)) {
      // No such lesson, case or procedure: the screen shows its list instead, so the address and the title say so
      const list = { place: route.place, id: null };
      history.replaceState(null, '', address(list));
      document.documentElement.dataset.layout = 'choose';
      $('backLink').hidden = true;
      setTitle(list);
      return;
    }
    // A heading still hidden ("Lesson complete") is not the name of the screen
    const heading = [...box.querySelectorAll('h1, h2, h3')].find((el) => !el.closest('[hidden]'));
    if (route.id && $('screenTitle').textContent === name && heading) setTitle(route, heading.textContent.trim());
    // The strip already shows the title, so the same words in the panel are for screen readers only
    heading?.classList.toggle('same-title', heading.textContent.trim() === $('screenTitle').textContent);
  } catch (e) {
    console.error(e);
    session?.close();
    if (mine !== visit) return;
    restInstrument();
    setCoach(null);
    setNow({ count: '', text: 'This screen did not load.', hint: 'The lamp still works.', feedback: '', actions: [], work: 'panel' });
    message('This part could not load. Check your connection, then try again. Your progress is safe.', {
      label: 'Try again',
      onClick: () => {
        retries++;
        $('screenTitle').focus({ preventScroll: true });
        show(route, view);
      },
    });
  }
}

/** After a change of place: scrolls so the part to use next is in sight. */
function arrive(route, fromStart) {
  if (fromStart) return scrollTo(0, 0);
  const top = document.querySelector('.sim').getBoundingClientRect().top + scrollY;
  if (scrollY > top) scrollTo(0, top);
  if (!route.id) {
    // On a narrow screen the list is under the lamp: bring its first rows up
    const below = root.getBoundingClientRect().top - (innerHeight - 260);
    if (below > 0) scrollBy(0, below);
  }
}

// ---- The first visit ----

const FIRST = ['start', 'tutorial', HOME]; // what a new learner sees
/** Cases, procedures and free practice wait until the first lesson is done, or until the learner asks for them. Any work saved before counts too. */
const allOpen = () => load('open') === true || Object.values(load('lessons', {}) || {}).some((l) => l?.done) || ['cases', 'procedures'].some((k) => Object.keys(load(k, {}) || {}).length > 0);

function showPlaces() {
  const all = allOpen();
  document.documentElement.dataset.open = all ? 'all' : 'first';
  // A case with something missed comes back a few days later
  const due = Object.values(load('cases', {}) || {}).filter((r) => isDue(r)).length;
  document.querySelector('#places a[href="#cases"]').textContent = due ? `Cases, ${due} to review` : 'Cases';
  // Plain words under the eye until then, and always in Learn the lamp
  const plain = !all || route?.place === 'tutorial';
  if (!!getFlags().plain !== plain) setFlags({ plain });
}

$('skipFirst').addEventListener('click', () => {
  save('open', true);
  showPlaces();
  document.querySelector('#places a[aria-current]').focus();
});

/** The bare address opens the start menu. Someone who has begun goes back to where they were. */
function startAddress() {
  if (location.hash.replace(/^#\/?/, '')) return;
  const done = load('lessons', {}) || {};
  const left = load('lesson')?.id;
  if (!ORDER.includes(left) && !Object.values(done).some((l) => l?.done)) {
    const at = load('tutorial', null)?.at;
    history.replaceState(null, '', address({ place: at ? 'tutorial' : 'start' }));
    return;
  }
  const id = ORDER.includes(left) ? left : nextUndone(done);
  if (id) history.replaceState(null, '', address({ place: HOME, id }));
}

// ---- Help ----

function bindHelp(tour, again) {
  const help = $('help');
  const btn = $('helpBtn');
  const ask = (on) => {
    $('clearAsk').hidden = !on;
    $('clearBtn').hidden = on;
  };
  btn.addEventListener('click', () => {
    ask(false);
    $('clearDone').textContent = '';
    help.showModal();
    help.scrollTop = 0;
  });
  $('helpClose').addEventListener('click', () => help.close());
  // A click on the backdrop lands on the dialog itself
  help.addEventListener('click', (e) => {
    if (e.target === help) help.close();
  });
  $('tourAgain').addEventListener('click', () => {
    help.close();
    tour.replay(btn);
  });
  $('clearBtn').addEventListener('click', () => {
    ask(true);
    $('clearNo').focus();
  });
  $('clearNo').addEventListener('click', () => {
    ask(false);
    $('clearBtn').focus();
  });
  $('clearYes').addEventListener('click', () => {
    clearAll();
    ask(false);
    $('clearDone').textContent = 'Cleared. Nothing is saved on this device now.';
    $('clearBtn').focus();
    again();
  });
  return () => help.open && help.close();
}

bindControls();
const view = bindView();
const tour = createTour();
let route = null;
$('coachSwitch').addEventListener('click', () => {
  save('coach', { ...load('coach', {}), [route.place]: !coachOn(route.place) });
  setCoach(coachText, coachPart);
});
const closeHelp = bindHelp(tour, () => show(route, view));

// "Skip to" links must not change the address, which says which screen is open
document.querySelector('.skip-link').addEventListener('click', (e) => {
  e.preventDefault();
  $('screenTitle').focus();
});

startAddress();
startRouter((next, first) => {
  const fromStart = route?.place === 'start';
  route = next;
  closeHelp();
  if (next.id) tour.end();
  const mine = visit + 1;
  const since = performance.now();
  // Leaving the menu, the lamp and the eye appear above it. The browser must not scroll to keep its place
  const html = document.documentElement;
  if (fromStart) html.style.overflowAnchor = 'none';
  const opened = show(next, view);
  if (first) return;
  $('screenTitle').focus({ preventScroll: true });
  arrive(next, fromStart);
  // The strip and the panel change size as the screen fills in, so check once more, unless it was slow and the learner has moved on
  opened.then(() => {
    if (fromStart) return requestAnimationFrame(() => requestAnimationFrame(() => { html.style.overflowAnchor = ''; }));
    if (mine === visit && performance.now() - since < 1500) requestAnimationFrame(() => requestAnimationFrame(() => arrive(route)));
  });
});
