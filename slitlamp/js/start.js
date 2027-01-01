// The start menu: two big choices, the lamp or the exam. Everything else is one quiet line.
import { DIALS } from './tutorial.js';
import { ORDER } from './lesson-core.js';

const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};

export function mount(root, api) {
  const tried = new Set(api.load('tutorial', null)?.tried || []);
  const parts = DIALS.filter((d) => tried.has(d.key)).length;
  const lessons = api.load('lessons', {}) || {};
  const done = ORDER.filter((id) => lessons[id]?.done).length;
  const lampFirst = parts < DIALS.length && !done; // which of the two gets the gold button

  const choice = (href, name, what, how, count, go, primary) =>
    el('section', { className: 'start-choice' },
      el('h3', { textContent: name }),
      el('p', { textContent: what }),
      el('p', { className: 'help', textContent: how }),
      el('p', { className: 'meta', textContent: count }),
      el('a', { className: `${primary ? 'primary' : 'secondary'} start-go`, href, textContent: go }));

  root.replaceChildren(
    el('h2', { textContent: 'Start' }),
    el('div', { className: 'start-choices' },
      choice('#tutorial', 'Learn the lamp', 'New to the slit lamp? Start here.', 'Turn each dial and see what it does to the eye.',
        parts ? `${parts} of ${DIALS.length} dials tried` : `${DIALS.length} dials, one at a time`, parts ? 'Keep going' : 'Start with the dials', lampFirst),
      choice('#learn', 'Learn the exam', 'Know the dials? Go here.', 'Use them together to examine an eye, step by step, with a tutor.',
        done ? `${done} of ${ORDER.length} lessons done` : `${ORDER.length} short lessons`, done ? 'Keep going' : 'Start the lessons', !lampFirst)),
    el('p', { className: 'start-more' }, 'Done this before? Go to ',
      el('a', { href: '#cases', textContent: 'Cases' }), ', ', el('a', { href: '#procedures', textContent: 'Procedures' }), ' or ', el('a', { href: '#practice', textContent: 'Free practice' }), '.'),
  );
  api.setNow({ count: '', text: 'What do you want to learn?', hint: '', feedback: '', actions: [], work: 'panel' });
  return { destroy() {} };
}
