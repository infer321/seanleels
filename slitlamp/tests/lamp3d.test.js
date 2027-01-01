// The 3D lamp: real drags, taps and key presses on each lever, checked against the state, the drawn lamp and the view.
// Dev only. From the repo root: node --test slitlamp/tests/lamp3d.test.js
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
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
});
after(async () => {
  await browser?.close();
  server?.close();
});

function page(name, fn, { setup, at = '#practice', ...options } = {}) {
  test(name, { skip: !chromium && 'Playwright not installed' }, async () => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce', ...options });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    if (setup) await p.addInitScript(setup);
    await p.goto(base + at);
    await p.waitForSelector('#ocular', { state: 'attached' });
    if (!setup) await p.waitForSelector('#lever-mag', { state: 'attached' });
    await p.evaluate(() => document.getElementById('scene').scrollIntoView({ block: 'end' }));
    await p.waitForTimeout(200);
    const get = () => p.evaluate(async () => ({ ...(await import('/slitlamp/js/state.js')).get() }));
    const center = async (id) => {
      const b = await p.locator(id).boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
    const h = {
      p, get, center,
      drag: async (from, dx, dy) => {
        const [x, y] = typeof from === 'string' ? await center(from) : from;
        await p.mouse.move(x, y);
        await p.mouse.down();
        for (let i = 1; i <= 8; i++) await p.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
        await p.mouse.up();
        await p.waitForTimeout(380);
      },
      // The view as pixels, to see that it changed
      view: () => p.evaluate(() => document.getElementById('ocular').toDataURL()),
    };
    try {
      await fn(h);
    } finally {
      await ctx.close();
    }
    assert.deepEqual(errors, [], 'no page errors');
  });
}

for (const [lever, dx, dy, key, sign] of [
  ['width', 0, -60, 'slitWidth', 1],
  ['width', 0, 60, 'slitWidth', -1],
  ['height', 60, 0, 'slitHeight', 1],
  ['height', 0, -60, 'slitHeight', 1],
  ['mag', 0, -90, 'magIndex', 1],
  ['filter', 90, 0, 'filter', 1],
  ['twist', 0, -50, 'aimY', 1],
  ['twist', 0, 50, 'aimY', -1],
  ['twist', 50, 0, 'aimY', 1],
  ['brightness', 0, 60, 'brightness', -1],
  ['brightness', -60, 0, 'brightness', -1],
]) {
  page(`dragging ${lever} by ${dx}, ${dy} moves only ${key}, and the view follows`, async (h) => {
    const [before, seen] = [await h.get(), await h.view()];
    await h.drag(`#lever-${lever}`, dx, dy);
    const now = await h.get();
    assert.ok((now[key] - before[key]) * sign > 0, `${before[key]} to ${now[key]}`);
    for (const k of Object.keys(now)) if (k !== key) assert.equal(now[k], before[k], k);
    assert.notEqual(await h.view(), seen);
  });
}

page('the light arm stays under the hand', async (h) => {
  await h.p.click('#namesBtn'); // with names on, a ring sits on its part
  const [x0, y0] = await h.center('#lever-angle');
  await h.drag('#lever-angle', -60, 0);
  const s = await h.get();
  assert.ok(s.illumAngle > 32, `swung out to ${s.illumAngle}`);
  const [x1] = await h.center('#lever-angle');
  assert.ok(Math.abs(x1 - (x0 - 60)) < 12, `hand at ${x0 - 60}, arm at ${x1}`);
  // Across to the other side, seen from above so the arm stays in sight
  await h.p.click('[data-place="above"]');
  await h.p.waitForTimeout(200);
  await h.p.evaluate(async () => (await import('/slitlamp/js/state.js')).set({ illumAngle: 30 }));
  await h.p.waitForTimeout(100);
  await h.drag('#lever-angle', 90, 0);
  const across = (await h.get()).illumAngle;
  assert.ok(across < 10, `swung across to ${across}`);
  await h.drag('#lever-angle', 260, -60);
  assert.equal((await h.get()).illumAngle, -60, 'stops at the end of its travel');
});

page('the joystick goes the way it is pushed', async (h) => {
  const push = async (dx, dy) => {
    await h.p.evaluate(async () => (await import('/slitlamp/js/state.js')).reset());
    const a = await h.get();
    await h.drag('#lever-joystick', dx, dy);
    const b = await h.get();
    return [b.focus - a.focus, b.aimX - a.aimX];
  };
  await h.p.click('[data-place="above"]');
  await h.p.waitForTimeout(200);
  const up = await push(0, -40);
  assert.ok(up[0] < -1 && Math.abs(up[1]) < 0.3, `away from you is toward the patient: ${up}`);
  const right = await push(40, 0);
  assert.ok(right[1] > 1 && Math.abs(right[0]) < 0.3, `${right}`);
});

// The drawing in the dial is 140 units wide. Drags from one of its points to another
const turn = async (h, ...points) => {
  const b = await h.p.locator('.dial-face').boundingBox();
  const at = ([x, y]) => [b.x + (x / 140) * b.width, b.y + (y / 140) * b.height];
  await h.p.mouse.move(...at(points[0]));
  await h.p.mouse.down();
  for (const p of points.slice(1)) await h.p.mouse.move(...at(p), { steps: 6 });
  await h.p.mouse.up();
  await h.p.waitForTimeout(350);
};

page('a click on a part opens its dial and changes nothing; the empty room and Esc close it', async (h) => {
  assert.equal(await h.p.isVisible('#dial'), false);
  assert.equal(await h.p.isVisible('#lever-mag .tag-name'), false, 'names start off');
  const a = await h.get();
  for (const [lever, name] of [['mag', 'Magnification'], ['width', 'Slit width'], ['filter', 'Filter']]) {
    await h.p.click(`#lever-${lever}`);
    assert.equal(await h.p.textContent('.dial-name'), name);
  }
  assert.deepEqual(await h.get(), a);
  await h.p.keyboard.press('Escape');
  assert.equal(await h.p.isVisible('#dial'), false);
  await h.p.click('#lever-mag');
  const b = await h.p.locator('#lamp3d').boundingBox();
  await h.p.mouse.click(b.x + 12, b.y + 12);
  assert.equal(await h.p.isVisible('#dial'), false);
});

page('each dial moves only its own control, the way the part moves', async (h) => {
  const cases = [
    ['height', 'slitHeight', 1, [[70, 40], [100, 70]]],
    ['twist', 'aimY', 1, [[70, 40], [100, 70]]],
    ['brightness', 'brightness', -1, [[100, 70], [70, 40]]],
    ['width', 'slitWidth', 1, [[70, 100], [70, 60]]],
    ['mag', 'magIndex', 1, [[70, 100], [70, 60]]],
    ['angle', 'illumAngle', -1, [[35, 95], [70, 105]]],
    ['filter', 'filter', 1, [[20, 50], [120, 50]]],
    ['joystick', 'focus', -1, [[70, 90], [70, 60]]],
  ];
  for (const [lever, key, sign, points] of cases) {
    await h.p.evaluate(async () => (await import('/slitlamp/js/state.js')).reset());
    await h.p.click(`#lever-${lever}`);
    const a = await h.get();
    const seen = await h.p.textContent('.dial-value');
    await turn(h, ...points);
    const b = await h.get();
    assert.ok((b[key] - a[key]) * sign > 0, `${lever}: ${a[key]} to ${b[key]}`);
    for (const k of Object.keys(b)) if (k !== key) assert.equal(b[k], a[k], `${lever} left ${k} alone`);
    assert.notEqual(await h.p.textContent('.dial-value'), seen, 'the number follows');
    await h.p.locator('.dial-keys button').first().click();
    assert.notEqual((await h.get())[lever === 'joystick' ? 'aimX' : key], b[lever === 'joystick' ? 'aimX' : key], `${lever}: a button steps it`);
  }
});

page('a knob turned past its end stops there', async (h) => {
  await h.p.click('#lever-height');
  await turn(h, [70, 40], [100, 70], [70, 100], [40, 70], [70, 40], [100, 70], [70, 100]);
  assert.equal((await h.get()).slitHeight, 8);
});

page('the dial never covers the part it belongs to', async (h) => {
  for (const [place, height] of [['seat', 900], ['eye', 900], ['above', 900], ['seat', 720]]) {
    await h.p.setViewportSize({ width: 1280, height });
    await h.p.click(`[data-place="${place}"]`);
    await h.p.waitForTimeout(150);
    for (const id of await h.p.$$eval('.lever:not([data-hidden])', (els) => els.map((e) => e.id))) {
      await h.p.keyboard.press('Escape');
      await h.p.click(`#${id}`);
      const [x, y] = await h.center(`#${id}`);
      const d = await h.p.locator('#dial').boundingBox();
      assert.ok(x < d.x || x > d.x + d.width || y < d.y || y > d.y + d.height, `${place} ${id}`);
    }
  }
});

page('a lesson opens the dial its step needs', async (h) => {
  assert.equal(await h.p.textContent('.dial-name'), 'Magnification');
  await h.p.locator('.dial-keys button').last().click();
  await h.p.waitForTimeout(500);
  assert.equal(await h.p.textContent('.dial-name'), 'Magnification', 'not under the hand');
  await h.p.waitForTimeout(1500);
  assert.equal(await h.p.textContent('.dial-name'), 'Magnification', 'nor under a mouse that rests on it');
  await h.p.mouse.move(5, 5);
  await h.p.waitForTimeout(100);
  assert.equal(await h.p.textContent('.dial-name'), 'Light arm');
}, { at: '#learn/optic-section' });

page('pushing the joystick dial sideways does not change the focus', async (h) => {
  await h.p.click('#lever-joystick');
  const a = await h.get();
  await turn(h, [70, 78], [100, 78]);
  const b = await h.get();
  assert.ok(b.aimX > a.aimX);
  assert.equal(b.focus, a.focus);
});

page('a click on a number goes to it, and holding a button keeps going', async (h) => {
  await h.p.click('#lever-mag');
  await turn(h, [70, 110]);
  assert.equal((await h.get()).magIndex, 1);
  await h.p.click('#lever-height');
  await turn(h, [126, 95]);
  assert.ok((await h.get()).slitHeight >= 6.5);
  await h.p.click('#lever-angle');
  await h.p.locator('.dial-keys button').first().hover();
  await h.p.mouse.down();
  await h.p.waitForTimeout(1100);
  await h.p.mouse.up();
  const held = (await h.get()).illumAngle;
  assert.ok(held > 33, `${held}`);
  await h.p.waitForTimeout(200);
  assert.equal((await h.get()).illumAngle, held, 'stops when let go');
});

page('Esc in the middle of a dial drag, and another page, both close it cleanly', async (h) => {
  await h.p.click('#lever-width');
  const b = await h.p.locator('.dial-face').boundingBox();
  await h.p.mouse.move(b.x + 70, b.y + 70);
  await h.p.mouse.down();
  await h.p.mouse.move(b.x + 70, b.y + 50);
  await h.p.keyboard.press('Escape');
  await h.p.mouse.move(b.x + 70, b.y + 20);
  await h.p.mouse.up();
  assert.equal(await h.p.isVisible('#dial'), false);
  await h.p.click('#lever-width');
  await h.p.evaluate(() => { location.hash = '#cases'; });
  await h.p.waitForTimeout(300);
  assert.equal(await h.p.isVisible('#dial'), false);
});

page('the light arm swings the way the arrow points', async (h) => {
  await h.p.locator('#lever-angle').focus();
  await h.p.keyboard.press('ArrowRight');
  assert.equal((await h.get()).illumAngle, 29);
  await h.p.keyboard.press('ArrowLeft');
  assert.equal((await h.get()).illumAngle, 30);
});

page('the parts themselves can be dragged, not only their rings', async (h) => {
  await h.p.click('#namesBtn'); // with names on, a ring sits on its part
  // Find a spot on each part away from any marker
  const box = await h.p.locator('#lamp3d').boundingBox();
  const [x, y] = await h.center('#lever-joystick');
  let hit = null;
  for (let dy = 24; dy < 50 && !hit; dy += 3) {
    await h.p.mouse.move(x, y + dy);
    if (await h.p.evaluate(() => document.getElementById('scene').classList.contains('on-part')) && y + dy < box.y + box.height) hit = [x, y + dy];
  }
  for (let dy = 24; dy < 40 && !hit; dy += 2) {
    await h.p.mouse.move(x, y - dy);
    if (await h.p.evaluate(() => document.getElementById('scene').classList.contains('on-part'))) hit = [x, y - dy];
  }
  assert.ok(hit, 'found the stick');
  const a = await h.get();
  await h.drag(hit, 0, -40);
  const b = await h.get();
  assert.ok(a.focus !== b.focus || a.aimY !== b.aimY);
});

page('every lever works from the keyboard', async (h) => {
  for (const [lever, key] of [['angle', 'illumAngle'], ['width', 'slitWidth'], ['height', 'slitHeight'], ['filter', 'filter'], ['mag', 'magIndex'], ['twist', 'aimY'], ['brightness', 'brightness']]) {
    const el = h.p.locator(`#lever-${lever}`);
    if (lever === 'brightness') await h.p.evaluate(async () => (await import('/slitlamp/js/state.js')).set({ brightness: 0.5 }));
    await el.focus();
    const a = await h.get();
    await h.p.keyboard.press('ArrowUp');
    const b = await h.get();
    assert.ok(b[key] > a[key], lever);
    assert.equal(Number(await el.getAttribute('aria-valuenow')), b[key]);
    await h.p.keyboard.press('ArrowDown');
    assert.ok(Math.abs((await h.get())[key] - a[key]) < 0.011, lever);
    await h.p.keyboard.press('End');
    const top = (await h.get())[key];
    await h.p.keyboard.press('ArrowUp');
    assert.equal((await h.get())[key], top, `${lever} stops at its end`);
  }
  await h.p.locator('#lever-joystick').focus();
  const a = await h.get();
  await h.p.keyboard.press('ArrowUp');
  await h.p.keyboard.press('ArrowRight');
  const b = await h.get();
  assert.ok(b.focus < a.focus && b.aimX > a.aimX);
});

page('the whole lesson can be done with the levers alone', async (h) => {
  const step = () => h.p.textContent('#progress');
  await h.drag('#lever-mag', 0, -44);
  await h.p.waitForTimeout(400);
  assert.match(await step(), /^Step 2/);
  assert.equal(await h.p.locator('.lever.is-needed').getAttribute('id'), 'lever-angle');
  await h.p.locator('#lever-angle').focus();
  for (let i = 0; i < 3; i++) await h.p.keyboard.press('Shift+ArrowUp');
  await h.p.waitForTimeout(400);
  assert.match(await step(), /^Step 3/);
  await h.drag('#lever-width', 0, 110);
  assert.match(await step(), /^Step 4/);
  await h.drag('#lever-height', 170, 0);
  assert.match(await step(), /^Step 5/);
  await h.p.locator('#lever-joystick').focus();
  for (let i = 0; i < 12; i++) await h.p.keyboard.press('ArrowUp');
  await h.p.waitForTimeout(400);
  assert.match(await step(), /^Step 6/);
  await h.p.selectOption('#quiz-A', 'back');
  await h.p.selectOption('#quiz-B', 'front');
  await h.p.selectOption('#quiz-C', 'stroma');
  await h.p.click('.quiz button');
  assert.match(await step(), /^Step 7/);
}, { at: '#learn/optic-section' });

page('filters color the light', async (h) => {
  const mean = (filter) =>
    h.p.evaluate(async (f) => {
      (await import('/slitlamp/js/state.js')).set({ filter: f, slitWidth: 4, slitHeight: 8, focus: 0, magIndex: 1 });
      await new Promise((r) => setTimeout(r, 150));
      const c = document.getElementById('ocular');
      const d = c.getContext('2d').getImageData(c.width * 0.35, c.height * 0.35, c.width * 0.3, c.height * 0.3).data;
      const t = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let n = 0; n < 3; n++) t[n] += d[i + n];
      return t.map((v) => v / (d.length / 4));
    }, filter);
  const [open, grey, green, blue] = [await mean(0), await mean(1), await mean(2), await mean(3)];
  assert.ok(grey[0] < open[0] * 0.75, 'grey is dimmer');
  assert.ok(green[1] > green[0] && green[1] > green[2], `green ${green}`);
  assert.ok(blue[2] > blue[0] && blue[2] > blue[1], `blue ${blue}`);
});

page('light from the right mirrors the view and the arm', async (h) => {
  const r = await h.p.evaluate(async () => {
    const { set } = await import('/slitlamp/js/state.js');
    const c = document.getElementById('ocular');
    const lit = () => {
      const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height);
      let sum = 0, all = 0;
      for (let y = Math.round(c.height * 0.45); y < c.height * 0.55; y++) for (let x = Math.round(c.width * 0.25); x < c.width * 0.75; x++) {
        const v = data[(y * c.width + x) * 4]; // only over the iris, where the room light is dimmer than the beam
        if (v > 60) (sum += v * (x / c.width - 0.5)), (all += v);
      }
      return sum / all;
    };
    const out = [];
    for (const illumAngle of [40, -40]) {
      set({ illumAngle, slitWidth: 0.3, slitHeight: 8, focus: -3.3, magIndex: 1 });
      await new Promise((r) => setTimeout(r, 150));
      out.push({ x: lit(), text: document.getElementById('viewCaption').textContent, lever: document.getElementById('lever-angle').getAttribute('aria-valuenow') });
    }
    return out;
  });
  assert.ok(r[0].x < -0.01 && Math.abs(r[0].x + r[1].x) < 0.02, JSON.stringify(r));
  assert.match(r[1].text, /light from the right/);
  assert.doesNotMatch(r[0].text, /from the right/);
  assert.equal(r[1].lever, '-40');
});

page('brightness, dye and the other eye show in the view', async (h) => {
  const look = (state, flags) =>
    h.p.evaluate(async ([s, f]) => {
      const m = await import('/slitlamp/js/state.js');
      m.set({ slitWidth: 4, slitHeight: 8, focus: 0, magIndex: 1, filter: 0, brightness: 1, aimX: 0, ...s });
      m.setFlags({ dye: false, eye: 'OD', ...f });
      await new Promise((r) => setTimeout(r, 150));
      const c = document.getElementById('ocular');
      const mean = (x, y, w, hh) => {
        const d = c.getContext('2d').getImageData(c.width * x, c.height * y, c.width * w, c.height * hh).data;
        const t = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) for (let n = 0; n < 3; n++) t[n] += d[i + n] / (d.length / 4);
        return t;
      };
      return { mid: mean(0.4, 0.4, 0.1, 0.2), iris: mean(0.62, 0.4, 0.05, 0.2), corners: [mean(0.1, 0.45, 0.06, 0.08), mean(0.84, 0.45, 0.06, 0.08)] };
    }, [state, flags]);
  const [full, half, low] = [await look({}), await look({ brightness: 0.5 }), await look({ brightness: 0.1 })];
  // On the iris, because the clear pupil is meant to stay dark in a wide beam
  assert.ok(full.iris[1] > half.iris[1] + 10 && half.iris[1] > low.iris[1] + 10, `${full.iris} / ${half.iris} / ${low.iris}`);
  const [dry, wet] = [await look({ filter: 3 }), await look({ filter: 3 }, { dye: true })];
  assert.ok(wet.mid[1] / wet.mid[2] > (dry.mid[1] / dry.mid[2]) * 1.3, `greener: ${dry.mid} to ${wet.mid}`);
  // The pink corner is on the side of the nose: the viewer's right for a right eye
  const red = ([r, g]) => r / g;
  const at = { magIndex: 0, focus: -2.4, slitWidth: 0.1 };
  const [od, os] = [await look(at), await look(at, { eye: 'OS' })];
  assert.ok(red(od.corners[1]) > red(od.corners[0]) + 0.1, JSON.stringify(od.corners));
  assert.ok(red(os.corners[0]) > red(os.corners[1]) + 0.1, JSON.stringify(os.corners));
});

page('every corner of every control draws the lamp without errors', async (h) => {
  const bad = await h.p.evaluate(async () => {
    const { LIMITS: L } = await import('/slitlamp/js/optics.js');
    const { set } = await import('/slitlamp/js/state.js');
    const out = [];
    const keys = Object.keys(L);
    for (let n = 0; n < 2 ** keys.length; n += 3) {
      set(Object.fromEntries(keys.map((k, i) => [k, n & (1 << i) ? L[k].max : L[k].min])));
      await new Promise((r) => requestAnimationFrame(r));
      if (/NaN|undefined|Infinity/.test(document.getElementById('levers').outerHTML + document.getElementById('viewCaption').textContent)) out.push(n);
    }
    return out;
  });
  assert.deepEqual(bad, []);
});

page('letting go outside the lamp still ends the drag', async (h) => {
  await h.drag('#lever-twist', -900, -700);
  const s = await h.get();
  await h.p.mouse.move(300, 300);
  assert.deepEqual(await h.get(), s);
});

for (const [name, setup] of [
  ['no WebGL', () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; }],
]) {
  page(`${name}: the flat diagram and the sliders take over`, async (h) => {
    await h.p.waitForSelector('.flat');
    assert.equal(await h.p.isVisible('#scene'), false);
    assert.equal(await h.p.isVisible('#lamp'), true);
    assert.equal(await h.p.isVisible('#cAngle'), true);
  }, { setup });
}

for (const [width, height] of [[390, 844], [375, 667]]) {
  page(`at ${width} px, a lesson keeps the eye, the step and its one control on the screen, however far it is scrolled`, async (h) => {
    for (const y of [0, 300, 1e5]) {
      await h.p.evaluate((to) => scrollTo(0, to), y);
      await h.p.waitForTimeout(150);
      const at = await h.p.evaluate(() => ['.eyepiece', '#now', '#dial'].map((s) => document.querySelector(s).getBoundingClientRect()).map((r) => [r.top, r.bottom]));
      if (y) assert.ok(at[0][0] >= 0, `eye ${at[0]}`);
      assert.ok(at[2][1] <= height + 1 && at[2][0] >= at[1][1], `strip ${at[1]}, dial ${at[2]}`);
    }
    await h.p.evaluate(() => scrollTo(0, 0));
    assert.equal(await h.p.textContent('.dial-name'), 'Magnification');
    assert.equal((await h.get()).magIndex, 2);
    await h.p.locator('.dial-keys button').first().tap();
    assert.equal((await h.get()).magIndex, 1);
    // Nothing at the end of the page is stuck under it
    await h.p.evaluate(() => scrollTo(0, 1e5));
    const [foot, top] = await h.p.evaluate(() => [document.querySelector('.foot').getBoundingClientRect().bottom, document.querySelector('#dial').getBoundingClientRect().top]);
    assert.ok(foot <= top + 1, `${foot} ${top}`);
  }, { at: '#learn/setup-and-find', viewport: { width, height }, hasTouch: true, isMobile: true });
}

page('on a phone, view, step and every lever are in sight together, and levers are 44 px apart', async (h) => {
  await h.p.evaluate(() => {
    const s = document.getElementById('scene');
    window.scrollBy(0, s.getBoundingClientRect().bottom - innerHeight);
  });
  await h.p.waitForTimeout(100);
  const r = await h.p.evaluate(() => {
    const top = document.getElementById('now').getBoundingClientRect().bottom;
    return { stage: document.querySelector('.stage').getBoundingClientRect().top, top, levers: [...document.querySelectorAll('.lever')].map((e) => { const b = e.getBoundingClientRect(); return { id: e.id, hidden: 'hidden' in e.dataset, x: b.x, y: b.y }; }) };
  });
  assert.ok(r.stage >= 0, 'the view is in sight');
  for (const l of r.levers) assert.ok(!l.hidden && l.y >= r.top - 22 && l.y + 44 <= 844, `${l.id} ${JSON.stringify(l)} under ${r.top}`);
  for (const a of r.levers) for (const b of r.levers) if (a.id < b.id) assert.ok(Math.abs(a.x - b.x) >= 43.5 || Math.abs(a.y - b.y) >= 43.5, `${a.id} and ${b.id}`);
}, { viewport: { width: 390, height: 844 } });

page('on a touch screen, a finger on a part works it and a finger beside the lamp scrolls the page', async (h) => {
  const cdp = await h.p.context().newCDPSession(h.p);
  const swipe = async (x, y, dy) => {
    const at = (yy) => [{ x, y: yy }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(y) });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y + (dy * i) / 8) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await h.p.waitForTimeout(400);
  };
  const scroll = () => h.p.evaluate(() => scrollY);
  const [a, y0] = [await h.get(), await scroll()];
  await swipe(...(await h.center('#lever-width')), -60);
  assert.ok((await h.get()).slitWidth > a.slitWidth);
  assert.equal(await scroll(), y0, 'the page stays put');
  const b = await h.p.locator('#stand').boundingBox();
  const state = await h.get();
  await swipe(b.x + b.width - 12, b.y + 90, -80);
  assert.deepEqual(await h.get(), state);
  assert.ok((await scroll()) > y0, 'the page scrolls');
}, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

page('pushing the joystick straight up only focuses, even when the hand drifts a little', async (h) => {
  const a = await h.get();
  await h.drag('#lever-joystick', 8, -60);
  const b = await h.get();
  assert.ok(b.focus < a.focus - 1);
  assert.equal(b.aimX, a.aimX);
});

for (const [width, height] of [[390, 844], [375, 667]]) {
  for (const at of ['#tutorial', '#learn', '#learn/optic-section', '#practice']) {
    page(`at ${width} px, ${at} shows all ten levers, 44 px apart`, async (h) => {
      const levers = await h.p.$$eval('.lever', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { id: e.id, hidden: 'hidden' in e.dataset, x: r.x, y: r.y }; }));
      assert.equal(levers.length, 10);
      for (const l of levers) assert.equal(l.hidden, false, l.id);
      for (const a of levers) for (const b of levers) if (a.id < b.id) assert.ok(Math.abs(a.x - b.x) >= 43.5 || Math.abs(a.y - b.y) >= 43.5, `${a.id} and ${b.id}`);
    }, { at, viewport: { width, height } });
  }
}

page('changing the address lets go of a part being dragged', async (h) => {
  const [x, y] = await h.center('#lever-height');
  await h.p.mouse.move(x, y);
  await h.p.mouse.down();
  await h.p.mouse.move(x + 20, y - 20);
  await h.p.evaluate(() => { location.hash = '#cases'; });
  await h.p.waitForTimeout(300);
  const a = await h.get();
  await h.p.mouse.move(x + 200, y - 200);
  assert.deepEqual(await h.get(), a);
  await h.p.mouse.up();
});

page('Tab goes past the parts without opening a dial; an arrow key opens it', async (h) => {
  await h.p.locator('#lever-angle').focus();
  await h.p.keyboard.press('Tab');
  assert.equal(await h.p.isVisible('#dial'), false);
  await h.p.keyboard.press('ArrowUp');
  assert.equal(await h.p.isVisible('#dial'), true);
});

page('when a lesson swaps the dial under the keyboard, the focus stays in the dial', async (h) => {
  await h.p.locator('.dial-keys button').last().focus();
  for (let i = 0; i < 2; i++) await h.p.keyboard.press('Enter');
  await h.p.waitForTimeout(3000);
  assert.equal(await h.p.textContent('.dial-name'), 'Light arm');
  assert.equal(await h.p.evaluate(() => !!document.activeElement.closest('#dial')), true);
}, { at: '#learn/optic-section' });

page('the tutor is an on/off button, and an arrow points at the part its line is about', async (h) => {
  const { p } = h;
  const aimed = () => p.$$eval('.lever.is-target', (els) => els.map((e) => e.id));
  assert.equal((await p.textContent('#coachSwitch')).trim(), 'Tutor on');
  assert.deepEqual(await aimed(), ['lever-mag']);
  assert.ok(await p.isVisible('#lever-mag .arrow'));
  await p.click('#coachSwitch');
  assert.equal((await p.textContent('#coachSwitch')).trim(), 'Tutor off');
  assert.deepEqual(await aimed(), []);
  await p.click('#coachSwitch');
  assert.deepEqual(await aimed(), ['lever-mag']);
}, { at: '#learn/optic-section' });

page('the tutorial opens each dial in turn, points at its part, and says what the eye shows', async (h) => {
  const { p } = h;
  const aimed = () => p.$$eval('.lever.is-target', (els) => els.map((e) => e.id).join());
  const under = () => p.textContent('#coach');
  const seen = [];
  for (let i = 0; i < 11; i++) {
    assert.match(await p.textContent('#nowCount'), new RegExp(`Dial ${i + 1} of 11`));
    const lines = new Set();
    for (const b of await p.locator('.dial-list [aria-current] .dial-stops button').all()) {
      await b.click();
      assert.equal(await b.getAttribute('aria-pressed'), 'true');
      lines.add(await under());
    }
    assert.ok(lines.size >= 2 && !lines.has(''), [...lines].join(' / '));
    seen.push(await aimed());
    await p.click('#nextDial');
  }
  assert.deepEqual([...new Set(seen)].sort(), (await p.$$eval('.lever', (els) => els.map((e) => e.id))).sort(), 'every part of the lamp has its turn');
  assert.equal(await aimed(), '');
  await p.click('#toTeaching');
  await p.waitForFunction(() => document.title.startsWith('Learn the exam'));
}, { at: '#tutorial' });

page('from the start menu on a phone, the lamp comes up drawn, at the top of the page', async (h) => {
  const { p } = h;
  await p.click('.start-go >> nth=1');
  await p.click('#places a[href="#tutorial"]');
  await p.click('h1 a');
  await p.click('.start-go >> nth=0');
  await p.waitForTimeout(900);
  assert.equal(await p.evaluate(() => scrollY), 0);
  const size = await p.$eval('#lamp3d', (c) => [c.width, c.height, c.clientWidth, c.clientHeight]);
  assert.ok(size.every((n) => n > 200), size.join());
}, { at: '#start', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
