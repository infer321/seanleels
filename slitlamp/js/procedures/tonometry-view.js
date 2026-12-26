// Goldmann tonometry on screen: the steps, and the tip seen through the oculars.
import { setOverlay } from '../view2d.js';
import { applyFindings } from '../findings/index.js';
import * as T from './tonometry.js';
import { h, button, actions, slider, choices, stage, summary, canvasInput, ARROWS, clamp, reduced, eyepiece, mm } from './dom.js';

const NAMES = ['Get ready', 'Set the lamp', 'Touch', 'Turn the drum', 'Read'];
const LAMP = { filter: 3, slitWidth: 8, slitHeight: 8, illumAngle: 60, magIndex: 1, brightness: 1 };

export function start(root, api) {
  const eye = T.newEye();
  const s = { step: 0, numb: false, dye: 'right', mire: T.DYE.right, dry: false, drum: 1, slid: 0, stops: [], done: false };
  const calm = reduced();
  const t0 = performance.now();
  const panel = stage(root, NAMES, api);
  let sliders = {};
  let raf = 0;
  let lastFrame = 0;
  let last = null;

  applyFindings([]);
  api.setFlags({ dye: false, control: null });
  api.set({ slitWidth: 2, slitHeight: 8, illumAngle: 30, focus: 2, magIndex: 0, filter: 0, brightness: 1, aimX: eye.aimX, aimY: eye.aimY });

  const now = (text, hint = '', feedback = '') => api.setNow({ count: `Step ${s.step + 1} of ${NAMES.length}`, text, hint, feedback, work: 'panel' });
  const say = (feedback) => api.setNow({ feedback }); // in the strip, which is always in sight
  const pressure = () => (calm ? eye.iop : T.pulseAt(eye.iop, (performance.now() - t0) / 1000));

  // ---------- Steps
  const go = [
    () => {
      s.step = 0;
      now('Numb the eye, add dye and dry the tip.', 'Too much dye makes the bands thick.');
      const numb = button(s.numb ? 'Numbing drop is in' : 'Put in a numbing drop', () => { s.numb = true; numb.textContent = 'Numbing drop is in'; numb.disabled = true; say('The drop is in.'); });
      const dry = button(s.dry ? 'Tip is clean and dry' : 'Clean and dry the tip', () => { s.dry = true; dry.textContent = 'Tip is clean and dry'; dry.disabled = true; say('The tip is clean and dry.'); });
      panel.go(0, 'Get ready', actions(numb, dry),
        choices('How much fluorescein dye?', [{ id: 'little', text: 'A trace' }, { id: 'right', text: 'A light touch of the strip' }, { id: 'lot', text: 'A lot, so it pools on the lid' }], { value: s.dye, onpick: (v) => { s.dye = v; } }).el, actions(button('Next: set the lamp', () => {
          if (!s.dry) return say('Clean and dry the tip first. It protects the patient, and a wet tip makes thick bands.');
          s.mire = T.DYE[s.dye];
          api.setFlags({ dye: true });
          go[1]();
        }, 'primary')));
    },
    () => {
      s.step = 1;
      now('Set blue light, a wide beam, 10× and the light about 60° to the side.', 'Use the lamp, the sliders or the button.');
      say('');
      panel.go(1, 'Set the lamp',
        h('p', {}, 'Blue light makes the dye glow green. A wide beam from the side keeps glare off the tip.'), actions(button('Next: touch the cornea', () => {
          if (!T.lampReady(api.get())) return say('Not yet. You need the blue filter, a beam at least 4 mm wide, the arm at 40° or more, and 10×.');
          go[2]();
        }, 'primary'), button('Set it for me', () => { api.set(LAMP); say('The lamp is set.'); })));
    },
    () => {
      s.step = 2;
      say('');
      now('Center the tip, then move in until it touches.', 'Drag the view, or use the sliders. Arrow keys move. Plus and minus go in and out.');
      const st = api.get();
      sliders = joystick(st);
      panel.go(2, 'Touch the cornea',
        h('p', {}, 'Go toward the bigger half. Pull back before a big move.'),
        sliders.focus.el, sliders.aimX.el, sliders.aimY.el,
        actions(button('Next: turn the drum', () => {
          const c = T.contact(api.get());
          if (c.where !== 'on') return say(c.where === 'off' ? 'The tip is not touching yet. Move in.' : 'You are pushing too hard. Pull back a little.');
          const hint = T.alignHint(api.get());
          if (hint) return say(`Not centered yet. Move ${hint}.`);
          go[3]();
        }, 'primary')), actions(...bandButtons()));
      check();
    },
    () => {
      s.step = 3;
      now('Turn the drum until the inner edges just touch.', calm ? 'Drag up or down on the view, or use the slider.' : 'The half circles move with the pulse. Aim for the middle of the swing.');
      say('');
      sliders = { ...joystick(api.get()), drum: slider({ label: 'Measuring drum', min: 0, max: 8, step: 0.05, value: s.drum, text: (v) => v.toFixed(2), help: 'More turns up the force. Page Up and Page Down take bigger steps.', oninput: turn }) };
      const entry = h('input', { type: 'number', id: 'procIop', min: 0, max: 80, step: 1, inputmode: 'numeric' });
      const submit = (e) => {
        e?.preventDefault();
        if (entry.value === '') { say('Type your reading first.'); return entry.focus(); }
        finish(Number(entry.value));
      };
      panel.go(3, 'Turn the drum', sliders.drum.el,
        h('form', { class: 'proc-entry', onsubmit: submit }, h('div', {}, h('label', { for: 'procIop' }, 'Your reading, mmHg'), entry), h('button', { type: 'submit', class: 'primary' }, 'Check my reading')), actions(...bandButtons()),
        h('details', { class: 'proc-more' }, h('summary', {}, 'Move the tip'), sliders.focus.el, sliders.aimX.el, sliders.aimY.el));
      check();
    },
  ];

  function joystick() {
    const st = api.get();
    const move = (k) => (v) => api.set({ [k]: v }, { pace: 'track' });
    return {
      focus: slider({ label: 'Joystick, in and out', min: -2.5, max: 2.5, step: 0.1, value: -st.focus, text: (v) => (v > 0 ? `${v.toFixed(1)} mm in` : `${(-v).toFixed(1)} mm out`), oninput: (v) => api.set({ focus: -v }, { pace: 'track' }) }),
      aimX: slider({ label: 'Joystick, side to side', min: -3, max: 3, step: 0.1, value: st.aimX, text: (v) => mm(v, 'right', 'left'), oninput: move('aimX') }),
      aimY: slider({ label: 'Joystick ring, up and down', min: -3, max: 3, step: 0.1, value: st.aimY, text: (v) => mm(v, 'up', 'down'), oninput: move('aimY') }),
    };
  }
  const bandButtons = () => [
    button('Pull back and dry the tip', () => { api.set({ focus: 2 }); if (s.mire > T.IDEAL_MIRE) s.mire = T.IDEAL_MIRE; api.view.redraw(); say('The tip is dry. Move in again.'); }),
    button('Ask for a few blinks', () => {
      if (T.contact(api.get()).where !== 'off') return say('Pull back first, then ask for blinks.');
      if (s.mire < T.IDEAL_MIRE) s.mire = T.IDEAL_MIRE;
      say('The tear film is fresh. Move in again.');
    }),
  ];
  function turn(v) {
    s.drum = clamp(Math.round(v * 20) / 20, 0, 8);
    sliders.drum?.set(s.drum);
    api.view.redraw();
  }

  /** Follows the joystick: slides, hard pushes, and what to do next. */
  function check() {
    const st = api.get();
    if (s.done || s.step < 2 || s.step > 3) return;
    if (!calm && !raf && beating()) raf = requestAnimationFrame(tick);
    sliders.focus?.set(-st.focus);
    sliders.aimX?.set(st.aimX);
    sliders.aimY?.set(st.aimY);
    const c = T.contact(st);
    if (c.where !== 'off' && !s.numb) {
      s.stops.push('numb');
      return stop('The patient pulls away. The eye was not numb.', () => { s.numb = true; go[2](); }, 'Put in the drop and go on');
    }
    if (last && c.where !== 'off' && last.where !== 'off') s.slid += Math.hypot(st.aimX - last.x, st.aimY - last.y);
    if (c.where === 'over' && last?.where !== 'over') s.stops.push('over');
    const was = last?.where;
    last = { x: st.aimX, y: st.aimY, where: c.where };
    if (s.slid > T.SLIDE_MM && !s.warned) { s.warned = true; say('You are sliding across the cornea. Pull back before a big move.'); }
    else if (c.where === 'over') say('Too far in. The half circles are too big. Pull back a little.');
    else if (c.where !== was) say(c.where === 'on' ? 'Touching. You should see two green half circles.' : 'Not touching.');
  }
  function stop(text, next, label) {
    api.set({ focus: 2 });
    last = null;
    now('Stop. Read what happened.');
    panel.go(s.step, 'Stop', h('p', { class: 'proc-stop' }, text), actions(button(label, next, 'primary')));
  }

  function finish(entered) {
    const st = api.get();
    const c = T.contact(st);
    if (c.where === 'off') return say('The tip is not touching the cornea. Touch first, then read.');
    s.done = true;
    s.step = 4;
    const r = T.judge({ iop: eye.iop, entered, drum: s.drum, mire: s.mire, offX: st.aimX, offY: st.aimY, slid: s.slid, where: c.where, stops: s.stops });
    api.finish(r);
    now(r.passed ? 'Good reading.' : 'Look at what to fix, then try a new eye.', 'Each new eye has a new pressure.', `True pressure ${eye.iop} mmHg. You read ${entered}.`);
    panel.go(4, 'Your reading', summary(r, [
      h('dl', { class: 'proc-read' }, [['True pressure', `${eye.iop} mmHg`], ['You read', `${entered} mmHg`], ['Drum', s.drum.toFixed(2)]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    ]), actions(button('Try a new eye', api.again, 'primary'), h('a', { class: 'quiet', href: '#procedures' }, 'All procedures')));
    api.view.redraw();
  }

  // ---------- Hand on the view
  let grab = null;
  const offInput = canvasInput(api, {
    label: 'View through the tonometer. Arrow keys move the tip. Plus and minus move in and out. While you turn the drum, up and down turn it.',
    down: (p) => { grab = { ...p, ...{ ax: api.get().aimX, ay: api.get().aimY, drum: s.drum } }; },
    move: (p) => {
      if (!grab || s.done) return;
      if (s.step === 3) turn(grab.drum + (grab.py - p.py) / 60);
      else if (s.step === 2) api.set({ aimX: clamp(grab.ax + (grab.px - p.px) / p.s, -3, 3), aimY: clamp(grab.ay + (p.py - grab.py) / p.s, -3, 3) }, { pace: 'track', settled: false });
    },
    up: () => { grab = null; },
    key: (k) => {
      if (s.done || s.step < 2) return false;
      if (k === '+' || k === '=') return api.set({ focus: api.get().focus - 0.1 }), true;
      if (k === '-') return api.set({ focus: api.get().focus + 0.1 }), true;
      const d = ARROWS[k];
      if (!d) return false;
      if (s.step === 3 && d[1]) turn(s.drum + d[1] * 0.05);
      else api.set({ aimX: api.get().aimX + d[0] * 0.1, aimY: api.get().aimY + d[1] * 0.1 });
      return true;
    },
  });

  setOverlay((ctx, env) => {
    if (s.step < 2 || s.step > 4) return;
    drawTip(ctx, env, { ...s, iop: pressure() });
  });
  // The half circles move with the pulse, and only while the tip touches. Then the loop stops until the next touch
  const beating = () => s.step >= 2 && !s.done && T.contact(api.get()).where !== 'off';
  const tick = (t) => {
    raf = beating() ? requestAnimationFrame(tick) : 0;
    if (!raf || t - lastFrame < 50) return;
    lastFrame = t;
    api.view.redraw();
  };
  const offState = api.subscribe(() => check());

  go[0]();
  return { destroy() { cancelAnimationFrame(raf); offInput(); offState(); setOverlay(null); } };
}

/** The clear tip in front of the eye. The bands are drawn larger than life. */
function drawTip(ctx, env, { iop, drum, mire }) {
  const { size, state } = env;
  const c = size / 2;
  const s = Math.min(env.s * 2.4, size / 7.4);
  const { where, push } = T.contact(state);
  const blue = state.filter > 2 ? 1 : 0.25;
  const far = clamp(-push / 2.5, 0, 1);
  eyepiece(ctx, size);
  const R = size * 0.46;
  // The clear cone: it dims the eye behind it and carries a little scattered blue
  ctx.globalAlpha = 1 - far * 0.45;
  const g = ctx.createRadialGradient(c, c, 0, c, c, R);
  g.addColorStop(0, `rgba(12, 18, 62, ${0.86 * blue + 0.1})`);
  g.addColorStop(0.82, `rgba(9, 13, 48, ${0.9 * blue})`);
  g.addColorStop(0.97, `rgba(38, 54, 150, ${0.75 * blue})`);
  g.addColorStop(1, 'rgba(20, 26, 70, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fill();
  // The split between the two prisms
  ctx.strokeStyle = `rgba(120, 146, 240, ${where === 'off' ? 0.5 : 0.22})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(c - R * 0.96, c);
  ctx.lineTo(c + R * 0.96, c);
  ctx.stroke();
  if (where === 'off') return;

  // Pushed onto its stop, the arm no longer limits the force, so the circle grows
  const extra = where === 'over' ? (push - T.PRESS_MM) * 1.6 : 0;
  const r = Math.max(0.12, T.flatWidth(drum, iop, mire) / 2 + extra);
  const w = mire + (where === 'over' ? 0.15 : 0);
  const ox = -state.aimX, oy = -state.aimY;
  const lit = state.filter > 2 ? [150, 255, 70] : [205, 214, 150];
  const on = state.filter > 2 ? 1 : 0.25;
  for (const half of [1, -1]) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(c, c, R * 0.95, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.rect(0, half > 0 ? 0 : c + 0.5, size, c - 0.5);
    ctx.clip();
    const x = c + (ox - half * T.TIP_MM / 2) * s;
    const y = c - oy * s;
    // The flattened area holds almost no dye, so it is darker than the tear film around it
    ctx.fillStyle = 'rgba(4, 7, 30, 0.5)';
    ctx.beginPath();
    ctx.arc(x, y, r * s, 0, Math.PI * 2);
    ctx.fill();
    // Brightest just outside the inner edge, thinning outward like the wedge of tears it is, then a faint haze
    const r1 = r + w * 2.4;
    const band = ctx.createRadialGradient(x, y, r * s, x, y, r1 * s);
    for (const [at, a] of [[0, 0.95], [0.25, 0.92], [0.36, 0.72], [0.44, 0.26], [0.6, 0.1], [1, 0]]) band.addColorStop(at, `rgba(${lit}, ${a * on})`);
    ctx.fillStyle = band;
    ctx.beginPath();
    ctx.arc(x, y, r1 * s, 0, Math.PI * 2);
    ctx.arc(x, y, r * s, 0, Math.PI * 2, true);
    ctx.fill();
    ctx.restore();
  }
}
