// Eases what is drawn toward what the controls say, so the beam, the blur, the magnification and the lamp arm move together.
// The control values, the captions and the lesson are never eased: they change at once. Only the drawing catches up.
import { LIMITS } from './optics.js';

// How tightly the drawing follows, per second. Higher is tighter.
const PACE = {
  track: 60, // while dragging: about 1/30 s behind the hand, just enough to hide the slider's steps
  step: 24, // one click of the magnification drum: about 0.3 s
  glide: 12, // Show me, Reset, or a click far along a slider: about 0.6 s, slow enough to see what moved
};
const CLOSE = 1e-4; // of a control's range: near enough to stop

/** One step of a critically damped spring: it arrives without overshooting, at the same speed on any frame rate. */
export function spring(x, v, target, pace, dt) {
  const d = x - target;
  const c = v + pace * d;
  const e = Math.exp(-pace * dt);
  return { x: target + (d + c * dt) * e, v: (v - pace * c * dt) * e };
}

// The slit width moves on the same log scale as its slider, so thin slits don't rush by
const toMove = (k, v) => (k === 'slitWidth' ? Math.log(v) : v);
const fromMove = (k, m) => (k === 'slitWidth' ? Math.exp(m) : m);

export function createMotion(first, onFrame) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const parts = Object.keys(first).map((k) => ({
    k,
    x: toMove(k, first[k]),
    v: 0,
    target: toMove(k, first[k]),
    pace: PACE.glide,
    range: toMove(k, LIMITS[k].max) - toMove(k, LIMITS[k].min),
  }));
  let goal = first;
  let running = false;
  let lastTime = 0;

  function shown() {
    const out = {};
    for (const p of parts) {
      const l = LIMITS[p.k];
      // Once it arrives, show the exact control value, free of rounding
      out[p.k] = p.x === p.target ? goal[p.k] : Math.min(l.max, Math.max(l.min, fromMove(p.k, p.x)));
    }
    return out;
  }

  function frame(time) {
    const dt = Math.min(0.1, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    let moving = false;
    for (const p of parts) {
      if (p.x === p.target && p.v === 0) continue;
      Object.assign(p, spring(p.x, p.v, p.target, p.pace, dt));
      const near = CLOSE * p.range;
      if (reduced.matches || (Math.abs(p.x - p.target) < near && Math.abs(p.v) < near * 10)) {
        p.x = p.target;
        p.v = 0;
      } else moving = true;
    }
    running = moving;
    if (moving) requestAnimationFrame(frame);
    onFrame(shown());
  }

  function start() {
    if (running) return;
    running = true;
    // Count from one frame ago, so the first frame already moves
    lastTime = performance.now() - 1000 / 60;
    requestAnimationFrame(frame);
  }

  return {
    /** Move the drawing toward these control values. `pace` is 'track', 'step' or 'glide'. */
    to(state, pace) {
      goal = state;
      for (const p of parts) {
        const target = toMove(p.k, state[p.k]);
        if (target === p.target) continue;
        p.target = target;
        p.pace = PACE[pace] || PACE.glide;
      }
      start();
    },
    /** Redraw without moving anything (labels turned on or off). */
    redraw: start,
  };
}
