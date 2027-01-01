// Behavior tests: run the real page in a browser and check what the learner sees.
// Dev only. From the repo root: node --test slitlamp/tests/behavior.test.js
// Needs Playwright (npm i -g playwright, or set PLAYWRIGHT to its path). Without it, these tests are skipped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png' };
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'));
} catch {}

let server, browser, base;
before(async () => {
  if (!chromium) return;
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    try {
      const body = await readFile(root + p.slice(1));
      res.writeHead(200, { 'content-type': TYPES[p.split('.').pop()] || 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/slitlamp/`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.close();
});

/** Opens a fresh page and hands the test some helpers. Any page error fails the test. */
function page(name, fn, { fresh = false, ...options } = {}) {
  test(name, { skip: !chromium && 'Playwright not installed' }, async () => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce', ...options });
    const p = await ctx.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    // The flat diagram has the same controls and is quicker to check. The 3D lamp has its own tests in lamp3d.test.js
    if (!fresh) await p.addInitScript(() => localStorage.setItem('slitlamp:open', 'true'));
    await p.goto(`${base}?flat#learn/optic-section`);
    await p.waitForSelector('.flat');
    await p.waitForSelector('.step');
    const h = {
      p,
      set: (o) =>
        p.evaluate(async (patch) => {
          (await import('/slitlamp/js/state.js')).set(patch);
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }, o),
      get: () => p.evaluate(async () => ({ ...(await import('/slitlamp/js/state.js')).get() })),
      // Color at (x, y) mm from the center of the view
      px: (x, y = 0) =>
        p.evaluate(async ([mx, my]) => {
          const { scale, MAG_STEPS } = await import('/slitlamp/js/optics.js');
          const { magIndex } = (await import('/slitlamp/js/state.js')).get();
          const c = document.getElementById('ocular');
          const s = scale(MAG_STEPS[magIndex], c.width);
          return [...c.getContext('2d').getImageData(Math.round(c.width / 2 + mx * s), Math.round(c.height / 2 - my * s), 1, 1).data].slice(0, 3);
        }, [x, y]),
      // Middle of the dark pupil, in mm from the center of the view, on a row the beam doesn't reach
      pupilX: () =>
        p.evaluate(async () => {
          const { scale, MAG_STEPS } = await import('/slitlamp/js/optics.js');
          const { magIndex } = (await import('/slitlamp/js/state.js')).get();
          const c = document.getElementById('ocular');
          const s = scale(MAG_STEPS[magIndex], c.width);
          const row = c.getContext('2d').getImageData(0, Math.round(c.height / 2 - 1.3 * s), c.width, 1).data;
          const dark = [];
          for (let x = Math.round(c.width * 0.15); x < c.width * 0.85; x++) if (row[x * 4] <= 5) dark.push(x);
          return (dark.reduce((a, b) => a + b, 0) / dark.length - c.width / 2) / s;
        }),
      show: async (n) => { for (let i = 0; i < n && (await p.isVisible('#showMe')); i++) await p.click('#showMe'); },
      // Move a slider the way a drag does: many input events, then one change event on release
      drag: async (id, values, release = true) => {
        await p.evaluate(([i, vs, rel]) => {
          const el = document.getElementById(i);
          for (const v of vs) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }
          if (rel) el.dispatchEvent(new Event('change', { bubbles: true }));
        }, [id, values, release]);
        await p.waitForTimeout(400);
      },
      progress: () => p.textContent('#progress'),
      caption: () => p.textContent('#viewCaption'),
      feedback: () => p.textContent('#feedback'),
      states: () => p.$$eval('.step', (els) => els.map((e) => e.dataset.state)),
      answer: async () => {
        await p.selectOption('#quiz-A', 'back');
        await p.selectOption('#quiz-B', 'front');
        await p.selectOption('#quiz-C', 'stroma');
        await p.click('.quiz button');
      },
      top: (sel) => p.$eval(sel, (e) => e.getBoundingClientRect().top),
    };
    try {
      await fn(h);
    } finally {
      await ctx.close();
    }
    assert.deepEqual(errors, [], 'no page errors');
  });
}
const lum = (c) => (c[0] + c[1] + c[2]) / 3;
const SECTION = { slitWidth: 0.1, slitHeight: 8, illumAngle: 45, focus: 0, magIndex: 2 };
const LENS_FOCUS = -3.3;

// Optics
page('focusing on the lens puts the lit lens inside the pupil, not on the iris', async (h) => {
  await h.set({ ...SECTION, focus: LENS_FOCUS });
  assert.match(await h.caption(), /lens front in focus/);
  assert.ok(lum(await h.px(0)) > 60, 'the lens line is at the center of the view');
  assert.ok(lum(await h.px(2.4)) < 60, 'no lens light on the iris');
});

page('a wide beam lights the iris beside the pupil, not a block of lens', async (h) => {
  await h.set({ ...SECTION, slitWidth: 6, illumAngle: 30, magIndex: 1 });
  const [r, , b] = await h.px(3.7);
  assert.ok(r - b > 40, `iris-colored light, got r ${r} b ${b}`);
});

page('a healthy pupil stays black in a wide beam, and a cataract does not', async (h) => {
  const lens = async (id) => {
    await h.p.evaluate(async (list) => (await import('/slitlamp/js/findings/index.js')).applyFindings(list), id ? [{ id }] : []);
    await h.set({}); // waits for the redraw
    return lum(await h.px(0));
  };
  const iris = async () => Math.max(lum(await h.px(3)), lum(await h.px(-3))); // the beam slides across it as the focus moves
  for (const slitWidth of [4, 6, 8]) {
    for (const focus of [0, LENS_FOCUS, -7.3]) {
      await h.set({ slitWidth, slitHeight: 8, illumAngle: 30, focus, magIndex: 0 });
      const healthy = await lens();
      assert.ok(healthy < 45, `pupil ${healthy} at ${slitWidth} mm, focus ${focus}`);
      assert.ok(healthy < 0.6 * (await iris()), 'darker than the iris around it');
      assert.ok((await lens('nuclear')) > healthy + 15, 'a cataract is brighter');
    }
  }
});

page('the back of the lens sharpens only when the focus reaches it', async (h) => {
  // The brightest step between neighboring pixels across the middle of the pupil, with a cataract at the back of the lens
  const edge = (focus) => h.p.evaluate(async (f) => {
    (await import('/slitlamp/js/findings/index.js')).applyFindings([{ id: 'psc' }]);
    (await import('/slitlamp/js/state.js')).set({ slitWidth: 1, slitHeight: 4, illumAngle: 20, magIndex: 1, aimX: 0, aimY: 0, focus: f });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const c = document.getElementById('ocular');
    const row = c.getContext('2d').getImageData(0, c.height / 2, c.width, 1).data;
    let most = 0;
    for (let x = Math.round(c.width * 0.4); x < c.width * 0.6; x++) most = Math.max(most, Math.abs(row[x * 4] - row[x * 4 + 4]));
    return most;
  }, focus);
  const [front, back] = [await edge(LENS_FOCUS - 1.5), await edge(-7.3)];
  assert.ok(back > 3 * front, `front ${front}, back ${back}`);
});

page('the lamp diagram moves toward the eye when the joystick goes toward the patient', async (h) => {
  await h.set({ focus: -5 });
  const toward = await h.top('#lampScope');
  await h.set({ focus: 5 });
  assert.ok(toward > (await h.top('#lampScope')), 'the eye is at the bottom, so toward is lower');
});

page('the joystick moves the light with the microscope', async (h) => {
  await h.set({ focus: -5 });
  const a = [await h.top('#lampScope'), await h.top('#lampArm .head')];
  await h.set({ focus: 5 });
  const b = [await h.top('#lampScope'), await h.top('#lampArm .head')];
  assert.ok(Math.abs(a[0] - b[0]) > 5);
  assert.ok(Math.abs(a[0] - b[0] - (a[1] - b[1])) < 0.5, 'both move the same distance');
});

page('the beam crosses the eye as focus changes, because the light moves too', async (h) => {
  await h.set({ ...SECTION, focus: 0 });
  const sharp = lum(await h.px(0));
  await h.set({ ...SECTION, focus: LENS_FOCUS });
  assert.ok(sharp > 100, 'corneal section at the center when the cornea is in focus');
  assert.ok(lum(await h.px(-2)) > 25, 'pushed in to the lens, the corneal section sits toward the light');
});

page('brightness does not depend on slit width', async (h) => {
  // Just inside the lit edge nearest the light, only the front surface is lit. (Deeper layers are out of focus, and blur dims a thin line.)
  const at = async (w) => {
    await h.set({ ...SECTION, slitWidth: w });
    return lum(await h.px(-0.165 - w / 2 + 0.05));
  };
  const [thin, mid, wide] = [await at(0.1), await at(1), await at(4)];
  assert.ok(thin > 60, `lit: ${thin}`);
  // The surface is constant. The stroma is evened out so a thin slice stays readable, which leaves a small difference that grows a little with the size of the view (it was 75 before)
  assert.ok(Math.abs(thin - wide) < 40 && Math.abs(mid - wide) < 40, `${thin} ${mid} ${wide}`);
});

page('corneal light stops at the edge of the cornea', async (h) => {
  await h.set({ slitWidth: 8, slitHeight: 8, illumAngle: 45, focus: 3, magIndex: 1 });
  const [inside, outside] = [lum(await h.px(5.4)), lum(await h.px(6.3))];
  assert.ok(inside - outside > 25, `inside ${inside} outside ${outside}`);
});

page('the eye stays still when the angle or width changes', async (h) => {
  const base = { ...SECTION, slitHeight: 1, illumAngle: 0, slitWidth: 0.1, focus: LENS_FOCUS };
  await h.set(base);
  const x0 = await h.pupilX();
  await h.set({ ...base, illumAngle: 60 });
  assert.ok(Math.abs((await h.pupilX()) - x0) < 0.1, 'angle');
  await h.set({ ...base, slitWidth: 4 });
  assert.ok(Math.abs((await h.pupilX()) - x0) < 0.1, 'width');
});

page('the slit opens evenly to both sides', async (h) => {
  await h.set({ ...SECTION, illumAngle: 0, slitWidth: 3 });
  const x0 = 0;
  const [l, r] = [lum(await h.px(x0 - 1.2)), lum(await h.px(x0 + 1.2))];
  assert.ok(Math.abs(l - r) < 8 && l > 60, `${l} ${r}`);
});

// Lesson
page('the quiz does not pass while the setup is broken, and passes once it is fixed', async (h) => {
  await h.show(5);
  assert.match(await h.progress(), /^Step 6/);
  await h.set({ slitWidth: 8, illumAngle: 0, focus: 5, magIndex: 4 });
  await h.answer();
  assert.match(await h.progress(), /^Step 6/);
  assert.match(await h.feedback(), /this step needs|out of focus/);
  await h.set({ ...SECTION });
  await h.p.click('.quiz button');
  assert.match(await h.progress(), /^Step 7/);
});

page('a setup step does not pass while an earlier one is broken', async (h) => {
  await h.show(4);
  assert.match(await h.progress(), /^Step 5/);
  await h.set({ slitWidth: 5 });
  await h.set({ focus: 0 });
  assert.match(await h.progress(), /^Step 5/);
  assert.equal((await h.states())[2], 'changed');
  await h.set({ slitWidth: 0.1 });
  assert.match(await h.progress(), /^Step 6/);
});

page('the height step waits for the learner', async (h) => {
  await h.show(3);
  assert.match(await h.progress(), /^Step 4/);
});

page('dragging past a target does not count; stopping on it does', async (h) => {
  await h.drag('cMag', [1, 2, 3, 4]);
  assert.match(await h.progress(), /^Step 1/);
  await h.drag('cMag', [3, 2], false);
  assert.match(await h.progress(), /^Step 1/, 'still holding the slider');
  await h.drag('cMag', [2]);
  assert.match(await h.progress(), /^Step 2/);
});

page('restart puts the controls back and starts over', async (h) => {
  const start = await h.get();
  await h.show(9);
  await h.p.click('#restart');
  assert.deepEqual(await h.get(), start);
  await h.set({ slitHeight: 3 });
  assert.match(await h.progress(), /^Step 1/);
});

page('the 0° demo is seen with the cornea in focus, and its message does not contradict itself', async (h) => {
  await h.show(6);
  await h.p.click('#showMe');
  assert.match(await h.caption(), /cornea in focus/);
  assert.match(await h.feedback(), /bring the arm back/);
  assert.doesNotMatch(await h.feedback(), /Next:.*0°/);
});

page('the quiz hides the answers: anatomy key off, figure labels hidden', async (h) => {
  await h.show(5);
  assert.equal(await h.p.isDisabled('#keyBtn'), true);
  assert.equal(await h.p.locator('.ref text', { hasText: 'Front surface' }).isVisible(), false);
  await h.show(1);
  assert.equal(await h.p.isDisabled('#keyBtn'), false);
  assert.equal(await h.p.locator('.ref text', { hasText: 'Front surface' }).isVisible(), true);
});

page('the width shown is the width checked', async (h) => {
  await h.show(2);
  for (let v = 40; v > 15; v -= 0.5) {
    await h.p.evaluate((x) => { cWidth.value = x; cWidth.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    const shown = parseFloat(await h.p.textContent('#cWidthOut'));
    assert.ok(Math.abs(shown - (await h.get()).slitWidth) < 1e-9, `${shown}`);
  }
});

// Robustness
page('every corner of every control draws without errors', async (h) => {
  const bad = await h.p.evaluate(async () => {
    const { LIMITS: L } = await import('/slitlamp/js/optics.js');
    const { set } = await import('/slitlamp/js/state.js');
    const out = [];
    for (const slitWidth of [L.slitWidth.min, L.slitWidth.max])
      for (const slitHeight of [L.slitHeight.min, L.slitHeight.max])
        for (const illumAngle of [L.illumAngle.min, 0, L.illumAngle.max])
          for (const focus of [L.focus.min, 0, L.focus.max])
            for (let magIndex = 0; magIndex <= L.magIndex.max; magIndex++) {
              set({ slitWidth, slitHeight, illumAngle, focus, magIndex });
              await new Promise((r) => requestAnimationFrame(r));
              const svg = document.getElementById('lamp').innerHTML + document.getElementById('viewCaption').textContent;
              if (/NaN|undefined|Infinity/.test(svg)) out.push([slitWidth, slitHeight, illumAngle, focus, magIndex]);
            }
    return out;
  });
  assert.deepEqual(bad, []);
});

page('fast random slider changes leave the page and the state in step', async (h) => {
  await h.p.evaluate(() => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const ids = ['cWidth', 'cHeight', 'cAngle', 'cFocus', 'cMag'];
    for (let i = 0; i < 2000; i++) {
      const el = document.getElementById(ids[Math.floor(rnd() * 5)]);
      el.value = Number(el.min) + rnd() * (el.max - el.min);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      if (rnd() < 0.2) el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  await h.p.waitForTimeout(400);
  const s = await h.get();
  assert.ok(Object.values(s).every(Number.isFinite));
  const side = s.illumAngle ? `from the ${s.illumAngle > 0 ? 'left' : 'right'}` : 'straight on';
  assert.match(await h.p.textContent('#cAngleOut'), new RegExp(`^${Math.abs(s.illumAngle)} degrees?, ${side}$`));
});

page('undoing and redoing every earlier step blocks, then frees, the quiz', async (h) => {
  await h.show(5);
  const good = await h.get();
  for (const [i, bad] of [[0, { magIndex: 4 }], [1, { illumAngle: 5 }], [2, { slitWidth: 3 }], [3, { slitHeight: 1 }], [4, { focus: 4 }]]) {
    await h.set(bad);
    assert.equal((await h.states())[i], 'changed');
    await h.answer();
    assert.match(await h.progress(), /^Step 6/);
    await h.set(good);
    assert.equal((await h.states())[i], 'done');
  }
  await h.answer();
  assert.match(await h.progress(), /^Step 7/);
});

// Motion. The tests above ask for reduced motion, so they see each result at once; these ask for full motion.
const MOVING = { reducedMotion: 'no-preference' };
// Changes the controls, then records the drawn lamp on every frame until it stops
const record = (h, patch, opts) =>
  h.p.evaluate(async ([o, how]) => {
    const { set } = await import('/slitlamp/js/state.js');
    const arm = () => -parseFloat(lampArm.getAttribute('transform').match(/rotate\((-?[\d.e-]+)/)[1]);
    const base = () => -parseFloat(lampBase.getAttribute('transform').match(/0 (-?[\d.e-]+)/)[1]) / 2;
    const out = [{ t: 0, angle: arm(), focus: base() }];
    const t0 = performance.now();
    set(o, how);
    while (performance.now() - t0 < 1500) {
      await new Promise(requestAnimationFrame);
      out.push({ t: performance.now() - t0, angle: arm(), focus: base() });
    }
    return out;
  }, [patch, opts]);

page('Show me glides instead of jumping, never overshoots, and lands exactly', async (h) => {
  await h.set({ illumAngle: 0, focus: 3 });
  await h.p.waitForTimeout(1200);
  const f = await record(h, { illumAngle: 45, focus: 0 });
  assert.ok(f.filter((x) => x.angle > 1 && x.angle < 44).length >= 5, 'in-between frames');
  assert.ok(f.every((x, i) => !i || x.angle >= f[i - 1].angle), 'only ever moves toward the target');
  assert.equal(f.at(-1).angle, 45);
  // Same start, same pace: every part is the same fraction of the way there in every frame
  for (const x of f) assert.ok(Math.abs(x.angle / 45 - (3 - x.focus) / 3) < 0.01, 'angle and focus move together');
}, MOVING);

page('dragging stays with the hand', async (h) => {
  await h.set({ illumAngle: 0 });
  await h.p.waitForTimeout(1200);
  const f = await record(h, { illumAngle: 10 }, { pace: 'track', settled: false });
  assert.ok(f.find((x) => x.angle > 9.5).t < 150, 'within 0.15 s even on a slow machine');
}, MOVING);

page('nothing is drawn while the controls are still', async (h) => {
  await h.p.click('#stillBtn'); // the patient's eye jumps every few seconds, which is drawn
  await h.p.waitForTimeout(1200);
  const calls = await h.p.evaluate(async () => {
    let n = 0;
    const real = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...a) { n++; return real.apply(this, a); };
    await new Promise((r) => setTimeout(r, 400));
    return n;
  });
  assert.equal(calls, 0);
}, MOVING);

page('reduced motion goes straight to the new value', async (h) => {
  await h.set({ illumAngle: 0 });
  const f = await record(h, { illumAngle: 45 });
  assert.ok(f.every((x) => x.angle === 0 || x.angle === 45));
});

page('on a phone, the current step stays in sight at every slider', async (h) => {
  for (const id of ['cWidth', 'cHeight', 'cAngle', 'cFocus', 'cMag']) {
    await h.p.evaluate((i) => {
      const field = document.getElementById(i).closest('.field');
      window.scrollBy(0, field.getBoundingClientRect().bottom - innerHeight + 8);
    }, id);
    const [now, stage, slider] = await h.p.evaluate((i) => ['#now', '.stage', `#${i}`].map((s) => document.querySelector(s).getBoundingClientRect()).map((r) => ({ top: r.top, bottom: r.bottom })), id);
    assert.ok(now.top >= stage.bottom - 2 && now.bottom <= slider.top, `${id}: ${JSON.stringify([stage, now, slider])}`);
  }
}, { viewport: { width: 390, height: 844 } });

page('the "Light" label is never cut off', async (h) => {
  for (const illumAngle of [-60, -30, 0, 30, 45, 60]) {
    await h.set({ illumAngle });
    const [label, frame] = await h.p.evaluate(() => [lampLight, lamp].map((e) => e.getBoundingClientRect().left));
    assert.ok(label >= frame, `${illumAngle}°`);
    const [end, edge] = await h.p.evaluate(() => [lampLight, lamp].map((e) => e.getBoundingClientRect().right));
    assert.ok(end <= edge, `${illumAngle}°, right side`);
  }
});

page('on a phone, the page does not shift while a slider moves', async (h) => {
  const heights = await h.p.evaluate(async () => {
    const { set } = await import('/slitlamp/js/state.js');
    const seen = new Set();
    for (const slitWidth of [0.1, 0.5, 2, 8])
      for (const illumAngle of [0, 8, 45, 60])
        for (const focus of [-5, -3.3, -1, -0.5, 0, 5]) {
          set({ slitWidth, illumAngle, focus, magIndex: 2 });
          await new Promise(requestAnimationFrame);
          seen.add(Math.round(document.querySelector('.stage').getBoundingClientRect().height));
        }
    return [...seen];
  });
  assert.equal(heights.length, 1, `view panel heights: ${heights}`);
}, { viewport: { width: 390, height: 844 } });

page('a reload goes back to the same step, and Restart begins again', async (h) => {
  for (let i = 0; i < 3; i++) {
    await h.p.click('#showMe');
    await h.p.waitForTimeout(50);
  }
  const at = await h.p.textContent('#nowCount');
  assert.doesNotMatch(at, /Step 1 /);
  const lamp = await h.get();
  await h.p.reload();
  await h.p.waitForSelector('.step');
  assert.equal(await h.p.textContent('#nowCount'), at);
  assert.match(await h.p.textContent('#feedback'), /back where you left off/);
  assert.equal((await h.get()).illumAngle, lamp.illumAngle);
  await h.p.click('#restart');
  assert.match(await h.p.textContent('#nowCount'), /Step 1 /);
});

page('one main button at a time, counting the strip and the panel together', async (h) => {
  const count = () => h.p.$$eval('.primary', (els) => els.filter((e) => e.checkVisibility()).length);
  assert.equal(await count(), 1, 'a lesson');
  for (const hash of ['#learn', '#cases', '#cases/case-1', '#procedures/tonometry', '#procedures/foreign-body', '#procedures/yag-capsulotomy']) {
    await h.p.evaluate((x) => { location.hash = x; }, hash);
    await h.p.waitForSelector(`${hash.includes('/') ? '#backLink:not([hidden])' : '.item'}`);
    await h.p.waitForFunction(() => document.querySelector('.primary')?.checkVisibility());
    assert.equal(await count(), 1, hash);
  }
});

// Safari has no canvas filter. Taking the property away imitates it
page('without canvas filters (Safari), an eye out of focus still looks blurred', async (h) => {
  // How much neighboring pixels differ across the middle of the view: high when sharp
  const detail = () => h.p.evaluate(() => {
    const c = document.getElementById('ocular');
    const [w, rows] = [c.width, Math.floor(c.height * 0.4)];
    const px = c.getContext('2d').getImageData(0, c.height * 0.3, w, rows).data;
    let sum = 0;
    for (let y = 0; y < rows; y++) for (let x = 1; x < w; x++) sum += Math.abs(px[(y * w + x) * 4] - px[(y * w + x - 1) * 4]);
    return sum / (rows * (w - 1));
  });
  const outOfFocus = { slitWidth: 4, slitHeight: 8, illumAngle: 45, focus: 5, magIndex: 2 };
  await h.set(outOfFocus);
  const filtered = await detail();
  await h.p.addInitScript(() => { delete CanvasRenderingContext2D.prototype.filter; });
  await h.p.reload();
  await h.p.waitForSelector('#showMe');
  await h.set(outOfFocus);
  const fallback = await detail();
  assert.ok(fallback < filtered * 1.6, `with filters ${filtered.toFixed(2)}, without ${fallback.toFixed(2)}`);
});

page('a lesson opens under its own name, not "Lesson complete"', async (h) => {
  await h.p.goto(h.p.url().replace(/#.*/, '#learn/cells-and-flare'));
  await h.p.waitForSelector('#showMe');
  await h.p.waitForTimeout(300);
  assert.doesNotMatch(await h.p.textContent('#screenTitle'), /complete/i);
  assert.doesNotMatch(await h.p.title(), /complete/i);
});

page('the YAG aiming dots are drawn as soon as their step opens', async (h) => {
  await h.p.goto(h.p.url().replace(/#.*/, '#procedures/yag-capsulotomy'));
  await h.p.waitForSelector('.proc-body input[type="checkbox"]');
  for (const box of await h.p.locator('.proc-body input[type="checkbox"]').all()) await box.check();
  await h.p.click('text=Next: aim and set');
  await h.p.waitForTimeout(500);
  const red = await h.p.evaluate(() => {
    const c = document.getElementById('ocular');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 90 && d[i + 2] < 90) n++;
    return n;
  });
  assert.ok(red > 40, `${red} red pixels`);
});

// ---- The coach: one line under the eye ----

const coachLine = (p) => p.textContent('#coach');

page('the coach says what is off and which way to move, once the control stops', async ({ p, drag }) => {
  assert.ok(await p.isChecked('#coachSwitch'), 'on in a lesson');
  assert.equal(await coachLine(p), 'You need a closer look. Turn the magnification up to 10×.');
  await p.click('#showMe');
  assert.equal(await coachLine(p), 'Step done. The light is too close to the microscope. Swing the light arm out a little.');
  await drag('cAngle', [20, 10], false);
  assert.match(await coachLine(p), /a little\.$/, 'still moving: it waits');
  await drag('cAngle', [5]);
  assert.equal(await coachLine(p), 'The light is too close to the microscope. Swing the light arm out.');
  await drag('cAngle', [60]);
  assert.equal(await coachLine(p), 'The light is too far to the side. Swing the light arm in a little.');
  await drag('cMag', [4]);
  assert.match(await coachLine(p), /in too close\. Turn the magnification down to 16×/, 'an earlier step that came undone goes first');
});

page('when an earlier step comes undone, the strip, the lit part and the coach all name the same thing', async ({ p, show, set, feedback }) => {
  const now = () => p.evaluate(async () => ({ text: nowText.textContent, hint: nowHint.textContent, coach: coach.textContent, control: (await import('/slitlamp/js/state.js')).getFlags().control }));
  await show(2); // on to "narrow the slit"
  assert.match((await now()).text, /^Narrow the slit/);
  assert.equal((await now()).control, 'width');
  await set({ illumAngle: 60 });
  const off = await now();
  assert.match(off.coach, /Swing the light arm in/);
  assert.equal(off.control, 'angle');
  assert.match(off.text, /^Put step 2 back first\. .*arm/);
  assert.equal(off.hint, '');
  assert.doesNotMatch(await feedback(), /Good/, 'old praise is gone');
  await set({ magIndex: 0 }); // now two are off: the first to fix wins, everywhere
  const both = await now();
  assert.match(both.coach, /magnification up/);
  assert.equal(both.control, 'mag');
  assert.match(both.text, /^Put step 1 back first/);
  await set({ magIndex: 2, illumAngle: 45 });
  const back = await now();
  assert.match(back.text, /^Narrow the slit/);
  assert.equal(back.control, 'width');
});

page('a step is said once: the panel is a checklist beside the strip, and on a phone it has the hint', async ({ p, show, feedback }) => {
  assert.ok(await p.isVisible('#nowHint'));
  assert.ok(await p.isHidden('.step[data-state="current"] .step-note'));
  assert.ok(await p.isHidden('#progress'));
  await show(6);
  await p.click('#showMe');
  assert.ok(!(await feedback()).includes((await p.textContent('#nowHint')) || 'nothing'), 'the message and the hint differ');
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await p.isHidden('#nowHint'));
  assert.ok(await p.isVisible('.step[data-state="current"] .step-note'));
});

page('the coach follows a whole lesson, there and back, and hands over to the question', async ({ p, show, answer, set }) => {
  await show(5);
  assert.equal(await coachLine(p), 'Step done. Now answer the question.');
  await set({ focus: 2 });
  assert.equal(await coachLine(p), 'The cornea is blurry. Push the joystick in.');
  await set({ focus: 0 });
  await answer();
  assert.equal(await coachLine(p), 'Step done. The light is too far to the side. Swing the light arm in.');
  await set({ illumAngle: 0 });
  assert.match(await coachLine(p), /too close to the microscope\. Swing the light arm out\./, 'now the way back');
  await show(2);
  assert.equal(await coachLine(p), 'Good. That was the last step.');
  await p.click('#restart');
  assert.match(await coachLine(p), /^You need a closer look/);
});

page('the coach stays off once turned off, and has its own switch in Free practice', async ({ p, set }) => {
  await p.uncheck('#coachSwitch');
  assert.ok(await p.isHidden('#coach'));
  await p.reload();
  await p.waitForSelector('.step');
  assert.ok(!(await p.isChecked('#coachSwitch')) && (await p.isHidden('#coach')), 'remembered');
  await p.evaluate(() => { location.hash = 'practice'; });
  await p.waitForSelector('#practiceFinding');
  assert.ok(!(await p.isChecked('#coachSwitch')), 'off at first in Free practice');
  await p.check('#coachSwitch');
  await set({ aimX: 4, focus: 0 });
  assert.equal(await coachLine(p), 'You are too far right. Push the joystick left.');
  await set({ aimX: 0 });
  assert.equal(await coachLine(p), 'Centered, and the cornea is sharp.');
  await p.selectOption('#practiceFinding', 'abrasion');
  assert.equal(await coachLine(p), 'There is no dye in the eye. Add fluorescein.');
  await p.click('#practiceShow');
  assert.equal(await coachLine(p), 'Got it. It is in view.');
  await p.evaluate(() => { location.hash = 'learn/optic-section'; });
  await p.waitForSelector('.step');
  assert.ok(!(await p.isChecked('#coachSwitch')), 'each place keeps its own');
});

page('there is no coach in a case, a procedure or a list', async ({ p }) => {
  for (const at of ['cases/case-1', 'procedures/tonometry', 'learn']) {
    await p.evaluate((h) => { location.hash = h; }, at);
    await p.waitForFunction(() => !/Loading/.test(document.getElementById('nowText').textContent));
    assert.ok((await p.isHidden('#coach')) && (await p.isHidden('#coachField')), at);
  }
});

for (const width of [1440, 1280, 1000, 390]) {
  page(`the coach moves nothing when it speaks (${width}px)`, async ({ p, set }) => {
    await p.evaluate(() => { location.hash = 'practice'; });
    await p.waitForSelector('#practiceFinding');
    await p.check('#coachSwitch');
    const seen = new Set();
    const said = new Set();
    for (const o of [{ focus: 0 }, { aimX: 5 }, { aimX: 0, focus: 0.7 }, { focus: -2.6, slitWidth: 0.1 }, { aimY: -1.5 }, { aimY: 0, brightness: 0.1 }]) {
      await set(o);
      said.add(await coachLine(p));
      seen.add(await p.evaluate(() => {
        const stage = document.querySelector('.stage').getBoundingClientRect();
        return JSON.stringify(['#ocular', '.view-tools'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top - stage.top)));
      }));
    }
    assert.equal(said.size, 6);
    assert.equal(seen.size, 1, [...seen].join(' '));
  }, { viewport: { width, height: 860 } });
}

page('captions use plain words until the first lesson is done', async (h) => {
  const said = await h.p.evaluate(async () => {
    const { describe } = await import('/slitlamp/js/view2d.js');
    const { viewModel, DEFAULTS } = await import('/slitlamp/js/optics.js');
    const out = [];
    for (const slitWidth of [0.05, 0.5, 2, 8]) for (const focus of [-8, -3, -1.5, -0.4, 0, 5]) for (const illumAngle of [0, 45]) {
      const at = { ...DEFAULTS, slitWidth, focus, illumAngle };
      out.push(describe(at, viewModel(at, 400), true));
    }
    return out;
  });
  for (const s of said) assert.doesNotMatch(s, /parallelepiped|optic section|anterior chamber|undefined/, s);
  assert.match(await h.caption(), /beam · the /);
  await h.p.click('#skipFirst');
  await h.set({ slitWidth: 2, illumAngle: 45, focus: 0 });
  assert.match(await h.caption(), /parallelepiped/);
}, { fresh: true });

page('on a small laptop every diagnosis choice is in sight, above the next button', async (h) => {
  await h.p.goto(h.p.url().replace(/#.*/, '#cases/case-1'));
  await h.p.click('#caseExamine');
  for (let i = 0; i < 6; i++) { await h.p.click('#caseHelp'); await h.p.waitForTimeout(450); }
  await h.p.click('#caseWrite');
  for (const s of await h.p.$$('.case-fields select')) await s.selectOption({ index: 1 });
  await h.p.getByRole('button', { name: 'Choose the diagnosis' }).click();
  await h.p.waitForTimeout(500);
  const [last, bar] = await h.p.evaluate(() => [[...document.querySelectorAll('[name="case-dx"]')].at(-1).closest('label').getBoundingClientRect().bottom, document.querySelector('.next-action').getBoundingClientRect().top]);
  assert.ok(last <= bar + 1, `choice ends ${last}, button bar starts ${bar}`);
}, { viewport: { width: 1280, height: 720 } });

page('turning the coach off does not move the words under it', async (h) => {
  const before = await h.top('#viewCaption');
  await h.p.click('#coachSwitch');
  assert.ok(Math.abs((await h.top('#viewCaption')) - before) < 2);
});

page('the coach does not call a dark view fine', async (h) => {
  await h.set({ brightness: 0.1 });
  await h.p.waitForTimeout(500);
  assert.match(await h.p.textContent('#coach'), /too dim/);
});

page('at 200% zoom the eye scrolls away, so there is room to work', async (h) => {
  await h.p.evaluate(() => scrollTo(0, 600));
  const [bottom] = await h.p.evaluate(() => [document.querySelector('#now').getBoundingClientRect().bottom]);
  assert.ok(bottom < 200, `the pinned part ends at ${bottom} of 450`);
}, { viewport: { width: 720, height: 450 } });


page('a finished lesson can be taken again as an exam: no hints, no coach, no Show me', async (h) => {
  await h.p.evaluate(() => localStorage.setItem('slitlamp:lessons', '{"optic-section":{"done":true}}'));
  await h.p.reload();
  await h.p.waitForSelector('.step');
  await h.p.click('#takeExam');
  await h.p.waitForTimeout(300);
  assert.equal(await h.p.textContent('#nowText'), 'Pick a power that shows the layers.');
  assert.equal(await h.p.textContent('#nowHint'), '');
  assert.equal(await h.p.isVisible('#coach'), false);
  assert.equal(await h.p.isVisible('#coachField'), false);
  assert.equal(await h.p.locator('#showMe').count(), 0);
  assert.equal(await h.p.isVisible('#keyBtn'), false);
  assert.doesNotMatch(await h.p.textContent('#steps'), /45°|0\.2 mm/);
  await h.set({ magIndex: 2, illumAngle: 45, slitWidth: 0.1, slitHeight: 8, focus: 0 });
  await h.p.waitForTimeout(500);
  await h.p.selectOption('#quiz-A', 'front');
  await h.p.selectOption('#quiz-B', 'front');
  await h.p.selectOption('#quiz-C', 'front');
  await h.p.click('.quiz button');
  assert.equal(await h.p.textContent('#feedback'), 'Not yet.');
  await h.answer();
  await h.p.waitForTimeout(300);
  await h.set({ illumAngle: 0 });
  await h.p.waitForTimeout(500);
  await h.set({ illumAngle: 45 });
  await h.p.waitForTimeout(500);
  await h.set({ focus: LENS_FOCUS });
  await h.p.waitForTimeout(500);
  const rec = await h.p.evaluate(() => JSON.parse(localStorage.getItem('slitlamp:lessons'))['optic-section']);
  assert.equal(rec.exam.wrong, 1);
  assert.ok(rec.done);
  assert.match(await h.p.textContent('#nowText'), /Exam finished/);
});

page('a missed case is offered again after a few days, and the top of the page says so', async (h) => {
  await h.p.evaluate(() => localStorage.setItem('slitlamp:cases', JSON.stringify({ 'case-2': { status: 'missed', best: 'missed', again: true, at: '2026-01-01T00:00:00Z' } })));
  await h.p.reload();
  await h.p.waitForSelector('.step');
  assert.match(await h.p.textContent('#places a[href="#cases"]'), /1 to review/);
  await h.p.click('#places a[href="#cases"]');
  await h.p.waitForSelector('.list');
  assert.match(await h.p.textContent('#screen'), /Look again/);
  assert.match(await h.p.textContent('#screen a[href="#cases/case-2"]'), /./);
});

page('the checklist and results pages open, and results read what was done here', async (h) => {
  await h.p.evaluate(() => localStorage.setItem('slitlamp:lessons', '{"optic-section":{"done":true,"at":"2026-12-01"}}'));
  const root = h.p.url().replace(/[?#].*/, '');
  await h.p.goto(`${root}results.html`);
  await h.p.waitForSelector('#results li');
  assert.match(await h.p.textContent('#results'), /Optic section of the corneaDone/);
  assert.match(await h.p.textContent('main'), /not a certificate/);
  await h.p.goto(`${root}checklist.html`);
  assert.ok((await h.p.locator('.check li').count()) >= 12);
});

page('"This looks wrong" writes an email that says where the learner was, and no one is named as checker', async (h) => {
  await h.p.evaluate(() => wrongLink.addEventListener('click', (e) => e.preventDefault()));
  await h.set({ magIndex: 2 });
  await h.p.click('#wrongLink');
  const href = decodeURIComponent(await h.p.getAttribute('#wrongLink', 'href'));
  assert.match(href, /^mailto:slee0339@usc\.edu\?subject=Slit lamp simulator/);
  assert.match(href, /learn\/optic-section/);
  assert.match(href, /magIndex 2/);
  assert.equal(await h.p.textContent('#checkedBy'), 'no one yet');
});


page('the tutorial: Show me goes through the settings and back, a hand stops it, and the dial is kept', async (h) => {
  const { p } = h;
  await p.goto(p.url().replace(/#.*|$/, '#tutorial'));
  await p.waitForSelector('#showDial.primary');
  assert.equal(await p.isVisible('#coachSwitch'), false);
  assert.equal(await p.locator('.step-state', { hasText: 'Tried' }).count(), 0);
  const from = (await h.get()).slitWidth;
  await p.click('#showDial');
  assert.equal((await h.get()).slitWidth, 0.1);
  assert.match(await p.textContent('#coach'), /^Thin/);
  assert.equal(await p.textContent('#showDial'), 'Stop');
  await p.waitForFunction(() => document.getElementById('coach').textContent.startsWith('Wide'));
  await p.waitForFunction(() => document.getElementById('showDial').textContent === 'Show again');
  assert.equal((await h.get()).slitWidth, from, 'it ends where it began');
  assert.ok(await p.isVisible('#nextDial.primary'));
  await p.click('#showDial');
  await p.focus('#cWidth');
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.textContent('#showDial'), 'Show again', 'a hand on the lamp stops it');
  const held = (await h.get()).slitWidth;
  await p.waitForTimeout(2200);
  assert.equal((await h.get()).slitWidth, held);
  await p.click('#nextDial');
  await p.reload();
  await p.waitForSelector('.dial-list [aria-current]');
  assert.match(await p.textContent('#nowCount'), /Dial 2 of 11/);
  await p.click('#places a[href="#learn"]');
  await p.waitForSelector('.lesson-list');
  assert.equal(await p.isVisible('#coach'), false);
  assert.equal(await p.locator('.lever.is-target').count(), 0);
}, { fresh: true });
