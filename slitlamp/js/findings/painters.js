// Draws the signs into the view's layers. An illustration, so raw colors are allowed here (see DESIGN.md).
// Rules: tissue shows its color only where the beam crosses it (env.lit); the room light adds a dim trace. Every shape is fixed by a
// seed, so the eye looks the same on every redraw. Shapes are built in mm around the pupil center, y up.
import * as optics from '../optics.js';

import { paramsOf, nasalSide, hyphemaHeight, corneaFront, corneaBack, irisDepth, redReflex, cellCount, seeded } from './model.js';

const { EYE, FILTERS, blurAt, focalDepth, lensBackAt, sag } = optics;
const TAU = Math.PI * 2;
const SIGN_IN_ROOM_LIGHT = 0.6; // how solid a sign looks outside the beam (a teaching default, UNSOURCED)
const gainOf = (b) => (optics.lightGain ? optics.lightGain(b) : b);

/** Cells drift, slowly, so the view has to keep redrawing while they are there. */
export const needsAnimation = (list = []) => list.some((f) => f.id === 'cells' && (f.grade ?? 1) > 0);

// ---- shapes, built once -------------------------------------------------------------------------------------------------------

const shapes = new Map();
const once = (key, make) => {
  if (!shapes.has(key)) {
    if (shapes.size > 200) shapes.clear(); // sizes can be dragged; don't keep every one
    shapes.set(key, make());
  }
  return shapes.get(key);
};

function smooth(path, pts) {
  const n = pts.length;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const start = mid(pts[n - 1], pts[0]);
  path.moveTo(start[0], start[1]);
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    path.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
  }
  path.closePath();
}

/** An irregular closed outline of radius about 1. `rough` 0 is a circle. */
function blobPoints(seed, rough, n = 44, stretch = 1) {
  const rnd = seeded(seed);
  const waves = Array.from({ length: 7 }, (_, k) => ({ k: k + 2, a: (rnd() - 0.5) * (rough * 1.6) / (k * 0.7 + 1), p: rnd() * TAU }));
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU;
    const r = 1 + waves.reduce((t, w) => t + w.a * Math.sin(w.k * a + w.p), 0) + (rnd() - 0.5) * rough * 0.22;
    return [Math.cos(a) * r * stretch, Math.sin(a) * r / stretch];
  });
}
const blob = (seed, rough, n, stretch) => once(`b${seed},${rough},${n},${stretch}`, () => {
  const p = new Path2D();
  smooth(p, blobPoints(seed, rough, n, stretch));
  return p;
});

/** Many small dots in one path, scattered in the unit disc, denser in the middle when `pull` is above 0.5. */
const speckle = (seed, n, rMin, rMax, pull = 0.5) => once(`s${seed},${n},${rMin},${rMax},${pull}`, () => {
  const rnd = seeded(seed);
  const p = new Path2D();
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU;
    const d = rnd() ** pull;
    const r = rMin + (rMax - rMin) * rnd() ** 2;
    p.moveTo(Math.cos(a) * d + r, Math.sin(a) * d);
    p.arc(Math.cos(a) * d, Math.sin(a) * d, r, 0, TAU);
  }
  return p;
});

/** A line that wanders, as a filled ribbon that thins toward its end. */
function ribbon(path, pts, w0, w1, rnd) {
  const L = [];
  const R = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const w = ((w0 + ((w1 - w0) * i) / (pts.length - 1)) / 2) * (0.75 + rnd() * 0.5);
    const nx = (-(b[1] - a[1]) / len) * w;
    const ny = ((b[0] - a[0]) / len) * w;
    L.push([p[0] + nx, p[1] + ny]);
    R.unshift([p[0] - nx, p[1] - ny]);
  });
  const all = [...L, ...R];
  path.moveTo(all[0][0], all[0][1]);
  for (const q of all) path.lineTo(q[0], q[1]);
  path.closePath();
}

// ---- helpers for one redraw ----------------------------------------------------------------------------------------------------

function kit(env) {
  const { X, Y, s, state, vm, layers } = env;
  const gain = gainOf(state.brightness ?? 1);
  const f = state.filter || 0;
  const i = Math.floor(f);
  const next = FILTERS[Math.min(i + 1, FILTERS.length - 1)].tint;
  const tint = FILTERS[i].tint.map((v, n) => v + (next[n] - v) * (f - i));
  const ambient = optics.roomLight(state);
  const css = (rgb, a) => `rgba(${rgb.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(', ')}, ${Math.max(0, Math.min(1, a)).toFixed(4)})`;
  const k = {
    env, s, state, vm, layers, gain,
    /** Solid tissue in the beam, `level` times as bright. */
    beam: (rgb, a = 1, level = 1) => css(rgb.map((v, n) => v * tint[n] * gain * level), a),
    /** Solid tissue in the room light only. Kept faint, so the room light shows the eye without giving the sign away: the beam has to find it. */
    dim: (rgb, a = 1) => css(rgb.map((v) => v * ambient * 0.85), a * SIGN_IN_ROOM_LIGHT),
    /** Fluorescein sends out its own green light, so the filter does not tint it. It needs blue light to glow. */
    glow: (a) => css([112, 250, 72], a * gain * k.blue),
    blue: Math.max(0, Math.min(1, f - 2)),
    stained: env.flags?.dye ? 1 : 0,
    /** Paint in mm: origin at (x, y), scaled by `r`. */
    mm(c, x, y, r, paint) {
      c.save();
      c.translate(X(x), Y(y));
      c.scale(s * r, -s * r);
      paint(c);
      c.restore();
    },
    over(c, op, paint) {
      const was = c.globalCompositeOperation;
      c.globalCompositeOperation = op;
      paint(c);
      c.globalCompositeOperation = was;
    },
    front: (y) => corneaFront(Math.hypot(vm.aimX, y)),
    back: (y) => corneaBack(Math.hypot(vm.aimX, y)),
    iris: (y) => irisDepth(Math.hypot(vm.aimX, y)),
    /** Paint a sign that has thickness: several slices between two depths, evened out so the slices add up to the same light. */
    slab(c, from, to, n, paint) {
      const mid = vm.aimY;
      const step = Math.abs(to(mid) - from(mid)) / n;
      const cover = Math.min(n, Math.max(1, state.slitWidth / Math.max(step * Math.abs(vm.slope), 1e-6)));
      for (let j = 0; j < n; j++) env.lit(c, (y) => from(y) + ((to(y) - from(y)) * (j + 0.5)) / n, (cc) => paint(cc, 1 / cover));
    },
    disc(c, r, paint) {
      c.save();
      c.beginPath();
      c.arc(X(0), Y(0), r * s, 0, TAU);
      c.clip();
      paint(c);
      c.restore();
    },
  };
  return k;
}

/** Nested copies of one outline, each a little smaller: a soft edge without a blur. */
function soft(c, path, color, a, inner = 0.5, n = 7) {
  for (let i = 0; i < n; i++) {
    const z = 1 - ((1 - inner) * i) / (n - 1);
    c.save();
    c.scale(z, z);
    c.fillStyle = color(1 - (1 - Math.min(0.98, a)) ** (1 / n));
    c.fill(path);
    c.restore();
  }
}

// ---- cornea ---------------------------------------------------------------------------------------------------------------------

/**
 * Clear cornea and lens scatter little light. In a thin section their lines look bright; opened up, the block should let the iris
 * and the black pupil show through, or nothing on it stands out. The view draws both widths the same, so this thins the wide block.
 * With the slit wide open they thin out further, so a healthy pupil stays black: gray there would read as a cataract.
 * The healthy eye gets it too. If view2d.js takes this over, it sets env.clearMedia and this steps aside. (Amount UNSOURCED)
 */
function clearMedia(k) {
  if (k.env.clearMedia) return;
  const wide = Math.max(0, Math.min(1, (k.state.slitWidth - 0.3) / 1.2));
  if (!wide) return;
  // Not in blue light: there the dye on the cornea is what the wide beam is for
  const open = Math.max(0, Math.min(1, (k.state.slitWidth - 1.5) / 2.5)) * (1 - k.blue);
  for (const [c, a] of [[k.layers.cornea, 0.62 + 0.26 * open], [k.layers.lens, Math.max(0.6 + 0.25 * k.blue, 0.6 + 0.33 * open)]]) {
    k.over(c, 'destination-out', () => { c.fillStyle = `rgba(0, 0, 0, ${(a * wide).toFixed(3)})`; c.fillRect(0, 0, k.env.size, k.env.size); });
  }
}

function abrasion(k, p) {
  const c = k.layers.cornea;
  const edge = blob(14, 0.2, 46, 1.14);
  k.env.lit(c, k.front, (cc) => k.mm(cc, p.x, p.y, p.size / 2, () => {
    // White light: the bare patch loses a little of the surface sheen, and its edge catches the light
    k.over(cc, 'destination-out', () => { cc.fillStyle = 'rgba(0, 0, 0, 0.16)'; cc.fill(edge); });
    cc.lineJoin = 'round';
    for (const [w, a, dash] of [[0.13, 0.07, []], [0.045, 0.14, [0.5, 0.35, 0.2, 0.6]]]) {
      cc.lineWidth = w;
      cc.strokeStyle = k.beam([214, 214, 206], a * (1 - k.blue));
      cc.setLineDash(dash);
      cc.stroke(edge);
    }
    cc.setLineDash([]);
    if (!k.stained) return;
    cc.fillStyle = k.beam([190, 210, 90], 0.16 * (1 - k.blue));
    cc.fill(edge);
    if (!k.blue) return;
    // Blue light: the patch glows, a little unevenly, brightest where dye pools along the edge
    soft(cc, edge, (a) => k.glow(a), 0.72, 0.93, 4);
    cc.save();
    cc.clip(edge);
    cc.lineWidth = 0.16;
    cc.strokeStyle = k.glow(0.2);
    cc.stroke(edge);
    k.over(cc, 'destination-out', () => {
      cc.fillStyle = 'rgba(0, 0, 0, 0.07)';
      cc.fill(speckle(12, 60, 0.02, 0.1));
    });
    cc.restore();
    // Loose cells just outside the edge take up dots of dye
    cc.fillStyle = k.glow(0.4);
    cc.save();
    cc.scale(1.22, 1.22);
    cc.fill(speckle(13, 60, 0.005, 0.016, 0.12));
    cc.restore();
  }));
}

function foreignBody(k, p) {
  const { eye, lens, cornea: c } = k.layers;
  const r = p.size / 2;
  const chip = once('chip', () => {
    const path = new Path2D();
    const pts = blobPoints(23, 0.34, 11, 1.12);
    path.moveTo(pts[0][0], pts[0][1]);
    pts.slice(1).forEach((q) => path.lineTo(q[0], q[1]));
    path.closePath();
    return path;
  });
  const ring = blob(24, 0.09, 40);
  // The speck is solid, so nothing behind it shows through
  for (const under of [eye, lens]) k.over(under, 'source-over', () => k.mm(under, p.x, p.y, r * 1.25, () => { under.fillStyle = 'rgba(0, 0, 0, 0.92)'; under.fill(chip); }));
  // Faint haze in the stroma around it
  k.slab(c, k.front, (y) => k.front(y) + 0.3, 4, (cc, part) => k.mm(cc, p.x, p.y, r * 3.6, () => soft(cc, ring, (a) => k.beam([206, 204, 194], a), 0.3 * part, 0.4, 14)));
  k.env.lit(c, (y) => k.front(y) + 0.06, (cc) => {
    // Rust soaks up most of the light, so it takes the place of the pale stroma instead of adding to it
    k.mm(cc, p.x, p.y, r * 2.1, () => {
      k.over(cc, 'destination-out', () => soft(cc, ring, (a) => `rgba(0, 0, 0, ${a})`, 0.9, 0.8, 4));
      k.over(cc, 'source-over', () => {
        soft(cc, ring, (a) => k.beam([150, 78, 28], a), 0.85, 0.72, 6);
        cc.save();
        cc.clip(ring);
        cc.fillStyle = k.beam([92, 42, 14], 0.45);
        cc.fill(speckle(25, 70, 0.03, 0.11, 0.35));
        cc.restore();
      });
    });
  });
  k.mm(c, p.x, p.y, r, () => k.over(c, 'destination-out', () => { c.fillStyle = 'rgba(0, 0, 0, 1)'; c.fill(chip); }));
  k.env.lit(c, (y) => k.front(y), (cc) => k.mm(cc, p.x, p.y, r, () => k.over(cc, 'source-over', () => {
    cc.fillStyle = k.beam([46, 38, 33]);
    cc.fill(chip);
    cc.save();
    cc.clip(chip);
    cc.fillStyle = k.beam([98, 82, 70], 0.7);
    cc.fill(speckle(26, 16, 0.04, 0.16));
    cc.fillStyle = k.beam([235, 232, 222], 0.75);
    cc.fill(speckle(27, 4, 0.03, 0.08, 0.8));
    cc.restore();
  })));
  if (k.stained && k.blue) k.env.lit(c, k.front, (cc) => k.mm(cc, p.x, p.y, r * 1.5, () => { cc.lineWidth = 0.35; cc.strokeStyle = k.glow(0.5); cc.stroke(ring); }));
}

function ulcer(k, p) {
  const c = k.layers.cornea;
  const r = p.size / 2;
  const body = blob(35, 0.13, 40, 1.08);
  const bare = blob(36, 0.16, 40, 1.1);
  // It is dense enough to hide most of what lies behind it
  for (const under of [k.layers.eye, k.layers.lens]) k.over(under, 'source-over', () => k.mm(under, p.x, p.y, r, () => soft(under, body, (a) => `rgba(0, 0, 0, ${a})`, 0.7, 0.6)));
  // Room light alone shows it faintly
  k.mm(c, p.x, p.y, r, () => soft(c, body, (a) => k.dim([225, 222, 208], a), 0.8, 0.5));
  // The swollen, hazy cornea around it
  k.slab(c, k.front, k.back, 6, (cc, part) => k.mm(cc, p.x, p.y, r * 1.9, () => soft(cc, body, (a) => k.beam([176, 184, 184], a), 0.3 * part * (1 - 0.6 * k.blue), 0.45, 16)));
  // Where dye takes up the blue light, less of it is left to scatter
  const dyed = 1 - 0.7 * k.blue * k.stained;
  // The infiltrate fills the front two thirds of the stroma. White cells scatter light, so it is far brighter than clear cornea
  const deep = (y) => k.front(y) + (k.back(y) - k.front(y)) * 0.7;
  k.slab(c, k.front, deep, 6, (cc, part) => k.mm(cc, p.x, p.y, r, () => {
    soft(cc, body, (a) => k.beam([232, 228, 210], a), 0.86 * part * dyed, 0.55, 12);
    cc.fillStyle = k.beam([240, 238, 226], 0.1 * part);
    cc.save();
    cc.scale(0.85, 0.85);
    cc.fill(speckle(33, 80, 0.04, 0.16, 0.6));
    cc.restore();
  }));
  // The surface is missing over it: a crater with a sharp lip
  k.env.lit(c, k.front, (cc) => k.mm(cc, p.x, p.y, r * 0.8, () => {
    k.over(cc, 'destination-out', () => { cc.fillStyle = 'rgba(0, 0, 0, 0.14)'; cc.fill(bare); });
    cc.lineWidth = 0.035;
    cc.strokeStyle = k.beam([250, 248, 236], 0.16 * (1 - k.blue));
    cc.stroke(bare);
    if (!k.stained) return;
    cc.fillStyle = k.beam([196, 210, 90], 0.3 * (1 - k.blue));
    cc.fill(bare);
    if (!k.blue) return;
    soft(cc, bare, (a) => k.glow(a), 0.82, 0.9, 5);
    cc.lineWidth = 0.1;
    cc.strokeStyle = k.glow(0.3);
    cc.stroke(bare);
  }));
}

/** One branching line, about 1 long: a crooked trunk, side branches that fork, and a swollen bulb at every end. */
const tree = () => once('tree', () => {
  const rnd = seeded(77);
  const line = new Path2D();
  const bulbs = new Path2D();
  const walk = (x, y, a, len, w, depth) => {
    const n = Math.max(6, Math.round(len / 0.028));
    const pts = [[x, y]];
    let dir = a;
    for (let i = 0; i < n; i++) {
      dir += (rnd() - 0.5) * 1.05 + (a - dir) * 0.3;
      x += Math.cos(dir) * (len / n);
      y += Math.sin(dir) * (len / n);
      pts.push([x, y]);
    }
    ribbon(line, pts, w, w * 0.85, rnd);
    return { pts, end: [x, y], dir };
  };
  // The end of a branch swells into a knobby bulb, little wider than the line
  const bulb = ([x, y], r) => {
    for (let q = 0; q < 5; q++) {
      const bx = x + (rnd() - 0.5) * r * 1.1;
      const by = y + (rnd() - 0.5) * r * 1.1;
      const br = r * (0.5 + rnd() * 0.45);
      bulbs.moveTo(bx + br, by);
      bulbs.arc(bx, by, br, 0, TAU);
    }
  };
  const trunk = walk(-0.44, 0.22, -0.42, 0.92, 0.034, 0);
  bulb(trunk.pts[0], 0.026);
  bulb(trunk.end, 0.025);
  // Where along the trunk, which side, how far, and whether it forks: uneven on purpose
  for (const [at, turn, len, fork] of [[0.13, 0.9, 0.15, 0], [0.24, -1.05, 0.29, 1], [0.45, 0.75, 0.34, 1], [0.52, -0.8, 0.13, 0], [0.7, -1.2, 0.24, 0], [0.8, 0.95, 0.19, 1]]) {
    const from = trunk.pts[Math.round(at * (trunk.pts.length - 1))];
    const b = walk(from[0], from[1], -0.42 + turn, len, 0.027, 1);
    bulb(b.end, 0.021 + rnd() * 0.006);
    if (fork) {
      const mid = b.pts[Math.round(b.pts.length * 0.55)];
      const twig = walk(mid[0], mid[1], -0.42 + turn * (rnd() < 0.5 ? 0.1 : 1.9), len * 0.42, 0.022, 2);
      bulb(twig.end, 0.018 + rnd() * 0.005);
    }
  }
  return { line, bulbs };
});

function dendrite(k, p) {
  const c = k.layers.cornea;
  const { line, bulbs } = tree();
  const both = (cc, style) => { cc.fillStyle = style; cc.fill(line); cc.fill(bulbs); };
  const halo = (cc, style, w) => { cc.strokeStyle = style; cc.lineWidth = w; cc.lineJoin = 'round'; cc.stroke(line); cc.stroke(bulbs); };
  k.env.lit(c, k.front, (cc) => k.mm(cc, p.x, p.y, p.size, () => {
    // White light: a faint gray, slightly raised line
    halo(cc, k.beam([190, 192, 186], 0.12 * (1 - k.blue)), 0.022);
    both(cc, k.beam([226, 226, 216], 0.34 * (1 - k.blue)));
    if (!k.stained) return;
    both(cc, k.beam([190, 214, 80], 0.2 * (1 - k.blue)));
    if (!k.blue) return;
    // Blue light: dye seeps a little into the swollen cells beside the line, and fills the bed
    halo(cc, k.glow(0.08), 0.05);
    halo(cc, k.glow(0.16), 0.02);
    both(cc, k.glow(0.92));
  }));
}

function kp(k, p) {
  const c = k.layers.cornea;
  const fat = p.type === 'muttonfat';
  const n = Math.round((fat ? 12 : 42) * p.grade);
  const drops = once(`kp${fat},${n}`, () => {
    const rnd = seeded(fat ? 52 : 51);
    const out = [];
    for (let tries = 0; out.length < n && tries < n * 30; tries++) {
      // A wedge with its wide side down
      const v = Math.sqrt(rnd());
      const y = 1.75 - v * 3.7;
      const x = (rnd() + rnd() - 1) * (0.35 + v * 2.5);
      const r = fat ? 0.09 + rnd() ** 1.6 * 0.13 : 0.026 + rnd() ** 2 * 0.055;
      if (out.some((q) => Math.hypot(q.x - x, q.y - y) < (q.r + r) * (fat ? 0.85 : 1.15))) continue;
      out.push({ x, y, r, seed: 200 + (out.length % 9), a: 0.7 + rnd() * 0.3 });
    }
    return out;
  });
  const color = fat ? [236, 222, 178] : [234, 232, 220];
  k.disc(c, EYE.irisRadius - 0.15, (cd) => {
    k.env.lit(cd, k.back, (cc) => {
      for (const d of drops) {
        k.mm(cc, p.x + d.x, p.y + d.y, d.r, () => {
          soft(cc, blob(d.seed, fat ? 0.2 : 0.14, 18), (a) => k.beam(color, a), 0.88 * d.a, fat ? 0.62 : 0.55, 4);
          if (fat) { cc.fillStyle = k.beam([255, 248, 222], 0.28); cc.beginPath(); cc.arc(-0.2, 0.25, 0.36, 0, TAU); cc.fill(); }
        });
      }
    });
  });
}

// ---- anterior chamber ---------------------------------------------------------------------------------------------------------

const lensFront = (r) => EYE.chamberDepth + sag(r, EYE.lensRadiusFront);

function flare(k, p) {
  const c = k.layers.aqueous || k.layers.lens;
  const haze = [0, 0.13, 0.24, 0.4, 0.6][Math.round(Math.min(4, Math.max(0, p.grade)))] ?? 0.24;
  k.disc(c, EYE.irisRadius - 0.3, (cd) => {
    k.slab(cd, k.back, (y) => lensFront(Math.hypot(k.vm.aimX, y)), 26, (cc, part) => {
      cc.fillStyle = k.beam([198, 206, 204], 1 - (1 - haze) ** part);
      cc.fillRect(0, 0, k.env.size, k.env.size);
    });
  });
}

const BOX = { x: 5, y: 5 }; // half the width and height of the block of aqueous that is filled with cells
const AQUEOUS = 3; // mm of it in front of the pupil
const REACH = 1.2; // mm in front of or behind the focus where a cell still shows as a speck (UNSOURCED)
const COUNTED = 1.7; // mm of the aqueous in reach, with the focus just in front of the lens where cells are counted
/**
 * As many cells as make the 1 mm by 1 mm beam hold what the grade says, at the focus where they are counted. The aqueous is cut into
 * equal blocks with one cell somewhere in each. That keeps the count near the grade wherever the beam lands, as pure chance would not.
 */
const cellField = (grade) => once(`cells${grade}`, () => {
  const rnd = seeded(61);
  const density = cellCount(grade) / COUNTED;
  if (!density) return [];
  const layers = Math.max(1, Math.round(AQUEOUS * Math.cbrt(density)));
  const side = Math.round(Math.sqrt((density * AQUEOUS * BOX.x * 2 * BOX.y * 2) / layers));
  const inside = () => 0.15 + rnd() * 0.7; // off the edges of its block, so two cells seldom overlap
  const list = [];
  for (let l = 0; l < layers; l++) {
    for (let i = 0; i < side * side; i++) {
      list.push({
        x: (((i % side) + inside()) / side * 2 - 1) * BOX.x, y: ((Math.floor(i / side) + inside()) / side * 2 - 1) * BOX.y, u: (l + inside()) / layers,
        r: 0.7 + rnd() * 0.6, a: 0.75 + rnd() * 0.25, w: rnd() * TAU,
      });
    }
  }
  return list;
});
const DRIFT = 0.06; // mm per second (UNSOURCED)

let still = null;
function clock(env) {
  if (Number.isFinite(env.time)) return env.time;
  if (still === null) still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
  return still.matches ? 0 : performance.now() / 1000;
}

function cells(k, p) {
  const { env, state, vm } = k;
  const c = k.layers.aqueous || k.layers.lens;
  const own = k.layers.aqueous ? 0 : vm.blurLens;
  const t = clock(env);
  const focus = focalDepth(state.focus);
  const halfW = state.slitWidth / 2;
  const halfH = state.slitHeight / 2;
  const dot = Math.max(0.6, 0.016 * k.s); // px: a cell is far smaller than the eye can size, so it reads as a point of light
  for (const q of cellField(p.grade)) {
    // Convection: up near the warm iris, down near the cooler cornea
    let y = q.y + (q.u - 0.45) * 2 * DRIFT * t;
    y = ((((y + BOX.y) % (BOX.y * 2)) + BOX.y * 2) % (BOX.y * 2)) - BOX.y;
    const x = q.x + Math.sin(t * 0.13 + q.w) * 0.08;
    const off = Math.hypot(x, y);
    if (off > EYE.irisRadius - 0.6) continue;
    const from = corneaBack(off) + 0.05;
    const to = off < EYE.pupilRadius ? lensFront(off) : irisDepth(off);
    const depth = from + (to - from) * q.u;
    const away = Math.abs(depth - focus);
    if (away > REACH) continue;
    const at = vm.local(x, y, depth);
    if (Math.abs(at.across) > halfW || Math.abs(at.along) > halfH) continue;
    // Each cell is as sharp as its own depth allows; the layer adds its share of blur later
    const blur = Math.max(0, blurAt(depth, state, env.size) - own);
    const r = dot * q.r + blur * 0.35;
    // It fades over the last bit instead of blinking out as the focus moves
    c.fillStyle = k.beam([250, 250, 240], q.a * Math.min(1, ((dot * q.r) / r) ** 0.9) * Math.min(1, (REACH - away) / 0.2));
    c.beginPath();
    c.arc(env.X(x), env.Y(y), r, 0, TAU);
    c.fill();
  }
}

/** Something that has settled at the bottom of the chamber, up to `height` mm above the lower limbus. It hides the iris behind it. */
function layerOf(k, height, { deep, pale, grain, uneven, streaks }) {
  const { env } = k;
  const R = EYE.irisRadius;
  const top = -R + height;
  const path = once(`layer${height.toFixed(2)},${uneven},${R}`, () => {
    const p2 = new Path2D();
    const rnd = seeded(41);
    p2.moveTo(-R, -R - 1);
    const N = 36;
    for (let i = 0; i <= N; i++) {
      const x = -R + (2 * R * i) / N;
      // Flat, a hair higher at the sides where it wets the wall, with small lumps
      p2.lineTo(x, top + 0.1 * Math.abs(x / R) ** 6 + Math.sin(i * 0.55 + 1) * uneven + (rnd() - 0.5) * uneven);
    }
    p2.lineTo(R, -R - 1);
    p2.closePath();
    return p2;
  });
  const depth = (y) => Math.min(k.iris(y), 3.4);
  const inside = (c, paint) => k.disc(c, R - 0.05, (cc) => k.mm(cc, 0, 0, 1, () => { cc.clip(path); paint(cc); }));
  // Over the pupil it hides the lens as well
  if (top > -EYE.pupilRadius) inside(k.layers.lens, (c) => k.over(c, 'destination-out', () => { c.fillStyle = 'rgba(0, 0, 0, 1)'; c.fill(path); }));
  const body = (c, colorOf) => {
    // Settled cells pack more tightly lower down
    const g = c.createLinearGradient(0, top, 0, -R);
    g.addColorStop(0, colorOf(pale));
    g.addColorStop(Math.min(0.9, 0.35 / Math.max(0.4, height)), colorOf(pale.map((v, i) => (v + deep[i]) / 2)));
    g.addColorStop(1, colorOf(deep));
    c.fillStyle = g;
    c.fill(path);
    c.save();
    c.translate(0, (top - R) / 2);
    c.scale(R, Math.max(0.3, height / 2));
    c.fillStyle = colorOf(grain, 0.16);
    c.fill(speckle(42, 260, 0.008, 0.05, 0.5));
    c.restore();
  };
  inside(k.layers.eye, (c) => k.over(c, 'source-over', () => body(c, (rgb, a = 1) => k.dim(rgb, a))));
  env.lit(k.layers.eye, depth, (cl) => inside(cl, (c) => k.over(c, 'source-over', () => body(c, (rgb, a = 1) => k.beam(rgb, a, 0.8)))));
  if (streaks) {
    // A little blood still hangs in the aqueous just above the level
    env.lit(k.layers.eye, depth, (cl) => k.disc(cl, R - 0.05, (c) => k.mm(c, 0, top, 1, () => {
      const g = c.createLinearGradient(0, 0, 0, 1.1);
      g.addColorStop(0, k.beam([120, 14, 8], 0.34));
      g.addColorStop(1, k.beam([120, 14, 8], 0));
      c.fillStyle = g;
      c.fillRect(-R, 0, 2 * R, 1.1);
    })));
  }
}

const hypopyon = (k, p) => layerOf(k, p.size, { deep: [226, 204, 164], pale: [242, 231, 204], grain: [255, 250, 226], uneven: 0.025 });
const hyphema = (k, p) => layerOf(k, hyphemaHeight(p), { deep: [58, 6, 5], pale: [172, 20, 13], grain: [104, 10, 7], uneven: 0.03, streaks: true });

// ---- lens ----------------------------------------------------------------------------------------------------------------------

/** Light bounced back from the retina: a red-orange pupil when the light is almost straight on. Normal in a healthy eye. */
function reflex(k) {
  const glow = redReflex(k.state);
  if (glow <= 0) return 0;
  const c = k.layers.lens;
  const { X, Y } = k.env;
  k.disc(c, EYE.pupilRadius, () => {
    const R = EYE.pupilRadius * k.s;
    const g = c.createRadialGradient(X(0), Y(0), R * 0.1, X(0), Y(0), R);
    g.addColorStop(0, k.beam([226, 104, 44], 0.82 * glow));
    g.addColorStop(0.75, k.beam([206, 82, 32], 0.78 * glow));
    g.addColorStop(1, k.beam([150, 48, 20], 0.7 * glow));
    c.fillStyle = g;
    c.fillRect(X(0) - R, Y(0) - R, 2 * R, 2 * R);
  });
  return glow;
}

function nuclear(k, p, glow) {
  const g = Math.max(0, Math.min(4, p.grade));
  if (!g) return;
  const colors = [[190, 196, 178], [204, 192, 132], [206, 170, 82], [188, 122, 44], [134, 70, 24]];
  const i = Math.floor(g);
  const j = Math.min(4, i + 1);
  const color = colors[i].map((v, n) => v + (colors[j][n] - v) * (g - i));
  const c = k.layers.lens;
  const mid = EYE.chamberDepth + EYE.lensThickness / 2;
  const half = 1.25;
  const R = 3.1;
  const curve = (y) => Math.sqrt(Math.max(0, 1 - (Math.hypot(k.vm.aimX, y) / R) ** 2));
  k.disc(c, EYE.pupilRadius, () => {
    if (glow) k.over(c, 'source-over', () => k.mm(c, 0, 0, 2.1, () => soft(c, blob(71, 0.03, 30), (a) => k.beam([112, 44, 18], a), 0.12 * g * glow, 0.3)));
    // The front half is brighter: a dense nucleus lets less light through to its back
    const n = 22;
    k.slab(c, (y) => mid - half * curve(y), (y) => mid + half * curve(y), n, ((slice) => (cc, part) => {
      const u = slice++ / n;
      const a = (0.34 + 0.13 * g) * (1 - u * (0.35 + 0.1 * g)) * (0.75 + 0.25 * Math.cos((u - 0.5) * 9));
      cc.fillStyle = k.beam(color, 1 - (1 - Math.min(0.95, a)) ** part);
      cc.fillRect(0, 0, k.env.size, k.env.size);
    })(0));
  });
}

/** Wedges with ragged sides, wide at the edge of the lens and pointed toward the middle. More of them low and to one side. */
const spokes = (grade) => once(`spokes${grade}`, () => {
  const rnd = seeded(83);
  const n = Math.round(7 + grade * 6);
  const path = new Path2D();
  const dots = new Path2D();
  for (let i = 0; i < n; i++) {
    const low = rnd() < 0.62;
    const a = low ? -0.95 + (rnd() - 0.5) * 2.5 : rnd() * TAU;
    const tip = Math.max(0.35, 2.7 - grade * 0.36 - rnd() * (0.6 + grade * 0.35));
    const wide = (0.018 + rnd() ** 2 * 0.13) * (0.8 + grade * 0.15);
    const bend = (rnd() - 0.5) * 0.12;
    const L = [];
    const Rr = [];
    const steps = 14;
    for (let q = 0; q <= steps; q++) {
      const u = q / steps;
      const r = 4.2 + (tip - 4.2) * u;
      const w = wide * (1 - u) ** 0.65 * (0.6 + rnd() * 0.8) + 0.006;
      const w2 = wide * (1 - u) ** 0.65 * (0.6 + rnd() * 0.8) + 0.006;
      const at = a + bend * u;
      L.push([Math.cos(at + w) * r, Math.sin(at + w) * r]);
      Rr.unshift([Math.cos(at - w2) * r, Math.sin(at - w2) * r]);
    }
    smooth(path, [...L, ...Rr]);
    for (let q = 0; q < 5; q++) {
      const r = tip - 0.25 + rnd() * 1.6;
      const at = a + (rnd() - 0.5) * 0.3;
      const d = 0.014 + rnd() * 0.03;
      dots.moveTo(Math.cos(at) * r + d, Math.sin(at) * r);
      dots.arc(Math.cos(at) * r, Math.sin(at) * r, d, 0, TAU);
    }
  }
  return { path, dots };
});

/** The nose side of the lens depends on the eye, so a lens sign may have to be mirrored. */
const mirrored = (c, side, paint) => { c.save(); c.scale(side, 1); paint(); c.restore(); };

function cortical(k, p, glow, side) {
  if (p.grade <= 0) return;
  const { path, dots } = spokes(p.grade);
  const c = k.layers.lens;
  k.disc(c, EYE.pupilRadius, () => {
    // Against the glow: dark shapes
    if (glow) {
      k.over(c, 'source-over', () => k.mm(c, 0, 0, 1, () => mirrored(c, side, () => {
        c.lineJoin = 'round';
        c.strokeStyle = k.beam([92, 28, 12], 0.35 * glow);
        c.lineWidth = 0.09;
        c.stroke(path);
        c.fillStyle = k.beam([54, 16, 9], 0.8 * glow);
        c.fill(path);
        c.fillStyle = k.beam([64, 20, 10], 0.6 * glow);
        c.fill(dots);
      })));
    }
    // In the beam: gray-white
    const front = (y) => lensFront(Math.hypot(k.vm.aimX, y)) + 0.1;
    const dim = glow ? 0.35 : 1;
    k.slab(c, front, (y) => front(y) + 0.6, 5, (cc, part) => k.mm(cc, 0, 0, 1, () => mirrored(cc, side, () => {
      cc.fillStyle = k.beam([222, 228, 226], 0.8 * part * dim);
      cc.fill(path);
      cc.fillStyle = k.beam([240, 244, 240], 0.6 * part * dim);
      cc.fill(dots);
    })));
  });
}

function psc(k, p, glow) {
  const c = k.layers.deep || k.layers.lens; // blurred by its own depth: with the front of the lens sharp, this is not
  const r = p.size / 2;
  const plaque = blob(91, 0.3, 50, 1.04);
  const grains = speckle(92, 260, 0.02, 0.085, 0.62);
  const bubbles = speckle(93, 26, 0.03, 0.08, 0.35);
  k.disc(c, EYE.pupilRadius, () => {
    if (glow) {
      k.over(c, 'source-over', () => k.mm(c, 0.1, -0.1, r, () => {
        soft(c, plaque, (a) => k.beam([84, 28, 13], a), 0.66 * glow, 0.35, 8);
        c.fillStyle = k.beam([40, 13, 8], 0.55 * glow);
        c.fill(grains);
        // Vacuoles: small clear bubbles with a dark rim
        c.strokeStyle = k.beam([48, 14, 8], 0.8 * glow);
        c.lineWidth = 0.025;
        c.stroke(bubbles);
        c.fillStyle = k.beam([222, 112, 52], 0.35 * glow);
        c.fill(bubbles);
      }));
    }
    const back = (y) => lensBackAt(Math.hypot(k.vm.aimX, y)) - 0.1; // just inside the back
    k.env.lit(c, back, (cc) => k.mm(cc, 0.1, -0.1, r, () => {
      soft(cc, plaque, (a) => k.beam([214, 204, 168], a), glow ? 0.2 : 0.6, 0.4, 8);
      cc.fillStyle = k.beam([244, 236, 206], glow ? 0.15 : 0.5);
      cc.fill(grains);
    }));
  });
}

// ---- conjunctiva ----------------------------------------------------------------------------------------------------------------

/** Vessels as filled ribbons. Ciliary: fine, straight, out from the limbus. Diffuse: wider and winding, all over the white. */
const vessels = (kind, grade) => once(`v${kind}${grade}`, () => {
  const deepOnes = kind === 'ciliary';
  const rnd = seeded(deepOnes ? 101 : 102);
  const path = new Path2D();
  const R = EYE.irisRadius;
  const grow = (x, y, dir, len, w, depth) => {
    const n = Math.max(4, Math.round(len / 0.16));
    const pts = [[x, y]];
    let d = dir;
    for (let i = 0; i < n; i++) {
      d += (rnd() - 0.5) * (deepOnes ? 0.4 : 1) + (dir - d) * 0.3;
      x += Math.cos(d) * (len / n);
      y += Math.sin(d) * (len / n);
      pts.push([x, y]);
      if (depth < 2 && rnd() < (deepOnes ? 0.09 : 0.13)) grow(x, y, d + (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.5), len * 0.45, w * 0.62, depth + 1);
    }
    ribbon(path, pts, w, w * 0.35, rnd);
  };
  if (deepOnes) {
    const n = Math.round(90 + 50 * grade);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (rnd() - 0.5) * 0.05;
      const r = R + 0.02 + rnd() * 0.25;
      grow(Math.cos(a) * r, Math.sin(a) * r, a + (rnd() - 0.5) * 0.3, 0.7 + rnd() * (0.9 + grade * 0.4), 0.035 + rnd() * 0.05, 0);
    }
  } else {
    for (let i = 0; i < 26 + 18 * grade; i++) {
      const a = rnd() * TAU;
      const r = 14.5 - rnd() * 2;
      grow(Math.cos(a) * r, Math.sin(a) * r * 0.55, a + Math.PI + (rnd() - 0.5) * 0.5, 4 + rnd() * 4, 0.06 + rnd() * 0.08, 0);
    }
  }
  return path;
});

function injection(k, p) {
  const g = Math.max(0, Math.min(4, p.grade));
  if (!g) return;
  const c = k.layers.eye;
  const R = EYE.irisRadius;
  const { X, Y } = k.env;
  c.save();
  // Only the white of the eye
  c.beginPath();
  c.rect(-1e4, -1e4, 2e4, 2e4);
  c.arc(X(0), Y(0), R * k.s, 0, TAU);
  c.clip('evenodd');
  k.over(c, 'multiply', () => k.mm(c, 0, 0, 1, () => {
    if (!p.diffuse) {
      // Red-violet, strongest at the limbus, gone about 3 mm out
      const band = c.createRadialGradient(0, 0, R, 0, 0, R + 2 + g * 0.5);
      const a = Math.min(0.85, 0.3 + g * 0.17);
      band.addColorStop(0, `rgba(206, 70, 88, ${a})`);
      band.addColorStop(0.35, `rgba(214, 92, 106, ${a * 0.72})`);
      band.addColorStop(1, 'rgba(224, 140, 150, 0)');
      c.fillStyle = band;
      c.fillRect(-20, -20, 40, 40);
      c.fillStyle = `rgba(150, 26, 52, ${0.45 + g * 0.14})`;
      c.fill(vessels('ciliary', g));
    } else {
      c.fillStyle = `rgba(236, 120, 108, ${0.12 + g * 0.1})`;
      c.fillRect(-20, -20, 40, 40);
      c.fillStyle = `rgba(190, 34, 30, ${0.45 + g * 0.12})`;
      c.fill(vessels('diffuse', g));
    }
  }));
  c.restore();
}

/** The wing: wide on the white of the eye, narrowing to a blunt tip on the cornea. Drawn for a nose on the viewer's right. */
const FAR = 15;
const wing = (reach) => once(`wing${reach}`, () => {
  const rnd = seeded(111);
  const tip = EYE.irisRadius - reach;
  // Blunt at the head, a slow flare on the cornea, wider on the white
  const halfAt = (x) => {
    const d = Math.max(0, x - tip);
    return 0.72 * Math.sqrt(1 - Math.exp(-d * 3.2)) + 0.2 * d + 0.012 * d * d;
  };
  const midAt = (x) => 0.12 + Math.sin((x - tip) * 0.35) * 0.12;
  const outline = [];
  const N = 40;
  const wave = (i, p) => 1 + 0.05 * Math.sin(i * 0.9 + p) + (rnd() - 0.5) * 0.06;
  for (let i = 0; i <= N; i++) { const x = tip + (FAR - tip) * (i / N) ** 1.5; outline.push([x, midAt(x) + halfAt(x) * wave(i, 0)]); }
  for (let i = N; i >= 1; i--) { const x = tip + (FAR - tip) * (i / N) ** 1.5; outline.push([x, midAt(x) - halfAt(x) * wave(i, 2)]); }
  const body = new Path2D();
  smooth(body, outline);
  const lines = new Path2D();
  const fine = new Path2D();
  for (let i = 0; i < 60; i++) {
    const big = i % 5 === 0;
    let v = (rnd() * 2 - 1) * 0.92;
    const start = big ? FAR : tip + reach + rnd() * 6;
    const end = tip + 0.4 + rnd() ** 1.3 * (reach + (big ? 0.2 : 1.5));
    if (start - end < 0.8) continue;
    const pts = [];
    const steps = Math.round((start - end) / 0.22);
    let drift = 0;
    for (let q = 0; q <= steps; q++) {
      const x = start + ((end - start) * q) / steps;
      // It winds on the white and pulls straight as it nears the head
      const loose = Math.max(0.12, Math.min(1, (x - EYE.irisRadius + 0.5) / 4));
      drift = drift * 0.86 + (rnd() - 0.5) * 0.09 * loose;
      v = Math.max(-0.96, Math.min(0.96, v + drift));
      pts.push([x, midAt(x) + v * halfAt(x)]);
    }
    ribbon(big ? lines : fine, pts, big ? 0.1 : 0.045, big ? 0.03 : 0.014, rnd);
  }
  return { body, lines, fine, tip };
});

function pterygium(k, p, glow, side) {
  const { body, lines, fine, tip } = wing(p.size);
  const { eye, lens, cornea } = k.layers;
  const flip = (c, paint) => k.mm(c, 0, 0, 1, () => mirrored(c, side, () => paint(c)));
  // Along its length: gray thin head, fleshy body, then it melts into the conjunctiva
  const along = (c, stops) => {
    const g = c.createLinearGradient(tip, 0, FAR, 0);
    for (const [at, color] of stops) g.addColorStop(at, color);
    return g;
  };
  const black = (a) => `rgba(0, 0, 0, ${a})`;
  const edges = (c, style) => {
    c.fillStyle = style;
    c.fill(body);
    c.strokeStyle = style;
    c.lineJoin = 'round';
    for (const w of [0.08, 0.18]) { c.globalAlpha = 0.35; c.lineWidth = w; c.stroke(body); }
    c.globalAlpha = 1;
  };
  // The tissue is nearly opaque: it hides what lies behind it, and is itself sharp at the depth of the cornea
  for (const c of [eye, lens]) k.over(c, 'source-over', () => flip(c, () => edges(c, along(c, [[0, black(0.45)], [0.12, black(0.72)], [0.45, black(0.65)], [0.7, black(0)]]))));
  const paint = (c, color) => k.over(c, 'source-over', () => flip(c, () => {
    edges(c, along(c, [[0, color([168, 164, 156], 0.5)], [0.07, color([190, 168, 156], 0.8)], [0.2, color([206, 146, 134], 0.92)], [0.45, color([208, 150, 138], 0.8)], [0.7, color([208, 160, 148], 0)]]));
    c.save();
    c.clip(body);
    c.fillStyle = color([232, 204, 190], 0.22);
    c.save();
    c.translate(7, 0.1);
    c.scale(4, 2.2);
    c.fill(speckle(113, 120, 0.01, 0.06));
    c.restore();
    c.fillStyle = along(c, [[0, color([170, 56, 50], 0.45)], [0.5, color([170, 56, 50], 0.6)], [0.9, color([170, 56, 50], 0)]]);
    c.fill(fine);
    c.fillStyle = along(c, [[0, color([150, 30, 30], 0.6)], [0.5, color([150, 30, 30], 0.8)], [0.95, color([150, 30, 30], 0.1)]]);
    c.fill(lines);
    c.restore();
  }));
  paint(cornea, (rgb, a) => k.dim(rgb, a));
  k.env.lit(cornea, (y) => Math.min(k.front(y), EYE.limbusDepth), (cl) => {
    paint(cl, (rgb, a) => k.beam(rgb, a, 0.8));
    // The iron line in the surface cells just ahead of the tip. It takes light away, so it is cut out of the haze first
    const line = (style) => flip(cl, () => {
      cl.strokeStyle = style;
      cl.lineWidth = 0.09;
      cl.lineCap = 'round';
      cl.beginPath();
      cl.moveTo(tip + 0.1, 0.92);
      cl.quadraticCurveTo(tip - 0.42, 0.12, tip + 0.1, -0.68);
      cl.stroke();
    });
    k.over(cl, 'destination-out', () => line(black(0.7)));
    k.over(cl, 'source-over', () => line(k.beam([104, 70, 34], 0.55)));
  });
}

// ---- all together -----------------------------------------------------------------------------------------------------------------

const PAINT = { injection, hyphema, hypopyon, nuclear, cortical, psc, flare, cells, kp, ulcer, abrasion, dendrite, foreignBody, pterygium, narrowAngle: null };
const ORDER = Object.keys(PAINT); // back to front

/** A painter for view2d's setPainter hook. Everything is drawn in the 'light' phase, over the beam, so solid tissue can hide it. */
export function createPainter(list = []) {
  const items = list
    .map((f) => ({ id: f.id, p: paramsOf(f.id, f) }))
    .filter((f) => PAINT[f.id])
    .sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  return (phase, env) => {
    if (phase !== 'light') return;
    const k = kit(env);
    const side = nasalSide(env.flags);
    clearMedia(k);
    const glow = reflex(k);
    for (const { id, p } of items) PAINT[id](k, p, glow, side);
  };
}
