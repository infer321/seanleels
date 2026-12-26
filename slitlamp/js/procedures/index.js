// Procedures: the list, and one procedure at a time. `mount(root, api, id)`.
import { PROCEDURES, LIMIT, UPDATED } from './data.js';
import { h, button } from './dom.js';
import { setOverlay } from '../view2d.js';
import { applyFindings } from '../findings/index.js';
import * as tonometry from './tonometry-view.js';
import * as foreignBody from './foreign-body-view.js';
import * as yag from './yag-view.js';

const VIEWS = { tonometry, 'foreign-body': foreignBody, 'yag-capsulotomy': yag };

function styles() {
  const href = new URL('../../css/procedures.css', import.meta.url).href;
  if (![...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href.split('?')[0] === href)) document.head.append(h('link', { rel: 'stylesheet', href }));
}

const status = (r) => (!r ? 'Not started' : r.done ? 'Done' : 'Try again');

function list(root, api) {
  const saved = api.load('procedures', {});
  root.append(h('section', { class: 'panel', 'aria-labelledby': 'procHeading' },
    h('h2', { id: 'procHeading' }, 'Procedures'),
    h('p', { class: 'note' }, LIMIT),
    h('ul', { class: 'list' }, PROCEDURES.map((p) => h('li', { class: 'item proc-item' },
      h('div', {}, h('a', { href: `#procedures/${p.id}` }, p.name), h('p', { class: 'help' }, p.about)),
      h('span', { class: 'status', 'data-state': saved[p.id]?.done ? 'done' : 'todo' }, status(saved[p.id])))))));
  api.setNow({ count: '', text: 'Pick a procedure.', hint: 'Each one takes a few minutes.', feedback: '' });
  return { destroy: () => root.replaceChildren() };
}

export function mount(root, api, id) {
  styles();
  const p = PROCEDURES.find((q) => q.id === id);
  if (!p) return list(root, api);

  const before = api.get();
  const flags = api.getFlags();
  const work = h('div', { class: 'proc-work' });
  let run = null;
  const start = () => {
    run?.destroy();
    work.replaceChildren();
    run = VIEWS[p.id].start(work, {
      ...api,
      procedure: p,
      again: start,
      /** Saves the best result so far and how many runs it took. */
      finish(result) {
        const all = api.load('procedures', {});
        const old = all[p.id] || {};
        api.save('procedures', { ...all, [p.id]: { done: old.done || result.passed, at: new Date().toISOString(), runs: (old.runs || 0) + 1, last: { passed: result.passed, toFix: result.fix.length } } });
      },
    });
  };
  root.append(h('section', { class: 'panel proc', 'aria-labelledby': 'procHeading' },
    h('div', { class: 'proc-head' }, h('h2', { id: 'procHeading' }, p.name), button('Start over', () => start(), 'quietbtn')),
    h('p', { class: 'note' }, LIMIT),
    h('p', {}, p.patient),
    work,
    h('details', { class: 'proc-more' }, h('summary', {}, 'Key facts'), h('ul', { class: 'proc-notes' }, p.facts.map((t) => h('li', {}, t)))),
    h('details', { class: 'proc-more' }, h('summary', {}, 'Sources and limits'),
      h('ul', { class: 'sources' }, p.sources.map((s) => h('li', {}, h('a', { href: s.url, rel: 'noopener' }, s.label)))),
      h('p', { class: 'help' }, 'Teaching values with no source yet:'),
      h('ul', { class: 'proc-notes help' }, p.unsourced.map((t) => h('li', {}, t)))),
    h('p', { class: 'meta' }, `Last updated ${UPDATED}`)));
  start();
  return {
    destroy() {
      run?.destroy();
      setOverlay(null);
      applyFindings([]);
      api.setFlags({ dye: flags.dye, control: null });
      api.set(before);
      root.replaceChildren();
      api.view.redraw();
    },
  };
}
