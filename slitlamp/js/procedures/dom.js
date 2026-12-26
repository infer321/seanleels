// Small page helpers shared by the three procedures.
import { scale, magOf } from '../optics.js';

let n = 0;
export const uid = (p = 'proc') => `${p}-${++n}`;

/** h('p', {class: 'help'}, 'text', node) */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}
export const button = (text, onclick, kind = 'secondary') => h('button', { type: 'button', class: kind, onclick }, text);
export const actions = (...kids) => h('div', { class: 'proc-actions next-action' }, kids);

/** A labelled range. Returns {el, set(value), input}. */
export function slider({ label, min, max, step, value, text = String, help, oninput }) {
  const id = uid();
  const out = h('output', { for: id });
  const input = h('input', { type: 'range', id, min, max, step, 'aria-describedby': help && `${id}-help` });
  const show = (v) => { out.textContent = text(v); input.setAttribute('aria-valuetext', text(v)); };
  input.value = value;
  show(value);
  input.addEventListener('input', () => { show(Number(input.value)); oninput(Number(input.value)); });
  return {
    input,
    set(v) { if (Math.abs(Number(input.value) - v) > step / 2) input.value = v; show(v); },
    el: h('div', { class: 'field' },
      h('div', { class: 'field-head' }, h('label', { for: id }, label), out), input,
      help && h('p', { class: 'help', id: `${id}-help` }, help)),
  };
}

/** One answer (radio) or several (checkbox). onpick gets the picked id, or the list of ticked ids. */
export function choices(legend, options, { many = false, value, onpick = () => {} } = {}) {
  const name = uid();
  const picked = () => {
    const ids = [...el.querySelectorAll('input:checked')].map((i) => i.value);
    return many ? ids : ids[0];
  };
  const on = (id) => (many ? (value || []).includes(id) : value === id);
  const el = h('fieldset', { class: 'proc-choices' }, h('legend', {}, legend), options.map((o) => {
    const input = h('input', { type: many ? 'checkbox' : 'radio', name, value: o.id, onchange: () => onpick(picked()) });
    input.checked = on(o.id);
    return h('label', {}, input, h('span', {}, o.text));
  }));
  return { el, picked };
}

export const steps = (names, at) => h('ol', { class: 'proc-steps', 'aria-label': 'Steps' }, names.map((t, i) =>
  h('li', { 'data-state': i < at ? 'done' : i === at ? 'now' : 'later', 'aria-current': i === at && 'step' }, t, i < at && h('span', { class: 'vh' }, ' done'))));

/** The panel a procedure draws its steps into. go(title, ...nodes) swaps the step and moves focus to its heading. */
export function stage(root, names, api) {
  const bar = h('div');
  const heading = h('h3', { tabindex: '-1', class: 'proc-title' });
  const body = h('div', { class: 'proc-body' });
  root.append(bar, heading, body);
  let first = true;
  return {
    body,
    go(at, title, ...nodes) {
      bar.replaceChildren(steps(names, at));
      heading.textContent = title;
      body.replaceChildren(...nodes.flat().filter(Boolean));
      if (!first) {
        heading.focus({ preventScroll: true });
        api?.reveal?.(bar);
        api?.bring?.(bar);
      }
      first = false;
      api?.view?.redraw?.(); // what a step draws on the eye shows at once, not at the next move
    },
  };
}

/** What went well, what to fix. */
export const summary = ({ passed, good, fix }, extra = []) => [
  h('p', { class: 'proc-verdict', 'data-ok': String(passed) }, passed ? (fix.length ? 'Done, with things to fix.' : 'Done. A clean run.') : 'Not there yet. Try it again.'),
  ...extra,
  good.length ? h('div', {}, h('h4', {}, 'What went well'), h('ul', { class: 'proc-notes' }, good.map((t) => h('li', {}, t)))) : null,
  fix.length ? h('div', {}, h('h4', {}, 'What to fix'), h('ul', { class: 'proc-notes' }, fix.map((t) => h('li', {}, t)))) : null,
];

/** Pointer and keys on the ocular canvas. Everything is undone by the returned function. */
export function canvasInput(api, { down, move, up, key, label }) {
  const c = api.view.canvas;
  const old = { tab: c.getAttribute('tabindex'), touch: c.style.touchAction, label: c.getAttribute('aria-label'), role: c.getAttribute('role') };
  c.tabIndex = 0;
  c.style.touchAction = 'none';
  c.setAttribute('role', 'application');
  c.setAttribute('aria-label', label);
  const place = (e) => {
    const r = c.getBoundingClientRect();
    const st = api.get();
    const s = scale(magOf(st), r.width);
    return { x: (e.clientX - r.left - r.width / 2) / s + st.aimX, y: -(e.clientY - r.top - r.height / 2) / s + st.aimY, px: e.clientX, py: e.clientY, s };
  };
  let held = false;
  const on = {
    pointerdown: (e) => { held = true; try { c.setPointerCapture(e.pointerId); } catch {} down?.(place(e)); },
    pointermove: (e) => { if (held) move?.(place(e)); },
    pointerup: () => { if (held) up?.(); held = false; },
    pointercancel: () => { held = false; up?.(); },
    keydown: (e) => { if (!e.ctrlKey && !e.metaKey && !e.altKey && key?.(e.key, e.shiftKey)) e.preventDefault(); },
  };
  for (const [k, f] of Object.entries(on)) c.addEventListener(k, f);
  return () => {
    for (const [k, f] of Object.entries(on)) c.removeEventListener(k, f);
    c.style.touchAction = old.touch;
    for (const [k, v] of [['tabindex', old.tab], ['aria-label', old.label], ['role', old.role]]) v === null ? c.removeAttribute(k) : c.setAttribute(k, v);
  };
}

export const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Keeps overlay drawing inside the round eyepiece. */
export function eyepiece(ctx, size) {
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
  ctx.clip();
}
export const mm = (v, more, less) => (Math.abs(v) < 0.05 ? 'Centered' : `${Math.abs(v).toFixed(1)} mm ${v > 0 ? more : less}`);
/** Seeded numbers, so a drawing stays the same between frames. */
export function noise(seed) {
  let a = seed | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
