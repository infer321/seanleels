// Lets you work the 3D lamp by its own parts. Every lever writes to state.js, exactly like its slider.
import { get, set, settleSoon, getFlags, subscribeFlags, subscribe } from './state.js';
import { LIMITS } from './optics.js';
import { createDial } from './dial.js';

const $ = (id) => document.getElementById(id);
const range = (key) => LIMITS[key].max - LIMITS[key].min;
const PX = 200; // how far a hand moves for a control's whole range
const FOCUS_SPAN = 10; // mm of focus for that much hand. The whole range is longer, but any coarser and it is hard to stop on a layer
const CLICK = 44; // and for one click of the drum or the filter lever

// `move(start, dx, dy, tools)` turns a drag into new values. `keys` are the steps for the arrow keys: [across, up].
const LEVERS = [
  {
    name: 'angle', label: 'Light arm', key: 'illumAngle', keys: 1,
    // The arm follows the hand around the pivot
    move: (s, dx, dy, t) => ({ illumAngle: t.angle === null ? get().illumAngle : s.illumAngle + t.angle }),
  },
  {
    name: 'width', label: 'Slit width', key: 'slitWidth',
    // Same log scale as the slider, so the thin end is easy to hit
    move: (s, dx, dy) => ({ slitWidth: s.slitWidth * Math.pow(LIMITS.slitWidth.max / LIMITS.slitWidth.min, -dy / PX) }),
    key1: (s, n) => ({ slitWidth: n > 0 ? Math.max(s.slitWidth + 0.01, s.slitWidth * 1.12) : Math.min(s.slitWidth - 0.01, s.slitWidth / 1.12) }),
  },
  { name: 'height', label: 'Slit height', key: 'slitHeight', keys: 0.5, move: (s, dx, dy) => ({ slitHeight: snap('slitHeight', s.slitHeight + ((dx - dy) / PX) * range('slitHeight')) }) },
  { name: 'swivel', label: 'Slit turn', key: 'slitTurn', keys: 5, move: (s, dx) => ({ slitTurn: snap('slitTurn', s.slitTurn + (dx / PX) * range('slitTurn')) }) },
  { name: 'incline', label: 'Tilt', key: 'slitTilt', keys: 5, move: (s, dx, dy) => ({ slitTilt: snap('slitTilt', s.slitTilt - (dy / PX) * range('slitTilt')) }) },
  { name: 'filter', label: 'Filter', key: 'filter', keys: 1, stepped: true, move: (s, dx) => ({ filter: s.filter + Math.round(dx / CLICK) }) },
  { name: 'mag', label: 'Magnification', key: 'magIndex', keys: 1, stepped: true, move: (s, dx, dy) => ({ magIndex: s.magIndex + Math.round(-dy / CLICK) }) },
  {
    name: 'joystick', label: 'Joystick', key: 'focus', keys: 0.1, also: 'aimX',
    help: 'up arrow pushes toward the patient, left and right arrows slide the lamp across the eye',
    // Push the stick the way it leans on the screen. Its two directions follow the screen's, so pushing straight up only focuses
    move: (s, dx, dy, { axes }) => {
      const level = Math.abs(axes.right[0]) >= Math.abs(axes.right[1]); // seen from the side, left and right run up the screen
      const [across, along] = level ? [dx * Math.sign(axes.right[0]), dy * (Math.sign(axes.forward[1]) || -1)] : [dy * Math.sign(axes.right[1]), dx * (Math.sign(axes.forward[0]) || 1)];
      // A hand never moves quite straight: ignore a small drift to the side
      const steady = (v, main) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.35 * Math.abs(main));
      const right = steady(across, along);
      const forward = steady(along, across);
      return { focus: snap('focus', s.focus - (forward / PX) * FOCUS_SPAN), aimX: snap('aimX', s.aimX + (right / PX) * range('aimX')) };
    },
  },
  { name: 'twist', label: 'Joystick ring', key: 'aimY', keys: 0.1, move: (s, dx, dy) => ({ aimY: snap('aimY', s.aimY + ((dx - dy) / PX) * range('aimY')) }) },
  {
    name: 'brightness', label: 'Brightness', key: 'brightness', keys: 0.05, text: (v) => `${Math.round(v * 100)}%`,
    move: (s, dx, dy) => ({ brightness: snap('brightness', s.brightness + ((dx - dy) / PX) * range('brightness')) }),
  },
];
const byName = Object.fromEntries(LEVERS.map((l) => [l.name, l]));
const snap = (key, v) => Math.round(v / LIMITS[key].step) * LIMITS[key].step;

// Steps from a part to a free place for its marker, nearest first
const NEARBY = [];
for (let x = -13; x <= 13; x++) for (let y = -13; y <= 13; y++) NEARBY.push([x * 11, y * 11]);
NEARBY.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

// The part the tutor's arrow points at. It can be asked for before the lamp is ready
let target = null;
let aimArrow = () => {};
export function pointAt(name) {
  target = name;
  aimArrow();
}

/** Resolves with a function that draws the lamp. Rejects if 3D can't run here. */
export async function createLevers({ getText }) {
  if (new URLSearchParams(location.search).has('flat')) throw new Error('3D lamp turned off');
  const { createLamp3D } = await import('./lamp3d.js');
  const scene = $('scene');
  const stand = $('stand');
  const canvas = $('lamp3d');
  const figure = document.querySelector('.lamp-fig');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  scene.hidden = false;
  let lamp;
  try {
    lamp = createLamp3D(canvas, { reduced, onRender: () => place() });
  } catch (e) {
    scene.hidden = true;
    throw e;
  }
  figure.hidden = true;

  // One marker per lever: a handle for the hand, and a slider for the keyboard and screen readers
  const markers = LEVERS.map((l) => {
    const el = document.createElement('div');
    el.className = 'lever';
    el.id = `lever-${l.name}`;
    el.tabIndex = 0;
    el.setAttribute('role', 'slider');
    el.setAttribute('aria-label', l.help ? `${l.label}: ${l.help}` : l.label);
    el.setAttribute('aria-valuemin', LIMITS[l.key].min);
    el.setAttribute('aria-valuemax', LIMITS[l.key].max);
    if (l.name !== 'filter' && l.name !== 'joystick') el.setAttribute('aria-orientation', 'vertical');
    el.innerHTML = '<span class="ring"></span><span class="tag-name"></span><svg class="arrow" viewBox="0 0 32 48" aria-hidden="true"><path d="M11 2h10v24h9L16 46 2 26h9z"/></svg>';
    el.querySelector('.tag-name').textContent = l.label;
    el.addEventListener('pointerdown', (e) => grab(l, e, el, lamp.spotHeight(l.name)));
    // The dial opens when the part is worked, not merely passed with Tab
    el.addEventListener('keydown', (e) => {
      if (/^(Arrow|Page|Home|End|Enter| )/.test(e.key)) open(l);
      if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
      press(l, e);
    });
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') point(l.name); });
    el.addEventListener('pointerleave', () => point(null));
    $('levers').append(el);
    return { l, el };
  });
  aimArrow = () => markers.forEach(({ l, el }) => el.classList.toggle('is-target', l.name === target));
  aimArrow();
  const valueOf = (l) => (l.text ? l.text(get()[l.key]) : l.also && Math.abs(get()[l.also]) >= 0.05 ? `${getText(l.key)}, ${getText(l.also)}` : getText(l.key));
  subscribe((state) => {
    for (const { l, el } of markers) {
      const text = valueOf(l);
      el.setAttribute('aria-valuenow', state[l.key]);
      el.setAttribute('aria-valuetext', text);
    }
  });

  // The dial: the part you clicked, large, in the corner where it covers the fewest others
  const box = $('dial');
  const dial = createDial(box, {
    step: (l, key) => press(l, { key, preventDefault() {} }),
    text: valueOf,
    onClose: () => {
      const { el } = markers.find((m) => m.l === dial.lever());
      close();
      el.focus({ preventScroll: true, focusVisible: false });
    },
  });
  let pointed = null; // the part under the mouse
  const outline = () => {
    const name = dial.lever()?.name;
    lamp.outline([pointed, name]);
    markers.forEach(({ l, el }) => {
      el.classList.toggle('is-open', l.name === name);
      el.classList.toggle('is-pointed', l.name === pointed);
    });
  };
  function point(name) {
    if (name === pointed) return;
    pointed = name;
    outline();
  }
  function open(l) {
    if (dial.lever() === l) return;
    dial.open(l);
    document.documentElement.classList.add('dial-open');
    const [w, h, dw, dh] = [stand.clientWidth, stand.clientHeight, box.offsetWidth, box.offsetHeight];
    // Where the rings are, not only the parts: some rings had to move aside
    place();
    const spots = markers.flatMap((m) => [{ own: m.l === l, ...m.ring }, { own: m.l === l, ...lamp.spotAt(m.l.name) }]);
    // Nor over the arrow that points at it
    const aimed = markers.find((m) => m.l.name === target);
    if (aimed) spots.push({ own: true, x: aimed.ring.x, y: aimed.ring.y - 48 });
    const covered = ([right, bottom]) => {
      const [x, y] = [right ? w - dw : 0, bottom ? h - dh : 0];
      return spots.reduce((n, s) => n + (s.x > x - 22 && s.x < x + dw + 22 && s.y > y - 22 && s.y < y + dh + 22 ? (s.own ? 100 : 1) : 0), 0);
    };
    const [right, bottom] = [[1, 0], [0, 0], [1, 1], [0, 1]].reduce((best, c) => (covered(c) < covered(best) ? c : best));
    box.classList.toggle('at-left', !right);
    box.classList.toggle('at-bottom', !!bottom);
    outline();
  }
  function close() {
    over = false;
    document.documentElement.classList.remove('dial-open');
    dial.close();
    outline();
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !dial.lever() || document.querySelector('dialog[open]')) return;
    const { el } = markers.find((m) => m.l === dial.lever());
    const back = box.contains(document.activeElement);
    close();
    if (back) el.focus({ preventScroll: true });
  });
  window.addEventListener('hashchange', () => { if (!getFlags().control) close(); });

  // A lesson opens the dial its step needs. On a phone it is a bar at the bottom edge, but a very short one has no room for that
  // The hand may not be done with the last one, so the dial never changes under it
  let asked = null;
  let swap = 0;
  let worked = -Infinity; // when a part or the dial was last worked
  const PAUSE = 1200;
  box.addEventListener('pointerup', () => { worked = performance.now(); });
  // Nor under a mouse that rests on it: the next click would work a different part
  let over = false;
  box.addEventListener('pointerenter', (e) => { over = e.pointerType === 'mouse'; });
  box.addEventListener('pointerleave', () => {
    if (!over) return;
    over = false;
    if (asked && dial.lever() !== byName[asked]) { clearTimeout(swap); follow(); }
  });
  const follow = () => {
    const wait = scene.querySelector('.is-held') ? PAUSE : dial.lever() ? worked + PAUSE - performance.now() : 0;
    if (over && dial.lever()) return; // it goes on when the mouse leaves
    if (wait > 0) swap = setTimeout(follow, wait);
    else if (asked) open(byName[asked]);
  };
  const need = () => {
    const { control } = getFlags();
    markers.forEach(({ l, el }) => el.classList.toggle('is-needed', control === l.name));
    scene.classList.toggle('guided', !!control);
    if (control === asked) return;
    asked = control;
    clearTimeout(swap);
    if (!control) close();
    else if (window.matchMedia('(min-width: 960px), (min-height: 560px)').matches) follow();
  };
  subscribeFlags(need);
  lamp.setFlags(getFlags(), true);
  subscribeFlags((flags) => lamp.setFlags(flags));
  need();

  // Keep the markers on their parts, and far enough apart to press
  function place() {
    const w = stand.clientWidth;
    const h = stand.clientHeight;
    const named = scene.classList.contains('names');
    const at = markers.map((m) => ({ m, ...lamp.spotAt(m.l.name) })).sort((a, b) => a.y - b.y);
    const inside = ({ x, y }) => x >= 8 && x <= w - 8 && y >= 8 && y <= h - 8;
    at.forEach((a) => { a.seen = a.front && inside(a); a.x0 = a.x; a.y0 = a.y; }); // off the picture, the part itself is out of sight too
    if (named) for (let i = 1; i < at.length; i++) for (let j = 0; j < i; j++) {
      const [dx, dy] = [Math.abs(at[i].x - at[j].x), at[i].y - at[j].y];
      if (dx < 44 && dy < 44) at[i].y = at[j].y + 44;
      else if (dx < 280 && dy < 28) at[i].y = at[j].y + 28; // room for the names
    }
    // Without names, or where the names push one off the picture, each goes to the nearest free place beside its part
    if (!named || at.some((a) => a.seen && !inside(a))) {
      const taken = [];
      for (const a of at) {
        if (!a.seen) continue;
        const free = ([dx, dy]) => inside({ x: a.x + dx, y: a.y + dy }) && taken.every((t) => Math.abs(t.x - a.x - dx) >= 44 || Math.abs(t.y - a.y - dy) >= 44);
        // The place it had last time comes first, so it doesn't hop about while the lamp moves
        const [dx, dy] = [a.m.off || [0, 0], ...NEARBY].find(free) || [0, 0];
        a.m.off = [dx, dy];
        a.x += dx;
        a.y += dy;
        taken.push(a);
      }
    }
    for (const { m, x, y, x0, y0, seen } of at) {
      const out = !seen || !inside({ x, y });
      m.ring = { x, y };
      m.el.toggleAttribute('data-hidden', out);
      m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      const off = Math.hypot(x0 - x, y0 - y);
      m.el.style.setProperty('--off', `${off > 12 ? off.toFixed(1) : 0}px`);
      m.el.style.setProperty('--turn', `${Math.atan2(y0 - y, x0 - x).toFixed(3)}rad`);
      m.el.classList.toggle('to-left', x > w * 0.55);
      m.el.classList.toggle('from-below', y < 72); // no room above, so the arrow comes up from under
    }
  }

  // Dragging
  function grab(l, e, el, height) {
    if (e.button) return;
    e.preventDefault();
    e.stopPropagation();
    const marker = markers.find((m) => m.l === l).el;
    marker.focus({ preventScroll: true, focusVisible: false });
    el.setPointerCapture(e.pointerId);
    const start = { ...get() };
    const x0 = e.clientX;
    const y0 = e.clientY;
    const box = stand.getBoundingClientRect();
    const angle = (ev) => lamp.angleAt(ev.clientX - box.left, ev.clientY - box.top, height);
    const a0 = l.name === 'angle' ? angle(e) : null;
    const axes = l.name === 'joystick' ? lamp.joystickAxes() : null;
    let moved = false;
    marker.classList.add('is-held');
    open(l);
    scene.classList.add('dragging');
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      moved = true;
      let turn = null;
      if (l.name === 'angle') {
        const a = angle(ev);
        if (a !== null && a0 !== null) turn = ((a - a0 + 540) % 360) - 180;
      }
      const patch = l.move(start, dx, dy, { axes, angle: turn });
      if (Object.entries(patch).some(([k, v]) => v !== get()[k])) set(patch, { settled: false, pace: l.stepped ? 'step' : 'track' });
    };
    const end = (ev) => {
      if (ev.pointerId !== undefined && ev.pointerId !== e.pointerId) return;
      window.removeEventListener('hashchange', end);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', end);
      el.removeEventListener('pointercancel', end);
      marker.classList.remove('is-held');
      worked = performance.now();
      scene.classList.remove('dragging');
      settleSoon();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    window.addEventListener('hashchange', end); // another screen: the hand lets go
  }

  function press(l, e) {
    const s = get();
    const big = e.shiftKey ? 5 : 1;
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    let patch;
    if (l.name === 'angle' && /Left|Right/.test(e.key)) patch = { illumAngle: s.illumAngle - dir * big }; // the way it swings on the screen
    else if (e.key === 'Home') patch = { [l.key]: LIMITS[l.key].min };
    else if (e.key === 'End') patch = { [l.key]: LIMITS[l.key].max };
    else if (!dir) return;
    else if (l.name === 'joystick' && /Left|Right/.test(e.key)) patch = { aimX: snap('aimX', s.aimX + dir * big * l.keys) };
    else if (l.name === 'joystick') patch = { focus: snap('focus', s.focus - dir * big * l.keys) };
    else if (l.key1) {
      patch = l.key1(s, dir);
      for (let i = 1; i < big * Math.abs(dir); i++) patch = l.key1({ ...s, ...patch }, dir);
    } else patch = { [l.key]: snap(l.key, s[l.key] + dir * (l.stepped ? 1 : big) * l.keys) };
    e.preventDefault();
    set(patch, { settled: false, pace: 'step' });
    settleSoon();
  }

  // The parts themselves, and the empty room
  const local = (e) => {
    const b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const hit = lamp.pick(...local(e));
    if (hit) return grab(byName[hit.control], e, canvas, hit.y);
    canvas.setPointerCapture(e.pointerId);
    let [x, y] = [e.clientX, e.clientY];
    let far = 0;
    const walk = (ev) => {
      lamp.orbit(ev.clientX - x, e.pointerType === 'touch' ? 0 : ev.clientY - y);
      [x, y] = [ev.clientX, ev.clientY];
      far = Math.max(far, Math.hypot(x - e.clientX, y - e.clientY));
      places.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    };
    const stop = () => {
      if (far < 4) close(); // a click on the empty room
      canvas.removeEventListener('pointermove', walk);
      canvas.removeEventListener('pointerup', stop);
      canvas.removeEventListener('pointercancel', stop);
    };
    canvas.addEventListener('pointermove', walk);
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !e.buttons) {
      const hit = lamp.pick(...local(e));
      scene.classList.toggle('on-part', !!hit);
      point(hit ? hit.control : null);
    }
  });
  canvas.addEventListener('pointerleave', () => point(null));
  // On a touch screen a finger on a part works the part; anywhere else it scrolls the page
  canvas.addEventListener('touchstart', (e) => {
    if (lamp.pick(...local(e.touches[0]))) e.preventDefault();
  }, { passive: false });

  const places = [...scene.querySelectorAll('[data-place]')];
  places.forEach((b) =>
    b.addEventListener('click', () => {
      lamp.goTo(b.dataset.place);
      places.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    }),
  );
  const names = $('namesBtn');
  const showNames = (on) => {
    names.setAttribute('aria-pressed', String(on));
    scene.classList.toggle('names', on);
    if (scene.clientWidth) place();
  };
  names.addEventListener('click', () => showNames(names.getAttribute('aria-pressed') !== 'true'));
  showNames(false);

  new ResizeObserver(() => lamp.resize()).observe(stand);
  lamp.resize();
  return (shown) => lamp.draw(shown);
}
