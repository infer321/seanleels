// Draws the view through the oculars on a canvas. This is an illustration (see DESIGN.md), so raw colors and blur are allowed here.
import { EYE, viewModel, sag, magOf, focusPlace, hitsCornea, irisDepthAt, corneaBackAt, lensBackAt, lightGain, roomLight, SECTION_MAX_WIDTH, FILTERS } from './optics.js';
import { eyeTextures, place, fissure, lidEdge } from './eye-texture.js';

const COL = {
  field: '#000000',
  label: '#f1efe9',
  labelLine: 'rgba(241, 239, 233, 0.7)',
  labelBack: 'rgba(0, 0, 0, 0.75)',
};

// Disease painters (see js/findings/index.js). Kept as a hook so the healthy eye loads none of them.
let painter = null;
export const setPainter = (fn) => { painter = fn; };
// Drawn last, sharp, on top of the view: tonometer prism, needle, aiming beam.
let overlay = null;
export const setOverlay = (fn) => { overlay = fn; };

// Safari has no canvas filter. Setting it there still reads back, so ask whether the property exists at all
const supportsFilter = () => 'filter' in CanvasRenderingContext2D.prototype;

// The lit iris and sclera are put together here, so the filter can tint them before they join the eye
const surface = document.createElement('canvas');
const sctx = surface.getContext('2d');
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
  } else if (supportsFilter()) {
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
  const layers = ['eye', 'cornea', 'lens', 'deep', 'aqueous'].map(() => {
    const c = document.createElement('canvas');
    return { c, x: c.getContext('2d'), k: 1 };
  });
  let size = 0;
  let dpr = 1;
  let last = null;
  let life = { blink: 0, dx: 0, dy: 0 };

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
    // The eye's own small movement is the same as the lamp shifting the other way
    state = { ...state, aimX: state.aimX - life.dx, aimY: state.aimY - life.dy };
    const vm = viewModel(state, size);
    const s = vm.pxPerMm;
    // The eye holds still while the light moves. Only the joystick shifts it: aim right and the eye slides left
    const cx = size / 2 - vm.aimX * s;
    const cy = size / 2 + vm.aimY * s;
    setLight(state);
    const art = eyeTextures(flags.eye, flags.look);
    const X = (x) => cx + x * s;
    const Y = (y) => cy - y * s;

    const [eye, cornea, lens, deep, aqueous] = layers;
    eye.blur = vm.blurIris * dpr;
    cornea.blur = vm.blurCornea * dpr;
    lens.blur = vm.blurLens * dpr;
    deep.blur = vm.blurLensBack * dpr; // the back of the lens is 4 mm behind its front, so it has a blur of its own
    aqueous.blur = 0; // floating cells each work out their own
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
    drawEye(eye.x, X, Y, s, state, art, size);
    if (flags.everted) drawEverted(eye.x, X, Y, s, state);
    const env = { X, Y, s, vm, state, flags, EYE, size, rgba, layers: { eye: eye.x, cornea: cornea.x, lens: lens.x, deep: deep.x, aqueous: aqueous.x } };
    env.lit = (c, depthAt, paint) => {
      c.save();
      strip(c, X, Y, depthAt, vm.aimY - vm.halfHeight, vm.aimY + vm.halfHeight, vm, null);
      c.clip();
      paint(c);
      c.restore();
    };
    painter?.('base', env);
    for (const l of layers) l.x.globalCompositeOperation = 'screen';
    // Light only reaches what the lids leave open
    for (const l of layers) {
      l.x.save();
      fissure(l.x, X, Y);
      l.x.clip();
    }
    drawBeam({ eye: eye.x, cornea: cornea.x, lens: lens.x, deep: deep.x }, X, Y, state, vm, flags, art);
    painter?.('light', env);
    if (flags.everted) lightEverted(eye.x, X, Y, state, vm);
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
    // Over the glow from the retina, not added to it: an opacity at the back of the lens blocks that light
    ctx.globalCompositeOperation = 'source-over';
    drawBlurred(ctx, deep, canvas.width, deep.blur);
    ctx.globalCompositeOperation = 'screen';
    drawBlurred(ctx, aqueous, canvas.width, 0);
    drawBlurred(ctx, cornea, canvas.width, cornea.blur);
    ctx.globalCompositeOperation = 'source-over';
    if (life.blink > 0) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawBlink(ctx, X, Y, s, state, art, life.blink);
    }
    ctx.restore();

    // Labels sit on top, always sharp
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (flags.markers) drawMarkers(ctx, X, Y, state, vm, size);
    else if (flags.anatomyKey) drawKey(ctx, X, Y, state, vm, size);

    if (overlay) {
      ctx.save();
      overlay(ctx, env);
      ctx.restore();
    }
    if (onDescribe) onDescribe(describe(goal, viewModel(goal, size), flags.plain));
  }

  /** Shows the eye mid-blink or a little off center (see life.js). */
  function live(next) {
    const same = next.blink === life.blink && next.dx === life.dx && next.dy === life.dy;
    life = { ...next };
    if (!same && last) draw(...last);
  }

  return { draw, resize, live };
}

function drawEye(c, X, Y, s, state, art, size) {
  const amb = roomLight(state);
  c.fillStyle = art.skin;
  c.fillRect(0, 0, size, size);
  c.save();
  fissure(c, X, Y);
  c.clip();
  place(c, art.globe, X, Y, s);
  place(c, art.iris, X, Y, s);
  c.restore();
  place(c, art.lids, X, Y, s);
  c.fillStyle = `rgba(0, 0, 0, ${1 - amb})`;
  c.fillRect(0, 0, size, size);
}

/** The upper lid coming down over the opening. `amount` runs from 0 (open) to 1 (shut). */
function drawBlink(c, X, Y, s, state, art, amount) {
  c.save();
  fissure(c, X, Y);
  c.clip();
  const edge = (x) => lidEdge(x, EYE.upperLid) + amount * (lidEdge(x, EYE.lowerLid) - lidEdge(x, EYE.upperLid));
  const R = EYE.fissureHalfWidth;
  c.beginPath();
  c.moveTo(X(-R), Y(20));
  for (let x = -R; x <= R; x += 0.5) c.lineTo(X(x), Y(edge(x)));
  c.lineTo(X(R), Y(20));
  c.closePath();
  c.fillStyle = art.skin;
  c.fill();
  c.fillStyle = `rgba(0, 0, 0, ${1 - roomLight(state)})`;
  c.fill();
  c.beginPath();
  for (let x = -R; x <= R; x += 0.5) c.lineTo(X(x), Y(edge(x)));
  c.lineWidth = 0.35 * s;
  c.strokeStyle = 'rgba(14, 9, 7, 0.85)';
  c.stroke();
  c.restore();
}

// The upper lid folded back to show its inner surface, above the lid margin (a sketch, by eye)
function everted(c, X, Y) {
  const top = EYE.upperLid;
  c.beginPath();
  c.moveTo(X(-11), Y(top + 0.2));
  c.quadraticCurveTo(X(0), Y(top + 2), X(11), Y(top + 0.2));
  c.bezierCurveTo(X(10), Y(top + 7), X(-10), Y(top + 7), X(-11), Y(top + 0.2));
  c.closePath();
}

function drawEverted(c, X, Y, s, state) {
  c.save();
  everted(c, X, Y);
  c.fillStyle = 'rgb(186, 98, 92)';
  c.fill();
  c.clip();
  c.lineCap = 'round';
  // The oil glands show through as pale upright lines, with fine vessels between them
  for (let i = -9; i <= 9; i++) {
    for (const [x, color, width] of [[i, 'rgba(232, 196, 140, 0.55)', 0.22], [i + 0.5, 'rgba(128, 36, 40, 0.6)', 0.09]]) {
      c.strokeStyle = color;
      c.lineWidth = width * s;
      c.beginPath();
      c.moveTo(X(x), Y(EYE.upperLid + 1.4));
      c.quadraticCurveTo(X(x * 1.04 + 0.2), Y(EYE.upperLid + 2.8), X(x * 0.96), Y(EYE.upperLid + 4.6));
      c.stroke();
    }
  }
  c.fillStyle = `rgba(0, 0, 0, ${1 - roomLight(state)})`;
  c.fillRect(0, 0, 1e4, 1e4);
  c.restore();
}

/** The beam on the folded lid. */
function lightEverted(c, X, Y, state, vm) {
  c.save();
  everted(c, X, Y);
  c.clip();
  strip(c, X, Y, () => EYE.limbusDepth, vm.aimY - vm.halfHeight, vm.aimY + vm.halfHeight, vm, rgba([236, 132, 118], 0.55), 1.5);
  c.restore();
}

// One lit strip of the beam: the slit's footprint at a given depth, over a range of heights. `depthAt(y, side)`: side is -1 at
// the strip's left edge and 1 at its right, for a surface that tilts across the beam.
function strip(c, X, Y, depthAt, y0, y1, vm, color, minPx = 0) {
  const N = 40;
  const w = Math.max(vm.slitWidth, minPx / vm.pxPerMm);
  if (color) c.fillStyle = color;
  c.beginPath();
  const sin = Math.sin((vm.slitTurn * Math.PI) / 180);
  const at = (i, side) => {
    const along = y0 + ((y1 - y0) * i) / N - vm.aimY;
    const depth = depthAt(vm.aimY + along * Math.sqrt(1 - sin * sin) - ((side * w) / 2) * sin, side);
    const [x, y] = vm.point(along, (side * w) / 2, depth);
    return [X(x), Y(y)];
  };
  for (let i = 0; i <= N; i++) i === 0 ? c.moveTo(...at(i, -1)) : c.lineTo(...at(i, -1));
  for (let i = N; i >= 0; i--) c.lineTo(...at(i, 1));
  c.closePath();
  if (color) c.fill(); // no color: only the outline, to clip to
}

// How many strips of depth `step` cover one point of a beam `w` wide: used to keep a layer's brightness
// independent of how many strips draw it (otherwise the stroma adds up to solid white).
function coverage(w, step, slope, strips) {
  return Math.min(strips, Math.max(1, w / Math.max(step * Math.abs(slope), 1e-6)));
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

/** Depth where the beam meets the iris at height y, at its left edge (-1), middle (0) or right edge (1). */
function irisHit(vm, y, side = 0) {
  let d = EYE.irisDepth;
  // The iris is a little deeper or shallower where the beam lands, which moves where it lands: settles in a few rounds
  for (let i = 0; i < 4; i++) d = irisDepthAt(Math.min(EYE.irisRadius, Math.hypot(vm.xAt(d, y) + (side * vm.slitWidth) / 2, y)));
  return d;
}

// The light itself: the filter's color and the brightness. Between two stops the lever is passing from one glass to the next
let tint = [1, 1, 1];
let gain = 1;
let blue = 0; // how much of the cobalt glass is in the way
function setLight(state) {
  const filter = state.filter || 0;
  const i = Math.floor(filter);
  const next = FILTERS[Math.min(i + 1, FILTERS.length - 1)].tint;
  gain = lightGain(state.brightness);
  tint = FILTERS[i].tint.map((v, n) => (v + (next[n] - v) * (filter - i)) * gain);
  blue = Math.max(0, filter - (FILTERS.length - 2));
}
const rgba = (rgb, a) => `rgba(${rgb.map((v, n) => Math.round(v * tint[n])).join(', ')}, ${Math.min(1, a).toFixed(4)})`;
// Light the dye gives off is its own green, whatever glass is in the way; only its strength follows the lamp
const glow = (a) => `rgba(${[92, 236, 112].map((v) => Math.round(v * gain)).join(', ')}, ${(a * blue).toFixed(4)})`;

// Layers add with 'screen', so overlapping light gets brighter without washing out to flat white.
// Brightness is fixed: opening the slit lights more tissue, not the same tissue more dimly.
// The stroma is the one exception: it is evened out across widths, so a thin slice stays readable.
function drawBeam(L, X, Y, state, vm, flags, art) {
  const y0 = vm.aimY - vm.halfHeight;
  const y1 = vm.aimY + vm.halfHeight;
  const w = vm.slitWidth;
  const s = vm.pxPerMm;
  const front = (y) => sag(Math.hypot(vm.aimX, y), EYE.corneaRadiusFront);
  const back = (y) => corneaBackAt(Math.hypot(vm.aimX, y));

  // Cornea: many faint strips through the stroma, a bright line at each surface. It ends at the limbus
  within(L.cornea, X, Y, s, 0, EYE.irisRadius, () => {
    const c = L.cornea;
    const K = 32;
    // The dye takes up blue light and gives it back as green, so less blue scatters
    const left = flags.dye ? 1 - 0.7 * blue : 1;
    const stromaA = (0.14 * left) / coverage(w, EYE.corneaThickness / K, vm.slope, K - 1);
    for (let k = 1; k < K; k++) {
      const u = k / K;
      strip(c, X, Y, (y) => front(y) + u * (back(y) - front(y)), y0, y1, vm, rgba([205, 205, 196], stromaA));
    }
    strip(c, X, Y, back, y0, y1, vm, rgba([255, 247, 226], 0.28 * left), 1.2);
    strip(c, X, Y, front, y0, y1, vm, rgba([255, 247, 226], 0.55 * left), 1.5);
    if (flags.dye) {
      // Fluorescein in the tears: green under blue light, a faint yellow tint under white
      strip(c, X, Y, front, y0, y1, vm, glow(0.32), 1.5);
      strip(c, X, Y, front, y0, y1, vm, rgba([196, 224, 70], 0.1 * (1 - blue)), 1.5);
    }
    drawReflex(c, X, Y, vm, front);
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
    // The back of the lens: a fainter line that sharpens only when the focus is pushed all the way in. A wide beam leaves it clear,
    // like the rest of the lens (brightness UNSOURCED)
    const thin = Math.max(0, 1 - w / 1.5);
    if (thin) within(L.deep, X, Y, s, 0, EYE.pupilRadius, () => strip(L.deep, X, Y, (y) => lensBackAt(Math.hypot(vm.aimX, y)), y0, y1, vm, rgba([236, 240, 245], 0.3 * thin), 1));
  });

  // Iris and sclera: the still textures, seen where the beam reaches them, in the color of the light
  const c = sctx;
  const target = L.eye.canvas;
  if (surface.width !== target.width) surface.width = surface.height = target.width;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.clearRect(0, 0, surface.width, surface.height);
  c.setTransform(L.eye.getTransform());
  const lit = (inner, outer, depthAt, alpha, draw) =>
    within(c, X, Y, s, inner, outer, () => {
      strip(c, X, Y, depthAt, y0, y1, vm, null, 1.5);
      c.clip();
      draw();
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = rgba([255 * alpha, 255 * alpha, 255 * alpha], 1);
      c.fillRect(0, 0, 1e4, 1e4);
    });
  lit(EYE.pupilRadius, EYE.irisRadius, (y, side) => irisHit(vm, y, side), 0.95, () => {
    place(c, art.globe, X, Y, s);
    place(c, art.iris, X, Y, s);
  });
  lit(EYE.irisRadius, 1e3, () => EYE.limbusDepth, 0.55, () => place(c, art.globe, X, Y, s));
  L.eye.save();
  L.eye.setTransform(1, 0, 0, 1, 0, 0);
  L.eye.drawImage(surface, 0, 0);
  L.eye.restore();

  // Tears: a thin line along the lower lid, and the dye in them on the white of the eye
  within(L.eye, X, Y, s, EYE.irisRadius, 1e3, () => {
    if (flags.dye) {
      strip(L.eye, X, Y, () => EYE.limbusDepth, y0, y1, vm, glow(0.2), 1.5);
      strip(L.eye, X, Y, () => EYE.limbusDepth, y0, y1, vm, rgba([196, 224, 70], 0.07 * (1 - blue)), 1.5);
    }
  });
  L.eye.save();
  strip(L.eye, X, Y, () => EYE.limbusDepth, y0, y1, vm, null, 1.5);
  L.eye.clip();
  L.eye.lineWidth = Math.max(1, 0.28 * s);
  L.eye.beginPath();
  for (let x = -EYE.fissureHalfWidth; x <= EYE.fissureHalfWidth; x += 0.5) L.eye.lineTo(X(x), Y(lidEdge(x, EYE.lowerLid) + 0.12));
  L.eye.strokeStyle = rgba([255, 247, 226], 0.3);
  L.eye.stroke();
  if (flags.dye) {
    L.eye.strokeStyle = glow(0.45);
    L.eye.stroke();
  }
  L.eye.restore();
}

/**
 * The lamp's own reflection on the front of the cornea. It sits halfway between the light and the microscope, so it is on the
 * side the light comes from, and it shows only when the beam covers that spot.
 */
function drawReflex(c, X, Y, vm, front) {
  const half = vm.slitWidth / 2;
  const to = vm.local(vm.reflexX, vm.reflexY, front(0));
  const [x, y] = vm.point(Math.min(vm.halfHeight, Math.max(-vm.halfHeight, to.along)), Math.min(half, Math.max(-half, to.across)), front(0));
  const miss = Math.hypot(x - vm.reflexX, y - vm.reflexY);
  const k = Math.exp(-((miss / 0.35) ** 2)); // the lamp has some width, so it fades out rather than snapping off (UNSOURCED)
  if (k < 0.02) return;
  const s = vm.pxPerMm;
  for (const [w, h, a] of [[0.42, 0.75, 0.3], [0.13, 0.36, 1]]) {
    c.save();
    c.translate(X(x), Y(y));
    c.scale(w * s, h * s);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, rgba([255, 252, 244], a * k));
    g.addColorStop(0.5, rgba([255, 252, 244], a * k * 0.6));
    g.addColorStop(1, rgba([255, 252, 244], 0));
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }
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
  const back = (y) => corneaBackAt(Math.hypot(vm.aimX, y));
  const ly = mid + Math.min(up, EYE.pupilRadius * 0.6);
  return {
    front: at(front(open(mid + up)), open(mid + up)),
    stroma: at((front(mid) + back(mid)) / 2, mid),
    back: at(back(open(mid - up)), open(mid - up)),
    aqueous: at((back(mid) + Math.min(EYE.chamberDepth, irisHit(vm, mid))) / 2, mid - (ly - mid) * 0.5),
    lens: at(EYE.chamberDepth + sag(Math.hypot(vm.aimX, ly), EYE.lensRadiusFront), ly),
    iris: at(irisHit(vm, ly), ly),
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
  if (!hitsCornea(state) || state.slitTurn || state.slitTilt) return; // the labels assume an upright slit
  const p = anchors(X, Y, state, vm);
  ctx.font = '500 13px "IBM Plex Sans", system-ui, sans-serif';
  const { near, far, side } = columns(p, vm, 40);
  label(ctx, 'Front surface', p.front, [near, size * 0.2], side, size);
  label(ctx, 'Stroma', p.stroma, [near, size * 0.5], side, size);
  label(ctx, 'Back surface', p.back, [near, size * 0.8], side, size);
  if (Math.abs(state.illumAngle) >= 10) {
    // The beam lands on the lens inside the pupil, and on the iris beside it
    const onLens = Math.hypot(p.lens[0] - X(0), p.lens[1] - Y(0)) < EYE.pupilRadius * vm.pxPerMm;
    const deep = onLens ? p.lens : p.iris;
    const x = deep[0] + far * 36;
    const other = side === 'right' ? 'left' : 'right';
    label(ctx, onLens ? 'Lens' : 'Iris', deep, [x, size * 0.25], other, size);
    label(ctx, 'Aqueous (dark)', p.aqueous, [x, size * 0.75], other, size);
  }
}

/** Corneal labels go on the side the light comes from, deeper ones on the far side, so no line crosses the section. */
function columns(p, vm, gap) {
  const right = vm.lightSide < 0;
  return {
    near: right ? Math.max(p.front[0], p.back[0]) + gap : Math.min(p.front[0], p.back[0]) - gap,
    far: right ? -1 : 1,
    side: right ? 'left' : 'right',
  };
}

function drawMarkers(ctx, X, Y, state, vm, size) {
  if (!hitsCornea(state) || state.slitTurn || state.slitTilt) return;
  const p = anchors(X, Y, state, vm);
  ctx.font = '600 15px "IBM Plex Sans", system-ui, sans-serif';
  const { near, side } = columns(p, vm, 44);
  // Deliberately out of order: A = back, B = front, C = stroma
  label(ctx, 'B', p.front, [near, size * 0.2], side, size);
  label(ctx, 'C', p.stroma, [near, size * 0.5], side, size);
  label(ctx, 'A', p.back, [near, size * 0.8], side, size);
}

// Before the first lesson is done, the caption keeps to words anyone knows
const PLAIN_FOCUS = {
  'cornea in focus': 'the cornea, the clear front window, is sharp',
  'lens front in focus': 'the front of the lens is sharp',
  'lens back in focus': 'the back of the lens is sharp',
  'focused in front of the cornea': 'the sharp spot is still in front of the eye',
  'focused near the cornea': 'the cornea is almost sharp',
  'focused in the anterior chamber': 'the sharp spot is between the cornea and the lens',
  'focused inside the lens': 'the sharp spot is inside the lens',
  'focused behind the lens': 'the sharp spot is behind the lens',
};

/** A description of the view, for the caption and for screen readers. `plain` leaves out the terms the lessons have not taught yet. */
export function describe(state, vm, plain = false) {
  if (plain) {
    const width = state.slitWidth < 1 ? 'Thin' : state.slitWidth <= 3 ? 'Medium' : 'Wide';
    const light = hitsCornea(state) ? `${width} beam` : 'The beam misses the cornea';
    return `${light} · ${PLAIN_FOCUS[focusPlace(state)]} · ${magOf(state)}×${state.filter ? ` · ${FILTERS[state.filter].name.toLowerCase()} filter` : ''}`;
  }
  let beam;
  if (!hitsCornea(state)) beam = 'The beam misses the cornea';
  else if (Math.abs(state.illumAngle) <= 2) beam = 'Light straight on: the section has no depth';
  else if (vm.opticSection) beam = 'Narrow beam: an optic section';
  else if (state.slitWidth <= SECTION_MAX_WIDTH) beam = 'Narrow beam, but too little angle to separate the surfaces';
  else if (state.slitWidth < 1) beam = 'Beam a little too wide for an optic section';
  else if (state.slitWidth <= 3) beam = 'Medium beam: a block of cornea (parallelepiped)';
  else beam = 'Wide beam: lights a broad area';
  const glass = state.filter ? ` · ${FILTERS[state.filter].name.toLowerCase()} filter` : '';
  // Left is the usual side in this simulator, so only the other one is named
  const from = state.illumAngle < -2 ? ' · light from the right' : '';
  return `${beam} · ${focusPlace(state)} · ${magOf(state)}×${glass}${from}`;
}
