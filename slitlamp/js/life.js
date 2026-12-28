// The patient is alive: a blink every few seconds and small jumps of the eye. Nothing here changes the lamp or the lesson.
// Off under reduced motion, and the learner can hold the eye still (moving things need a way to stop them).
const BLINK = 220; // ms (timings and sizes here are by eye, not measured)
const JUMP = 120;
const REACH = 0.12; // mm, the farthest the eye strays

/** `show({blink, dx, dy})` draws the eye like that. `busy()` says when it must hold still, as during a procedure. */
export function createLife(show, { busy, still }) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const now = { blink: 0, dx: 0, dy: 0 };
  let timers = [];
  let held = still;
  const off = () => held || reduced.matches;

  function play(ms, step, done) {
    const start = performance.now();
    const frame = (t) => {
      if (off()) return;
      const p = Math.min(1, Math.max(0, (t - start) / ms));
      step(p);
      show(now);
      if (p < 1) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  }

  function every(min, spread, i, act) {
    const next = () => {
      timers[i] = setTimeout(() => (off() ? null : busy() || document.hidden ? next() : act(next)), min + Math.random() * spread);
    };
    next();
  }

  function run() {
    timers.forEach(clearTimeout);
    timers = [];
    Object.assign(now, { blink: 0, dx: 0, dy: 0 });
    show(now);
    if (off()) return;
    every(5000, 5000, 0, (next) => play(BLINK, (p) => { now.blink = p < 1 ? Math.sin(Math.PI * p) : 0; }, next));
    every(2000, 3000, 1, (next) => {
      const from = [now.dx, now.dy];
      const to = [(Math.random() * 2 - 1) * REACH, (Math.random() * 2 - 1) * REACH];
      play(JUMP, (p) => { [now.dx, now.dy] = from.map((v, n) => v + (to[n] - v) * p); }, next);
    });
  }

  reduced.addEventListener('change', run);
  run();
  return {
    hold(on) {
      held = on;
      run();
    },
  };
}
