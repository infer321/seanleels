// Draws the view through the oculars on a canvas. This is an illustration (see DESIGN.md), so raw colors and blur are allowed here.
import { EYE, viewModel, sag, magOf, focusPlace, hitsCornea, SECTION_MAX_WIDTH, FILTERS } from './optics.js';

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

/**
 * Draws a layer onto `ctx`, enlarged to `size` px and blurred by `blur` device px. Falls back to shrink-and-enlarge where
 * canvas filters are missing.
 */
function drawBlurred(ctx, layer, size, blur) {
  const src = layer.c;
  if (blur < 0.3) {
    ctx.drawImage(src, 0, 0, size, size);
  } else if (supportsFilter(ctx)) {
    // Blur at the layer's own size, then enlarge: far fewer pixels to blur
    tmp.width = src.width;
    tmp.height = src.height;
    tctx.filter = `blur(${(blur * layer.k).toFixed(2)}px)`;
    tctx.drawImage(src, 0, 0);
    tctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tmp, 0, 0, size, size);
  } else {
    const n = Math.max(1, Math.round(size / Math.max(1.5, blur / 1.2)));
    tmp.width = n;
    tmp.height = n;
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.drawImage(src, 0, 0, n, n);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tmp, 0, 0, size, size);
  }
}

/** A blurred layer has no fine detail, so it can be drawn smaller. Returns its scale. */
function layerScale(blur) {
  return blur >= 12 ? 0.25 : blur >= 5 ? 0.5 : 1;
}

export function createView(canvas, { onDescribe } = {}) {
  const ctx = canvas.getContext('2d');
  // One layer per depth, so each can be blurred by its own distance from the focal plane
  const layers = ['eye', 'cornea', 'lens'].map(() => {
    const c = document.createElement('canvas');
    return { c, x: c.getContext('2d'), k: 1 };
  });
  let size = 0;
  let dpr = 1;
  let last = null;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const next = Math.max(160, Math.round(rect.width));
    if (next === size && canvas.width === Math.round(size * dpr)) return;
    size = next;
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
    if (last) draw(...last);
  }

  /** `state` is what to draw this frame; `goal` is what the controls say, for the caption. */
  function draw(state, flags, goal) {
    last = [state, flags, goal];
    if (!size) return;
    const vm = viewModel(state, size);
    const s = vm.pxPerMm;
    // The eye holds still while the light moves. Only the joystick shifts it: aim right and the eye slides left
    const cx = size / 2 - vm.aimX * s;
    const cy = size / 2 + vm.aimY * s;
    setTint(state.filter || 0);
    const X = (x) => cx + x * s;
    const Y = (y) => cy - y * s;

    const [eye, cornea, lens] = layers;
    eye.blur = vm.blurIris * dpr;
    cornea.blur = vm.blurCornea * dpr;
    lens.blur = vm.blurLens * dpr;
    for (const l of layers) {
      l.k = layerScale(l.blur);
      const px = Math.round(canvas.width * l.k);
      // Check both: a new canvas is 300 × 150, so its width alone can match by chance
      if (l.c.width !== px || l.c.height !== px) l.c.width = l.c.height = px;
      l.x.setTransform(1, 0, 0, 1, 0, 0);
      l.x.clearRect(0, 0, px, px);
      l.x.setTransform(px / size, 0, 0, px / size, 0, 0);
    }
    eye.x.fillStyle = COL.field;
    eye.x.fillRect(0, 0, size, size);
    drawEye(eye.x, X, Y, s, state);
    eye.x.globalCompositeOperation = 'screen';
    cornea.x.globalCompositeOperation = 'screen';
    lens.x.globalCompositeOperation = 'screen';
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
    drawBlurred(ctx, eye, canvas.width, eye.blur);
    ctx.globalCompositeOperation = 'screen';
    drawBlurred(ctx, lens, canvas.width, lens.blur);
    drawBlurred(ctx, cornea, canvas.width, cornea.blur);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();

    // Labels sit on top, always sharp
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (flags.markers) drawMarkers(ctx, X, Y, state, vm, size);
    else if (flags.anatomyKey) drawKey(ctx, X, Y, state, vm, size);

    if (onDescribe) onDescribe(describe(goal, viewModel(goal, size)));
  }

  return { draw, resize };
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
    const x = vm.xAt(depthAt(y), y) - w / 2;
    i === 0 ? c.moveTo(X(x), Y(y)) : c.lineTo(X(x), Y(y));
  }
  for (let i = N; i >= 0; i--) {
    const y = y0 + ((y1 - y0) * i) / N;
    const x = vm.xAt(depthAt(y), y) + w / 2;
    c.lineTo(X(x), Y(y));
  }
  c.closePath();
  c.fill();
}

// How many strips of depth `step` cover one point of a beam `w` wide: used to keep a layer's brightness
// independent of how many strips draw it (otherwise the stroma adds up to solid white).
function coverage(w, step, slope, strips) {
  return Math.min(strips, Math.max(1, w / Math.max(step * slope, 1e-6)));
}

function disc(c, X, Y, r, s) {
  c.moveTo(X(0) + r * s, Y(0));
  c.arc(X(0), Y(0), r * s, 0, Math.PI * 2);
}

/** Runs `draw` clipped to the ring between two radii (mm). An inner radius of 0 gives a full disc. */
function within(c, X, Y, s, inner, outer, draw) {
  c.save();
  c.beginPath();
  disc(c, X, Y, outer, s);
  if (inner) disc(c, X, Y, inner, s);
  c.clip('evenodd');
  draw();
  c.restore();
}

// The filter in the light path. Between two stops the lever is passing from one glass to the next
let tint = [1, 1, 1];
function setTint(filter) {
  const i = Math.floor(filter);
  const next = FILTERS[Math.min(i + 1, FILTERS.length - 1)].tint;
  tint = FILTERS[i].tint.map((v, n) => v + (next[n] - v) * (filter - i));
}
const rgba = (rgb, a) => `rgba(${rgb.map((v, n) => Math.round(v * tint[n])).join(', ')}, ${Math.min(1, a).toFixed(4)})`;

// Layers add with 'screen', so overlapping light gets brighter without washing out to flat white.
// Brightness is fixed: opening the slit lights more tissue, not the same tissue more dimly.
// The stroma is the one exception: it is evened out across widths, so a thin slice stays readable.
function drawBeam(L, X, Y, state, vm) {
  const y0 = vm.aimY - vm.halfHeight;
  const y1 = vm.aimY + vm.halfHeight;
  const w = vm.slitWidth;
  const s = vm.pxPerMm;
  const front = (y) => sag(Math.hypot(vm.aimX, y), EYE.corneaRadiusFront);
  const back = (y) => EYE.corneaThickness + sag(Math.hypot(vm.aimX, y), EYE.corneaRadiusBack);

  // Cornea: many faint strips through the stroma, a bright line at each surface. It ends at the limbus
  within(L.cornea, X, Y, s, 0, EYE.irisRadius, () => {
    const c = L.cornea;
    const K = 32;
    const stromaA = 0.14 / coverage(w, EYE.corneaThickness / K, vm.slope, K - 1);
    for (let k = 1; k < K; k++) {
      const u = k / K;
      strip(c, X, Y, (y) => front(y) + u * (back(y) - front(y)), y0, y1, vm, rgba([205, 205, 196], stromaA));
    }
    strip(c, X, Y, back, y0, y1, vm, rgba([255, 247, 226], 0.28), 1.2);
    strip(c, X, Y, front, y0, y1, vm, rgba([255, 247, 226], 0.55), 1.5);
  });

  // Lens: seen only through the pupil
  within(L.lens, X, Y, s, 0, EYE.pupilRadius, () => {
    const c = L.lens;
    const lensFront = (y) => EYE.chamberDepth + sag(Math.hypot(vm.aimX, y), EYE.lensRadiusFront);
    const N = 18;
    const step = 0.07;
    const cortexA = 0.2 / coverage(w, step, vm.slope, N);
    for (let k = 1; k <= N; k++) {
      strip(c, X, Y, (y) => lensFront(y) + k * step, y0, y1, vm, rgba([170, 186, 204], cortexA * (1 - k / (N + 4))));
    }
    strip(c, X, Y, lensFront, y0, y1, vm, rgba([236, 240, 245], 0.45), 1);
  });

  // Iris: whatever the beam reaches outside the pupil
  within(L.eye, X, Y, s, EYE.pupilRadius, EYE.irisRadius, () => {
    strip(L.eye, X, Y, () => EYE.irisDepth, y0, y1, vm, rgba([214, 150, 92], 0.6), 1.5);
  });

  // Sclera: where the beam falls beyond the cornea
  within(L.eye, X, Y, s, EYE.irisRadius, 1e3, () => {
    strip(L.eye, X, Y, () => EYE.limbusDepth, y0, y1, vm, rgba([226, 216, 200], 0.4), 1.5);
  });
}

// Anchor points (px) for labels. They sit at different heights along the section, so leader lines
// don't all land on the same spot when the section is thin.
function anchors(X, Y, state, vm) {
  const reach = Math.min(vm.halfHeight, vm.fieldMm * 0.32);
  // Point only at what the lids leave uncovered, wherever the lamp is aimed
  const open = (y) => Math.min(EYE.upperLid - 0.6, Math.max(EYE.lowerLid + 0.6, y));
  const mid = open(vm.aimY);
  const up = reach * 0.45;
  const at = (depth, y) => [X(vm.xAt(depth, y)), Y(y)];
  const front = (y) => sag(Math.hypot(vm.aimX, y), EYE.corneaRadiusFront);
  const back = (y) => EYE.corneaThickness + sag(Math.hypot(vm.aimX, y), EYE.corneaRadiusBack);
  const ly = mid + Math.min(up, EYE.pupilRadius * 0.6);
  return {
    front: at(front(open(mid + up)), open(mid + up)),
    stroma: at((front(mid) + back(mid)) / 2, mid),
    back: at(back(open(mid - up)), open(mid - up)),
    aqueous: at((back(mid) + EYE.chamberDepth) / 2, mid - (ly - mid) * 0.5),
    lens: at(EYE.chamberDepth + sag(Math.hypot(vm.aimX, ly), EYE.lensRadiusFront), ly),
    iris: at(EYE.irisDepth, ly),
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
  if (!hitsCornea(state)) return;
  const p = anchors(X, Y, state, vm);
  ctx.font = '500 13px "IBM Plex Sans", system-ui, sans-serif';
  const left = Math.min(p.front[0], p.back[0]) - 40;
  label(ctx, 'Front surface', p.front, [left, size * 0.2], 'right', size);
  label(ctx, 'Stroma', p.stroma, [left, size * 0.5], 'right', size);
  label(ctx, 'Back surface', p.back, [left, size * 0.8], 'right', size);
  if (state.illumAngle >= 10) {
    // The beam lands on the lens inside the pupil, and on the iris beside it
    const onLens = Math.hypot(p.lens[0] - X(0), p.lens[1] - Y(0)) < EYE.pupilRadius * vm.pxPerMm;
    const deep = onLens ? p.lens : p.iris;
    const right = deep[0] + 36;
    label(ctx, onLens ? 'Lens' : 'Iris', deep, [right, size * 0.25], 'left', size);
    label(ctx, 'Aqueous (dark)', p.aqueous, [right, size * 0.75], 'left', size);
  }
}

function drawMarkers(ctx, X, Y, state, vm, size) {
  if (!hitsCornea(state)) return;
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
  if (!hitsCornea(state)) beam = 'The beam misses the cornea';
  else if (state.illumAngle <= 2) beam = 'Light straight on: the section has no depth';
  else if (vm.opticSection) beam = 'Narrow beam: an optic section';
  else if (state.slitWidth <= SECTION_MAX_WIDTH) beam = 'Narrow beam, but too little angle to separate the surfaces';
  else if (state.slitWidth < 1) beam = 'Beam a little too wide for an optic section';
  else if (state.slitWidth <= 3) beam = 'Medium beam: a block of cornea (parallelepiped)';
  else beam = 'Wide beam: lights a broad area';
  const glass = state.filter ? ` · ${FILTERS[state.filter].name.toLowerCase()} filter` : '';
  return `${beam} · ${focusPlace(state)} · ${magOf(state)}×${glass}`;
}
