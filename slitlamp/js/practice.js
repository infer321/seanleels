// Free practice: either eye, dye or no dye, and any sign to look for.
import { SEVERITY } from './findings/model.js';
import { LOOKS } from './eye-texture.js';
import { adviseHealthy, adviseSign } from './coach.js';
import { FINDINGS, applyFindings, isVisible, howToSee } from './findings/index.js';

const HEALTHY = '';

export function mount(root, api) {
  let eye = api.load('eye') === 'OS' ? 'OS' : 'OD';
  let id = HEALTHY;

  root.innerHTML = `
    <h2>Free practice</h2>
    <fieldset class="choices choices-row"><legend>Eye</legend>
      <label><input type="radio" name="practice-eye" value="OD"> Right</label>
      <label><input type="radio" name="practice-eye" value="OS"> Left</label>
    </fieldset>
    <p class="help" id="practiceSide"></p>
    <label class="practice-dye"><input type="checkbox" id="practiceDye"> Add fluorescein dye</label>
    <div class="field">
      <label for="practiceFinding">What to look at</label>
      <select id="practiceFinding"><option value="">Healthy eye</option></select>
    </div>
    <div class="field" id="practiceAmountField" hidden>
      <label for="practiceAmount">How bad</label>
      <select id="practiceAmount"><option value="mild">Mild</option><option value="usual" selected>Usual</option><option value="severe">Severe</option></select>
      <p class="note">The mild and severe sizes are drawn by eye.</p>
    </div>
    <div class="field">
      <label for="practiceLook">Eye color</label>
      <select id="practiceLook"></select>
    </div>
    <div class="practice-about" id="practiceAbout" hidden>
      <p id="practiceText"></p>
      <button type="button" class="primary" id="practiceShow">Show me how to see it</button>
      <details class="sources" id="practiceSources"><summary>Sources</summary><ul></ul><p class="note" id="practiceUnsourced"></p></details>
    </div>
    <button type="button" class="secondary" id="practiceReset">Reset the lamp and the eye</button>`;
  const $ = (n) => root.querySelector(`#${n}`);

  // Signs grouped by where in the eye they are, front to back as the list gives them
  const groups = new Map();
  for (const f of Object.values(FINDINGS)) {
    const site = f.site || 'Other';
    if (!groups.has(site)) groups.set(site, []);
    groups.get(site).push(f);
  }
  for (const [site, list] of groups) {
    const g = document.createElement('optgroup');
    g.label = site.charAt(0).toUpperCase() + site.slice(1);
    list.forEach((f) => g.append(new Option(f.name, f.id)));
    $('practiceFinding').append(g);
  }

  LOOKS.forEach((l, i) => $('practiceLook').append(new Option(l.name, i)));

  function drawEye() {
    api.setFlags({ eye });
    root.querySelectorAll('[name="practice-eye"]').forEach((r) => { r.checked = r.value === eye; });
    $('practiceSide').textContent = `The temporal side is on your ${eye === 'OD' ? 'left' : 'right'}.`;
  }

  /** What the strip says: whether the sign can be seen right now. Judged when the controls stop. */
  function judge(feedback = '') {
    let part = null;
    const hear = (p) => { part = p ?? null; };
    const say = id ? adviseSign(id, api.get(), api.getFlags(), isVisible, howToSee(id), hear) : adviseHealthy(api.get(), hear);
    api.setCoach(say, part);
    if (!id) {
      api.setNow({ count: '', text: 'Move any part of the lamp. Pick a sign to look for when you are ready.', hint: '', feedback });
      return;
    }
    const seen = isVisible(id, api.get(), api.getFlags());
    api.setNow({
      count: '',
      text: seen ? `${FINDINGS[id].name}: you can see it now.` : `${FINDINGS[id].name}: not in view yet.`,
      hint: seen ? '' : howToSee(id).hint,
      feedback,
    });
  }

  function choose(next) {
    id = next;
    $('practiceAmountField').hidden = !id;
    applyFindings(id ? [{ id, ...SEVERITY[id]?.[{ mild: 0, severe: 1 }[$('practiceAmount').value]] }] : []);
    const f = FINDINGS[id];
    $('practiceAbout').hidden = !f;
    if (f) {
      $('practiceText').textContent = f.description;
      const links = (f.sources || []).map((s) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = s.url;
        a.textContent = s.label;
        li.append(a);
        return li;
      });
      $('practiceSources').querySelector('ul').replaceChildren(...links);
      const none = f.unsourced || [];
      $('practiceUnsourced').textContent = none.length ? `No source yet: ${none.join(' ')}` : '';
      $('practiceSources').hidden = !links.length && !none.length;
    }
    judge();
  }

  root.addEventListener('change', (e) => {
    if (e.target.name === 'practice-eye') {
      eye = e.target.value;
      api.save('eye', eye);
      drawEye();
      judge();
    } else if (e.target.id === 'practiceDye') {
      api.setFlags({ dye: e.target.checked });
      judge();
    } else if (e.target.id === 'practiceFinding') choose(e.target.value);
    else if (e.target.id === 'practiceAmount') choose(id);
    else if (e.target.id === 'practiceLook') api.setFlags({ look: Number(e.target.value) });
  });
  $('practiceShow').addEventListener('click', () => {
    const how = howToSee(id);
    api.setFlags({ dye: !!how.dye }); // dye left from another sign only gets in the way
    api.set(how.setup);
    judge(how.hint);
  });
  $('practiceReset').addEventListener('click', () => {
    api.reset();
    api.setFlags({ dye: false });
    $('practiceFinding').value = HEALTHY;
    choose(HEALTHY);
    judge('Reset. This is a healthy eye with no dye.');
  });
  const offs = [
    api.onSettle(() => judge()),
    api.subscribeFlags((f) => { $('practiceDye').checked = !!f.dye; }),
  ];

  drawEye();
  choose(HEALTHY);
  return {
    destroy() {
      offs.forEach((off) => off());
      applyFindings([]);
    },
  };
}
