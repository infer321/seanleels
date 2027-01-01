// Learn the exam (#learn): the list of lessons, or one lesson. The rules for passing a step are in lesson-core.js.
import { PART, changes, line } from './coach.js';
import { ORDER, createProgress, failure, grade, isQuestion, nextUndone, sceneAt } from './lesson-core.js';

export { failure };

const cache = new Map();
async function loadLesson(id) {
  if (!cache.has(id)) {
    const res = await fetch(new URL(`../lessons/${id}.json`, import.meta.url), { cache: 'no-cache' }); // never an old saved copy
    if (!res.ok) throw new Error(`Lesson ${id}: ${res.status}`);
    cache.set(id, await res.json());
  }
  return cache.get(id);
}

const el = (tag, props = {}, ...kids) => {
  const { data, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  Object.assign(node.dataset, data);
  node.append(...kids);
  return node;
};
const EMPTY = { count: '', text: '', hint: '', feedback: '', actions: [] };

/** `id` picks a lesson; without one this shows the list. Resolves to {destroy()}; if a file won't load it rejects, and the page offers a retry. */
export async function mount(root, api, id) {
  const known = ORDER.includes(id);
  const lessons = await Promise.all((known ? [id] : ORDER).map(loadLesson));
  // Healthy-eye lessons don't wait for the disease drawings
  const signs = known && (lessons[0].scene?.length || lessons[0].steps.some((s) => s.scene?.length));
  const findings = signs ? await import('./findings/index.js') : null;
  // The learner may have moved on while this loaded. Then leave the lamp alone
  if (!root.isConnected) return { destroy() {} };
  const screen = known ? showLesson(root, api, lessons[0], findings) : showList(root, api, lessons, id);
  return {
    destroy() {
      screen.destroy();
      root.replaceChildren();
    },
  };
}

// The list

function showList(root, api, lessons, asked) {
  const done = api.load('lessons', {}) || {};
  const nextId = nextUndone(done);
  const count = lessons.filter((l) => done[l.id]?.done).length;
  const next = lessons.find((l) => l.id === nextId);

  const list = el('ol', { className: 'list lesson-list' });
  for (const l of lessons) {
    const isDone = !!done[l.id]?.done;
    list.append(
      el('li', { className: 'item lesson-item' },
        el('div', { className: 'lesson-row' },
          el('a', { className: 'lesson-link', href: `#learn/${l.id}`, textContent: l.title }),
          el('span', { className: 'status', data: { state: isDone ? 'done' : 'todo' }, textContent: isDone ? (done[l.id].exam ? 'Done, exam too' : 'Done') : l.id === nextId ? 'Next' : '' })),
        el('p', { className: 'help', textContent: l.purpose }),
        el('p', { className: 'meta', textContent: `About ${l.minutes} minutes` })),
    );
  }
  root.replaceChildren(
    el('p', { className: 'progress', textContent: `${count} of ${lessons.length} done` }),
    ...(next ? [] : [el('p', { textContent: 'You have done every lesson. Open any of them to do it again.' })]),
    list,
    el('p', {}, el('a', { href: 'checklist.html', textContent: 'Checklist for a real slit lamp' })),
    el('p', {}, el('a', { href: 'results.html', textContent: 'Your results, to show a preceptor' })),
  );
  const go = next && { label: count ? 'Continue' : 'Start', onClick: () => { location.hash = `#learn/${next.id}`; }, primary: true, id: 'startLesson' };
  api.setNow({ ...EMPTY, actions: go ? [go] : [], text: next ? `Next lesson: ${next.title}.` : 'Every lesson is done.', hint: next ? next.purpose : '', feedback: asked ? 'There is no lesson at that address. Here is the full list.' : '' });
  return { destroy: () => api.setNow(EMPTY) };
}

// One lesson

function showLesson(root, api, lesson, findings) {
  const { steps } = lesson;
  const context = () => ({ flags: api.getFlags(), sees: (sign, state) => !!findings?.isVisible(sign, state, api.getFlags()) });
  const progress = createProgress(steps, context);
  const SHOW_ME = { label: 'Show me', onClick: showMe, primary: true, id: 'showMe' };
  const RESTART = { label: 'Restart', onClick: restart, id: 'restart' };
  const before = { eye: api.getFlags().eye, dye: api.getFlags().dye };
  const following = ORDER[ORDER.indexOf(lesson.id) + 1];
  const nextHref = following ? `#learn/${following}` : '#cases';
  const nextLabel = following ? 'Next lesson' : 'Try a case';
  let feedback = '';
  let shownAt = 0;
  let shownScene = null;
  let ready = false;
  let saved = false;
  let firstDone = false; // this was the first lesson anyone finished here, so the other places have just come up
  let exam = false; // the same steps with no help: goals instead of instructions, no hints, coach or Show me
  let wrong = 0;
  let since = 0;
  const words = (step) => (exam && step.goal) || step.text;
  let coachedAt = 0; // the step the coach last spoke about
  let fixes = null; // what the lamp still needs for this step, the first thing first (see coach.js). Null when there is no telling

  const count = el('p', { className: 'progress', id: 'progress' });
  const list = el('ol', { className: 'steps', id: 'steps' });
  const items = steps.map((step, i) => {
    const badge = el('span', { className: 'step-state' });
    const note = el('p', { className: 'step-note' });
    const extra = buildExtra(step, i);
    const text = el('p', { className: 'step-text', textContent: step.text });
    const li = el('li', { className: 'step', tabIndex: -1 }, el('div', { className: 'step-head' }, text, badge), note, ...(extra ? [extra.node] : []));
    list.append(li);
    return { li, text, badge, note, extra };
  });
  const figure = lesson.figure === 'optic-section' ? sectionFigure() : null;
  const end = buildEnd();

  const intro = el('p', { className: 'lesson-intro', textContent: lesson.intro });
  // Someone who has finished it before can go straight to the exam
  const again = examButton('takeExam');
  again.hidden = !api.load('lessons', {})?.[lesson.id]?.done;
  root.replaceChildren(
    el('p', { className: 'lesson-patient' }, el('b', { textContent: 'Patient (made up): ' }), lesson.patient),
    el('p', {}, el('b', { textContent: 'Why: ' }), lesson.why),
    again,
    intro,
    count,
    list,
    end,
    ...(figure ? [figure] : []),
    sourceList(lesson),
    el('p', { className: 'meta', textContent: `Content last updated ${lesson.updated}` }),
  );

  function examButton(id) {
    return el('button', { type: 'button', className: 'secondary lesson-exam', id, textContent: 'Try it with no help', onclick: () => startExam(true) });
  }

  /** What a step has besides its words: a question to answer or a button to press. */
  function buildExtra(step, i) {
    if (step.action) {
      const btn = el('button', { type: 'button', className: 'secondary', textContent: step.action });
      btn.addEventListener('click', () => act(step, i));
      return { node: el('div', { className: 'lesson-actions' }, btn), clear() {} };
    }
    if (!isQuestion(step)) return null;
    const check = el('button', { type: 'button', className: 'secondary', textContent: step.type === 'quiz' ? 'Check answers' : 'Check answer' });
    check.addEventListener('click', () => submit(step, i));
    if (step.type === 'choice') {
      const radios = step.options.map((o) => el('input', { type: 'radio', name: `${lesson.id}-${step.id}`, value: o.value }));
      const set = el('fieldset', { className: 'choices' }, el('legend', { className: 'vh', textContent: step.text }),
        ...step.options.map((o, k) => el('label', {}, radios[k], ` ${o.label}`)));
      return {
        node: el('div', { className: 'lesson-question' }, set, check),
        given: () => radios.find((r) => r.checked)?.value,
        solve: () => radios.forEach((r) => { r.checked = r.value === step.answer; }),
        clear: () => radios.forEach((r) => { r.checked = false; }),
      };
    }
    const selects = step.markers.map((m) => {
      const sel = el('select', { id: `quiz-${m.id}` }, new Option('Choose…', ''), ...step.options.map((o) => new Option(o.label, o.value)));
      sel.dataset.marker = m.id;
      return sel;
    });
    const mark = (bad) => selects.forEach((s) => s.setAttribute('aria-invalid', String(bad && s.value !== '' && s.value !== step.markers.find((m) => m.id === s.dataset.marker).answer)));
    return {
      node: el('div', { className: 'quiz' }, ...selects.map((s) => el('div', { className: 'quiz-field' }, el('label', { htmlFor: s.id, textContent: `Marker ${s.dataset.marker}` }), s)), check),
      given: () => Object.fromEntries(selects.map((s) => [s.dataset.marker, s.value])),
      solve: () => selects.forEach((s) => { s.value = step.markers.find((m) => m.id === s.dataset.marker).answer; }),
      clear: () => { selects.forEach((s) => { s.value = ''; }); mark(false); },
      mark,
    };
  }

  function buildEnd() {
    const link = el('a', { className: 'lesson-link', href: nextHref, textContent: nextLabel });
    if (following) loadLesson(following).then((l) => { link.textContent = `Next lesson: ${l.title}`; }, () => {});
    return el('div', { className: 'next', id: 'tryNext', hidden: true },
      el('h3', { textContent: 'Lesson complete' }),
      el('p', {}, link),
      el('h3', { textContent: 'Exam' }),
      el('p', { textContent: 'The same skills with no hints, coach or Show me.' }),
      examButton('takeExamEnd'),
      el('p', {}, el('a', { href: 'results.html', textContent: 'Your results, to show a preceptor' })),
      el('h3', { textContent: 'Try on your own' }),
      el('ul', { className: 'rules' }, ...lesson.next.map((t) => el('li', { textContent: t }))));
  }

  function submit(step, i) {
    if (i !== progress.current()) return;
    const { extra } = items[i];
    const problem = grade(step, extra.given());
    if (problem && exam) wrong++;
    else extra.mark?.(!!problem);
    feedback = problem ? (exam ? 'Not yet.' : problem) : progress.answer(api.get()).say;
    update();
  }

  /** Judges the lamp as it stands. The lesson moves on only when a control has stopped. */
  function judge() {
    if (!ready) return;
    const say = progress.evaluate(api.get());
    // "Good" is old news once an earlier step has come undone
    if (say || progress.broken(api.get()).length) feedback = exam ? (say && 'Good.') : say;
    update();
  }

  /** After a control has stopped: works out the first thing to fix, once. The strip, the lit part, its dial and the coach all go by it. */
  function update() {
    dress(progress.current()); // the signs of a new step decide what it needs
    const step = steps[progress.current()];
    fixes = step ? changes(api.get(), progress.solution(), progress.passes, progress.place()) : null;
    render(api.get());
    coach();
  }

  /** The earlier step to put back first, if one has come undone: the one the first fix belongs to. */
  function toPutBack(undone) {
    if (!undone.size) return null;
    const key = fixes?.[0]?.key;
    const has = (check) => key in check || (key === 'focus' && (check.inFocus || check.focusOn || check.sees));
    const at = [...undone.keys()];
    return at.find((i) => key && has(steps[i].check)) ?? (key && has(steps[progress.current()].check || {}) ? null : at[0]);
  }

  /** The line under the eye. Like the judging, it waits until a control has stopped. */
  function coach() {
    if (exam) return api.setCoach(null);
    const cur = progress.current();
    const good = cur > coachedAt ? 'Step done. ' : '';
    coachedAt = cur;
    const step = steps[cur];
    if (!step) return api.setCoach('Good. That was the last step.');
    const noDye = progress.solutionFlags().dye && !api.getFlags().dye;
    const done = isQuestion(step) ? 'Now answer the question.' : '';
    // The step's own test may not mind the light, but nobody can examine an eye they can't see
    const dim = api.get().brightness < 0.2 && !fixes?.some((f) => f.key === 'brightness') ? 'The light is too dim. Turn the brightness up.' : '';
    const say = noDye ? 'There is no dye in the eye. Put it in.' : dim ? dim : !fixes ? '' : fixes.length ? line(fixes[0], api.get(), progress.place()) : done;
    const part = noDye ? null : dim ? 'brightness' : fixes?.length ? PART[fixes[0].key] : null;
    api.setCoach(say && good + say, part);
  }

  /** Puts the signs this step needs on the eye. */
  function dress(i) {
    const scene = sceneAt(lesson, i);
    if (!findings || scene === shownScene) return;
    shownScene = scene;
    findings.applyFindings(scene);
    api.view?.redraw?.();
  }

  function render(state) {
    if (!ready) return;
    const cur = progress.current();
    const finished = cur >= steps.length;
    dress(cur);
    const undone = new Map(progress.broken(state).map((b) => [b.index, b.why]));
    const hadFocus = root.contains(document.activeElement) ? document.activeElement : null;
    steps.forEach((step, i) => {
      const { li, badge, note, extra } = items[i];
      let [stateName, word, text] = ['locked', '', ''];
      if (progress.isDone(i)) [stateName, word, text] = undone.has(i) ? ['changed', 'Changed', undone.get(i)] : ['done', 'Done', ''];
      else if (i === cur) [stateName, word, text] = ['current', 'Now', step.type === 'collapse' ? (progress.sawCollapse() ? step.hintAfter : step.hintBefore) : step.hint];
      li.dataset.state = stateName;
      if (badge.textContent !== word) badge.textContent = word;
      items[i].text.textContent = words(step);
      if (exam && stateName !== 'locked') text = '';
      // A question keeps its hint for a wrong answer, so the hint can't give it away
      note.textContent = i === cur && step.type === 'choice' ? '' : text;
      if (extra) extra.node.hidden = i !== cur;
      if (i === cur) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    end.hidden = !finished;
    intro.hidden = exam;
    again.hidden = exam || !api.load('lessons', {})?.[lesson.id]?.done;
    if (figure) figure.hidden = exam;
    count.textContent = finished ? `All ${steps.length} steps done` : `Step ${cur + 1} of ${steps.length}`;
    // Never hide what has focus without handing focus on
    if (hadFocus && !hadFocus.checkVisibility()) (finished ? end.querySelector('a') : items[cur].li).focus({ preventScroll: true });

    if (cur !== shownAt) {
      shownAt = cur;
      if (!exam) api.save('lesson', finished ? null : { id: lesson.id, step: cur });
      api.reveal?.(finished ? end : items[cur].li);
    }

    if (finished && !saved) {
      saved = true;
      firstDone = !Object.values(api.load('lessons', {}) || {}).some((l) => l?.done);
      const all = api.load('lessons', {}) || {};
      const at = new Date().toISOString();
      const record = exam ? { exam: { at, wrong, seconds: Math.round((Date.now() - since) / 1000) } } : { done: true, at };
      api.save('lessons', { ...all, [lesson.id]: { ...all[lesson.id], ...record } });
    }
    const step = steps[cur];
    const markers = step?.type === 'quiz';
    figure?.querySelector('.lesson-labels').toggleAttribute('hidden', markers); // naming the parts is a test
    // The part the coach is talking about. The step's own part when the coach has nothing to say
    const control = (!exam && step && (fixes?.length ? PART[fixes[0].key] : step.control)) || null;
    const back = step ? toPutBack(undone) : null;
    const hint = step?.type === 'choice' ? 'Pick your answer in the list of steps.' : (!exam && step && items[cur].note.textContent) || '';
    const flags = api.getFlags();
    if (flags.markers !== markers || flags.control !== control) api.setFlags({ markers, control });
    api.setNow({
      count: finished ? '' : `Step ${cur + 1} of ${steps.length}:`,
      text: finished ? (exam ? `Exam finished. ${wrong ? `${wrong} wrong answer${wrong > 1 ? 's' : ''}.` : 'No wrong answers.'}` : `Go on, or try the ideas below the steps.${firstDone ? ' Cases, Procedures and Free practice are now at the top of the page.' : ''}`) : back !== null ? `Put step ${back + 1} back first. ${words(steps[back])}` : words(step),
      hint: finished || back !== null || feedback.includes(hint) ? '' : hint, // never the same words twice
      feedback,
      actions: finished ? [{ label: nextLabel, onClick: () => { location.hash = nextHref; }, primary: true, id: 'goNext' }, RESTART] : actionsFor(step, cur),
    });
  }

  /** The strip's two buttons. A question sits below the lamp, so the strip takes you to it. */
  function actionsFor(step, i) {
    const help = exam ? [] : [{ ...SHOW_ME, primary: false }];
    const stop = { label: 'Stop the exam', onClick: () => startExam(false), id: 'stopExam' };
    if (exam && !step.action && !isQuestion(step)) return [stop];
    if (step.action) return [{ label: step.action, onClick: () => act(step, i), primary: true, id: 'doIt' }, ...help];
    if (!isQuestion(step)) return i ? [SHOW_ME, RESTART] : [SHOW_ME];
    const go = () => {
      const { li, extra } = items[i];
      li.scrollIntoView({ block: 'nearest' });
      extra.node.querySelector('input, select').focus({ preventScroll: true });
    };
    return [{ label: 'Answer', onClick: go, primary: true, id: 'goAnswer' }, ...help];
  }

  function act(step, i) {
    if (i !== progress.current()) return;
    api.setFlags(step.flags);
    judge();
  }

  function begin() {
    // Hold the judging until the lamp, the dye and the eye are all where the lesson starts
    ready = false;
    progress.restart();
    items.forEach(({ extra }) => extra?.clear());
    api.setFlags({ eye: 'OD', dye: false });
    api.reset();
    if (lesson.start) api.set(lesson.start);
    ready = true;
    coachedAt = 0;
    update();
  }

  /** After a reload, or a look at something else: the same step, with the lamp as the steps before it left it. */
  function resume() {
    const left = api.load('lesson', null);
    if (left?.id !== lesson.id || !(left.step > 0 && left.step < steps.length)) return;
    ready = false;
    const { patch, flags } = progress.resume(left.step);
    api.setFlags(flags);
    api.set(patch);
    feedback = 'You are back where you left off.';
    ready = true;
    coachedAt = left.step;
    update();
  }

  function showMe() {
    const i = progress.current();
    const step = steps[i];
    if (!step) return;
    const patch = progress.solution();
    const flags = progress.solutionFlags();
    if (Object.keys(flags).length) api.setFlags(flags);
    api.set(patch); // settles at once, which judges the step
    if (isQuestion(step)) {
      items[i].extra.solve();
      submit(step, i);
    } else if (step.action) judge();
  }

  function startExam(on) {
    exam = on;
    mark(on);
    if (on) api.setFlags({ anatomyKey: false });
    wrong = 0;
    since = Date.now();
    saved = false;
    shownAt = 0;
    shownScene = null;
    feedback = on ? 'Exam started. No hints now.' : 'Exam stopped.';
    api.setCoach(on ? null : '');
    begin();
    api.reveal?.(items[0].li);
    api.bring?.(document.querySelector('.room'));
  }

  function restart() {
    feedback = 'Restarted. The lamp is back where the lesson begins.';
    begin();
  }

  /** The anatomy key would give answers away, so the page hides it during an exam. */
  function mark(on) {
    if (on) document.documentElement.dataset.exam = '';
    else delete document.documentElement.dataset.exam;
  }

  let dye = false;
  api.setTitle?.(lesson.title);
  begin();
  resume();
  const offs = [
    api.subscribe((state) => render(state)),
    api.onSettle(() => judge()),
    api.subscribeFlags((f) => {
      if (!!f.dye === dye) return;
      dye = !!f.dye;
      judge();
    }),
  ];

  return {
    destroy() {
      ready = false;
      mark(false);
      offs.forEach((off) => off());
      findings?.applyFindings([]);
      api.setFlags({ ...before, markers: false, control: null });
      api.setNow(EMPTY);
    },
  };
}

function sourceList(lesson) {
  const box = el('details', { className: 'sources' }, el('summary', { textContent: 'Sources' }),
    el('ul', {}, ...lesson.sources.map((s) => el('li', {}, el('a', { href: s.url, textContent: s.label })))));
  if (lesson.unsourced?.length) box.append(el('p', { className: 'note', textContent: `No source yet: ${lesson.unsourced.join(' ')}` }));
  return box;
}

/** A labelled drawing of a good optic section. An illustration, so raw colors are allowed (see DESIGN.md). */
function sectionFigure() {
  const fig = el('figure', { className: 'ref' });
  fig.innerHTML = `
    <svg viewBox="0 0 320 200" role="img" aria-labelledby="lessonRefTitle">
      <title id="lessonRefTitle">A good optic section: two thin bright curved lines close together with grey between them, then darkness, then a soft brown line where the beam lands on the iris, further to the right.</title>
      <defs><filter id="lessonSoft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2"/></filter></defs>
      <rect width="320" height="200" rx="2" fill="#000"/>
      <path d="M 120 24 Q 98 100 120 176 L 138 176 Q 116 100 138 24 Z" fill="#8f8f88" fill-opacity="0.45"/>
      <path d="M 120 24 Q 98 100 120 176" fill="none" stroke="#fff7e2" stroke-width="3"/>
      <path d="M 138 24 Q 116 100 138 176" fill="none" stroke="#fff7e2" stroke-opacity="0.7" stroke-width="2.2"/>
      <path d="M 222 24 Q 200 100 222 176" fill="none" stroke="#d6965c" stroke-opacity="0.8" stroke-width="4" filter="url(#lessonSoft)"/>
      <g class="lesson-labels" fill="#f1efe9" stroke="none" font-size="12">
        <g stroke="#f1efe9" stroke-opacity="0.7"><path d="M108 60 50 40M117 140 62 170M132 60 170 30M168 110 170 180M215 70 250 56"/></g>
        <text x="12" y="34">Front surface</text>
        <text x="26" y="186">Stroma</text>
        <text x="148" y="22">Back surface</text>
        <text x="140" y="194">Aqueous (dark)</text>
        <text x="254" y="52">Iris</text>
      </g>
    </svg>
    <figcaption>What you should see: narrow beam, light from the left at about 45°, cornea in focus. The iris behind it is softer. Drawn for teaching, not traced from a photograph.</figcaption>`;
  return fig;
}
