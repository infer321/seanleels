// Corneal foreign body on screen: the steps, the particle, the tool and a side view of the depth.
import { setOverlay } from '../view2d.js';
import { applyFindings } from '../findings/index.js';
import { blurAt, EYE, sag } from '../optics.js';
import * as F from './foreign-body.js';
import { h, button, actions, slider, choices, stage, summary, canvasInput, ARROWS, clamp, eyepiece, noise } from './dom.js';

const NAMES = ['Numb and find', 'Judge the depth', 'Lift it out', 'Clean the rust', 'Dye check', 'Aftercare'];
let runs = 0; // first case is the usual one; the deep one comes second, then they mix. Start over repeats the same kind
let kind = 'shallow';

export function start(root, api) {
  const temporal = api.getFlags().eye === 'OS' ? 1 : -1;
  const c = F.newCase(kind, temporal);
  const s = { step: 0, numb: false, tool: null, held: false, errors: [], out: false, bed: { rust: 1, bed: c.depth, extra: 0 }, stain: false, done: false };
  const rest = () => ({ x: c.x + temporal * 1.5, y: c.y - 0.5, angle: 50, depth: 0, side: 1 });
  let pose = rest();
  let side = null; // the side-view drawing, while it is on the page
  let sliders = {};
  const panel = stage(root, NAMES, api);
  const say = (feedback) => api.setNow({ feedback }); // in the strip, which is always in sight
  const now = (text, hint = '', feedback = '') => api.setNow({ count: `Step ${Math.min(s.step, 5) + 1} of ${NAMES.length}`, text, hint, feedback, work: 'panel' });
  const err = (k) => s.errors.push(k);

  applyFindings([]);
  api.setFlags({ dye: false, control: null });
  api.set({ slitWidth: 5, slitHeight: 8, illumAngle: 35, focus: 1.5, magIndex: 1, filter: 0, brightness: 1, aimX: 0, aimY: 0 });

  const onIt = { aimX: Math.round(c.x * 10) / 10, aimY: Math.round(c.y * 10) / 10, focus: Math.round((F.focusFor(c) - 0.08) * 10) / 10, magIndex: 2 };
  const work = () => api.set({ ...onIt, slitWidth: 5, slitHeight: 8, illumAngle: 35, filter: 0 });

  function find() {
    s.step = 0;
    now('Put in a numbing drop. Then find the particle and focus on it.', 'Drag the view to move. Plus and minus change the focus. Use 16× or more.');
    say('');
    const numb = button(s.numb ? 'Numbing drop is in' : 'Put in a numbing drop', () => { s.numb = true; numb.textContent = 'Numbing drop is in'; numb.disabled = true; say('The drop is in.'); });
    panel.go(0, 'Numb the eye and find the particle', h('p', {}, 'It looks like a small dark speck with a brown rim. Bring it to the middle and make it sharp.'),
      actions(numb), actions(button('Next: judge the depth', () => {
        if (!s.numb) { err('numb'); return say('Put in the numbing drop first.'); }
        if (api.get().magIndex < 2) return say('Turn the magnification up to 16× or more.');
        if (!F.particleCentered(api.get(), c)) return say('Bring the particle to the middle of the view.');
        if (!F.particleFocused(api.get(), c)) return say('The particle is not sharp yet. Change the focus.');
        judge();
      }, 'primary'), button('Take me to it', () => { api.set(onIt); say('The particle is in the middle and in focus.'); })));
  }

  function judge() {
    s.step = 1;
    now('Make a thin, angled beam across the particle.', 'Slit 0.2 mm or less, arm at 30° or more. This shows how deep it sits.');
    say('');
    const result = h('div', { class: 'proc-body' });
    const show = () => {
      if (!F.depthSeen(api.get(), c)) return say('You can’t judge the depth yet. Make the beam thinner, angle it more, and keep it on the particle.');
      say('');
      now('Decide: remove it here, or refer?', 'Look at how deep it is and where it is.');
      const pick = choices('What is safe?', [
        { id: 'remove', text: 'Remove it here at the slit lamp' },
        { id: 'refer', text: 'Leave it and refer to an eye surgeon' },
      ]);
      look.className = 'secondary'; // deciding is the next thing to press
      result.replaceChildren(sideView(c, null).el,
        h('p', {}, `It reaches ${F.percentDeep(c.depth)}% of the way through the cornea. It is ${Math.hypot(c.x, c.y) < 1 ? 'in the line of sight' : 'away from the line of sight'}.`),
        pick.el, actions(button('Decide', () => decide(pick.picked()), 'primary')));
    };
    const look = button('Look at the slice', show, 'primary');
    panel.go(1, 'Judge the depth', h('p', {}, 'A wide beam can’t show depth. A thin slice can.'),
      actions(look, button('Set the beam for me', () => { api.set({ ...onIt, slitWidth: 0.12, illumAngle: 45 }); show(); })), result);
  }

  function decide(v) {
    if (!v) return say('Pick one first.');
    if (c.kind === 'deep') {
      if (v === 'remove') {
        err('removeDeep');
        return stop('This particle is deep and central. Lifting it here could go through the cornea or scar the line of sight. An eye surgeon should remove it, often in the operating room.', 'Go back and decide again', judge);
      }
      return finish();
    }
    if (v === 'refer') return say('Referring is always safe if you are unsure. This one is shallow and off to the side, so it can come out here. Pick “Remove it here” to go on.');
    lift();
  }

  function lift() {
    s.step = 2;
    s.held = !!s.tool && s.tool !== 'swab';
    pose = rest();
    work();
    now('Pick a tool. Lay it flat, touch the edge, go just under, then flick.', 'Drag on the view to move the tip. Watch the side view for depth.');
    say('');
    side = sideView(c, pose);
    sliders = {
      angle: slider({ label: 'Tool angle to the cornea', min: 0, max: 90, step: 5, value: pose.angle, text: (v) => `${v}°`, help: 'Flat is safe. If the eye jumps, a flat tool skims and a steep one digs.', oninput: (v) => { pose.angle = v; moved(); } }),
      depth: slider({ label: 'Tip depth', min: 0, max: 400, step: 10, value: 0, text: (v) => (v ? `${v} µm, ${F.percentDeep(v)}% of the cornea` : 'Not touching'), oninput: (v) => { pose.depth = v; moved(); } }),
      x: slider({ label: 'Tip, side to side', min: -4.5, max: 4.5, step: 0.05, value: pose.x, text: (v) => `${v.toFixed(2)} mm`, oninput: (v) => { pose.x = v; moved(); } }),
      y: slider({ label: 'Tip, up and down', min: -4.5, max: 4.5, step: 0.05, value: pose.y, text: (v) => `${v.toFixed(2)} mm`, oninput: (v) => { pose.y = v; moved(); } }),
    };
    panel.go(2, 'Lift it out',
      choices('Tool', [{ id: 'needle', text: '25 gauge needle, bevel up' }, { id: 'spud', text: 'Spud' }, { id: 'swab', text: 'Cotton swab' }], { value: s.tool, onpick: (v) => { s.tool = v; s.held = true; api.view.redraw(); } }).el,
      choices('Come in from', [{ id: 'temporal', text: 'The temporal side, next to the ear' }, { id: 'nasal', text: 'The nasal side, across the pupil' }], { value: 'temporal', onpick: (v) => { pose.side = v === 'temporal' ? 1 : -1; moved(); } }).el,
      side.el, sliders.angle.el, sliders.depth.el, sliders.x.el, sliders.y.el,
      actions(button('Flick it out', flick, 'primary')));
    moved();
  }

  function moved() {
    if (s.step !== 2 || s.done) return;
    for (const k of ['angle', 'depth', 'x', 'y']) sliders[k]?.set(pose[k]);
    side?.update(pose);
    api.view.redraw();
    if (s.held && F.mustStop(pose)) {
      err('stop');
      s.held = false;
      stop(`Stop. ${pose.angle > F.MAX_ANGLE ? `At ${pose.angle}° the tool points into the eye.` : 'The tip is too deep.'} If the eye moved now, the tip could reach ${F.percentDeep(F.reach(pose.depth, pose.angle))}% of the way through the cornea.`, 'Pull back and try again', lift);
    }
  }

  function flick() {
    if (!s.tool) return say('Pick a tool first.');
    if (pose.depth === 0) return say('The tip is not touching yet. Bring the tip depth up a little.');
    const r = F.tryLift(c, s.tool, pose, F.particleFocused(api.get(), c));
    if (r.stop) return moved();
    if (!r.ok) { err(r.code); return say(r.text); }
    s.out = true;
    s.held = false;
    rust(r.text);
  }

  function rust(feedback) {
    s.step = 3;
    side = null;
    say('');
    now('Take off the rust in gentle passes. Stop when only a trace is left.', 'You may also leave it for the 24 hour visit.', feedback);
    const read = h('dl', { class: 'proc-read' });
    const show = () => read.replaceChildren(...[['Rust left', `${Math.round(s.bed.rust * 100)}%`, false], ['Depth of the dip', `${F.percentDeep(s.bed.bed)}% of the cornea`, s.bed.bed > F.STOP_UM * 0.75]]
      .map(([k, v, w]) => h('div', { 'data-warn': String(w) }, h('dt', {}, k), h('dd', {}, v))));
    show();
    api.view.redraw();
    panel.go(3, 'Clean the rust ring', h('p', {}, 'Use the needle tip or a small burr, held at an angle. Every pass also takes a little cornea.'), read,
      actions(button('One gentle pass', () => {
        if (!F.particleFocused(api.get(), c)) { err('focus'); return say('Out of focus. Focus on the rust first.'); }
        const was = s.bed.rust;
        s.bed = F.rustPass(s.bed);
        show();
        api.view.redraw();
        if (s.bed.stop) { err('stop'); return stop('Stop. The dip is too deep. Leave the rest of the rust and check for a leak now.', 'Go to the dye check', dye); }
        if (was <= F.TRACE) { err('overRust'); return say('Only a trace was left. More scraping just thins the cornea.'); }
        say(s.bed.rust <= F.TRACE ? 'Only a trace is left. That is a good place to stop.' : 'Some rust came off.');
      }, 'primary'), button('Stop here', dye)));
  }

  function dye() {
    s.step = 4;
    say('');
    s.stain = false;
    now('Add dye and turn on the blue light. Look for a leak.', 'This is the Seidel test. A leak looks like a dark stream in the green dye.');
    const q = choices('What do you see?', [
      { id: 'leak', text: 'A dark stream running down through the dye' },
      { id: 'none', text: 'No dye at all' },
      { id: 'patch', text: 'A still green patch where the particle was, with no stream' },
    ]);
    const ask = h('div', { class: 'proc-body', hidden: true }, q.el, actions(button('Answer', () => {
      const v = q.picked();
      if (!v) return say('Pick one first.');
      if (v !== 'patch') { err('dye'); return say('Look again. The green patch is still. Nothing is streaming.'); }
      after();
    }, 'primary')));
    panel.go(4, 'Check for a leak', h('p', {}, 'Dye sticks where the surface is missing.'),
      actions(button('Add dye and set the blue light', () => {
        s.stain = true;
        api.setFlags({ dye: true });
        api.set({ ...onIt, slitWidth: 8, slitHeight: 8, illumAngle: 35, filter: 3 });
        ask.hidden = false;
        say('');
      })), ask);
  }

  function after() {
    s.step = 5;
    say('');
    now('Pick what the patient needs next.', 'More than one is right.', 'Right. A still patch means no leak.');
    const q = choices('Aftercare', F.AFTERCARE, { many: true });
    panel.go(5, 'Aftercare', q.el, actions(button('Check', () => {
      const r = F.scoreTicks(F.AFTERCARE, q.picked());
      if (!r.right) { err('aftercare'); return say(`Not quite. ${r.wrong[0].why}`); }
      finish();
    }, 'primary')));
  }

  function stop(text, label, next) {
    s.step === 2 && (side = null);
    now('Stop. Read what happened.');
    panel.go(s.step, 'Stop', h('p', { class: 'proc-stop' }, text), actions(button(label, next, 'primary')));
    api.view.redraw();
  }

  function finish() {
    s.done = true;
    const r = F.summarize(c, s.errors, s.bed);
    api.finish(r);
    now(r.passed ? 'Case finished.' : 'Look at what to fix, then try again.', 'The next case may be different.', c.kind === 'deep' ? 'Right. Deep and central means refer.' : 'Right. Antibiotic, and a check at about 24 hours.');
    panel.go(c.kind === 'deep' ? 1 : 5, 'Summary', summary(r), actions(button('Try another case', another, 'primary'), h('a', { class: 'quiet', href: '#procedures' }, 'All procedures')));
  }

  function another() {
    runs++;
    kind = runs === 1 ? 'deep' : Math.random() < 0.35 ? 'deep' : 'shallow';
    api.again();
  }

  let grab = null;
  const tipMode = () => s.step === 2 && s.held;
  const offInput = canvasInput(api, {
    label: 'View through the oculars. Arrow keys move the lamp, or the tool once you hold one. Plus and minus change the focus.',
    down: (p) => { grab = { px: p.px, py: p.py, ax: api.get().aimX, ay: api.get().aimY, tx: pose.x, ty: pose.y }; },
    move: (p) => {
      if (!grab) return;
      const dx = (p.px - grab.px) / p.s, dy = (grab.py - p.py) / p.s;
      if (tipMode()) { pose.x = clamp(grab.tx + dx, -4.5, 4.5); pose.y = clamp(grab.ty + dy, -4.5, 4.5); moved(); }
      else api.set({ aimX: grab.ax - dx, aimY: grab.ay - dy }, { pace: 'track', settled: false });
    },
    up: () => { grab = null; },
    key: (k) => {
      if (k === '+' || k === '=') return api.set({ focus: api.get().focus - 0.1 }), true;
      if (k === '-') return api.set({ focus: api.get().focus + 0.1 }), true;
      const d = ARROWS[k];
      if (!d) return false;
      if (tipMode()) { pose.x = clamp(pose.x + d[0] * 0.05, -4.5, 4.5); pose.y = clamp(pose.y + d[1] * 0.05, -4.5, 4.5); moved(); }
      else api.set({ aimX: api.get().aimX + d[0] * 0.2, aimY: api.get().aimY + d[1] * 0.2 });
      return true;
    },
  });
  setOverlay((ctx, env) => draw(ctx, env, c, s, pose, temporal));
  find();
  return { destroy() { offInput(); setOverlay(null); } };
}

/** A slice of cornea from the side, with the tool and the stop line. 0.2 px per µm, so angles are true. */
function sideView(c, pose) {
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };
  const K = 0.2, X0 = 220, Y0 = 78;
  const svg = el('svg', { viewBox: pose ? '0 0 440 214' : '0 60 440 154', class: 'proc-side', role: 'img' });
  const title = el('title', {}, '');
  const lip = c.depth * K;
  const w = c.r * 1000 * K;
  svg.append(title,
    el('rect', { x: -4, y: Y0, width: 448, height: F.CORNEA_UM * K, class: 'cornea' }),
    el('line', { x1: 0, x2: 440, y1: Y0 + F.STOP_UM * K, y2: Y0 + F.STOP_UM * K, class: 'stop' }),
    el('text', { x: 6, y: Y0 + F.STOP_UM * K - 5, class: 'stop-label' }, 'Stop line'),
    el('path', { d: `M ${X0 - w} ${Y0} Q ${X0 - w * 0.8} ${Y0 + lip} ${X0} ${Y0 + lip} Q ${X0 + w * 0.9} ${Y0 + lip * 0.9} ${X0 + w} ${Y0} Q ${X0 + w * 0.4} ${Y0 - 9} ${X0 - w * 0.2} ${Y0 - 7} Z`, class: 'particle' }),
    el('text', { x: 434, y: Y0 + F.CORNEA_UM * K - 6, 'text-anchor': 'end' }, 'Cornea, 550 µm'),
    el('text', { x: 434, y: 206, 'text-anchor': 'end' }, 'Inside the eye'));
  const tool = el('line', { class: 'tool' });
  const jump = el('line', { class: 'jump' });
  const note = el('text', { x: 6, y: 206 });
  if (pose) svg.append(jump, tool, note);
  const dir = Math.sign(c.x) || 1; // the tool lies on the temporal side
  const update = (p) => {
    const a = (p.angle * Math.PI) / 180;
    const from = dir * p.side;
    const tx = clamp(X0 + (p.x - c.x) * 1000 * K, 8, 432), ty = Y0 + (p.depth ? p.depth * K : -6);
    const line = (e, x1, y1, x2, y2) => { e.setAttribute('x1', x1); e.setAttribute('y1', y1); e.setAttribute('x2', x2); e.setAttribute('y2', y2); };
    line(tool, tx, ty, tx + from * Math.cos(a) * 420, ty - Math.sin(a) * 420);
    line(jump, tx, ty, tx - from * Math.cos(a) * F.JUMP_UM * K, ty + Math.sin(a) * F.JUMP_UM * K);
    note.textContent = 'Dots: where the tip goes if the eye moves';
    title.textContent = `Side view. The particle reaches ${c.depth} µm. The tool lies at ${p.angle}° with its tip at ${p.depth} µm. If the eye moves it could reach ${Math.round(F.reach(p.depth, p.angle))} µm.`;
  };
  if (pose) update(pose);
  else title.textContent = `Side view. The particle reaches ${c.depth} of 550 µm into the cornea. The stop line is at ${F.STOP_UM} µm.`;
  return { el: svg, update };
}

// ---------- What the oculars show
function draw(ctx, env, c, s, pose, temporal) {
  const { X, Y, size, state, rgba, vm } = env;
  const k = env.s;
  const depth = sag(Math.hypot(c.x, c.y), EYE.corneaRadiusFront);
  const blur = blurAt(depth + c.depth / 2000, state, size);
  eyepiece(ctx, size);
  const soft = (px) => { ctx.filter = px > 0.3 ? `blur(${px.toFixed(1)}px)` : 'none'; };
  const paint = (g) => {
    soft(blur * devicePixelRatio);
    if (s.stain) stain(ctx, X(c.x), Y(c.y), c.r * k, state.filter > 2);
    else if (s.out) bed(ctx, X(c.x), Y(c.y), c.r * k, s.bed.rust, g);
    else { rustRing(ctx, X(c.x), Y(c.y), c.r * k, 1, g); particle(ctx, X(c.x), Y(c.y), c.r * k, g); }
    ctx.filter = 'none';
  };
  const dim = (rgb, a) => rgba(rgb.map((v) => v * 0.28), a);
  paint(dim);
  ctx.save();
  env.lit(ctx, () => depth, () => paint(rgba));
  ctx.restore();
  if (s.held && s.step === 2) tool(ctx, env, s.tool, pose, temporal, blurAt(sag(Math.hypot(pose.x, pose.y), EYE.corneaRadiusFront), state, size), vm);
}

function blob(ctx, x, y, r, seed, wobble = 0.16) {
  const rnd = noise(seed);
  const pts = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2, q = r * (1 - wobble + rnd() * wobble * 2);
    return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.86];
  });
  ctx.beginPath();
  pts.forEach((p, i) => { const n = pts[(i + 1) % pts.length]; const m = [(p[0] + n[0]) / 2, (p[1] + n[1]) / 2]; i ? ctx.quadraticCurveTo(...p, ...m) : ctx.moveTo(...m); });
  ctx.quadraticCurveTo(...pts[0], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
  ctx.closePath();
}
function rustRing(ctx, x, y, r, amount, col) {
  const g = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 2.1);
  g.addColorStop(0, col([120, 58, 22], 0.85 * amount));
  g.addColorStop(0.35, col([158, 84, 34], 0.7 * amount));
  g.addColorStop(0.7, col([176, 122, 78], 0.24 * amount));
  g.addColorStop(1, col([200, 180, 160], 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r * 2.1, 0, Math.PI * 2);
  ctx.fill();
}
function particle(ctx, x, y, r, col) {
  // A thin shadow, the dark metal, then two dull facets
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  blob(ctx, x + r * 0.16, y + r * 0.14, r * 1.04, 7);
  ctx.fill();
  ctx.fillStyle = col([44, 42, 44], 1);
  blob(ctx, x, y, r, 7);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = col([104, 102, 102], 0.75);
  ctx.beginPath();
  ctx.moveTo(x - r, y - r * 0.2); ctx.lineTo(x - r * 0.1, y - r); ctx.lineTo(x + r * 0.35, y - r * 0.55); ctx.lineTo(x - r * 0.45, y + r * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = col([206, 204, 198], 0.7);
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y - r * 0.28); ctx.lineTo(x - r * 0.2, y - r * 0.62); ctx.lineTo(x - r * 0.1, y - r * 0.5); ctx.lineTo(x - r * 0.52, y - r * 0.14);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
function bed(ctx, x, y, r, rust, col) {
  // The dip: a grey haze, a bright lip on the lit side, what is left of the rust
  ctx.fillStyle = col([150, 150, 142], 0.3);
  blob(ctx, x, y, r * 1.5, 3);
  ctx.fill();
  rustRing(ctx, x, y, r * (0.75 + 0.25 * rust), rust, col);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  blob(ctx, x, y, r * 0.8, 9);
  ctx.fill();
  ctx.strokeStyle = col([226, 224, 212], 0.6);
  ctx.lineWidth = Math.max(1, r * 0.1);
  ctx.beginPath();
  ctx.arc(x, y, r * 1.36, -0.9, 1.1);
  ctx.stroke();
}
function stain(ctx, x, y, r, blue) {
  const c = blue ? '140, 255, 80' : '190, 205, 90';
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2);
  g.addColorStop(0, `rgba(${c}, ${blue ? 0.95 : 0.35})`);
  g.addColorStop(0.72, `rgba(${c}, ${blue ? 0.8 : 0.25})`);
  g.addColorStop(1, `rgba(${c}, 0)`);
  ctx.fillStyle = g;
  blob(ctx, x, y, r * 1.8, 3, 0.12);
  ctx.fill();
}

/** Needle, spud or swab. Seen from the front, a flat tool looks long and a steep one is foreshortened. */
function tool(ctx, env, kind, pose, temporal, blur) {
  const { X, Y, rgba, size } = env;
  const k = env.s;
  const from = temporal * pose.side;
  const a = (pose.angle * Math.PI) / 180;
  const tilt = -0.22 * from; // comes in from slightly below
  const reachMm = Math.max(0.6, 16 * Math.cos(a));
  ctx.save();
  ctx.translate(X(pose.x), Y(pose.y));
  ctx.rotate(from > 0 ? -tilt : Math.PI - tilt);
  const shade = (w, tones) => {
    const g = ctx.createLinearGradient(0, -w / 2, 0, w / 2);
    tones.forEach(([at, rgb]) => g.addColorStop(at, rgba(rgb, 1)));
    return g;
  };
  const steel = [[0, [58, 60, 64]], [0.22, [150, 153, 158]], [0.36, [226, 228, 230]], [0.55, [138, 141, 146]], [1, [40, 42, 46]]];
  const L = reachMm * k;
  const part = (x0, x1, w0, w1, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(x0, -w0 / 2); ctx.lineTo(x1, -w1 / 2); ctx.lineTo(x1, w1 / 2); ctx.lineTo(x0, w0 / 2); ctx.closePath(); ctx.fill(); };
  const d = devicePixelRatio;
  // The far end rises toward the examiner, out of focus
  const rise = (mm) => blur + Math.max(0, mm * Math.tan(Math.min(a, 1.3)) - 0.3) * 2 * (size / 480);
  const W = (kind === 'needle' ? 0.51 : kind === 'spud' ? 1.1 : 2.4) * k;
  const tip = (kind === 'needle' ? 1.3 : kind === 'spud' ? 1.5 : 1.8) * k * Math.max(0.6, Math.cos(a));
  const seg = 5;
  for (let i = seg - 1; i >= 0; i--) {
    const x0 = tip + ((L - tip) * i) / seg, x1 = tip + ((L - tip) * (i + 1)) / seg + 1.5;
    if (x1 <= x0) continue;
    const b = Math.min(14, rise((x0 / L) * reachMm / Math.max(0.2, Math.cos(a)))) * d;
    ctx.filter = b > 0.4 ? `blur(${b.toFixed(1)}px)` : 'none';
    part(x0, x1, kind === 'swab' ? W * 0.45 : W, kind === 'swab' ? W * 0.45 : W, shade(W, kind === 'swab' ? [[0, [120, 100, 74]], [0.4, [196, 172, 134]], [1, [92, 76, 56]]] : steel));
  }
  ctx.filter = blur > 0.4 ? `blur(${(blur * d).toFixed(1)}px)` : 'none';
  if (kind === 'needle') {
    // Bevel up: a slanted cut with the dark bore showing
    ctx.fillStyle = shade(W, steel);
    ctx.beginPath();
    ctx.moveTo(0, W * 0.06); ctx.quadraticCurveTo(tip * 0.4, -W * 0.4, tip + 1, -W / 2); ctx.lineTo(tip + 1, W / 2); ctx.quadraticCurveTo(tip * 0.4, W * 0.44, 0, W * 0.06);
    ctx.fill();
    ctx.fillStyle = rgba([196, 200, 204], 1);
    ctx.beginPath(); ctx.ellipse(tip * 0.55, 0, tip * 0.42, W * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgba([26, 27, 30], 1);
    ctx.beginPath(); ctx.ellipse(tip * 0.62, 0, tip * 0.29, W * 0.23, 0, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'spud') {
    // A narrow neck ending in a small rounded blade
    part(tip * 0.3, tip + 1, W * 0.6, W, shade(W, steel));
    ctx.fillStyle = shade(W * 0.8, steel);
    ctx.beginPath(); ctx.ellipse(tip * 0.3, 0, tip * 0.32, W * 0.36, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba([236, 238, 240], 0.8); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(tip * 0.3, 0, tip * 0.3, W * 0.33, 0, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke();
  } else if (kind === 'swab') {
    ctx.fillStyle = shade(W, [[0, [150, 148, 142]], [0.4, [236, 234, 228]], [1, [118, 116, 110]]]);
    ctx.beginPath(); ctx.ellipse(tip * 0.9, 0, tip * 0.9, W / 2, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  ctx.filter = 'none';
}
