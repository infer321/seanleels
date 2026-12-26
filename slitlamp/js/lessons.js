// Draws the lesson panel. The rules for passing a step are in lesson-core.js.
import { get, set, reset, subscribe, onSettle, setFlags, getFlags } from './state.js';
import { createProgress, failure } from './lesson-core.js';

export { failure };

export function createLesson(lesson, els) {
  const steps = lesson.steps;
  const progress = createProgress(steps);
  const items = [];
  let quiz = null;

  els.title.textContent = lesson.title;
  els.intro.textContent = lesson.intro;
  els.updated.textContent = lesson.updated;

  steps.forEach((step, i) => {
    const li = document.createElement('li');
    li.className = 'step';
    li.innerHTML = `<div class="step-head"><p class="step-text"></p><span class="step-state"></span></div>
      <p class="step-note"></p>`;
    li.querySelector('.step-text').textContent = step.text;
    if (step.type === 'quiz') {
      quiz = buildQuiz(step, i);
      els.coach.append(quiz);
    }
    els.list.append(li);
    items.push(li);
  });

  function buildQuiz(step, i) {
    const wrap = document.createElement('div');
    wrap.className = 'quiz';
    step.markers.forEach((m) => {
      const field = document.createElement('div');
      field.className = 'quiz-field';
      const id = `quiz-${m.id}`;
      field.innerHTML = `<label for="${id}">Marker ${m.id}</label><select id="${id}" data-marker="${m.id}"><option value="">Choose…</option></select>`;
      const sel = field.querySelector('select');
      step.options.forEach((o) => sel.add(new Option(o.label, o.value)));
      wrap.append(field);
    });
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'secondary';
    btn.textContent = 'Check answers';
    btn.addEventListener('click', () => checkQuiz(step, i));
    wrap.append(btn);
    return wrap;
  }

  function checkQuiz(step, i) {
    const sels = quiz.querySelectorAll('select');
    const wrong = [];
    sels.forEach((sel) => {
      const m = step.markers.find((x) => x.id === sel.dataset.marker);
      const ok = sel.value === m.answer;
      sel.setAttribute('aria-invalid', String(!ok && sel.value !== ''));
      if (!ok) wrong.push(m.id);
    });
    if (!wrong.length) {
      announce(progress.answer(get()).say);
      render(get());
    } else announce(`Not yet: check marker${wrong.length > 1 ? 's' : ''} ${wrong.join(', ')}. ${step.hint}`);
  }

  function announce(text) {
    els.feedback.textContent = text;
  }

  function render(state) {
    const cur = progress.current();
    const undone = new Map(progress.broken(state).map((b) => [b.index, b.why]));
    steps.forEach((step, i) => {
      const li = items[i];
      const note = li.querySelector('.step-note');
      const badge = li.querySelector('.step-state');
      li.classList.toggle('is-current', i === cur);
      li.classList.toggle('is-locked', i > cur);
      if (progress.isDone(i)) {
        if (undone.has(i)) {
          li.dataset.state = 'changed';
          badge.textContent = 'Changed';
          note.textContent = undone.get(i);
        } else {
          li.dataset.state = 'done';
          badge.textContent = 'Done';
          note.textContent = '';
        }
      } else if (i === cur) {
        li.dataset.state = 'current';
        badge.textContent = 'Now';
        note.textContent = step.type === 'collapse' ? (progress.sawCollapse() ? step.hintAfter : step.hintBefore) : step.hint;
      } else {
        li.dataset.state = 'locked';
        badge.textContent = '';
        note.textContent = '';
      }
      if (i === cur) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    const finished = cur >= steps.length;
    // Never hide the button that has focus without handing focus on
    const hadFocus = document.activeElement === (finished ? els.showMe : els.restart);
    els.showMe.hidden = finished;
    els.restart.hidden = !finished;
    if (hadFocus) (finished ? els.restart : els.showMe).focus();
    els.progress.textContent = finished ? `All ${steps.length} steps done` : `Step ${cur + 1} of ${steps.length}`;
    els.now.hidden = false;
    els.nowCount.textContent = finished ? 'Lesson complete.' : `Step ${cur + 1} of ${steps.length}:`;
    els.nowText.textContent = finished ? 'Try the ideas at the end of the lesson.' : steps[cur].text;
    els.tryNext.hidden = !finished;
    const wantMarkers = steps[cur]?.type === 'quiz';
    els.coach.hidden = !wantMarkers;
    els.nowHint.textContent = finished ? '' : items[cur].querySelector('.step-note').textContent;
    const control = steps[cur]?.control || null;
    if (getFlags().markers !== wantMarkers || getFlags().control !== control) setFlags({ markers: wantMarkers, control });
  }

  function showMe() {
    const i = progress.current();
    const step = steps[i];
    if (!step) return;
    set(progress.solution());
    if (step.type === 'quiz') {
      quiz.querySelectorAll('select').forEach((sel) => {
        sel.value = step.markers.find((m) => m.id === sel.dataset.marker).answer;
      });
      checkQuiz(step, i);
    }
  }

  function restart() {
    progress.restart();
    quiz?.querySelectorAll('select').forEach((s) => { s.value = ''; s.removeAttribute('aria-invalid'); });
    reset();
    announce(`Restarted, with the controls back where they began. ${steps[0].text}`);
  }

  els.showMe.addEventListener('click', showMe);
  els.restart.addEventListener('click', restart);

  subscribe(render);
  onSettle((state) => {
    const say = progress.evaluate(state);
    if (say) announce(say);
    render(state);
  });
}
