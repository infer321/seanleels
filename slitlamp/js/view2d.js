// Draws the view through the oculars on a canvas. This is an illustration (see DESIGN.md), so raw colors and blur are allowed here.
import { EYE, viewModel, sag, magOf, focusPlace } from './optics.js';

const COL = {
  field: '#000000',
  skin: '#2c211a',
  lidMargin: '#0d0907',
  sclera: '#3a3530',
  iris: '#3a2417',
  irisFiber: '#4a3020',
  pupil: '#030303',
  label: '#f1efe9',
  labelLine: 'rgba(241, 239, 233, 0.7)',
  labelBack: 'rgba(0, 0, 0, 0.75)',
};

// Pseudo-random but fixed iris fibers, so the eye looks the same on every redraw
const FIBRES = Array.from({ length: 140 }, (_, i) => {
  const a = (i / 140) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.03;
  const r0 = EYE.pupilRadius + 0.1 + Math.abs(Math.sin(i * 78.233)) * 0.5;
  const r1 = EYE.irisRadius - 0.2 - Math.abs(Math.sin(i * 37.719)) * 1.2;
  return { a, r0, r1 };
});

/** The opening between the lids (palpebral fissure), almond-shaped. The upper lid covers the top of the iris. */
function fissure(c, X, Y) {
  const half = EYE.fissureHalfWidth;
  c.beginPath();
  c.moveTo(X(-half), Y(0));
  c.quadraticCurveTo(X(0), Y(EYE.upperLid * 2), X(half), Y(0));
  c.quadraticCurveTo(X(0), Y(EYE.lowerLid * 2), X(-half), Y(0));
  c.closePath();
}

let filterOK = null;
function supportsFilter(ctx) {
  if (filterOK === null) {
    ctx.filter = 'blur(1px)';
    filterOK = ctx.filter === 'blur(1px)';
    ctx.filter = 'none';
  }
  return filterOK;
}

const tmp = document.createElement('canvas');
const tctx = tmp.getContext('2d');

/** Draws `src` onto `ctx` blurred by `blur` device px. Falls back to shrink-and-enlarge where canvas filters are missing. */
function drawBlurred(ctx, src, blur) {
  if (blur < 0.3) {
    ctx.drawImage(src, 0, 0);
  } else if (supportsFilter(ctx)) {
    ctx.filter = `blur(${blur.toFixed(2)}px)`;
    ctx.drawImage(src, 0, 0);
    ctx.filter = 'none';
  } else {
    const k = Math.max(1.5, blur / 1.2);
    tmp.width = Math.max(1, Math.round(src.width / k));
    tmp.height = Math.max(1, Math.round(src.height / k));
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.clearRect(0, 0, tmp.width, tmp.height);
    tctx.drawImage(src, 0, 0, tmp.width, tmp.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tmp, 0, 0, src.width, src.height);
  }
}

export function createView(canvas, { onDescribe } = {}) {
  const ctx = canvas.getContext('2d');
  // One layer per depth, so each can be blurred by its own distance from the focal plane
  const layers = ['eye', 'cornea', 'lens'].map(() => {
    const c = document.createElement('canvas');
    return { c, x: c.getContext('2d') };
  });
  let size = 0;
  let dpr = 1;
  let pending = false;
  let last = null;
  let lastFlags = { anatomyKey: false, markers: false };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const next = Math.max(160, Math.round(rect.width));
    if (next === size && canvas.width === Math.round(size * dpr)) return;
    size = next;
    for (const el of [canvas, ...layers.map((l) => l.c)]) {
      el.width = Math.round(size * dpr);
      el.height = Math.round(size * dpr);
    }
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
    // Center the view between the corneal section and the front of the lens, as you would with the joystick
    const offsetMm = Math.min(EYE.chamberDepth * vm.sin, vm.fieldMm * 0.6) / 2 + state.slitWidth / 2;
    const cx = size / 2 - offsetMm * s;
    const cy = size / 2;
    const X = (x) => cx + x * s;
    const Y = (y) => cy - y * s;

    const [eye, cornea, lens] = layers;
    for (const l of layers) {
      l.x.setTransform(1, 0, 0, 1, 0, 0);
      l.x.clearRect(0, 0, l.c.width, l.c.height);
      l.x.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    eye.x.fillStyle = COL.field;
    eye.x.fillRect(0, 0, size, size);
    drawEye(eye.x, X, Y, s, state);
    eye.x.globalCompositeOperation = 'lighter';
    cornea.x.globalCompositeOperation = 'lighter';
    lens.x.globalCompositeOperation = 'lighter';
    // Light only reaches what the lids leave open
    for (const l of layers) {
      l.x.save();
      fissure(l.x, X, Y);
      l.x.clip();
    }
    drawBeam({ eye: eye.x, cornea: cornea.x, lens: lens.x }, X, Y, state, vm);
    for (const l of layers) {
      l.x.restore();
      l.x.globalCompositeOperation = 'source-over';
    }

    // Composite into the eyepiece field: the eye and iris, then the light on the cornea and the lens
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.beginPath();
    ctx.arc(canvas.width / 2, canvas.height / 2, canvas.width / 2 - dpr, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = COL.field;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawBlurred(ctx, eye.c, vm.blurIris * dpr);
    ctx.globalCompositeOperation = 'lighter';
    drawBlurred(ctx, lens.c, vm.blurLens * dpr);
    drawBlurred(ctx, cornea.c, vm.blurCornea * dpr);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    // Labels sit on top, always sharp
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
  c.fillStyle = COL.skin;
  c.fillRect(-1e4, -1e4, 2e4, 2e4);
  c.save();
  fissure(c, X, Y);
  c.clip();
  c.fillStyle = COL.sclera;
  c.fillRect(-1e4, -1e4, 2e4, 2e4);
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
  c.restore();
  // Lid margins
  c.globalAlpha = amb;
  c.strokeStyle = COL.lidMargin;
  c.lineWidth = Math.max(1, s * 0.25);
  fissure(c, X, Y);
  c.stroke();
  c.globalAlpha = 1;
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

function drawBeam(L, X, Y, state, vm) {
  let c = L.cornea;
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
  c = L.lens;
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
  c = L.eye;
  if (h > EYE.pupilRadius) {
    const top = Math.min(h, EYE.irisRadius);
    const irisAt = () => EYE.irisDepth;
    const lit = rgba('214, 150, 92', 0.65 * Math.max(0.45, surface));
    strip(c, X, Y, irisAt, EYE.pupilRadius, top, vm, lit, 1.5);
    strip(c, X, Y, irisAt, -top, -EYE.pupilRadius, vm, lit, 1.5);
  }
}

// Anchor points (px) for labels. They sit at different heights along the section, so leader lines
// don't all land on the same spot when the section is thin.
function anchors(X, Y, state, vm) {
  const t = EYE.corneaThickness;
  const w = state.slitWidth / 2;
  const reach = Math.min(vm.halfHeight, vm.fieldMm * 0.32);
  const up = reach * 0.45;
  const at = (depth, y) => [X(depth * vm.sin + w), Y(y)];
  const front = (y) => sag(y, EYE.corneaRadiusFront);
  const back = (y) => t + sag(y, EYE.corneaRadiusBack);
  const ly = Math.min(up, EYE.pupilRadius * 0.6);
  return {
    front: at(front(up), up),
    stroma: at((front(0) + back(0)) / 2, 0),
    back: at(back(-up), -up),
    aqueous: at((t + EYE.chamberDepth) / 2, -ly * 0.5),
    lens: at(EYE.chamberDepth + sag(ly, EYE.lensRadiusFront), ly),
  };
}

function label(ctx, text, from, to, align, size) {
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(text).width;
  let tx = to[0] + (align === 'left' ? 4 : align === 'right' ? -4 : 0);
  const ty = to[1] + (align === 'center' ? -10 : 0);
  // Keep labels inside the eyepiece
  if (align === 'right' && tx - tw < 10) tx = tw + 10;
  if (align === 'left' && tx + tw > size - 10) tx = size - 10 - tw;
  ctx.strokeStyle = COL.labelLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(from[0], from[1]);
  ctx.lineTo(align === 'right' ? tx + 2 : align === 'left' ? tx - 2 : tx, to[1]);
  ctx.stroke();
  // A dot marks exactly what the label points at
  ctx.fillStyle = COL.label;
  ctx.beginPath();
  ctx.arc(from[0], from[1], 2.5, 0, Math.PI * 2);
  ctx.fill();
  // Dark backing so a label stays readable where it crosses the beam
  ctx.textAlign = align;
  const left = align === 'left' ? tx : align === 'right' ? tx - tw : tx - tw / 2;
  ctx.fillStyle = COL.labelBack;
  ctx.fillRect(left - 3, ty - 9, tw + 6, 18);
  ctx.fillStyle = COL.label;
  ctx.fillText(text, tx, ty);
}

function drawKey(ctx, X, Y, state, vm, size) {
  const p = anchors(X, Y, state, vm);
  ctx.font = '500 13px "IBM Plex Sans", system-ui, sans-serif';
  const left = Math.min(p.front[0], p.back[0]) - 40;
  label(ctx, 'Front surface', p.front, [left, size * 0.2], 'right', size);
  label(ctx, 'Stroma', p.stroma, [left, size * 0.5], 'right', size);
  label(ctx, 'Back surface', p.back, [left, size * 0.8], 'right', size);
  if (vm.sin > 0.15) {
    const right = p.lens[0] + 36;
    label(ctx, 'Lens', p.lens, [right, size * 0.25], 'left', size);
    label(ctx, 'Aqueous (dark)', p.aqueous, [right, size * 0.75], 'left', size);
  }
}

function drawMarkers(ctx, X, Y, state, vm, size) {
  const p = anchors(X, Y, state, vm);
  ctx.font = '600 15px "IBM Plex Sans", system-ui, sans-serif';
  const left = Math.min(p.front[0], p.back[0]) - 44;
  // Deliberately out of order: A = back, B = front, C = stroma
  label(ctx, 'B', p.front, [left, size * 0.2], 'right', size);
  label(ctx, 'C', p.stroma, [left, size * 0.5], 'right', size);
  label(ctx, 'A', p.back, [left, size * 0.8], 'right', size);
}

/** Plain-language description of the view, for the caption and for screen readers. */
export function describe(state, vm) {
  let beam;
  if (state.illumAngle < 3) beam = 'Light straight on: the section has no depth';
  else if (vm.opticSection) beam = 'Narrow beam: an optic section';
  else if (state.slitWidth <= 2) beam = 'Medium beam: a block of cornea (parallelepiped)';
  else beam = 'Wide beam: lights a broad area';
  return `${beam} · ${focusPlace(state)} · ${magOf(state)}×`;
}
