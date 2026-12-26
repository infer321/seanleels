// YAG capsulotomy on screen: the steps, the cloudy capsule, the aiming dots and the holes.
import { setOverlay } from '../view2d.js';
import { applyFindings } from '../findings/index.js';
import { setEye, blurAt, EYE } from '../optics.js';
import * as Y from './yag.js';
import { scoreTicks } from './foreign-body.js';
import { h, button, actions, slider, choices, stage, summary, canvasInput, ARROWS, clamp, eyepiece, noise } from './dom.js';

const NAMES = ['Get ready', 'Aim and set', 'Open the capsule', 'Pressure', 'Warning signs'];
const EYE_NOW = { pupilRadius: 3.4, chamberDepth: 4.1 };
const PREP = [
  { id: 'dilate', text: 'Widening drop' },
  { id: 'numb', text: 'Numbing drop' },
  { id: 'pressure', text: 'Pressure-lowering drop' },
];

export function start(root, api) {
  const cap = Y.newCapsule();
  const s = { step: 0, prep: [], x: 0, y: 0, offset: 0, energy: 0.6, shots: [], pattern: 'cross', next: 0, errors: [], done: false, stopped: false };
  const panel = stage(root, NAMES, api);
  const say = (feedback) => api.setNow({ feedback }); // in the strip, which is always in sight
  const now = (text, hint = '', feedback = '') => api.setNow({ count: `Step ${s.step + 1} of ${NAMES.length}`, text, hint, feedback, work: 'panel' });
  const picture = capsulePicture(cap.seed);
  let sliders = {};
  let read = null;
  let fireBtn = null;
  let finishBtn = null;
  const LAMP = { slitWidth: 4, slitHeight: 6.5, illumAngle: 8, magIndex: 2, filter: 0, brightness: 1, aimX: 0, aimY: 0 };

  applyFindings([]);
  setEye(EYE_NOW);
  api.setFlags({ dye: false, control: null });
  api.set({ ...LAMP, focus: -3.2 });

  const errUm = () => Y.focusError(api.get().focus, s.x, s.y);

  function prep() {
    s.step = 0;
    now('Pick the drops to put in before the laser.', 'More than one is right.');
    panel.go(0, 'Get ready', choices('Drops before the laser', PREP, { many: true, value: s.prep, onpick: (v) => { s.prep = v; } }).el,
      actions(button('Next: aim and set', () => {
        if (!s.prep.includes('dilate') || !s.prep.includes('numb')) return say('You need a wide pupil and a numb eye first.');
        aim();
      }, 'primary')));
  }

  const focusSlider = () => slider({ label: 'Joystick, fine focus', min: -5, max: -3, step: 0.02, value: api.get().focus, text: (v) => `${(-v).toFixed(2)} mm in`, help: 'Plus and minus on the view do the same.', oninput: (v) => api.set({ focus: v }, { pace: 'track' }) });
  const offsetSlider = () => slider({ label: 'Offset behind the dots', min: 0, max: 500, step: 25, value: s.offset, text: (v) => `${v} µm`, help: 'How far behind the dots the pulse goes off.', oninput: (v) => { s.offset = v; } });
  const energySlider = () => slider({ label: 'Energy for each pulse', min: 0.4, max: 5, step: 0.2, value: s.energy, text: (v) => `${v.toFixed(1)} mJ`, oninput: (v) => { s.energy = Math.round(v * 10) / 10; } });

  function aim() {
    s.step = 1;
    say('');
    now('Move in until the two red dots become one.', 'Then set the offset behind the capsule and a low energy.');
    sliders = { focus: focusSlider() };
    panel.go(1, 'Aim and set', h('p', {}, 'The dots meet on the capsule. The artificial lens sits just in front of it.'),
      sliders.focus.el, offsetSlider().el, energySlider().el,
      actions(button('Next: open the capsule', () => {
        if (!Y.merged(errUm())) return say(errUm() < 0 ? 'The dots are still apart. You are in front of the capsule. Move in.' : 'The dots are apart. You are behind the capsule. Come back a little.');
        if (s.offset < Y.OFFSET[0] || s.offset > Y.OFFSET[1]) return say(`Set the offset to ${Y.OFFSET[0]} to ${Y.OFFSET[1]} µm behind the capsule. It protects the lens.`);
        if (s.energy < Y.ENERGY[0] || s.energy > Y.ENERGY[1]) return say('Start low, near 1 mJ. The usual range is 1 to 2 mJ.');
        fireStep();
      }, 'primary')));
  }

  function fireStep() {
    s.step = 2;
    say('');
    now('Place pulses along the pattern until the middle is clear.', 'Tap the view to aim. Press Fire, or the space bar. Keep the dots merged.');
    sliders = { focus: focusSlider() };
    read = h('dl', { class: 'proc-read' });
    fireBtn = button('Fire', fire, 'primary');
    finishBtn = button('Finish: check the pressure', () => {
      if (!Y.isDone(s.shots)) return say('The middle is not clear yet. Keep going until the ring in the view is clear.');
      pressure();
    });
    panel.go(2, 'Open the capsule',
      choices('Pattern', [{ id: 'cross', text: 'Cross: 12 to 6, then 3 to 9' }, { id: 'circle', text: 'Circle: around the line of sight' }], { value: s.pattern, onpick: (v) => { s.pattern = v; s.next = 0; toNext(true); } }).el,
      read,
      actions(fireBtn, button('Go to the next spot', () => toNext())),
      sliders.focus.el, energySlider().el, offsetSlider().el,
      actions(finishBtn));
    s.next = 0;
    toNext(true);
    stats();
  }

  /** Aims at the next place on the pattern that is still closed. */
  function toNext(quiet) {
    const spots = Y.pattern(s.pattern);
    const hit = (p) => s.shots.some((q) => q.kind === 'cut' && Math.hypot(q.x - p.x, q.y - p.y) < 0.2);
    for (let i = 0; i < spots.length; i++) {
      const p = spots[(s.next + i) % spots.length];
      if (!hit(p)) { s.next = (s.next + i) % spots.length; s.x = p.x; s.y = p.y; api.view.redraw(); return; }
    }
    if (quiet !== true) say('Every spot on this pattern is open.');
  }

  function stats() {
    const total = Y.totalEnergy(s.shots), marks = Y.pits(s.shots);
    read.replaceChildren(...[
      ['Clear middle', `${Math.round(Y.cleared(s.shots) * 100)}%`, false],
      ['Pulses', String(s.shots.length), false],
      ['Total energy', `${total} mJ`, total > Y.TOTAL_MJ],
      ['Lens marks', String(marks), marks > 0],
    ].map(([k, v, w]) => h('div', { 'data-warn': String(w) }, h('dt', {}, k), h('dd', {}, v))));
  }

  function fire() {
    if (s.step !== 2) return;
    const shot = Y.pulse(cap, { x: s.x, y: s.y, focus: api.get().focus, offset: s.offset, energy: s.energy });
    s.shots.push(shot);
    stats();
    api.view.redraw();
    if (Y.pits(s.shots) >= Y.MAX_PITS) { s.stopped = true; return fail(); }
    if (shot.kind === 'pit') return say(s.offset < Y.OFFSET[0] ? 'You marked the lens. The offset is too small. Move the pulse farther behind the capsule.' : s.energy > Y.ENERGY[1] ? 'You marked the lens. The energy is too high.' : 'You marked the lens. The focus was too far forward. Merge the dots again.');
    if (shot.kind === 'far') return say('No effect. The pulse went off too far behind the capsule. Come back a little.');
    if (shot.kind === 'weak') return say(`No opening. ${Y.merged(errUm()) ? 'Go up by 0.2 mJ.' : 'Merge the dots, then go up by 0.2 mJ if you need to.'}`);
    // Once the middle is clear, the next thing to press is Finish
    fireBtn.className = Y.isDone(s.shots) ? 'secondary' : 'primary';
    finishBtn.className = Y.isDone(s.shots) ? 'primary' : 'secondary';
    if (Y.isDone(s.shots)) say('The middle is clear. You can stop here.');
    else if (Y.nearEdge(s.x, s.y)) say('That opened, but it is too close to the lens edge. Stay 1 mm inside it.');
    else say('The capsule opened.');
    toNext(true);
  }

  function fail() {
    const text = `Stop. The lens has ${Y.MAX_PITS} marks. On a real patient you would stop and work out why.`;
    now('Stop. Read what happened.');
    panel.go(2, 'Stop', h('p', { class: 'proc-stop' }, text), summary(Y.summarize({ shots: s.shots, prepped: s.prep.includes('pressure'), errors: s.errors, stopped: true })).slice(1),
      actions(button('Try again', () => { save(); api.again(); }, 'primary')));
  }

  function pressure() {
    s.step = 3;
    api.view.redraw();
    say('');
    const prepped = s.prep.includes('pressure');
    const after = Y.pressureAfter(cap, s.shots, prepped);
    const up = after - cap.base;
    now('Check the pressure.', 'It can rise after this laser.');
    const when = choices('When do you check it first?', [{ id: 'week', text: 'In one week' }, { id: 'hour', text: 'In about 1 hour' }, { id: 'never', text: 'Only if the eye hurts' }]);
    const next = h('div', { class: 'proc-body' });
    panel.go(3, 'Check the pressure', when.el, actions(button('Answer', (e) => {
      const v = when.picked();
      if (!v) return say('Pick one first.');
      if (v !== 'hour') { s.errors.push('pressure'); return say('Not then. The pressure can peak within hours. Check at about 1 hour.'); }
      e.target.disabled = true;
      e.target.className = 'secondary'; // the next answer is the one to press now
      say('Right. One hour later you check it.');
      const plan = choices(`It was ${cap.base} mmHg. Now it is ${after} mmHg. What next?`, [
        { id: 'home', text: 'It rose by less than 5 mmHg. Check again in about a week' },
        { id: 'again', text: 'It rose by 5 mmHg or more. Treat it and check again at 4 hours' },
      ]);
      next.replaceChildren(plan.el, actions(button('Answer', () => {
        const p = plan.picked();
        if (!p) return say('Pick one first.');
        if (p !== (up >= 5 ? 'again' : 'home')) { s.errors.push('pressure'); return say(`Look at the rise. It went up by ${up} mmHg.`); }
        signs();
      }, 'primary')));
    }, 'primary')), next);
  }

  function signs() {
    s.step = 4;
    say('');
    now('Pick the signs that need urgent care.', 'More than one is right.', 'Right.');
    const q = choices('Tell the patient to get help right away for', Y.SYMPTOMS, { many: true });
    panel.go(4, 'Warning signs', q.el, actions(button('Check', () => {
      const r = scoreTicks(Y.SYMPTOMS, q.picked());
      if (!r.right) { s.errors.push('symptoms'); return say(`Not quite. ${r.wrong[0].why}`); }
      const result = save();
      s.done = true;
      now(result.passed ? 'Procedure finished.' : 'Look at what to fix, then try again.', 'Each new eye needs a slightly different energy.', 'Right. Those signs need urgent care.');
      panel.go(4, 'Summary', summary(result), actions(button('Try a new eye', api.again, 'primary'), h('a', { class: 'quiet', href: '#procedures' }, 'All procedures')));
    }, 'primary')));
  }
  function save() {
    const r = Y.summarize({ shots: s.shots, prepped: s.prep.includes('pressure'), errors: s.errors, stopped: s.stopped });
    api.finish(r);
    return r;
  }

  const spot = (p) => { const r = Math.hypot(p.x, p.y), k = r > 3 ? 3 / r : 1; s.x = p.x * k; s.y = p.y * k; api.view.redraw(); };
  const offInput = canvasInput(api, {
    label: 'View through the laser. Arrow keys move the aiming dots. Plus and minus change the focus. Space fires.',
    down: (p) => { if (s.step === 1 || s.step === 2) spot(p); },
    move: (p) => { if (s.step === 1 || s.step === 2) spot(p); },
    key: (k) => {
      if (s.step !== 1 && s.step !== 2) return false;
      if (k === ' ') return s.step === 2 && !s.stopped && fire(), true;
      if (k === '+' || k === '=') return api.set({ focus: api.get().focus - 0.02 }), true;
      if (k === '-') return api.set({ focus: api.get().focus + 0.02 }), true;
      const d = ARROWS[k];
      if (!d) return false;
      spot({ x: s.x + d[0] * 0.1, y: s.y + d[1] * 0.1 });
      return true;
    },
  });
  const offState = api.subscribe((st) => sliders.focus?.set(st.focus));
  setOverlay((ctx, env) => draw(ctx, env, s, picture, errUm()));
  prep();
  return { destroy() { offInput(); offState(); setOverlay(null); } };
}

// ---------- The capsule. Drawn once per eye, then holes are cut from a copy
const PX = 56; // px per mm
const HALF = 3.6; // mm
function sheet() {
  const c = document.createElement('canvas');
  c.width = c.height = 2 * HALF * PX;
  const x = c.getContext('2d');
  x.translate(HALF * PX, HALF * PX);
  x.scale(PX, -PX);
  return { c, x };
}
function capsulePicture(seed) {
  const rnd = noise(seed);
  const { c, x } = sheet();
  const spread = () => { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 3.4; return [Math.cos(a) * r, Math.sin(a) * r]; };
  // A thin uneven veil
  x.fillStyle = 'rgba(176, 174, 164, 0.3)';
  x.fillRect(-HALF, -HALF, 2 * HALF, 2 * HALF);
  for (let i = 0; i < 90; i++) {
    const [px, py] = spread(), r = 0.35 + rnd() * 0.9;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    const light = rnd() < 0.68;
    g.addColorStop(0, light ? 'rgba(206, 204, 192, 0.13)' : 'rgba(20, 16, 14, 0.13)');
    g.addColorStop(1, 'rgba(120, 118, 110, 0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
  }
  // Scar folds: long, fine and mostly in one direction
  const lean = rnd() * Math.PI;
  for (let i = 0; i < 46; i++) {
    const [px, py] = spread(), a = lean + (rnd() - 0.5) * 0.9, l = 0.5 + rnd() * 1.9, b = (rnd() - 0.5) * 0.5;
    x.strokeStyle = `rgba(232, 230, 220, ${0.06 + rnd() * 0.2})`;
    x.lineWidth = 0.012 + rnd() * 0.035;
    x.beginPath();
    x.moveTo(px - Math.cos(a) * l, py - Math.sin(a) * l);
    x.quadraticCurveTo(px - Math.sin(a) * b, py + Math.cos(a) * b, px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  // Pearls: clusters of swollen cells, each a faint ring with a clear middle
  for (let k = 0; k < 8; k++) {
    const [cx, cy] = spread();
    for (let i = 0; i < 18; i++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 0.7, r = 0.045 + rnd() * 0.095;
      const px = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d;
      x.fillStyle = 'rgba(190, 188, 176, 0.09)';
      x.strokeStyle = `rgba(226, 224, 212, ${0.12 + rnd() * 0.2})`;
      x.lineWidth = 0.016;
      x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill(); x.stroke();
    }
  }
  const copy = sheet();
  let drawn = -1;
  return (shots) => {
    if (shots.length === drawn) return copy.c;
    drawn = shots.length;
    const { x: t } = copy;
    t.save();
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.clearRect(0, 0, c.width, c.height);
    t.drawImage(c, 0, 0);
    t.restore();
    const jag = noise(seed + 5);
    t.lineJoin = 'round';
    for (const { outline, r } of Y.openings(shots)) {
      const path = ragged(outline, r, jag);
      // The cut edge curls back and catches the light
      t.globalCompositeOperation = 'source-over';
      t.strokeStyle = 'rgba(236, 234, 222, 0.34)';
      t.lineWidth = 0.15;
      t.stroke(path);
      t.strokeStyle = 'rgba(244, 242, 232, 0.6)';
      t.lineWidth = 0.05;
      t.stroke(path);
      t.globalCompositeOperation = 'destination-out';
      t.fillStyle = '#000';
      t.fill(path);
    }
    t.globalCompositeOperation = 'source-over';
    return copy.c;
  };
}
/** The outline pushed out by r, with a slightly torn edge. */
function ragged(o, r, rnd) {
  const pts = [];
  const cx = o.reduce((n, p) => n + p.x, 0) / o.length, cy = o.reduce((n, p) => n + p.y, 0) / o.length;
  const N = 90;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, ux = Math.cos(a), uy = Math.sin(a);
    // Farthest point of the rounded outline along this direction
    let lo = 0, hi = 4;
    for (let j = 0; j < 12; j++) { const m = (lo + hi) / 2; Y.isOpen([{ outline: o, r }], cx + ux * m, cy + uy * m) ? (lo = m) : (hi = m); }
    const d = lo * (0.97 + rnd() * 0.05);
    pts.push([cx + ux * d, cy + uy * d]);
  }
  const p = new Path2D();
  pts.forEach((q, i) => { const n = pts[(i + 1) % N]; const m = [(q[0] + n[0]) / 2, (q[1] + n[1]) / 2]; i ? p.quadraticCurveTo(...q, ...m) : p.moveTo(...m); });
  p.closePath();
  return p;
}

function draw(ctx, env, s, picture, err) {
  const { X, Y: V, size, state } = env;
  const k = env.s;
  const soft = blurAt(Y.CAPSULE_DEPTH, state, size) * devicePixelRatio;
  const disc = (r) => { ctx.beginPath(); ctx.arc(X(0), V(0), r * k, 0, Math.PI * 2); };
  eyepiece(ctx, size);
  ctx.save();
  disc(EYE.pupilRadius - 0.02);
  ctx.clip();
  // Dull red light coming back from the retina
  const g = ctx.createRadialGradient(X(-0.4), V(0.3), 0, X(0), V(0), 3.5 * k);
  g.addColorStop(0, '#6d2a16');
  g.addColorStop(0.55, '#4f1d10');
  g.addColorStop(1, '#250d08');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const sheetPx = picture(s.shots);
  const put = (a) => { ctx.globalAlpha = a; ctx.drawImage(sheetPx, X(-HALF), V(HALF), 2 * HALF * k, 2 * HALF * k); ctx.globalAlpha = 1; };
  ctx.filter = soft > 0.4 ? `blur(${soft.toFixed(1)}px)` : 'none';
  put(0.62);
  ctx.save();
  env.lit(ctx, () => Y.CAPSULE_DEPTH, () => put(0.75));
  ctx.restore();
  ctx.filter = 'none';
  // Edge of the artificial lens, and its faint reflection
  ctx.strokeStyle = 'rgba(226, 214, 196, 0.34)';
  ctx.lineWidth = Math.max(1, 0.05 * k);
  disc(Y.OPTIC_R);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(8, 4, 2, 0.5)';
  disc(Y.OPTIC_R + 0.06);
  ctx.stroke();
  ctx.fillStyle = 'rgba(240, 238, 230, 0.16)';
  ctx.beginPath();
  ctx.ellipse(X(-1.05), V(1.35), 0.34 * k, 0.12 * k, -0.7, 0, Math.PI * 2);
  ctx.fill();
  // Marks on the lens: a small white crush with a dark rim
  for (const p of s.shots.filter((q) => q.kind === 'pit')) {
    ctx.fillStyle = 'rgba(10, 6, 4, 0.55)';
    ctx.beginPath(); ctx.arc(X(p.x), V(p.y), 0.13 * k, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(244, 242, 236, 0.9)';
    ctx.beginPath(); ctx.arc(X(p.x), V(p.y), 0.06 * k, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (s.step !== 1 && s.step !== 2) return;

  if (s.step === 2) {
    // The size to clear
    ctx.strokeStyle = 'rgba(241, 239, 233, 0.5)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    disc(Y.GOAL_R);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Two red aiming dots. They meet on the capsule
  const gap = Y.dotGap(err) * Y.DOT_GAIN * k;
  const r = Math.max(2.2, 0.075 * k) + Math.min(5, Math.abs(err) / 180);
  for (const side of [-1, 1]) {
    const x = X(s.x) + (side * gap) / 2, y = V(s.y);
    const d = ctx.createRadialGradient(x, y, 0, x, y, r * 1.7);
    d.addColorStop(0, 'rgba(255, 176, 160, 1)');
    d.addColorStop(0.4, 'rgba(255, 48, 32, 0.95)');
    d.addColorStop(1, 'rgba(220, 20, 10, 0)');
    ctx.fillStyle = d;
    ctx.beginPath(); ctx.arc(x, y, r * 1.7, 0, Math.PI * 2); ctx.fill();
  }
}
