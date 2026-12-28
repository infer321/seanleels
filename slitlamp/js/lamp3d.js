// The 3D slit lamp. Units are centimeters. The front of the eye is at the origin, the patient is toward -z, the examiner
// toward +z, and up is +y. Layout follows the Haag-Streit BM 900 and BQ 900 instructions for use: lamp housing at the top of the
// light tower, slit length knob and filter lever under it, mirror at eye level, slit width knobs low on the arm, a
// five-step magnification drum on the microscope, and one joystick on the base. Brightness is not on the lamp itself: the BM 900
// manual names "the knob on the power supply which adjusts the intensity of the slit illumination", and the BQ 900 manual lists
// an illumination control fitted in or on the table, with a knob marked 1 to 10. Here it sits on the table by the examiner's hand.
import * as T from '../vendor/three.min.js';
import { EYE, LIMITS, MAG_STEPS, FILTERS, focalDepth, focusLean, lightGain } from './optics.js';

const RAD = Math.PI / 180;
const MIRROR = 9.6; // distance from the eye to the mirror
const frac = (key, v) => (v - LIMITS[key].min) / (LIMITS[key].max - LIMITS[key].min);
const widthFrac = (w) => Math.log(w / LIMITS.slitWidth.min) / Math.log(LIMITS.slitWidth.max / LIMITS.slitWidth.min);

// How far each part turns over its whole range
export const TURN = {
  width: (w) => (widthFrac(w) - 0.5) * 300 * RAD,
  height: (h) => (frac('slitHeight', h) - 0.5) * 270 * RAD,
  mag: (i) => i * 72 * RAD,
  filter: (i) => (i - 1.5) * 24 * RAD,
  brightness: (b) => (frac('brightness', b) - 0.5) * 270 * RAD,
  swivel: (deg) => deg * RAD,
  incline: (deg) => deg * RAD,
  tilt: (focus) => focusLean(focus) * 20 * RAD,
  side: (mm) => -(mm / LIMITS.aimX.max) * 20 * RAD,
  twist: (mm) => -(mm / LIMITS.aimY.max) * 270 * RAD,
};

const BRIGHT = { x: 25.5, z: 25 }; // where the brightness control stands on the table

const PAINT = 0xbfbcb1;

function materials() {
  const std = (color, roughness, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
  return {
    paint: new T.MeshPhysicalMaterial({ color: PAINT, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.28 }),
    black: std(0x1c1d20, 0.48),
    rubber: std(0x101113, 0.88),
    steel: std(0xb9bcc0, 0.26, 1),
    dull: std(0x7c7f84, 0.45, 0.9),
    table: std(0x37342f, 0.72),
    cream: std(0xc9c4b7, 0.6),
    glass: new T.MeshPhysicalMaterial({ color: 0x223040, roughness: 0.05, metalness: 0, clearcoat: 1 }),
    line: std(0xf4f2ea, 0.6),
  };
}

const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
};
const box = (w, h, d, mat, x, y, z, r = 0.35) => mesh(new T.RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat, x, y, z);

/** A turned part: `pts` are [radius, height] pairs, spun around y. */
const turned = (pts, mat, x, y, z, seg = 56) => mesh(new T.LatheGeometry(pts.map(([r, h]) => new T.Vector2(r, h)), seg), mat, x, y, z);

/** A cylinder with softened edges, standing on y = 0. */
const drum = (r, h, mat, x, y, z, b = 0.18) => turned([[0, 0], [r - b, 0], [r - b * 0.3, b * 0.3], [r, b], [r, h - b], [r - b * 0.3, h - b * 0.3], [r - b, h], [0, h]], mat, x, y, z);

/** A knurled knob, standing on y = 0. */
function knob(r, h, mats, teeth = 40) {
  const s = new T.Shape();
  const N = teeth * 6;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const rr = r - 0.07 + 0.07 * Math.min(1, Math.max(-1, Math.cos(a * teeth) * 1.8));
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
  }
  const geo = new T.ExtrudeGeometry(s, { depth: h - 0.24, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.12, bevelSegments: 3, curveSegments: 1 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.12, 0);
  const g = new T.Group();
  g.add(mesh(geo, mats.black));
  g.add(drum(r * 0.72, 0.1, mats.dull, 0, h - 0.02, 0, 0.04));
  // The index line shows how far the knob has turned
  g.add(box(0.14, 0.06, r * 0.62, mats.line, 0, h + 0.1, r * 0.36, 0.02));
  g.add(box(0.14, h * 0.6, 0.06, mats.line, 0, h / 2, r + 0.03, 0.02));
  return g;
}

/** Text and tick marks, drawn once onto a texture. */
function engraved(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const tube = (pts, r, mat, seg = 64) => mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), seg, r, 12), mat);

function buildRoom(m) {
  const g = new T.Group();
  g.add(box(64, 1.6, 46, m.table, 3, -34.2, 9, 0.7));
  // Rail covers, fixed to the table: the wheels run inside them
  for (const x of [-16, 16]) g.add(box(5.4, 2.6, 26, m.paint, x, -32.1, 11, 0.8));

  // Illumination control on the table: a small box with a knob, 1 to 10
  const [cx, cy, cz] = [BRIGHT.x, -33.4, BRIGHT.z];
  g.add(box(7.4, 2.6, 7.4, m.paint, cx, cy + 1.3, cz, 0.6));
  const dial = mesh(
    new T.CircleGeometry(3.1, 64),
    new T.MeshStandardMaterial({
      roughness: 0.5,
      map: engraved(512, 512, (c, w) => {
        c.fillStyle = '#1c1d20';
        c.fillRect(0, 0, w, w);
        c.translate(w / 2, w / 2);
        c.fillStyle = '#f4f2ea';
        c.font = '600 46px "IBM Plex Sans", system-ui, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        // Drawn as seen from above by the examiner; the far side of the table is up
        for (let i = 1; i <= 10; i++) {
          const a = -TURN.brightness(i / 10);
          c.fillText(String(i), -Math.sin(a) * w * 0.4, -Math.cos(a) * w * 0.4);
        }
      }),
    }),
    cx, cy + 2.62, cz,
  );
  dial.rotation.x = -Math.PI / 2;
  g.add(dial);
  const spin = new T.Group();
  spin.userData.control = 'brightness';
  const k = knob(1.75, 1.9, m, 36);
  k.rotation.y = Math.PI; // its line points away from the examiner at the middle of its travel
  spin.add(k);
  spin.position.set(cx, cy + 2.64, cz);
  g.add(spin);
  return { room: g, bright: spin };
}

const MID = 3.2; // from the eye to the middle of the face: half of a distance between the pupils of 64 mm (UNSOURCED)

function buildHeadrest(m) {
  const g = new T.Group();
  // Built for the patient's right eye: the middle of the face is to the examiner's right of it. `setEye` moves it across
  const mid = MID;
  const L = mid - 13.6;
  const R = mid + 13.6;
  for (const x of [L, R]) {
    g.add(turned([[0.85, 0], [0.85, 48], [0.6, 48.5], [0, 48.6]], m.steel, x, -33.4, -5));
    g.add(box(3.6, 3, 4.6, m.black, x, -32.2, -5, 0.5));
    // Eye-level mark: the outer corner of the patient's eye lines up with it
    g.add(drum(0.9, 0.35, m.black, x, -0.18, -5, 0.05));
    g.add(box(1.9, 2.2, 1.9, m.black, x, 9, -5, 0.3));
  }
  // Forehead band
  const band = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    band.push([L + (R - L) * u, 9, -5 - Math.sin(u * Math.PI) * 4.6]);
  }
  const strap = tube(band, 1, m.rubber, 60);
  strap.scale.y = 1.5;
  strap.position.y = 9 - 13.5;
  g.add(strap);
  // Chin rest on its crossbar, with the height screw
  g.add(box(R - L, 1.5, 1.5, m.paint, mid, -13.6, -5, 0.4));
  for (const x of [L, R]) g.add(box(2.6, 2.6, 2.6, m.black, x, -13.6, -5, 0.4));
  g.add(drum(0.9, 2.6, m.steel, mid, -13, -5));
  const cup = turned([[0, 0], [2.6, 0], [3.5, 0.5], [4, 1.5], [3.8, 1.6], [3.2, 0.9], [2.4, 0.55], [0, 0.5]], m.cream, mid, -10.6, -5);
  cup.scale.z = 0.72;
  g.add(cup);
  const screw = knob(1.2, 1.4, m, 24);
  screw.rotation.z = Math.PI / 2;
  screw.position.set(L - 1.3, -13.6, -5);
  g.add(screw);
  // The bracket that carries the practice eye runs between the uprights
  g.add(box(27.2, 0.8, 0.6, m.dull, mid, 0, -5, 0.2));
  return g;
}

function buildEye(m) {
  const g = new T.Group();
  // Practice eye, held by the bracket on the headrest
  const post = drum(0.7, 2.2, m.dull, 0, 0, -5.6, 0.1);
  post.rotation.x = Math.PI / 2;
  g.add(post);
  const holder = turned([[0, 0], [1.5, 0], [1.62, 0.3], [1.62, 1.75], [1.5, 1.9], [1.32, 1.9], [1.24, 1.7], [1.24, 0.5]], m.black, 0, 0, -3.1);
  holder.rotation.x = Math.PI / 2;
  g.add(holder);

  const limbus = EYE.irisRadius / 10;
  const rc = EYE.corneaRadiusFront / 10;
  const depth = rc - Math.sqrt(rc * rc - limbus * limbus);
  const globe = 1.2;
  const center = -depth - Math.sqrt(globe * globe - limbus * limbus);
  const white = mesh(new T.SphereGeometry(globe, 64, 48, 0, Math.PI * 2, Math.asin(limbus / globe)), new T.MeshStandardMaterial({ color: 0xd8d2c6, roughness: 0.32 }), 0, 0, center);
  white.rotation.x = Math.PI / 2;
  g.add(white);
  const iris = mesh(
    new T.CircleGeometry(limbus * 1.02, 64),
    new T.MeshStandardMaterial({
      roughness: 0.6,
      map: engraved(256, 256, (c, w) => {
        const o = w / 2;
        c.fillStyle = '#17100b';
        c.fillRect(0, 0, w, w);
        c.translate(o, o);
        for (let i = 0; i < 260; i++) {
          const a = (i / 260) * Math.PI * 2;
          const k = Math.abs(Math.sin(i * 12.9898));
          c.strokeStyle = `rgb(${96 + k * 50}, ${62 + k * 34}, ${38 + k * 20})`;
          c.lineWidth = 1.6;
          c.beginPath();
          c.moveTo(Math.cos(a) * o * 0.33, Math.sin(a) * o * 0.33);
          c.lineTo(Math.cos(a) * o * (0.86 + k * 0.08), Math.sin(a) * o * (0.86 + k * 0.08));
          c.stroke();
        }
        c.fillStyle = '#050505';
        c.beginPath();
        c.arc(0, 0, o * 0.34, 0, Math.PI * 2);
        c.fill();
      }),
    }),
    0, 0, -depth + 0.012,
  );
  g.add(iris);
  const cap = mesh(
    new T.SphereGeometry(rc, 48, 24, 0, Math.PI * 2, 0, Math.asin(limbus / rc)),
    new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.12, clearcoat: 1 }),
    0, 0, -rc,
  );
  cap.rotation.x = Math.PI / 2;
  cap.castShadow = false;
  g.add(cap);
  return g;
}

/** The part of the lamp that slides with the joystick. Returns its groups and the parts that move on their own. */
function buildLamp(m) {
  const base = new T.Group();
  const lift = new T.Group();
  const lightArm = new T.Group();
  const scopeArm = new T.Group();
  base.add(lift);
  lift.add(lightArm, scopeArm);
  const parts = {};
  const tag = (o, control) => {
    o.userData.control = control;
    return o;
  };

  // Base, axle and wheels
  base.add(box(13, 4, 32, m.paint, 0, -29.2, 11.5, 1.1));
  base.add(box(13.6, 0.7, 32.6, m.black, 0, -31.3, 11.5, 0.3));
  const axle = turned([[0.55, -19.5], [0.55, 19.5]], m.steel, 0, -31.2, 10);
  axle.rotation.z = Math.PI / 2;
  base.add(axle);
  parts.wheels = [];
  for (const x of [-19.6, 18.6]) {
    const w = knob(1.6, 1, m, 30);
    const spin = new T.Group();
    w.rotation.z = -Math.PI / 2;
    spin.add(w);
    spin.position.set(x, -31.2, 10);
    base.add(spin);
    parts.wheels.push(spin);
  }

  // Joystick: tilts at its ball joint, twists to raise the arms
  const JOY = [0, -27.2, 24.2];
  // The boot under it takes the hand too: the stick itself is a small target from the whole-lamp view
  base.add(tag(turned([[3, 0], [2.95, 0.4], [2.5, 0.55], [2.3, 0.95], [1.9, 1.1], [1.7, 1.5], [1.3, 1.65], [1.1, 2.1], [0, 2.2]], m.rubber, ...JOY), 'joystick'));
  const stick = tag(new T.Group(), 'joystick');
  stick.position.set(...JOY);
  stick.add(turned([[0.5, 0], [0.5, 4.2]], m.steel));
  stick.add(turned([[0, 3.6], [0.95, 3.6], [1.25, 4], [1.05, 5.2], [1.12, 7], [1.42, 8.4], [1.4, 9], [1.1, 9.4], [0, 9.5]], m.black));
  const ring = tag(knob(1.62, 1.3, m, 32), 'twist');
  ring.position.y = 8.6;
  stick.add(ring);
  base.add(stick);
  parts.stick = stick;
  parts.ring = ring;

  // Column on the pivot axis, straight below the eye. Both arms turn about it
  base.add(drum(3.4, 4, m.paint, 0, -27.8, 0, 0.4));
  lift.add(drum(2.1, 14, m.steel, 0, -29, 0, 0.2));
  const dial = mesh(new T.CylinderGeometry(4.3, 4.3, 0.7, 72), [
    new T.MeshStandardMaterial({
      roughness: 0.5,
      map: engraved(2048, 64, (c, w, h) => {
        c.fillStyle = '#1c1d20';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#f4f2ea';
        for (let d = 0; d < 360; d += 5) c.fillRect((d / 360) * w - 1.5, 0, 3, d % 30 ? h * 0.45 : h * 0.85);
      }),
    }),
    m.black, m.black,
  ], 0, -18.9, 0);
  lift.add(dial);

  // Light arm, built pointing at the examiner and turned from there
  const arm = tag(lightArm, 'angle');
  arm.add(drum(3.2, 2.4, m.paint, 0, -18.4, 0, 0.3));
  arm.add(box(3, 2, 12.4, m.paint, 0, -17.2, 6.4, 0.6));
  arm.add(box(4.6, 4.6, 4.2, m.paint, 0, -16.2, 12.4, 0.8));
  arm.add(box(0.12, 0.5, 0.1, m.line, 0, -18.1, 3.3, 0.02));
  parts.widthKnobs = [];
  for (const side of [-1, 1]) {
    const k = knob(1.75, 1.7, m);
    const spin = tag(new T.Group(), 'width');
    k.rotation.z = -side * Math.PI / 2;
    spin.add(k);
    spin.position.set(side * 2.35, -16.2, 12.4);
    arm.add(spin);
    parts.widthKnobs.push(spin);
  }
  const bolt = (parent, x, y, z, rx = 0, rz = 0) => {
    const b = drum(0.34, 0.22, m.steel, x, y, z, 0.06);
    const hole = drum(0.17, 0.03, m.rubber, 0, 0.21, 0, 0.005);
    b.add(hole);
    b.rotation.set(rx, 0, rz);
    parent.add(b);
  };
  for (const x of [-2.2, 2.2]) bolt(arm, x, 7.35, 13.2 - 0.5);
  for (const z of [3.2, 9]) bolt(arm, 0, -16.25, z);
  for (const [x, z] of [[-5.2, -2.6], [5.2, -2.6], [-5.2, 25.6], [5.2, 25.6]]) bolt(base, x, -27.25, z);
  for (const y of [-19, -7.4]) for (const x of [-1, 1]) bolt(scopeArm, x, y, 20.35, Math.PI / 2);
  // Two thin rods carry the tower, so the microscope can look between them
  for (const x of [-2.2, 2.2]) arm.add(turned([[0.42, -14.2], [0.42, 6]], m.steel, x, 0, 12.6));
  arm.add(box(6, 1.6, 5.4, m.paint, 0, 6.6, 11.4, 0.5));
  // Projection lens and mirror
  arm.add(turned([[0, 3.2], [1.25, 3.2], [1.4, 3.4], [1.4, 4], [1.75, 4.3], [1.75, 6]], m.black, 0, 0, MIRROR));
  arm.add(box(0.3, 4, 0.3, m.dull, 0, 2.1, MIRROR + 0.95, 0.08));
  const mirror = box(1, 2.5, 0.22, m.steel, 0, 0, MIRROR, 0.05);
  mirror.rotation.x = -Math.PI / 4;
  arm.add(mirror);
  const back = box(1.15, 2.7, 0.2, m.black, 0, -0.12, MIRROR + 0.14, 0.05);
  back.rotation.x = -Math.PI / 4;
  arm.add(back);
  // Slit head, with the length scale and its knob
  arm.add(drum(2.5, 5.2, m.paint, 0, 6.7, MIRROR, 0.35));
  const scale = mesh(new T.CylinderGeometry(2.72, 2.72, 1.3, 72, 1), [
    new T.MeshStandardMaterial({
      roughness: 0.5,
      map: engraved(1024, 80, (c, w, h) => {
        c.fillStyle = '#1c1d20';
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#f4f2ea';
        c.font = '600 44px "IBM Plex Sans", system-ui, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        for (let i = 1; i <= 8; i++) c.fillText(String(i), ((i - 0.5) / 12) * w, h * 0.56);
      }),
    }),
    m.black, m.black,
  ], 0, 12.5, MIRROR);
  arm.add(scale);
  parts.scale = scale;
  arm.add(box(0.14, 0.7, 0.1, m.line, 0, 11.45, MIRROR + 2.52, 0.02));
  const len = tag(new T.Group(), 'height');
  const lk = knob(1.25, 1.9, m, 30);
  lk.rotation.x = Math.PI / 2;
  len.add(lk);
  len.position.set(0, 9.2, MIRROR + 2.7);
  arm.add(len, (() => { const c = drum(0.6, 0.6, m.steel, 0, 9.2, MIRROR + 2.3, 0.05); c.rotation.x = Math.PI / 2; return c; })());
  parts.length = len;
  // Filter lever in its slot
  arm.add(drum(2.6, 1.5, m.black, 0, 13.2, MIRROR, 0.15));
  const lever = tag(new T.Group(), 'filter');
  const bar = turned([[0.24, 2.4], [0.2, 4.6]], m.steel);
  bar.rotation.x = Math.PI / 2;
  const tip = mesh(new T.SphereGeometry(0.62, 32, 24), m.black, 0, 0, 4.9);
  lever.add(bar, tip);
  lever.position.set(0, 13.95, MIRROR);
  arm.add(lever);
  parts.lever = lever;
  // The collar that turns the slit, with a white tick so the turn can be seen
  const swivel = tag(new T.Group(), 'swivel');
  swivel.add(drum(3, 0.7, m.steel, 0, 0, 0, 0.1), box(0.3, 0.72, 0.2, m.line, 0, 0, 3, 0.03));
  swivel.position.set(0, 15.75, MIRROR);
  arm.add(swivel);
  parts.swivel = swivel;
  // The peg that tips the light
  const incline = tag(new T.Group(), 'incline');
  incline.add(turned([[0.26, 0], [0.22, 2.2]], m.steel), mesh(new T.SphereGeometry(0.55, 24, 16), m.black, 0, 2.5, 0));
  incline.position.set(-2.4, -16.4, 3.4);
  arm.add(incline);
  parts.incline = incline;
  // Lamp housing with cooling fins
  arm.add(drum(2.7, 1.6, m.paint, 0, 14.7, MIRROR, 0.25));
  for (let i = 0; i < 7; i++) arm.add(drum(i % 2 ? 2.35 : 2.8, 0.52, m.black, 0, 16.2 + i * 0.5, MIRROR, 0.1));
  arm.add(turned([[2.8, 19.7], [2.8, 20.6], [2.5, 21.2], [1.8, 21.6], [0, 21.75]], m.paint, 0, 0, MIRROR));
  arm.add(tube([[0, 21.4, MIRROR], [-0.6, 22.9, MIRROR], [-2.4, 23, MIRROR - 0.2], [-4, 19, MIRROR], [-3.9, 8, MIRROR + 1], [-3.5, -4, MIRROR + 2], [-3.2, -13, MIRROR + 2.6], [-2, -15.2, MIRROR + 2.8]], 0.24, m.rubber));

  // Microscope arm
  scopeArm.add(drum(3.2, 2.2, m.paint, 0, -21.6, 0, 0.3));
  scopeArm.add(box(3.4, 2, 19, m.paint, 0, -20.6, 9.6, 0.6));
  scopeArm.add(box(3.4, 15.8, 2.8, m.paint, 0, -13.4, 19, 0.7));
  scopeArm.add(box(5.6, 1.6, 6.4, m.black, 0, -5, 19, 0.4));
  scopeArm.add(box(7.4, 7.4, 8.4, m.paint, 0, -0.4, 19.4, 1.3));
  const nose = turned([[0, 0], [2.5, 0], [2.75, 0.3], [2.75, 1.5], [2.35, 1.7], [2.2, 0.9], [0, 0.85]], m.black, 0, 0, 14.6);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = 15.4;
  scopeArm.add(nose);
  const lensGlass = mesh(new T.CircleGeometry(2.2, 48), m.glass, 0, 0, 14.4);
  lensGlass.rotation.y = Math.PI;
  scopeArm.add(lensGlass);
  // Magnification drum: the numbers turn past a fixed mark
  const mag = tag(new T.Group(), 'mag');
  // The two ends face opposite ways, so their numbers run in opposite orders
  const face = (side) => engraved(256, 256, (c, w) => {
    c.fillStyle = '#1c1d20';
    c.fillRect(0, 0, w, w);
    c.translate(w / 2, w / 2);
    c.fillStyle = '#f4f2ea';
    c.font = '600 44px "IBM Plex Sans", system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    MAG_STEPS.forEach((n, i) => {
      c.save();
      c.rotate(-side * i * 72 * RAD);
      c.fillText(String(n), 0, -w * 0.33);
      c.restore();
    });
  });
  for (const side of [-1, 1]) {
    const k = knob(2.2, 1.7, m, 44);
    k.children[1].visible = k.children[2].visible = k.children[3].visible = false;
    k.rotation.z = -side * Math.PI / 2;
    k.position.x = side * 3.75;
    mag.add(k);
    const cap = mesh(new T.CircleGeometry(1.95, 48), new T.MeshStandardMaterial({ map: face(side), roughness: 0.5 }), side * 5.48, 0, 0);
    cap.rotation.y = side * Math.PI / 2;
    mag.add(cap);
  }
  mag.position.set(0, 0.2, 19);
  scopeArm.add(mag);
  for (const side of [-1, 1]) scopeArm.add(box(0.06, 0.8, 0.18, m.black, side * 3.72, 2.75, 19, 0.02));
  parts.mag = mag;
  // Prism housing and eyepieces
  scopeArm.add(box(8.6, 4.6, 3.8, m.black, 0, 0, 25, 0.9));
  for (const x of [-3.1, 3.1]) {
    const e = turned([[1.7, 0], [1.7, 1.2], [1.5, 1.4], [1.5, 3.4], [1.62, 3.5], [1.62, 4.3], [1.5, 4.4], [1.62, 5], [2.05, 6.3], [1.95, 6.4], [1.4, 5.3], [0, 5.2]], m.black, x, 0, 26.7);
    e.rotation.x = Math.PI / 2;
    scopeArm.add(e);
    const collar = turned([[1.64, 0], [1.68, 0.1], [1.68, 0.5], [1.64, 0.6]], m.steel, x, 0, 29);
    collar.rotation.x = Math.PI / 2;
    scopeArm.add(collar);
  }
  return { base, lift, lightArm, scopeArm, parts };
}

const PLACES = {
  seat: { at: [-62, 34, 112], to: [4.6, -6.2, 8], fov: 26 },
  eye: { at: [22, 24, 26], to: [-0.6, 0, 1], fov: 15 },
  above: { at: [0, 120, 40], to: [0, -10, 9], fov: 22 },
};

/**
 * Builds the lamp inside `host`. Throws if WebGL can't start.
 * `onRender` runs after each drawing, so the page can keep its markers on the parts.
 */
export function createLamp3D(canvas, { reduced, onRender }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  const pm = new T.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  pm.dispose();
  const key = new T.DirectionalLight(0xfff1dc, 1.7);
  key.position.set(22, 46, 38);
  key.target.position.set(0, -12, 8);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 10, far: 110 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.05;
  key.shadow.radius = 5;
  const rim = new T.DirectionalLight(0xa9c0dd, 1.1);
  rim.position.set(-34, 18, -24);
  scene.add(key, key.target, rim);

  const m = materials();
  const { base, lift, lightArm, parts } = buildLamp(m);
  const { room, bright } = buildRoom(m);
  const headrest = buildHeadrest(m);
  scene.add(room, headrest, buildEye(m), base);
  parts.bright = bright;

  // The beam: a thin wedge of lit air, and the bright patch where it lands on the eye
  const air = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ transparent: true, opacity: 0.14, vertexColors: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
  air.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(8 * 3), 3));
  // Brightest at the slit's focus, fainter toward the mirror
  air.geometry.setAttribute('color', new T.BufferAttribute(new Float32Array([...Array(12).fill(0.35), ...Array(12).fill(1)]), 3));
  air.geometry.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  air.frustumCulled = false;
  const NU = 10;
  const NV = 24;
  const patch = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
  patch.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array((NU + 1) * (NV + 1) * 3), 3));
  patch.geometry.setIndex(new T.BufferAttribute(new Uint16Array(NU * NV * 6), 1));
  const lit = new Uint8Array((NU + 1) * (NV + 1));
  patch.frustumCulled = false;
  scene.add(air, patch);

  // Where the page puts its markers
  const spot = (parent, x, y, z) => {
    const o = new T.Object3D();
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const spots = {
    joystick: spot(parts.stick, 0, 4.6, 1.1),
    twist: spot(parts.stick, 0, 9.2, 1.75),
    angle: spot(lightArm, 2.2, -7, 12.6),
    width: spot(lightArm, 4.1, -16.2, 12.4),
    height: spot(lightArm, 1.25, 9.2, MIRROR + 4),
    swivel: spot(parts.swivel, -2.1, 0, 2.3),
    incline: spot(parts.incline, 0, 2.5, 0.6),
    filter: spot(parts.lever, 0, 0, 5.4),
    mag: spot(parts.mag.parent, 5.5, 0.2, 19),
    brightness: spot(room, BRIGHT.x, -30, BRIGHT.z + 1.8),
  };

  const camera = new T.PerspectiveCamera(30, 1, 1, 300);
  const cam = { at: new T.Vector3(...PLACES.seat.at), to: new T.Vector3(...PLACES.seat.to), fov: PLACES.seat.fov };
  let last = null;
  let dye = false;
  let place = 'seat';
  let w = 0;
  let h = 0;

  function aimCamera() {
    camera.aspect = w / h;
    // Keep the whole lamp in frame when the panel is narrow
    const need = place === 'eye' ? 1 : place === 'seat' ? 1 : 1.12;
    const t = Math.tan((cam.fov * RAD) / 2) * Math.max(1, need / camera.aspect);
    camera.fov = (2 * Math.atan(t)) / RAD;
    camera.position.copy(cam.at);
    camera.lookAt(cam.to);
    camera.updateProjectionMatrix();
  }

  const RC = EYE.corneaRadiusFront / 10;
  const LIMB = EYE.irisRadius / 10;
  const GLOBE = 1.2;
  const LD = RC - Math.sqrt(RC * RC - LIMB * LIMB);
  const GZ = -LD - Math.sqrt(GLOBE * GLOBE - LIMB * LIMB);
  const hit = new T.Vector3();
  // Where a ray first meets a sphere centered on the z axis
  function sphere(p, d, z, r) {
    const oz = p.z - z;
    const b = p.x * d.x + p.y * d.y + oz * d.z;
    const c = p.x * p.x + p.y * p.y + oz * oz - r * r;
    const q = b * b - c;
    return q < 0 ? null : hit.copy(p).addScaledVector(d, -b - Math.sqrt(q));
  }

  function pose(state) {
    last = state;
    // 1 mm on the joystick is 1 mm here too: the travel is drawn at true scale
    const x = state.aimX / 10;
    const y = state.aimY / 10;
    const z = -focalDepth(state.focus) / 10;
    base.position.set(x, 0, z);
    lift.position.y = y;
    parts.stick.rotation.set(TURN.tilt(state.focus), 0, TURN.side(state.aimX));
    parts.ring.rotation.y = TURN.twist(state.aimY);
    for (const wheel of parts.wheels) wheel.rotation.x = z / 1.6;
    const a = state.illumAngle * RAD;
    lightArm.rotation.y = -a;
    for (const k of parts.widthKnobs) k.rotation.x = -TURN.width(state.slitWidth);
    parts.length.rotation.z = -TURN.height(state.slitHeight);
    parts.scale.rotation.y = -((state.slitHeight - 0.5) / 12) * Math.PI * 2;
    parts.lever.rotation.y = TURN.filter(state.filter);
    parts.swivel.rotation.y = TURN.swivel(state.slitTurn);
    parts.incline.rotation.x = TURN.incline(state.slitTilt);
    parts.mag.rotation.x = -TURN.mag(state.magIndex);
    parts.bright.rotation.y = -TURN.brightness(state.brightness);

    // Beam
    const i = Math.floor(state.filter);
    const mix = FILTERS[i].tint.map((v, n) => v + (FILTERS[Math.min(i + 1, FILTERS.length - 1)].tint[n] - v) * (state.filter - i));
    const gain = lightGain(state.brightness);
    air.material.color.setRGB(gain * mix[0], 0.93 * gain * mix[1], 0.78 * gain * mix[2]);
    // Dye in the tears turns blue light green
    const green = dye ? Math.max(0, state.filter - (FILTERS.length - 2)) * 0.6 : 0;
    patch.material.color.setRGB(gain * mix[0], gain * (0.96 * mix[1] + (0.9 - 0.96 * mix[1]) * green), gain * 0.86 * mix[2] * (1 - 0.6 * green));
    const d = new T.Vector3(Math.sin(a), 0, -Math.cos(a));
    const side = new T.Vector3(Math.cos(a), 0, Math.sin(a));
    const F = new T.Vector3(x, y, z);
    const sw = state.slitWidth / 20;
    const sh = state.slitHeight / 20;
    const from = air.geometry.attributes.position;
    const [cos, sin] = [Math.cos(state.slitTurn * RAD), Math.sin(state.slitTurn * RAD)];
    const corner = new T.Vector3();
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], n) => {
      corner.copy(F).addScaledVector(d, -MIRROR).addScaledVector(side, u * 0.36);
      from.setXYZ(n, corner.x, corner.y + v * 0.75, corner.z);
      corner.copy(F).addScaledVector(side, u * Math.max(sw, 0.012) * cos + v * sh * sin);
      from.setXYZ(n + 4, corner.x, corner.y + v * sh * cos - u * Math.max(sw, 0.012) * sin, corner.z);
    });
    from.needsUpdate = true;
    const at = patch.geometry.attributes.position;
    const p = new T.Vector3();
    for (let j = 0, n = 0; j <= NV; j++) for (let k = 0; k <= NU; k++, n++) {
      const [across, along] = [((k / NU) * 2 - 1) * Math.max(sw, 0.012), ((j / NV) * 2 - 1) * sh];
      p.copy(F).addScaledVector(side, across * cos + along * sin);
      p.y += along * cos - across * sin;
      let q = sphere(p, d, -RC, RC);
      if (!q || Math.hypot(q.x, q.y) > LIMB) q = sphere(p, d, GZ, GLOBE);
      lit[n] = q ? 1 : 0;
      if (!q) continue;
      at.setXYZ(n, q.x - d.x * 0.012, q.y, q.z - d.z * 0.012 + 0.004);
    }
    at.needsUpdate = true;
    // Only the part of the beam that lands on the eye lights up
    const index = patch.geometry.index;
    let used = 0;
    for (let j = 0; j < NV; j++) for (let k = 0; k < NU; k++) {
      const c = j * (NU + 1) + k;
      const e = c + NU + 1;
      if (!(lit[c] && lit[c + 1] && lit[e] && lit[e + 1])) continue;
      for (const n of [c, c + 1, e + 1, c, e + 1, e]) index.array[used++] = n;
    }
    patch.geometry.setDrawRange(0, used);
    patch.visible = used > 0;
    index.needsUpdate = true;
  }

  function render() {
    if (!w || !last) return;
    renderer.render(scene, camera);
    onRender();
  }

  function resize() {
    const r = canvas.parentElement.getBoundingClientRect();
    if (!r.width || !r.height) return;
    w = r.width;
    h = r.height;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    size.value.set(w, h);
    aimCamera();
    render();
  }

  // Camera moves, only when asked
  let flight = 0;
  function goTo(name) {
    place = name;
    const p = PLACES[name];
    const from = { at: cam.at.clone(), to: cam.to.clone(), fov: cam.fov };
    const at = new T.Vector3(...p.at);
    const to = new T.Vector3(...p.to);
    const t0 = performance.now();
    cancelAnimationFrame(flight);
    const step = (now) => {
      const t = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - t0) / 700));
      const e = t * t * (3 - 2 * t);
      cam.at.lerpVectors(from.at, at, e);
      cam.to.lerpVectors(from.to, to, e);
      cam.fov = from.fov + (p.fov - from.fov) * e;
      aimCamera();
      render();
      if (t < 1) flight = requestAnimationFrame(step);
    };
    flight = requestAnimationFrame(step);
  }

  // The other eye: the lamp stays with the eye, so the headrest moves across
  let side = 1;
  let slide = 0;
  function setEye(eye, now) {
    const to = eye === 'OS' ? -1 : 1;
    if (to === side) return;
    side = to;
    cancelAnimationFrame(slide);
    const from = headrest.position.x;
    const goal = side > 0 ? 0 : -2 * MID;
    const t0 = performance.now();
    const step = (time) => {
      const t = now || reduced.matches ? 1 : Math.min(1, Math.max(0, (time - t0) / 500));
      headrest.position.x = from + (goal - from) * t * t * (3 - 2 * t);
      render();
      if (t < 1) slide = requestAnimationFrame(step);
    };
    step(t0);
  }

  /** Walk around the lamp by dragging the background. */
  function orbit(dx, dy) {
    cancelAnimationFrame(flight);
    const v = cam.at.clone().sub(cam.to);
    const r = v.length();
    let az = Math.atan2(v.x, v.z) - dx * 0.006;
    let el = Math.asin(v.y / r) + dy * 0.005;
    az = Math.min(1.75, Math.max(-1.75, az));
    el = Math.min(1.4, Math.max(-0.05, el));
    cam.at.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(r).add(cam.to);
    aimCamera();
    render();
  }

  // A thin gold line around a part: its own shape again, pushed out by 2 px and seen from behind
  const line = new T.MeshBasicMaterial({ color: 0xe8c98e, side: 1, toneMapped: false }); // 1: back faces only
  const size = { value: new T.Vector2(1, 1) };
  line.onBeforeCompile = (shader) => {
    shader.uniforms.size = size;
    shader.vertexShader = `uniform vec2 size;\n${shader.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>
      vec2 away = (projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy;
      gl_Position.xy += away / max(length(away), 0.0001) * 4.0 / size * gl_Position.w;`);
  };
  const outlines = {};
  const wrap = (o, control) => {
    const own = o.userData.control || control;
    for (const child of [...o.children]) wrap(child, own);
    if (!own || !o.isMesh) return;
    const edge = new T.Mesh(o.geometry, line);
    edge.visible = false;
    o.add(edge);
    (outlines[own] ||= []).push(edge);
  };
  wrap(scene, null);

  const ray = new T.Raycaster();
  const aimRay = (px, py) => {
    camera.updateMatrixWorld();
    ray.setFromCamera(new T.Vector2((px / w) * 2 - 1, 1 - (py / h) * 2), camera);
  };
  const v = new T.Vector3();
  const toScreen = (o) => {
    v.copy(o).project(camera);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, front: v.z < 1 };
  };

  return {
    draw(state) {
      pose(state);
      render();
    },
    /** Which eye is at the lamp, and whether there is dye in it. `now` skips the move. */
    setFlags(flags, now) {
      setEye(flags.eye, now);
      if (dye === !!flags.dye) return;
      dye = !!flags.dye;
      if (last) pose(last);
      render();
    },
    resize,
    goTo,
    orbit,
    place: () => place,
    /** Draws the gold line around these parts, and no others. */
    outline(names) {
      let changed = false;
      for (const [name, edges] of Object.entries(outlines)) for (const edge of edges) {
        const on = names.includes(name);
        changed ||= edge.visible !== on;
        edge.visible = on;
      }
      if (changed) render();
    },
    /** Which control is under this point, if any. */
    pick(px, py) {
      aimRay(px, py);
      for (const h3 of ray.intersectObjects(scene.children, true)) {
        if (h3.object === air || h3.object === patch || h3.object.material === line) continue;
        for (let o = h3.object; o; o = o.parent) if (o.userData.control) return { control: o.userData.control, y: h3.point.y };
        return null;
      }
      return null;
    },
    /** Angle of the pointer around the pivot, on a level plane at height y. Null if it points above the horizon. */
    angleAt(px, py, y) {
      aimRay(px, py);
      const p = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), v);
      return p ? Math.atan2(-(p.x - base.position.x), p.z - base.position.z) / RAD : null;
    },
    spotAt: (name) => {
      const o = spots[name];
      // These have a knob on both sides: mark the one you can see
      if (name === 'mag' || name === 'width' || name === 'angle') {
        const side = o.parent.worldToLocal(v.copy(camera.position)).x < 0 ? -1 : 1;
        o.position.x = side * Math.abs(o.position.x);
      }
      o.getWorldPosition(v);
      return toScreen(v);
    },
    spotHeight: (name) => spots[name].getWorldPosition(new T.Vector3()).y,
    /** Screen directions of "right" and "toward the patient" at the joystick, as unit vectors. */
    joystickAxes() {
      const o = spots.joystick.getWorldPosition(new T.Vector3());
      const p0 = toScreen(o);
      const dir = (dx, dz) => {
        const p = toScreen(o.clone().add(new T.Vector3(dx, 0, dz)));
        const l = Math.hypot(p.x - p0.x, p.y - p0.y) || 1;
        return [(p.x - p0.x) / l, (p.y - p0.y) / l];
      };
      return { right: dir(1, 0), forward: dir(0, -1) };
    },
    parts,
    groups: { base, lift, lightArm, headrest },
  };
}
