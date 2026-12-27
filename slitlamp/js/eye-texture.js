// The still parts of the healthy eye (iris, sclera, lids), drawn once onto canvases in full light. The view then only has to
// place them: dimmed for the dark room, and at full strength where the beam falls. Drawn from general anatomy by eye, not from
// a photograph: the pattern of crypts, vessels and lashes is made up (UNSOURCED), fixed by a seed so the eye never changes.
import { EYE } from './optics.js';

/** The opening between the lids (palpebral fissure), almond-shaped. The upper lid covers the top of the iris. */
export function fissure(c, X, Y) {
  const half = EYE.fissureHalfWidth;
  c.beginPath();
  c.moveTo(X(-half), Y(0));
  c.quadraticCurveTo(X(0), Y(EYE.upperLid * 2), X(half), Y(0));
  c.quadraticCurveTo(X(0), Y(EYE.lowerLid * 2), X(-half), Y(0));
  c.closePath();
}
/** Height of a lid edge (its middle at `mid`) at `x`. */
export const lidEdge = (x, mid) => mid * (1 - (x / EYE.fissureHalfWidth) ** 2);

const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const smooth = (t) => t * t * (3 - 2 * t);
const step = (a, b, v) => smooth(Math.min(1, Math.max(0, (v - a) / (b - a))));

/** Smooth noise, 0 to 1. It repeats every `nx` cells across, so it joins up around the iris. */
function noise(seed, nx, ny) {
  const rnd = random(seed);
  const g = Float32Array.from({ length: nx * (ny + 1) }, rnd);
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * nx;
    const y = Math.min(0.9999, Math.max(0, v)) * (ny - 1);
    const i = Math.floor(x) % nx;
    const j = Math.floor(y);
    const fx = smooth(x - Math.floor(x));
    const fy = smooth(y - j);
    const k = (i + 1) % nx;
    const a = g[j * nx + i] + (g[j * nx + k] - g[j * nx + i]) * fx;
    const b = g[(j + 1) * nx + i] + (g[(j + 1) * nx + k] - g[(j + 1) * nx + i]) * fx;
    return a + (b - a) * fy;
  };
}

function sheet(w, h, k) {
  const c = document.createElement('canvas');
  c.width = Math.round(2 * w * k);
  c.height = Math.round(2 * h * k);
  const x = c.getContext('2d');
  return { c, x, w, h, k, X: (mm) => (mm + w) * k, Y: (mm) => (h - mm) * k };
}

/** Eye and skin colors to vary between patients (drawn by eye). `iris` is its red, green and blue at full brightness. */
export const LOOKS = [
  { name: 'Hazel', iris: [232, 156, 97], skin: 'rgb(158, 116, 92)' },
  { name: 'Dark brown', iris: [168, 98, 64], skin: 'rgb(106, 72, 56)' },
  { name: 'Blue', iris: [150, 184, 214], skin: 'rgb(190, 148, 128)' },
  { name: 'Green', iris: [156, 180, 112], skin: 'rgb(178, 134, 108)' },
];

/** The iris and pupil, clear outside the limbus. */
function makeIris([red, green, blue]) {
  const s = sheet(6.1, 6.1, 74);
  const n = s.c.width;
  const img = s.x.createImageData(n, n);
  const P = EYE.pupilRadius;
  const R = EYE.irisRadius;
  const wave = noise(3, 26, 6);
  const broad = noise(4, 34, 5);
  const fibre = noise(5, 150, 7);
  const fine = noise(6, 330, 9);
  const patch = noise(7, 9, 4);
  const collar = noise(8, 38, 2);
  const rnd = random(21);
  // Crypts: gaps in the front layer, mostly just outside the collarette, a few near the root
  const crypts = Array.from({ length: 34 }, (_, i) => {
    const root = i > 24;
    return { a: rnd(), u: root ? 0.8 + rnd() * 0.1 : 0.31 + rnd() * 0.13, w: 0.004 + rnd() * (root ? 0.004 : 0.007), h: (root ? 0.025 : 0.06) + rnd() * 0.07, d: 0.13 + rnd() * 0.16 };
  });
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o += 4) {
    const x = (i + 0.5) / s.k - s.w;
    const y = s.h - (j + 0.5) / s.k;
    const r = Math.hypot(x, y);
    if (r > R + 0.2) continue;
    if (r < P - 0.05) {
      img.data.set([3, 3, 3, 255], o);
      continue;
    }
    const a = Math.atan2(y, x) / (2 * Math.PI);
    const u = Math.max(0, (r - P) / (R - P));
    const bend = a + (wave(a, u) - 0.5) * 0.02;
    const edge = 0.27 + (collar(a, 0) - 0.5) * 0.1; // the collarette's ragged line
    const outer = step(edge - 0.02, edge + 0.03, u);
    const f = fibre(bend, u * 0.6);
    // Strands: bright, narrow ridges running outward, finer inside the collarette
    const strand = 1 - Math.abs(2 * f - 1);
    let v = 0.56 + 0.3 * (strand - 0.5) * (0.5 + 0.5 * outer) + 0.22 * (fine(bend, u * 0.8) - 0.5) + 0.3 * (broad(bend, u) - 0.5) + 0.18 * (patch(a, u) - 0.5);
    v += 0.24 * Math.exp(-(((u - edge) / 0.04) ** 2)) * (0.55 + strand * 0.7); // collarette
    v -= 0.13 * (1 - outer);
    // Folds the iris makes when the pupil widens
    for (const [at, deep] of [[0.63, 0.07], [0.76, 0.09]]) v -= deep * Math.exp(-(((u - at - (wave(a, 0.5) - 0.5) * 0.05) / 0.014) ** 2)) * step(0.35, 0.6, patch(a + at, 0.4));
    for (const c of crypts) {
      const da = Math.abs(((a - c.a + 1.5) % 1) - 0.5) / c.w;
      if (da > 1.6) continue;
      const q = da * da + ((u - c.u) / c.h) ** 2;
      if (q < 2.4) v -= c.d * (1 - step(0.1, 1.7, q + (f - 0.5) * 0.9));
    }
    v *= 1 - 0.5 * step(0.86, 1, u); // darker toward the root
    v *= 1 - 0.75 * (1 - step(0.012, 0.035, u)); // the dark ruff at the pupil edge
    v = Math.max(0.04, v);
    const warm = 0.5 + 0.5 * (patch(a + 0.3, u) - 0.5);
    const alpha = 1 - step(R - 0.42, R + 0.12, r);
    const inPupil = 1 - step(P - 0.04, P + 0.02, r);
    img.data[o] = red * v * (1 - inPupil) + 3 * inPupil;
    img.data[o + 1] = (green - 8 + 16 * warm) * v * (1 - inPupil) + 3 * inPupil;
    img.data[o + 2] = (blue - 13 + 26 * (1 - warm)) * v * (1 - inPupil) + 3 * inPupil;
    img.data[o + 3] = 255 * alpha;
  }
  s.x.putImageData(img, 0, 0);
  return s;
}

/** The white of the eye with its vessels, and the caruncle at the nasal corner. `nasal` is 1 when the nose is to the viewer's right. */
function makeGlobe(nasal) {
  const s = sheet(16, 8, 40);
  const { x: c, X, Y, k } = s;
  c.fillStyle = 'rgb(222, 213, 199)';
  c.fillRect(0, 0, s.c.width, s.c.height);
  // The globe turns away toward the corners
  const round = c.createRadialGradient(X(0), Y(0), 6 * k, X(0), Y(0), 16 * k);
  round.addColorStop(0, 'rgba(120, 92, 80, 0)');
  round.addColorStop(1, 'rgba(120, 84, 72, 0.6)');
  c.fillStyle = round;
  c.fillRect(0, 0, s.c.width, s.c.height);
  // Vessels run in from the corners and the folds, branch, and thin out before the limbus
  const rnd = random(77);
  c.lineCap = 'round';
  const vessel = (px, py, dir, w, len, alpha) => {
    let turn = 0;
    for (let i = 0; i < len; i++) {
      const r = Math.hypot(px, py);
      if (r < EYE.irisRadius + 0.7 || w < 0.012) return;
      const home = Math.atan2(-py, -px);
      turn = turn * 0.72 + (rnd() - 0.5) * 0.55;
      dir += turn * 0.6 + Math.sin(home - dir) * 0.05;
      const nx = px + Math.cos(dir) * 0.22;
      const ny = py + Math.sin(dir) * 0.22;
      c.strokeStyle = `rgba(168, 62, 52, ${(alpha * Math.min(1, (r - EYE.irisRadius) / 3)).toFixed(3)})`;
      c.lineWidth = w * k;
      c.beginPath();
      c.moveTo(X(px), Y(py));
      c.lineTo(X(nx), Y(ny));
      c.stroke();
      [px, py] = [nx, ny];
      w *= 0.982;
      if (rnd() < 0.09) vessel(px, py, dir + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.5), w * 0.65, len - i, alpha * 0.85);
    }
  };
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const y = -5 + (i / 8) * 10 + (rnd() - 0.5);
    vessel(side * (15.2 - Math.abs(y) * 0.5), y, (side > 0 ? Math.PI : 0) + (rnd() - 0.5) * 0.7, 0.04 + rnd() * 0.05, 46, 0.34);
  }
  // Limbus: the sclera thins to a grey-blue edge under the iris disc
  const rim = c.createRadialGradient(X(0), Y(0), (EYE.irisRadius - 0.5) * k, X(0), Y(0), (EYE.irisRadius + 0.75) * k);
  rim.addColorStop(0, 'rgba(74, 70, 70, 1)');
  rim.addColorStop(0.45, 'rgba(112, 108, 106, 0.75)');
  rim.addColorStop(1, 'rgba(150, 146, 142, 0)');
  c.fillStyle = rim;
  c.beginPath();
  c.arc(X(0), Y(0), (EYE.irisRadius + 0.75) * k, 0, Math.PI * 2);
  c.fill();
  // Caruncle: a small pink mound in the nasal corner, with the fold (plica) beside it
  const at = nasal * (EYE.fissureHalfWidth - 2.5);
  const soft = (x, y, rx, ry, rgb, a) => {
    c.save();
    c.translate(X(x), Y(y));
    c.scale(rx * k, ry * k);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${rgb}, ${a})`);
    g.addColorStop(0.6, `rgba(${rgb}, ${a * 0.85})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  };
  soft(at + nasal * 0.4, -0.1, 4, 3, '178, 112, 100', 0.7);
  // The plica: a crescent that follows the globe
  c.save();
  c.filter = `blur(${0.12 * k}px)`;
  for (const [r, w, color] of [[3.35, 0.7, 'rgba(204, 140, 126, 0.55)'], [3.02, 0.16, 'rgba(112, 58, 52, 0.5)']]) {
    c.strokeStyle = color;
    c.lineWidth = w * k;
    c.beginPath();
    c.ellipse(X(at - nasal * 4.6), Y(-0.1), r * k, 3.1 * k, 0, nasal > 0 ? -1 : Math.PI - 1, nasal > 0 ? 1 : Math.PI + 1);
    c.stroke();
  }
  c.restore();
  soft(at + nasal * 0.12, -0.28, 1.35, 1.05, '112, 56, 50', 0.45); // its own shade
  soft(at, -0.1, 1.2, 0.92, '204, 130, 114', 0.95);
  soft(at - nasal * 0.25, 0.2, 0.5, 0.34, '232, 176, 160', 0.5);
  return s;
}

/** The lids: skin with a clear opening, the wet lid edge, the shade the upper lid throws, and lashes. */
function makeLids(skin) {
  const s = sheet(24, 18, 28);
  const { x: c, X, Y, k } = s;
  const rnd = random(9);
  c.fillStyle = skin;
  c.fillRect(0, 0, s.c.width, s.c.height);
  const band = (mid, off, width, color, blur) => {
    c.save();
    c.filter = `blur(${blur * k}px)`;
    c.strokeStyle = color;
    c.lineWidth = width * k;
    c.beginPath();
    for (let x = -17; x <= 17; x += 0.5) {
      const y = lidEdge(x, mid + off) + off * 0.12;
      x === -17 ? c.moveTo(X(x), Y(y)) : c.lineTo(X(x), Y(y));
    }
    c.stroke();
    c.restore();
  };
  band(EYE.upperLid, 3, 2.6, 'rgba(214, 170, 142, 0.35)', 0.9); // the lid's front rounds toward you
  band(EYE.upperLid, 6.2, 1.1, 'rgba(52, 32, 24, 0.6)', 0.5); // the crease
  band(EYE.upperLid, 8.4, 2.6, 'rgba(204, 160, 134, 0.28)', 1.1);
  band(EYE.lowerLid, -2.4, 2.2, 'rgba(206, 160, 134, 0.3)', 0.9);
  band(EYE.lowerLid, -5, 1.2, 'rgba(66, 42, 32, 0.35)', 0.7);
  // Lid edge
  c.lineJoin = 'round';
  c.strokeStyle = 'rgba(92, 56, 46, 0.7)';
  c.lineWidth = 2.2 * k;
  fissure(c, X, Y);
  c.stroke();
  c.strokeStyle = 'rgb(176, 122, 104)';
  c.lineWidth = 1.3 * k;
  c.stroke();
  c.globalCompositeOperation = 'destination-out';
  c.fill();
  c.globalCompositeOperation = 'source-over';
  // The upper lid shades the top of the eye
  c.save();
  c.clip();
  c.filter = `blur(${0.55 * k}px)`;
  c.strokeStyle = 'rgba(20, 10, 8, 0.75)';
  c.lineWidth = 1.5 * k;
  fissure(c, X, (y) => Y(y < 0 ? y * 1.12 : y));
  c.stroke();
  c.restore();
  // Lashes: thin, uneven, and only a hint
  c.lineCap = 'round';
  const lash = (x, mid, out, len) => {
    const y0 = lidEdge(x, mid) + out * 0.55;
    const lean = (x / 15) * 1.1 + (rnd() - 0.5) * 0.5;
    const [ex, ey] = [x + lean * len, y0 + out * len * (0.72 + rnd() * 0.25)];
    const [mx, my] = [x + lean * len * 0.25, y0 + out * len * 0.12];
    // Tapered: wide at the root, a point at the tip
    c.fillStyle = `rgba(22, 14, 10, ${0.28 + rnd() * 0.22})`;
    c.beginPath();
    c.moveTo(X(x - 0.05), Y(y0));
    c.quadraticCurveTo(X(mx - 0.04), Y(my), X(ex), Y(ey));
    c.quadraticCurveTo(X(mx + 0.05), Y(my), X(x + 0.06), Y(y0));
    c.fill();
  };
  for (let i = 0; i < 66; i++) lash(-12.6 + (i / 65) * 25.2 + (rnd() - 0.5) * 0.45, EYE.upperLid, 1, 2 + rnd() * 1.7);
  for (let i = 0; i < 38; i++) lash(-11.5 + (i / 37) * 23 + (rnd() - 0.5) * 0.6, EYE.lowerLid, -1, 1 + rnd() * 0.9);
  return s;
}

const made = new Map();
function keep(key, make) {
  if (!made.has(key)) {
    if (made.size > 11) made.delete(made.keys().next().value);
    made.set(key, make());
  }
  return made.get(key);
}

/** The textures for the eye now on the lamp. Each is made once per anatomy. `eye` is 'OD' or 'OS'. */
export function eyeTextures(eye, look = 0) {
  const { iris, skin } = LOOKS[look] || LOOKS[0];
  const lids = [EYE.fissureHalfWidth, EYE.upperLid, EYE.lowerLid];
  // Facing the patient, the nose is to the viewer's right of the right eye
  const nasal = eye === 'OS' ? -1 : 1;
  return {
    skin,
    iris: keep(`iris ${look} ${EYE.pupilRadius} ${EYE.irisRadius}`, () => makeIris(iris)),
    globe: keep(`globe ${nasal} ${EYE.irisRadius} ${EYE.fissureHalfWidth}`, () => makeGlobe(nasal)),
    lids: keep(`lids ${skin} ${lids}`, () => makeLids(skin)),
  };
}

/** Puts a texture where it belongs in the view. */
export function place(c, t, X, Y, s) {
  c.drawImage(t.c, X(-t.w), Y(t.h), 2 * t.w * s, 2 * t.h * s);
}
