// The cases screen: a list named by complaint, and one case at a time. The rules for what counts are in case-core.js.
import { whyMissed } from './coach.js';
import { LOOKS } from './eye-texture.js';
import { EYE, setEye, sag } from './optics.js';
import { PARTS, PART_NAMES, STATUS, NEEDED, createCase, lookAt, statusOf, finish, isDue, nextCase, noteText } from './case-core.js';

const DATA_URL = new URL('../cases/cases.json', import.meta.url);
const CSS_URL = new URL('../css/cases.css', import.meta.url).href;
const STAGES = ['history', 'exam', 'note', 'dx', 'plan', 'feedback'];
const WIDE_PUPIL = 3.2; // mm radius, the same as the lens signs use (js/findings/model.js)
const STEPS = STAGES.length - 1; // the feedback isn't a step

function addStyles() {
  if ([...document.styleSheets].some((s) => s.href?.split('?')[0] === CSS_URL) || document.querySelector('link[href*="css/cases.css"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = CSS_URL;
  document.head.append(link);
}

/** A small element builder. Text always goes in as text, never as HTML. */
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter((k) => k != null && k !== false));
  return node;
}
const button = (label, onclick, cls = 'secondary', id = null) => el('button', { type: 'button', class: cls, text: label, onclick, id });

export async function mount(root, api, id = null) {
  addStyles();
  root.classList.add('case-root');
  const res = await fetch(DATA_URL, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`cases.json: ${res.status}`);
  const data = await res.json();
  const item = id && data.cases.find((c) => c.id === id);
  const signs = item && (await import('./findings/index.js')); // the list doesn't need the drawings
  // The learner may have moved on while this loaded. Then leave the lamp alone
  if (!root.isConnected) return { destroy() {} };
  if (item) return openCase(root, api, data, item, signs);
  return openList(root, api, data, id);
}

// ---- The list ----

const MARK = { solved: 'done', missed: 'changed', retry: 'changed' };

function openList(root, api, data, unknown) {
  const records = api.load('cases', {}) || {};
  const next = nextCase(data.cases, records);
  const solved = data.cases.filter((c) => statusOf(records[c.id]) === 'solved').length;
  const due = data.cases.filter((c) => isDue(records[c.id]));
  root.replaceChildren(
    unknown ? el('p', { role: 'alert', text: 'There is no case with that address. Pick one here.' }) : '',
    due.length ? el('h3', { text: 'Look again' }) : '',
    due.length ? el('p', { class: 'note', text: 'You missed something here a few days ago.' }) : '',
    due.length ? el('ul', { class: 'list' }, due.map((c) => el('li', { class: 'item case-item' }, el('a', { href: `#cases/${c.id}`, text: c.title })))) : '',
    el('p', { class: 'case-count', text: `${solved} of ${data.cases.length} solved. Made-up patients.` }),
    next
      ? ''
      : el('p', { class: 'note', text: 'All cases solved. Open any case to practice it again.' }),
    el('ul', { class: 'list' }, data.cases.map((c) => {
      const status = statusOf(records[c.id]);
      return el('li', { class: 'item case-item' }, el('a', { href: `#cases/${c.id}`, text: c.title }), el('span', { class: 'status', 'data-state': MARK[status], text: STATUS[status] }));
    })),
  );
  api.setNow({ count: '', text: 'Choose a case. Examine the eye, then say what you found.', hint: '', feedback: '', actions: next ? [{ id: 'caseNext', label: 'Next unknown case', primary: true, onClick: () => { location.hash = `cases/${next}`; } }] : [] });
  return { destroy() { root.replaceChildren(); } };
}

// ---- One case ----

function openCase(root, api, data, item, { applyFindings, isVisible, howToSee, FINDINGS }) {
  const records = () => ({ ...(api.load('cases', {}) || {}) });
  const save = (record) => api.save('cases', { ...records(), [item.id]: record });
  const before = records()[item.id];
  const run = createCase(item, before?.draft);
  const side = item.eye === 'OD' ? 'right' : 'left';
  let live = false; // set once the eye is on the lamp, so setting it up doesn't count as looking

  function putEye() {
    api.reset();
    // Patients don't all look alike. The same case always brings the same one
    const look = [...item.id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % LOOKS.length;
    api.setFlags({ eye: item.eye, dye: run.get().dye, anatomyKey: false, markers: false, control: null, everted: false, look });
    applyFindings(item.signs.map((s) => ({ id: s.id, ...s.params })));
    // A lens sign brings its own wide pupil. A healthy eye on a dilated visit gets the same one, so the pupil gives nothing away
    if (item.dilated && !item.signs.length) {
      setEye({ pupilRadius: WIDE_PUPIL, irisDepth: EYE.chamberDepth + sag(WIDE_PUPIL, EYE.lensRadiusFront) });
      api.view?.redraw?.();
    }
  }
  const nameOf = (sign) => item.signs.find((s) => s.id === sign).label || FINDINGS[sign].name;

  const done = () => run.get().stage === 'feedback';
  function saveDraft() {
    if (done()) return;
    save({ ...(records()[item.id] || {}), draft: run.get() });
  }

  function look() {
    if (!live || done()) return;
    if (!run.look(api.get(), api.getFlags(), isVisible, howToSee)) return;
    saveDraft();
    drawLooked();
  }

  function go(stage) {
    run.put({ stage });
    saveDraft();
    draw();
    // Start the next part at its heading, for the keyboard, screen readers and small screens
    const h = root.querySelector('h2');
    h.focus({ preventScroll: true });
    api.reveal?.(h);
    api.bring?.(stage === 'exam' ? document.querySelector('.room') : h);
  }

  // ---- The strip beside the view. It counts parts looked at and never says a sign was missed ----

  const NOW = {
    history: ['Read the history.', 'Then examine the eye.'],
    exam: ['Look around the eye with the lamp.', 'Try each part. Change the light, the focus and the filter.'],
    note: ['Write what you saw.', 'You can still move the lamp.'],
    dx: ['Pick the diagnosis.', 'You can still move the lamp.'],
    plan: ['Pick the next step.', data.setting],
    feedback: ['Case finished.', item.signs.length ? 'Use Show me to see each sign.' : ''],
  };
  function strip(feedback = '') {
    const s = run.get();
    const i = STAGES.indexOf(s.stage);
    const [text, hint] = NOW[s.stage];
    api.setNow({ count: i < STEPS ? `Step ${i + 1} of ${STEPS}` : '', text, hint, feedback, work: s.stage === 'exam' ? 'lamp' : 'panel', actions: ACTIONS[s.stage]?.() || [] });
  }
  /** When the next action is one button, it is in the strip, which is always in sight. */
  const ACTIONS = {
    history: () => [{ id: 'caseExamine', label: 'Examine the eye', primary: true, onClick: () => go('exam') }],
    exam: () => examActions(),
    feedback: () => [{ label: 'Next unknown case', primary: true, onClick: nextOne }],
  };
  const say = (feedback) => api.setNow({ feedback });

  function drawLooked() {
    const out = root.querySelector('#caseLooked');
    const { parts } = run.get();
    const left = PARTS.filter((p) => !parts.includes(p)).map((p) => PART_NAMES[p].toLowerCase());
    const text = `Parts looked at: ${parts.length} of ${PARTS.length}.${left.length ? ` Left: ${left.join(', ')}.` : ''}`;
    if (out && out.textContent !== text) out.textContent = text;
  }

  // ---- The parts of a case ----

  const h = item.history;
  const heading = (text) => el('h2', { tabindex: '-1', text });

  function historyFacts() {
    const rows = [['Patient', `${h.age}, ${h.sex}`], ['Eye on the lamp', side.replace(/^./, (c) => c.toUpperCase())], ['Complaint', h.complaint], ['Symptoms', h.symptoms], ['Vision', h.vision], h.pressure && ['Eye pressure', h.pressure]];
    return el('dl', { class: 'case-facts' }, rows.filter(Boolean).map(([k, v]) => el('div', {}, el('dt', { text: k }), el('dd', { text: v }))));
  }
  const historyAgain = () => el('details', { class: 'case-history' }, el('summary', { text: 'History' }), historyFacts());
  const actions = (...b) => el('div', { class: 'case-actions next-action' }, b);

  /** While examining, the two buttons that matter sit in the strip beside the view, so the learner's eyes stay there. */
  const examActions = () => [
    { id: 'caseDye', label: run.get().dye ? 'Fluorescein is in' : 'Add fluorescein', disabled: run.get().dye, onClick: addDye },
    { id: 'caseWrite', label: 'Write the exam note', primary: true, onClick: leaveExam },
  ];
  function addDye() {
    run.put({ dye: true });
    api.setFlags({ dye: true });
    look();
    saveDraft();
    document.querySelector('#caseWrite')?.focus({ preventScroll: true }); // the dye button is about to switch off
    api.setNow({ feedback: 'Dye is in. It shows best with the cobalt blue filter.', actions: examActions() });
  }

  function choices(name, legend, options, value, onPick) {
    return el('fieldset', { class: 'choices' }, el('legend', { text: legend }), options.map((o) => {
      const input = el('input', { type: 'radio', name: `case-${name}`, value: o.id, onchange: () => { onPick(o.id); saveDraft(); } });
      input.checked = o.id === value;
      return el('label', {}, input, el('span', { text: o.label }));
    }));
  }

  const problem = () => el('p', { class: 'case-problem', role: 'alert', id: 'caseProblem' });
  function complain(text) {
    const p = root.querySelector('#caseProblem');
    p.textContent = text;
    p.scrollIntoView({ block: 'nearest' });
  }

  /** Points the lamp at the first part not looked at yet. It never says what is there. */
  function help() {
    const left = PARTS.find((p) => NEEDED.includes(p) && !run.get().parts.includes(p)) || PARTS.find((p) => !run.get().parts.includes(p));
    if (!left) return say('You have looked at every part.');
    api.set(lookAt(left));
    say(`This is the ${PART_NAMES[left].toLowerCase()}. Move the beam across it.`);
  }

  function leaveExam() {
    if (run.canAnswer()) return go('note');
    const left = NEEDED.filter((p) => !run.get().parts.includes(p)).map((p) => PART_NAMES[p].toLowerCase());
    say(`First bring the ${left.join(' and the ')} into focus. If you are stuck, use Point the lamp for me.`);
  }

  const VIEWS = {
    history: () => [heading('History'), historyFacts()],
    exam: () => [
      heading('Examine'),
      historyAgain(),
      el('p', { text: 'Look at the conjunctiva, cornea, anterior chamber, iris and lens. Stop moving for a moment to take a good look.' }),
      el('p', { text: 'When you are done, press Write the exam note at the top.' }),
      el('p', { class: 'help', id: 'caseLooked', role: 'status' }),
      actions(button('Point the lamp for me', help, 'secondary', 'caseHelp'), button('Back', () => go('history'))),
    ],
    note: () => [
      heading('Exam note'),
      historyAgain(),
      el('p', { text: `What did you see in the ${side} eye?` }),
      el('div', { class: 'case-fields' }, PARTS.map((part) => {
        const select = el('select', { id: `case-note-${part}`, onchange: () => { run.put({ note: { ...run.get().note, [part]: select.value } }); saveDraft(); } }, new Option('Choose', ''), data.choices[part].map((c) => new Option(c.label, c.id)));
        select.value = run.get().note[part] || '';
        return el('div', { class: 'field' }, el('label', { for: select.id, text: PART_NAMES[part] }), select);
      })),
      problem(),
      actions(button('Look again', () => go('exam')), button('Choose the diagnosis', () => {
        const empty = PARTS.find((p) => !run.get().note[p]);
        if (!empty) return go('dx');
        complain(`Choose what you saw for the ${PART_NAMES[empty].toLowerCase()}. If you are not sure, look again.`);
        root.querySelector(`#case-note-${empty}`).focus();
      }, 'primary')),
    ],
    dx: () => [
      heading('Diagnosis'),
      choices('dx', 'What is the most likely diagnosis?', item.dx.options.map((o) => ({ id: o, label: data.diagnoses[o] })), run.get().dx, (dx) => run.put({ dx })),
      historyAgain(),
      problem(),
      actions(button('Back', () => go('note')), button('Choose the next step', () => (run.get().dx ? go('plan') : complain('Pick one diagnosis first.')), 'primary')),
    ],
    plan: () => [
      heading('Next step'),
      historyAgain(),
      el('p', { text: data.setting }),
      choices('plan', 'What would you do?', data.plans, run.get().plan, (plan) => run.put({ plan })),
      choices('reason', 'What is the best reason?', item.plan.reasons.map((label, i) => ({ id: String(i), label })), String(run.get().reason), (r) => run.put({ reason: Number(r) })),
      problem(),
      actions(button('Back', () => go('dx')), button('Check my answers', () => {
        const s = run.get();
        if (!s.plan) return complain('Pick a next step first.');
        if (s.reason === '') return complain('Pick a reason first.');
        run.put({ stage: 'feedback' });
        const result = run.result();
        save(finish(records()[item.id], result.status, run.get(), new Date().toISOString(), result.missed.length));
        go('feedback');
      }, 'primary')),
    ],
    feedback: feedbackView,
  };

  // ---- Feedback ----

  const labelOf = (part, value) => data.choices[part].find((c) => c.id === value)?.label || 'No answer';
  const right = (ok, extra = '') => el('span', { class: 'status', 'data-state': ok ? 'done' : 'changed', text: ok ? 'Right' : extra || 'Not quite' });
  const statements = (list) => el('ul', { class: 'rules' }, list.map((s) => el('li', {}, s.text, s.src.length ? el('span', { class: 'meta', text: ` [${s.src.join(', ')}]` }) : '')));

  function showMe(signId, from) {
    const how = howToSee(signId);
    // Start from the resting lamp, so a leftover filter or aim can't hide the sign
    if (how.dye) api.setFlags({ dye: true });
    api.reset();
    api.set(how.setup);
    api.setNow({ text: nameOf(signId), hint: how.hint, feedback: '', actions: [{ label: 'Back to feedback', primary: true, onClick: () => { strip(); from.focus(); } }] });
    document.querySelector('.stage')?.scrollIntoView({ block: 'nearest' });
  }
  /** `why` adds, under each name, what the closest look still lacked. */
  function signList(ids, why) {
    return el('ul', { class: 'list' }, ids.map((sign) => el('li', { class: 'item' }, el('span', { class: 'case-sign' }, nameOf(sign), why ? el('span', { class: 'case-why', text: why(sign) }) : ''), el('button', { type: 'button', class: 'secondary', text: 'Show me', 'aria-label': `Show me: ${nameOf(sign)}`, onclick: (e) => showMe(sign, e.currentTarget) }))));
  }

  function feedbackView() {
    const s = run.get();
    const r = run.result();
    const summary = {
      solved: r.missed.length ? 'Solved. You missed a smaller sign.' : 'Solved.',
      missed: r.dxRight ? 'You got the diagnosis, but did not see the main sign on the lamp.' : 'You missed the main sign.',
      retry: r.dxRight ? 'Right diagnosis. The next step needs another look.' : 'You saw the main sign. The diagnosis needs another look.',
    }[r.status];
    const planLabel = (p) => data.plans.find((x) => x.id === p).label;
    const text = noteText(item, data.choices, data.diagnoses[item.dx.answer]);
    const copied = el('p', { class: 'help', role: 'status' });
    return [
      heading(item.signs.length || r.status !== 'solved' ? summary : 'Solved. This eye is healthy.'),
      historyAgain(),
      el('h3', { text: 'What you saw' }),
      item.signs.length
        ? el('p', { text: `You saw ${r.seen.length} of ${item.signs.length} signs.` })
        : el('p', { text: 'There was no disease to find.' }),
      r.seen.length ? signList(r.seen) : '',
      r.missed.length ? el('h3', { text: 'What you missed' }) : '',
      r.missed.length ? signList(r.missed, (sign) => whyMissed(s.near ? s.near[sign] : null)) : '',
      r.skipped.length ? el('p', { class: 'note', text: `Parts you did not look at: ${r.skipped.map((p) => PART_NAMES[p].toLowerCase()).join(', ')}.` }) : '',
      el('h3', { text: `Your exam note: ${r.noteRight} of ${PARTS.length} right` }),
      el('ul', { class: 'list' }, r.note.map((n) => el('li', { class: 'item case-answer' }, el('span', { class: 'case-answer-text' }, el('b', { text: `${PART_NAMES[n.part]}. ` }), labelOf(n.part, n.given), n.right ? '' : el('span', { class: 'case-fix', text: `Look for: ${labelOf(n.part, n.answer).toLowerCase()}.` })), right(n.right)))),
      el('h3', { text: 'Diagnosis' }),
      el('p', {}, el('b', { text: `${data.diagnoses[item.dx.answer]}. ` }), r.dxRight ? 'You got it.' : `You picked: ${data.diagnoses[s.dx].toLowerCase()}.`),
      statements(item.whyDx),
      el('h3', { text: 'Next step' }),
      el('p', {}, el('b', { text: `${planLabel(item.plan.answer)}. ` }), r.planBest ? 'You got it.' : r.planRight ? `Your answer is fair too: ${planLabel(s.plan).toLowerCase()}.` : `You picked: ${planLabel(s.plan).toLowerCase()}.`),
      el('p', { text: `${r.reasonRight ? 'Your reason was right' : 'The best reason'}: ${item.plan.reasons[item.plan.reasonAnswer].replace(/^(?!MRI|AAO)./, (c) => c.toLowerCase())}.` }),
      statements(item.whyPlan),
      el('h3', { text: 'Model exam note' }),
      el('pre', { class: 'case-note', id: 'caseNote', tabindex: '0', 'aria-label': 'Model exam note', text }),
      actions(
        button('Copy', async () => {
          copied.textContent = (await copyText(text)) ? 'Copied.' : 'Could not copy. Select the note and copy it by hand.';
        }, 'secondary', 'caseCopy'),
        button('Print', () => printNote(text, item.title), 'secondary', 'casePrint'),
      ),
      copied,
      el('details', { class: 'sources' }, el('summary', { text: 'Sources' }), el('ol', { class: 'case-sources' }, item.sources.map((x) => el('li', {}, el('a', { href: x.url, text: x.label })))), el('p', {}, 'Note format: ', el('a', { href: data.noteSource.url, text: data.noteSource.label })), el('p', { text: 'Statements with no number have no source. They come from the made-up history or are teaching points.' })),
      el('p', { class: 'meta', text: `Last updated ${data.updated}. For learning, not for patient care.` }),
      actions(button('Try this case again', again)),
    ];
  }

  function nextOne() {
    location.hash = nextCase(data.cases, records(), item.id) ? `cases/${nextCase(data.cases, records(), item.id)}` : 'cases';
  }

  function again() {
    run.put({ stage: 'history', parts: [], seen: [], near: {}, dye: false, note: {}, dx: '', plan: '', reason: '' });
    live = false;
    putEye();
    live = true;
    go('history');
  }

  function draw() {
    root.replaceChildren(...VIEWS[run.get().stage]().filter(Boolean));
    drawLooked();
    strip();
  }

  putEye();
  live = true;
  const offs = [api.onSettle(look)];
  api.setTitle?.(item.title);
  draw();

  return {
    destroy() {
      offs.forEach((off) => off());
      live = false;
      printBox?.remove();
      applyFindings([]);
      api.setFlags({ dye: false, eye: 'OD' });
      root.replaceChildren();
    },
  };
}

// ---- Copy and print ----

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = el('textarea', { class: 'vh', 'aria-hidden': 'true' });
    box.value = text;
    const had = document.activeElement;
    document.body.append(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    box.remove();
    had?.focus({ preventScroll: true });
    return ok;
  }
}

let printBox = null;
/** Prints the note alone: the rest of the page is hidden while the print dialog is open. */
function printNote(text, title) {
  printBox?.remove();
  printBox = el('div', { class: 'case-print' }, el('p', { text: title }), el('pre', { text }), el('p', { class: 'meta', text: document.querySelector('.print-note')?.textContent || '' }));
  document.body.append(printBox);
  document.documentElement.classList.add('case-printing');
  window.addEventListener('afterprint', () => {
    document.documentElement.classList.remove('case-printing');
    printBox?.remove();
    printBox = null;
  }, { once: true });
  window.print();
}
