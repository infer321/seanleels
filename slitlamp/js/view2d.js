// Draws the view through the oculars on a canvas. This is an illustration (see DESIGN.md), so raw colors and blur are allowed here.
import { EYE, viewModel, sag, magOf } from './optics.js';

const COL = {
  field: '#000000',
  sclera: '#3a3530',
  iris: '#3a2417',
  irisFiber: '#4a3020',
  pupil: '#030303',
  label: '#f1efe9',
  labelLine: 'rgba(241, 239, 233, 0.7)',
  labelBack: 'rgba(0, 0, 0, 0.75)',
};

// Pseudo-random but fixed iris fibres, so the eye looks the same on every redraw
const FIBRES = Array.from({ length: 140 }, (_, i) => {
  const a = (i / 140) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.03;
  const r0 = EYE.pupilRadius + 0.1 + Math.abs(Math.sin(i * 78.233)) * 0.5;
  const r1 = EYE.irisRadius - 0.2 - Math.abs(Math.sin(i * 37.719)) * 1.2;
  return { a, r0, r1 };
});

let filterOK = null;
function supportsFilter(ctx) {
  if (filterOK === null) {
    ctx.filter = 'blur(1px)';
    filterOK = ctx.filter === 'blur(1px)';
    ctx.filter = 'none';
  }
  return filterOK;
}

export function createView(canvas, { onDescribe } = {}) {
  const ctx = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  const lctx = layer.getContext('2d');
  let size = 0;
  let dpr = 1;
  let pending = false;
  let last = null;
  let lastFlags = { anatomyKey: false, markers: false };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    size = Math.max(160, Math.round(rect.width));
    canvas.width = layer.width = Math.round(size * dpr);
    canvas.height = layer.height = Math.round(size * dpr);
    if (last) draw(last, lastFlags);
  }

  function request(state, flags) {
    last = state;
    lastFlags = flags;
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      draw(last, lastFlags);
    });
  }

  function draw(state, flags) {
    if (!size) return;
    const vm = viewModel(state, size);
    const s = vm.pxPerMm;
    // Centre the view between the corneal section and the front of the lens, like centring with the joystick
    const offsetMm = Math.min(EYE.chamberDepth * vm.sin, vm.fieldMm * 0.6) / 2 + state.slitWidth / 2;
    const cx = size / 2 - offsetMm * s;
    const cy = size / 2;
    const X = (x) => cx + x * s;
    const Y = (y) => cy - y * s;

    // 1. Draw the scene (dim eye + beam) on a layer, so defocus blurs all of it together
    lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lctx.globalCompositeOperation = 'source-over';
    lctx.globalAlpha = 1;
    lctx.fillStyle = COL.field;
    lctx.fillRect(0, 0, size, size);
    drawEye(lctx, X, Y, s, state);
    lctx.globalCompositeOperation = 'lighter';
    drawBeam(lctx, X, Y, s, state, vm);
    lctx.globalCompositeOperation = 'source-over';

    // 2. Composite into the eyepiece field, blurred by the focus error
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, canvas.width / 2 - dpr, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = COL.field;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const blur = vm.blur * dpr;
    if (blur < 0.3) {
      ctx.drawImage(layer, 0, 0);
    } else if (supportsFilter(ctx)) {
      ctx.filter = `blur(${blur.toFixed(2)}px)`;
      ctx.drawImage(layer, 0, 0);
      ctx.filter = 'none';
    } else {
      // Fallback for browsers without canvas filters: average shifted copies
      const n = 12;
      ctx.globalAlpha = 1 / n;
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        ctx.drawImage(layer, Math.cos(a) * blur, Math.sin(a) * blur);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();

    // 3. Labels sit on top, always sharp
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (flags.markers) drawMarkers(ctx, X, Y, state, vm, size);
    else if (flags.anatomyKey) drawKey(ctx, X, Y, state, vm, size);

    if (onDescribe) onDescribe(describe(state, vm));
  }

  return { request, resize };
}

function drawEye(c, X, Y, s, state) {
  // Faint ambient light: a wider beam lights the room a little more
  const amb = 0.35 + Math.min(state.slitWidth, 4) * 0.08;
  c.globalAlpha = amb;
  c.fillStyle = COL.sclera;
  c.beginPath();
  c.arc(X(0), Y(0), 13 * s, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = COL.iris;
  c.beginPath();
  c.arc(X(0), Y(0), EYE.irisRadius * s, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = COL.irisFiber;
  c.lineWidth = Math.max(0.6, s * 0.04);
  c.beginPath();
  for (const f of FIBRES) {
    c.moveTo(X(Math.cos(f.a) * f.r0), Y(Math.sin(f.a) * f.r0));
    c.lineTo(X(Math.cos(f.a) * f.r1), Y(Math.sin(f.a) * f.r1));
  }
  c.stroke();
  c.globalAlpha = 1;
  c.fillStyle = COL.pupil;
  c.beginPath();
  c.arc(X(0), Y(0), EYE.pupilRadius * s, 0, Math.PI * 2);
  c.fill();
}

// One lit strip of the beam: the slit's footprint at a given depth, over a range of heights.
function strip(c, X, Y, depthAt, y0, y1, vm, color, minPx = 0) {
  const N = 40;
  const w = Math.max(vm.slitWidth, minPx / vm.pxPerMm);
  c.fillStyle = color;
  c.beginPath();
  for (let i = 0; i <= N; i++) {
    const y = y0 + ((y1 - y0) * i) / N;
    const x = depthAt(y) * vm.sin;
    i === 0 ? c.moveTo(X(x), Y(y)) : c.lineTo(X(x), Y(y));
  }
  for (let i = N; i >= 0; i--) {
    const y = y0 + ((y1 - y0) * i) / N;
    const x = depthAt(y) * vm.sin + w;
    c.lineTo(X(x), Y(y));
  }
  c.closePath();
  c.fill();
}

// How many strips of depth `step` cover one point of a beam `w` wide: used to keep a layer's brightness
// independent of how many strips draw it (otherwise the stroma adds up to solid white).
function coverage(w, step, sin) {
  return Math.max(1, w / Math.max(step * sin, 1e-6));
}

const rgba = (rgb, a) => `rgba(${rgb}, ${Math.min(1, a).toFixed(4)})`;

function drawBeam(c, X, Y, s, state, vm) {
  const h = vm.halfHeight;
  const w = vm.slitWidth;
  const front = (y) => sag(y, EYE.corneaRadiusFront);
  const back = (y) => EYE.corneaThickness + sag(y, EYE.corneaRadiusBack);
  // A wide beam spreads the same light over more tissue, so each surface looks less intense
  const surface = Math.max(0.35, Math.min(1, 0.3 / w));

  // Cornea: many faint strips through the stroma, a bright line at each surface
  const K = 32;
  const stromaA = 0.34 / coverage(w, EYE.corneaThickness / K, vm.sin);
  for (let k = 1; k < K; k++) {
    const u = k / K;
    strip(c, X, Y, (y) => front(y) + u * (back(y) - front(y)), -h, h, vm, rgba('205, 205, 196', stromaA));
  }
  strip(c, X, Y, back, -h, h, vm, rgba('255, 247, 226', 0.62 * surface), 1.2);
  strip(c, X, Y, front, -h, h, vm, rgba('255, 247, 226', 0.95 * surface), 1.5);

  // Lens: seen only through the pupil
  const py = Math.min(h, EYE.pupilRadius * 0.98);
  if (py > 0) {
    const lensFront = (y) => EYE.chamberDepth + sag(y, EYE.lensRadiusFront);
    const L = 18;
    const step = 0.07;
    const cortexA = 0.22 / coverage(w, step, vm.sin);
    for (let k = 1; k <= L; k++) {
      strip(c, X, Y, (y) => lensFront(y) + k * step, -py, py, vm, rgba('170, 186, 204', cortexA * (1 - k / (L + 4))));
    }
    strip(c, X, Y, lensFront, -py, py, vm, rgba('236, 240, 245', 0.55 * surface), 1);
  }

  // Iris: where the beam is taller than the pupil, it lands on the iris
  if (h > EYE.pupilRadius) {
    const top = Math.min(h, EYE.irisRadius);
    const irisAt = () => EYE.irisDepth;
    const lit = rgba('214, 150, 92', 0.65 * Math.max(0.45, surface));
    strip(c, X, Y, irisAt, EYE.pupilRadius, top, vm, lit, 1.5);
    strip(c, X, Y, irisAt, -top, -EYE.pupilRadius, vm, lit, 1.5);
  }
}

// Positions (in px) of the three parts of the section, at mid-height
function sectionPoints(X, Y, state, vm) {
  const w = state.slitWidth / 2;
  const t = EYE.corneaThickness;
  return {
    front: [X(0 * vm.sin + w), Y(0)],
    stroma: [X((t / 2) * vm.sin + w), Y(0)],
    back: [X(t * vm.sin + w), Y(0)],
    lens: [X(EYE.chamberDepth * vm.sin + w), Y(0)],
    aqueous: [X(((t + EYE.chamberDepth) / 2) * vm.sin + w), Y(0)],
  };
}

function label(ctx, text, from, to, align) {
  ctx.strokeStyle = COL.labelLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(from[0], from[1]);
  ctx.lineTo(to[0], to[1]);
  ctx.stroke();
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  const tx = to[0] + (align === 'left' ? 4 : align === 'right' ? -4 : 0);
  const ty = to[1] + (align === 'center' ? -10 : 0);
  // Dark backing so a label stays readable where it crosses the beam
  const tw = ctx.measureText(text).width;
  const left = align === 'left' ? tx : align === 'right' ? tx - tw : tx - tw / 2;
  ctx.fillStyle = COL.labelBack;
  ctx.fillRect(left - 3, ty - 9, tw + 6, 18);
  ctx.fillStyle = COL.label;
  ctx.fillText(text, tx, ty);
}

function drawKey(ctx, X, Y, state, vm, size) {
  const p = sectionPoints(X, Y, state, vm);
  ctx.font = '500 13px "IBM Plex Sans", system-ui, sans-serif';
  const top = size * 0.2;
  const bottom = size * 0.8;
  label(ctx, 'Front surface', p.front, [p.front[0] - 24, top], 'right');
  label(ctx, 'Stroma', p.stroma, [p.stroma[0] - 8, bottom], 'right');
  label(ctx, 'Back surface', p.back, [Math.max(p.back[0] + 24, p.lens[0] + 28), top + 4], 'left');
  if (vm.sin > 0.15) {
    label(ctx, 'Aqueous (dark)', p.aqueous, [p.aqueous[0] + 10, bottom - 22], 'left');
    label(ctx, 'Lens', p.lens, [p.lens[0] + 28, top + 40], 'left');
  }
}

function drawMarkers(ctx, X, Y, state, vm, size) {
  const p = sectionPoints(X, Y, state, vm);
  ctx.font = '600 15px "IBM Plex Sans", system-ui, sans-serif';
  const top = size * 0.18;
  const bottom = size * 0.82;
  // Fixed, deliberately out of order: A = back, B = front, C = stroma
  label(ctx, 'A', p.back, [p.back[0] + 28, top], 'left');
  label(ctx, 'B', p.front, [p.front[0] - 28, top], 'right');
  label(ctx, 'C', p.stroma, [p.stroma[0], bottom], 'center');
}

/** Plain-language description of the view, for the caption and for screen readers. */
export function describe(state, vm) {
  const mag = magOf(state);
  const focus = Math.abs(state.focus);
  const sharp = focus <= 0.3 ? 'sharp' : focus <= 1.5 ? 'a little blurred' : 'blurred';
  let beam;
  if (state.illumAngle < 3) beam = 'Beam straight on: the corneal section has no depth';
  else if (vm.opticSection) beam = 'Narrow beam: an optic section, front and back surfaces apart';
  else if (state.slitWidth <= 2) beam = 'Medium beam: a block of cornea (parallelepiped)';
  else beam = 'Wide beam: lights a broad area';
  return `${beam} · ${sharp} · ${mag}×`;
}
