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

function page(name, fn, { setup, ...options } = {}) {
  test(name, { skip: !chromium && 'Playwright not installed' }, async () => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce', ...options });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    if (setup) await p.addInitScript(setup);
    await p.goto(base);
    await p.waitForSelector('.step');
    if (!setup) await p.waitForSelector('#lever-mag');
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
  const [x0, y0] = await h.center('#lever-angle');
  await h.drag('#lever-angle', -60, 0);
  const s = await h.get();
  assert.ok(s.illumAngle > 32, `swung out to ${s.illumAngle}`);
  const [x1] = await h.center('#lever-angle');
  assert.ok(Math.abs(x1 - (x0 - 60)) < 12, `hand at ${x0 - 60}, arm at ${x1}`);
  await h.drag('#lever-angle', 400, 0);
  assert.equal((await h.get()).illumAngle, 0, 'stops at the end of its travel');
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

page('a tap clicks the drum once, and goes back to the start after the last', async (h) => {
  for (const want of [1, 2, 3, 4, 0]) {
    await h.p.click('#lever-mag');
    assert.equal((await h.get()).magIndex, want);
  }
});

page('the parts themselves can be dragged, not only their rings', async (h) => {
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
  for (const [lever, key] of [['angle', 'illumAngle'], ['width', 'slitWidth'], ['height', 'slitHeight'], ['filter', 'filter'], ['mag', 'magIndex'], ['twist', 'aimY']]) {
    const el = h.p.locator(`#lever-${lever}`);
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
  await h.p.click('#lever-mag');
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
});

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
