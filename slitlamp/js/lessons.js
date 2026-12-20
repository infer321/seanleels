// Lesson runner. Reads a lesson (JSON) and checks the control state against each step.
import { get, set, subscribe, setFlags, getFlags } from './state.js';
import { MAG_STEPS } from './optics.js';

const NAMES = {
  magIndex: 'Magnification',
  illumAngle: 'The angle',
  slitWidth: 'The slit width',
  slitHeight: 'The slit height',
  focus: 'The joystick',
};

function fmt(key, v) {
  if (key === 'magIndex') return `${MAG_STEPS[v]}×`;
  if (key === 'illumAngle') return `${Math.round(v)}°`;
  if (key === 'focus') return 'out of focus';
  return `${Number(v).toFixed(2)} mm`;
}

function rangeText(key, r) {
  if (key === 'magIndex') return `${MAG_STEPS[r.min ?? 0]}× to ${MAG_STEPS[r.max ?? MAG_STEPS.length - 1]}×`;
  if (key === 'focus') return 'a sharp view';
  const u = key === 'illumAngle' ? '°' : ' mm';
  if (r.min != null && r.max != null) return `${r.min}${u} to ${r.max}${u}`;
  if (r.max != null) return `${r.max}${u} or less`;
  return `${r.min}${u} or more`;
}

/** Returns null if the state passes, or a sentence saying what is off. */
export function failure(check, state) {
  for (const [key, r] of Object.entries(check)) {
    const v = state[key];
    const ok = (r.min == null || v >= r.min) && (r.max == null || v <= r.max) && (r.absMax == null || Math.abs(v) <= r.absMax);
    if (!ok) {
      if (key === 'focus') return 'The view is out of focus again.';
      return `${NAMES[key]} is now ${fmt(key, v)}; this step needs ${rangeText(key, r)}.`;
    }
  }
  return null;
}

export function createLesson(lesson, els) {
  const steps = lesson.steps;
  const done = steps.map(() => false);
  let sawCollapse = false;
  const items = [];

  els.title.textContent = lesson.title;
  els.intro.textContent = lesson.intro;
  els.updated.textContent = lesson.updated;

  steps.forEach((step, i) => {
    const li = document.createElement('li');
    li.className = 'step';
    li.innerHTML = `<div class="step-head"><p class="step-text"></p><span class="step-state"></span></div>
      <p class="step-note"></p>`;
    li.querySelector('.step-text').textContent = step.text;
    if (step.type === 'quiz') li.append(buildQuiz(step, i));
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
    const sels = items[i].querySelectorAll('select');
    const wrong = [];
    sels.forEach((sel) => {
      const m = step.markers.find((x) => x.id === sel.dataset.marker);
      const ok = sel.value === m.answer;
      sel.setAttribute('aria-invalid', String(!ok && sel.value !== ''));
      if (!ok) wrong.push(m.id);
    });
    if (!wrong.length) complete(i);
    else announce(`Not yet: check marker${wrong.length > 1 ? 's' : ''} ${wrong.join(', ')}. ${step.hint}`);
  }

  function current() {
    const i = done.indexOf(false);
    return i === -1 ? steps.length : i;
  }

  function announce(text) {
    els.feedback.textContent = text;
  }

  function complete(i) {
    done[i] = true;
    const before = steps[i].done;
    evaluate(get());
    const next = current();
    if (!els.feedback.textContent.startsWith(before)) {
      announce(next < steps.length ? `${before} Next: ${steps[next].text}` : `${before} Lesson complete.`);
    }
    render(get());
  }

  // Steps the learner has already met complete together, so nobody has to wiggle a slider to move on
  function evaluate(state) {
    const said = [];
    for (;;) {
      const i = current();
      if (i >= steps.length) break;
      const step = steps[i];
      if (step.check && !failure(step.check, state)) {
        done[i] = true;
        said.push(step.done);
        continue;
      }
      if (step.type === 'collapse') {
        if (!sawCollapse && state.illumAngle <= step.collapseMax) {
          sawCollapse = true;
          said.push(step.hintAfter);
        } else if (sawCollapse && !failure(step.restore, state)) {
          done[i] = true;
          said.push(step.done);
          continue;
        }
      }
      break;
    }
    if (said.length) {
      const next = current();
      announce(`${said.join(' ')}${next < steps.length ? ` Next: ${steps[next].text}` : ' Lesson complete.'}`);
    }
  }

  const lastSetup = steps.reduce((n, st, i) => (st.setup ? i : n), -1);

  function render(state) {
    const cur = current();
    // Setup steps only matter until the section has been named; after that the learner is meant to change things
    const setupMatters = cur <= lastSetup + 1;
    steps.forEach((step, i) => {
      const li = items[i];
      const note = li.querySelector('.step-note');
      const badge = li.querySelector('.step-state');
      li.classList.toggle('is-current', i === cur);
      li.classList.toggle('is-locked', i > cur);
      const quiz = li.querySelector('.quiz');
      if (quiz) quiz.hidden = i !== cur;
      if (done[i]) {
        const broken = step.setup && setupMatters ? failure(step.check, state) : null;
        if (broken) {
          li.dataset.state = 'changed';
          badge.textContent = 'Changed';
          note.textContent = broken;
        } else {
          li.dataset.state = 'done';
          badge.textContent = 'Done';
          note.textContent = '';
        }
      } else if (i === cur) {
        li.dataset.state = 'current';
        badge.textContent = 'Now';
        note.textContent = step.type === 'collapse' ? (sawCollapse ? step.hintAfter : step.hintBefore) : step.hint;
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
    els.nowText.textContent = finished ? 'Try the ideas at the end of the lesson.' : steps[cur].type === 'quiz' ? 'Name the parts in the lesson below.' : steps[cur].text;
    els.tryNext.hidden = !finished;
    const wantMarkers = steps[cur]?.type === 'quiz';
    if (getFlags().markers !== wantMarkers) setFlags({ markers: wantMarkers });
  }

  function showMe() {
    const i = current();
    const step = steps[i];
    if (!step) return;
    // Set every step up to this one, so the earlier ones stay done
    const patch = {};
    steps.slice(0, i + 1).forEach((s) => Object.assign(patch, s.target || {}));
    if (step.type === 'quiz') {
      items[i].querySelectorAll('select').forEach((sel) => {
        sel.value = step.markers.find((m) => m.id === sel.dataset.marker).answer;
      });
      set(patch);
      checkQuiz(step, i);
      return;
    }
    if (step.type === 'collapse') {
      set(sawCollapse ? { illumAngle: 45 } : { illumAngle: 0 });
      return;
    }
    set(patch);
  }

  function restart() {
    done.fill(false);
    sawCollapse = false;
    items.forEach((li) => li.querySelectorAll('select').forEach((s) => { s.value = ''; s.removeAttribute('aria-invalid'); }));
    announce(`Restarted. ${steps[0].text}`);
    render(get());
  }

  els.showMe.addEventListener('click', showMe);
  els.restart.addEventListener('click', restart);

  subscribe((state) => {
    evaluate(state);
    render(state);
  });
}
