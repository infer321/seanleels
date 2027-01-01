// The shell: places, addresses, focus, saving, help, the tour and what happens when a screen can't load.
// The screens themselves are replaced by small stand-ins here, so these tests check only the page around them.
// Dev only. From the repo root: node --test slitlamp/tests/shell.test.js
// Needs Playwright (npm i -g playwright, or set PLAYWRIGHT to its path). Without it, the browser tests are skipped.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parse, address, pageTitle } from '../js/router.js';
import { stamped } from './stamp.mjs';

test('addresses: every place, one item, and anything unknown', () => {
  assert.deepEqual(parse(''), { place: 'learn', id: null, known: true });
  assert.deepEqual(parse('#learn/optic-section'), { place: 'learn', id: 'optic-section', known: true });
  assert.deepEqual(parse('#/cases/'), { place: 'cases', id: null, known: true });
  for (const bad of ['#nope', '#practice/x', '#cases/a/b', '#cases/<b>', '#%', '#constructor', '#toString']) {
    assert.deepEqual(parse(bad), { place: 'learn', id: null, known: false }, bad);
  }
  assert.equal(parse('#tutorial/width').known, false);
  assert.equal(parse('#start').known, true);
  for (const a of ['#tutorial', '#learn', '#cases/c1', '#practice']) assert.equal(address(parse(a)), a);
  assert.equal(pageTitle({ place: 'learn', id: null }), 'Learn the exam · Slit Lamp Simulator');
  assert.equal(pageTitle({ place: 'cases', id: 'x' }, 'Red eye'), 'Red eye · Cases · Slit Lamp Simulator');
});

const root = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png' };
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'));
} catch {}

// A stand-in screen. It uses the whole api, and leaves its subscriptions behind to check that the page cleans up
const STAND_IN = (name) => `
  export async function mount(root, api, id) {
    await window.__wait;
    window.__log = window.__log || [];
    window.__api = api;
    const log = (what) => window.__log.push(what + ' ${name}' + (id ? ' ' + id : ''));
    log('mount');
    api.onSettle(() => log('settle'));
    if (id && id !== 'missing') {
      root.innerHTML = '<h2>About ' + id + '</h2><p id="body">Text</p>';
      api.setNow({ count: 'Step 1 of 2', text: 'Do this.', hint: 'Like so.', actions: [{ id: 'showMe', label: 'Show me', primary: true, onClick: () => {
        api.save('lessons', { [id]: { done: true } });
        api.setNow({ feedback: 'Good.', actions: [] });
      } }] });
    } else root.innerHTML = '<h2>${name} list</h2><ul class="list"><li class="item"><a href="#${name}/one">One</a><span class="status">' + (api.load('lessons', {}).one ? 'Done' : 'Not started') + '</span></li></ul>';
    return { destroy() { log('destroy'); } };
  }`;
const FINDINGS = `
  export const FINDINGS = {
    hyphema: { id: 'hyphema', name: 'Hyphema', site: 'anterior chamber', description: 'About it.', sources: [{ label: 'A source', url: 'https://example.org/' }], unsourced: ['The size.'] },
    kp: { id: 'kp', name: 'Keratic precipitates', site: 'cornea', description: 'About them.', sources: [], unsourced: [] },
  };
  export const applyFindings = (list) => { window.__signs = list; };
  export const isVisible = (id, state, flags) => state.magIndex === 2 && !!flags.dye;
  export const howToSee = () => ({ hint: 'Look low.', setup: { magIndex: 2 }, dye: true });`;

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

function page(name, fn, { hash = '#learn', setup, fresh = false, ...options } = {}) {
  test(name, { skip: !chromium && 'Playwright not installed' }, async () => {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce', ...options });
    const p = await ctx.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    const js = (body) => (r) => r.fulfill({ contentType: 'text/javascript', body });
    await p.route('**/js/lessons.js*', js(STAND_IN('learn')));
    await p.route('**/js/cases.js*', js(STAND_IN('cases')));
    await p.route('**/js/procedures/index.js*', js(STAND_IN('procedures')));
    await p.route('**/js/findings/index.js*', js(FINDINGS));
    if (!fresh) await p.addInitScript(() => { if (!sessionStorage.once) { sessionStorage.once = 1; localStorage.setItem('slitlamp:open', 'true'); } });
    const h = {
      p, ctx,
      state: () => p.evaluate(async () => {
        const s = await import('/slitlamp/js/state.js');
        return { controls: { ...s.get() }, flags: { ...s.getFlags() } };
      }),
      set: (o) => p.evaluate(async (patch) => (await import('/slitlamp/js/state.js')).set(patch), o),
      title: (t) => p.waitForFunction((want) => document.title.startsWith(want), t),
      strip: (t) => p.waitForFunction((want) => document.getElementById('nowText').textContent.includes(want), t),
      focused: () => p.evaluate(() => document.activeElement.id),
      saved: (k) => p.evaluate((key) => localStorage.getItem(`slitlamp:${key}`), k),
    };
    if (setup) await setup(h);
    await p.goto(`${base}?flat${hash}`);
    await p.waitForSelector('.flat');
    try {
      await fn(h);
    } finally {
      await ctx.close();
    }
    assert.deepEqual(errors, [], 'no page errors');
  });
}

page('the list of lessons, with the lamp and the view on the page', async ({ p, title }) => {
  await title('Learn the exam · Slit Lamp Simulator');
  await p.waitForSelector('.item');
  assert.equal(await p.getAttribute('#places a[href="#learn"]', 'aria-current'), 'page');
  assert.equal(await p.locator('#places [aria-current]').count(), 1);
  assert.ok(await p.isVisible('#ocular'));
  assert.ok(await p.isVisible('.lamp-fig'));
  assert.equal(await p.getAttribute('meta[name="robots"]', 'content'), 'noindex');
  assert.match(await p.textContent('.badge'), /Work in progress/);
});

page('the five places change the panel, the title and the focus, and never the instrument', async ({ p, title, focused }) => {
  await p.evaluate(() => { window.__same = [ocular, lamp]; });
  for (const [hash, name] of [['cases', 'Cases'], ['procedures', 'Procedures'], ['practice', 'Free practice'], ['learn', 'Learn the exam'], ['tutorial', 'Learn the lamp']]) {
    await p.click(`#places a[href="#${hash}"]`);
    await title(`${name} · Slit`);
    assert.equal(await focused(), 'screenTitle');
    assert.equal(await p.textContent('#screenTitle'), name);
    assert.equal(await p.textContent('#places [aria-current]'), name);
    // As drawn: a flex link drops the space between its words
    assert.equal(await p.$eval('#places [aria-current]', (e) => getComputedStyle(e).whiteSpace), 'pre');
  }
  assert.ok(await p.evaluate(() => window.__same[0] === ocular && window.__same[1] === lamp));
});

page('the back button goes back one screen, and each one closes before the next opens', async ({ p, title }) => {
  await title('Learn the exam');
  await p.click('.item a');
  await title('About one · Learn the exam');
  assert.equal(await p.textContent('#screenTitle'), 'About one');
  await p.click('#places a[href="#cases"]');
  await p.waitForSelector('.item a[href="#cases/one"]');
  await p.goBack();
  await title('About one · Learn the exam');
  await p.goBack();
  await title('Learn the exam');
  await p.waitForSelector('.item');
  assert.deepEqual(await p.evaluate(() => window.__log.filter((x) => !x.startsWith('settle'))), [
    'mount learn', 'destroy learn', 'mount learn one', 'destroy learn one', 'mount cases', 'destroy cases', 'mount learn one', 'destroy learn one', 'mount learn',
  ]);
});

page('an unknown address goes to the lessons, and back does not return to it', async ({ p, title }) => {
  await title('Learn the exam');
  assert.equal(new URL(p.url()).hash, '#learn');
  await p.evaluate(() => { location.hash = '#practice'; });
  await title('Free practice');
  await p.evaluate(() => { location.hash = '#rubbish/x/y'; });
  await title('Learn the exam');
  assert.equal(new URL(p.url()).hash, '#learn');
  await p.goBack();
  await title('Free practice');
}, { hash: '#nothing-here' });

page('an address with no such lesson shows the list, and says so in the address and the title', async ({ p, title }) => {
  await title('Learn the exam · Slit');
  assert.equal(new URL(p.url()).hash, '#learn');
  assert.equal(await p.textContent('#screenTitle'), 'Learn the exam');
  assert.equal(await p.isVisible('#backLink'), false);
}, { hash: '#learn/missing' });

page('leaving a screen gives back a healthy eye, no dye, and the starting controls', async ({ p, state, set, title }) => {
  const start = await state();
  await p.waitForSelector('#body');
  await set({ magIndex: 3, focus: -3, filter: 3, brightness: 0.4 });
  await p.evaluate(async () => {
    window.__api.setFlags({ dye: true, eye: 'OS', findings: [{ id: 'hyphema' }], anatomyKey: true, control: 'mag' });
    const { setPainter, setOverlay } = await import('/slitlamp/js/view2d.js');
    const { setEye, EYE } = await import('/slitlamp/js/optics.js');
    window.__normal = EYE.pupilRadius;
    setPainter(() => { window.__painted = true; });
    setOverlay(() => { window.__painted = true; });
    setEye({ pupilRadius: 1 });
  });
  await p.click('#places a[href="#cases"]');
  await title('Cases');
  await p.waitForSelector('.item');
  assert.deepEqual(await state(), start);
  assert.equal(await p.textContent('#keyBtn'), 'Show anatomy key');
  const after = await p.evaluate(async () => {
    window.__painted = false;
    window.__log = [];
    const { set } = await import('/slitlamp/js/state.js');
    set({ magIndex: 1 });
    await new Promise((r) => setTimeout(r, 200));
    const { EYE } = await import('/slitlamp/js/optics.js');
    return [window.__painted, EYE.pupilRadius === window.__normal, window.__log];
  });
  assert.deepEqual(after, [false, true, ['settle cases']], 'nothing from the old screen still runs');
}, { hash: '#learn/one' });

page('the strip shows the step and its button, and never loses the focus', async ({ p, focused }) => {
  await p.waitForSelector('#showMe');
  assert.equal(await p.textContent('#nowCount'), 'Step 1 of 2:');
  assert.equal(await p.textContent('#nowText'), 'Do this.');
  await p.focus('#showMe');
  await p.keyboard.press('Enter');
  assert.equal(await p.textContent('#feedback'), 'Good.');
  assert.equal(await p.textContent('#nowText'), 'Do this.', 'what is not named stays');
  assert.equal(await focused(), 'screenTitle');
}, { hash: '#learn/one' });

page('moving on while a screen is still loading opens only the last one', async ({ p, title }) => {
  await p.evaluate(() => { window.__wait = new Promise((r) => { window.__go = r; }); });
  await p.click('#places a[href="#cases"]');
  await p.waitForTimeout(150);
  await p.click('#places a[href="#practice"]');
  await title('Free practice');
  await p.waitForSelector('#practiceFinding');
  await p.evaluate(() => window.__go());
  await p.waitForTimeout(200);
  assert.ok(await p.isVisible('#practiceFinding'));
  assert.equal(await p.locator('.item').count(), 0);
  assert.equal(await p.textContent('#screenTitle'), 'Free practice');
});

page('a screen that fails to load says so, the lamp still works, and trying again works', async ({ p, set, focused }) => {
  let broken = true;
  await p.route('**/js/cases.js*', (r) => (broken ? r.abort() : r.fallback()));
  await p.click('#places a[href="#cases"]');
  await p.waitForSelector('#retry');
  assert.match(await p.textContent('.screen-message'), /could not load/);
  assert.match(await p.textContent('#nowText'), /did not load/);
  await set({ magIndex: 2 });
  assert.equal(await p.textContent('#cMagOut'), '16×');
  broken = false;
  await p.click('#retry');
  await p.waitForSelector('.item a[href="#cases/one"]');
  assert.equal(await focused(), 'screenTitle');
  assert.equal(await p.locator('#retry').count(), 0);
});

page('a screen that breaks while opening is treated the same way', async ({ p }) => {
  await p.route('**/js/cases.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export function mount() { throw new Error("broken"); }' }));
  await p.click('#places a[href="#cases"]');
  await p.waitForSelector('#retry');
  await p.click('#places a[href="#learn"]');
  await p.waitForSelector('.item');
});

// Saving
page('progress is kept on this device, and a reload shows it', async ({ p, saved }) => {
  await p.click('#showMe');
  assert.equal(await saved('lessons'), '{"one":{"done":true}}');
  await p.goto(`${base}?flat&again#learn`);
  assert.equal(await p.textContent('.item .status'), 'Done');
}, { hash: '#learn/one' });

page('clearing progress asks first, in the page, and then clears everything', async ({ p, saved, focused }) => {
  await p.click('#showMe');
  await p.click('#helpBtn');
  await p.click('#clearBtn');
  assert.equal(await focused(), 'clearNo', 'the safe answer has the focus');
  await p.keyboard.press('Enter');
  assert.ok(await saved('lessons'), 'kept');
  assert.equal(await focused(), 'clearBtn');
  await p.click('#clearBtn');
  await p.click('#clearYes');
  assert.match(await p.textContent('#clearDone'), /Cleared/);
  assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('slitlamp:')).length), 0);
  await p.keyboard.press('Escape');
  await p.click('#backLink');
  assert.equal(await p.textContent('.item .status'), 'Not started');
}, { hash: '#learn/one' });

const noStorage = async ({ p }) => {
  await p.addInitScript(() => {
    for (const k of ['getItem', 'setItem', 'removeItem']) Storage.prototype[k] = () => { throw new DOMException('blocked', 'SecurityError'); };
  });
};
page('with storage off, everything works for this visit', async ({ p }) => {
  await p.click('.item a');
  await p.click('#showMe');
  await p.click('#backLink');
  await p.waitForSelector('.item');
  assert.equal(await p.textContent('.item .status'), 'Done');
}, { setup: noStorage, fresh: true });

page('damaged saved data does not stop the page', async ({ p }) => {
  assert.ok(await p.isVisible('.item'));
  await p.click('#places a[href="#practice"]');
  assert.ok(await p.isChecked('[value="OD"]'));
}, { setup: ({ p }) => p.addInitScript(() => { localStorage.setItem('slitlamp:lessons', '{oops'); localStorage.setItem('slitlamp:eye', '7'); }) });

// Tour
page('the tour never starts by itself, and Help plays it', async ({ p, focused }) => {
  assert.equal(await p.isVisible('#tour'), false);
  await p.click('#helpBtn');
  await p.click('#tourAgain');
  assert.equal(await focused(), 'tourNext');
  const seen = [];
  for (let i = 0; i < 4; i++) {
    seen.push(await p.evaluate(() => document.querySelector('.tour-target')?.id || document.querySelector('.tour-target')?.classList[0]));
    await p.click('#tourNext');
  }
  assert.deepEqual(seen, ['stage', 'sliders', 'now', 'places']);
  assert.equal(await p.isVisible('#tour'), false);
  assert.equal(await p.locator('.tour-target').count(), 0);
  await p.click('#helpBtn');
  await p.click('#tourAgain');
  assert.ok(await p.isVisible('#tour'));
  assert.equal(await focused(), 'tourNext');
  await p.keyboard.press('Escape');
  assert.equal(await p.isVisible('#tour'), false);
  assert.equal(await focused(), 'helpBtn');
});

page('the tour leaves out what is not on the page yet', async ({ p }) => {
  await p.click('#helpBtn');
  await p.click('#tourAgain');
  assert.match(await p.textContent('#tourCount'), /1 of 3/);
}, { fresh: true });

page('the tour never blocks: the page works under it, and a lesson closes it', async ({ p }) => {
  await p.click('#helpBtn');
  await p.click('#tourAgain');
  await p.click('#keyBtn');
  assert.equal(await p.getAttribute('#keyBtn', 'aria-pressed'), 'true');
  await p.click('.item a');
  await p.waitForSelector('#showMe');
  assert.equal(await p.isVisible('#tour'), false);
}, { viewport: { width: 390, height: 844 } });

// The first visit: only Learn the lamp and Learn the exam show
const CASES = '#places a[href="#cases"]';
page('a first visit opens the start menu: two choices, one gold, and no lamp yet', async ({ p, title }) => {
  await title('Start');
  assert.equal(new URL(p.url()).hash, '#start');
  assert.deepEqual(await p.$$eval('.start-go', (els) => els.map((e) => [e.textContent, e.hash, e.classList.contains('primary')])), [['Start with the dials', '#tutorial', true], ['Start the lessons', '#learn', false]]);
  for (const s of ['.stage', '.room', '#sliders', '#places', '#skipFirst']) assert.equal(await p.isVisible(s), false, s);
  await p.click('.start-go >> nth=0');
  await title('Learn the lamp');
  assert.ok(await p.isVisible('#ocular'));
  assert.ok((await p.$eval('#ocular', (c) => c.width)) > 200, 'the eye is drawn at its size');
  await p.goto(`${base}?flat&again`);
  await title('Learn the lamp'); // back where they were
  await p.click('h1 a');
  await title('Start');
}, { hash: '', fresh: true });

page('a first lesson shows its first step, and nothing else asks for attention', async ({ p, title, state }) => {
  await title('About setup-and-find');
  assert.equal(new URL(p.url()).hash, '#learn/setup-and-find');
  await p.waitForSelector('#showMe');
  for (const s of ['#places a[href="#cases"]', '#places a[href="#practice"]', '#tour', '#keyBtn']) assert.equal(await p.isVisible(s), false, s);
  assert.ok(await p.isVisible('#places a[href="#tutorial"]'));
  assert.ok(await p.isVisible('#skipFirst'));
  assert.equal((await state()).flags.plain, true);
}, { hash: '#learn/setup-and-find', fresh: true });

page('skipping shows every place, keeps the focus, and is remembered', async ({ p, focused, state }) => {
  await p.focus('#skipFirst');
  await p.keyboard.press('Enter');
  assert.ok(await p.isVisible(CASES));
  assert.equal(await p.isVisible('#skipFirst'), false);
  assert.equal(await p.evaluate(() => document.activeElement.getAttribute('href')), '#learn');
  assert.equal((await state()).flags.plain, false);
  await p.goto(`${base}?flat&again#learn`);
  await p.waitForSelector('.item');
  assert.ok(await p.isVisible(CASES));
}, { hash: '#learn/setup-and-find', fresh: true });

page('finishing the first lesson shows every place at once', async ({ p }) => {
  assert.equal(await p.isVisible(CASES), false);
  await p.click('#showMe');
  assert.ok(await p.isVisible(CASES));
}, { hash: '#learn/setup-and-find', fresh: true });

page('a link to a case still works on a first visit, and the places stay after it', async ({ p, title }) => {
  await title('About one · Cases');
  assert.ok(await p.isVisible(CASES));
  await p.click('#places a[href="#learn"]');
  await p.waitForSelector('.item');
  assert.ok(await p.isVisible(CASES));
}, { hash: '#cases/one', fresh: true });

for (const [name, key, value, at] of [
  ['the lesson that was left half done', 'lesson', { id: 'lens', step: 2 }, '#learn/lens'],
  ['the next lesson that is not done', 'lessons', { 'setup-and-find': { done: true } }, '#learn/optic-section'],
]) {
  page(`coming back opens ${name}, with every place there`, async ({ p }) => {
    await p.waitForSelector('#showMe');
    assert.equal(new URL(p.url()).hash, at);
    assert.equal(await p.isVisible(CASES), key === 'lessons');
  }, { hash: '', fresh: true, setup: ({ p }) => p.addInitScript(([k, v]) => localStorage.setItem(`slitlamp:${k}`, JSON.stringify(v)), [key, value]) });
}

page('work saved before this rule counts: earlier cases show every place', async ({ p }) => {
  await p.waitForSelector('.start-go');
  assert.ok(await p.isVisible(CASES));
}, { hash: '', fresh: true, setup: ({ p }) => p.addInitScript(() => localStorage.setItem('slitlamp:cases', '{"case-1":{"status":"solved"}}')) });

for (const [width, height] of [[1440, 900], [1280, 720], [1920, 1080], [1024, 768]]) {
  page(`the eye is bigger than the lamp at ${width} x ${height}`, async ({ p }) => {
    await p.waitForSelector('#showMe');
    const [eye, stage, room] = await p.$$eval('.eyepiece, .stage, .room', (els) => ['eyepiece', 'stage', 'room'].map((c) => els.find((e) => e.classList.contains(c)).getBoundingClientRect()).map((r) => ({ w: r.width, bottom: r.bottom })));
    assert.ok(stage.w > room.w, `${stage.w} for the eye, ${room.w} for the lamp`);
    assert.ok(eye.w > height * 0.5, `${eye.w} across`);
    assert.ok(eye.bottom <= height, 'all of the eye is in sight');
  }, { hash: '#learn/one', viewport: { width, height } });
}

// Help
page('Help opens with the keyboard, closes with Escape, and gives the focus back', async ({ p, focused }) => {
  await p.focus('#helpBtn');
  await p.keyboard.press('Enter');
  assert.ok(await p.isVisible('#help'));
  const text = await p.textContent('#help');
  for (const need of [/Keyboard/, /Drag/, /does not show/, /Sources/, /No source yet/, /last updated/, /this device only/, /Not medical advice/]) assert.match(text, need);
  await p.keyboard.press('Escape');
  assert.equal(await p.isVisible('#help'), false);
  assert.equal(await focused(), 'helpBtn');
});

page('the skip link keeps the address', async ({ p, focused }) => {
  await p.focus('.skip-link');
  await p.keyboard.press('Enter');
  assert.equal(await focused(), 'screenTitle');
  assert.equal(new URL(p.url()).hash, '#cases');
}, { hash: '#cases' });

// Free practice
page('free practice: the eye is remembered, the dye goes in, and a sign can be shown', async ({ p, state, saved }) => {
  await p.check('[value="OS"]');
  assert.equal((await state()).flags.eye, 'OS');
  assert.equal(await saved('eye'), '"OS"');
  assert.match(await p.textContent('#practiceSide'), /right/);
  await p.check('#practiceDye');
  assert.equal((await state()).flags.dye, true);
  await p.uncheck('#practiceDye');
  await p.selectOption('#practiceFinding', 'hyphema');
  assert.deepEqual(await p.evaluate(() => window.__signs), [{ id: 'hyphema' }]);
  assert.match(await p.textContent('#practiceText'), /About it/);
  assert.match(await p.textContent('#nowText'), /not in view yet/);
  await p.click('#practiceShow');
  assert.match(await p.textContent('#nowText'), /you can see it now/);
  assert.ok(await p.isChecked('#practiceDye'));
  await p.click('#practiceReset');
  const s = await state();
  assert.equal(s.flags.dye, false);
  assert.equal(s.flags.eye, 'OS');
  assert.equal(s.controls.magIndex, 0);
  assert.deepEqual(await p.evaluate(() => window.__signs), []);
  await p.click('#places a[href="#learn"]');
  await p.waitForSelector('.item');
  assert.equal((await state()).flags.eye, 'OD');
  await p.click('#places a[href="#practice"]');
  assert.ok(await p.isChecked('[value="OS"]'));
}, { hash: '#practice' });

// Sliders
page('the angle slider says which side the light comes from, and brightness has a slider', async ({ p, set, state }) => {
  assert.equal(await p.textContent('#cAngleOut'), '30 degrees, from the left');
  await set({ illumAngle: 0 });
  assert.equal(await p.textContent('#cAngleOut'), '0 degrees, straight on');
  assert.deepEqual(await p.$eval('#cAngle', (e) => [e.min, e.max]), ['-60', '60']);
  await set({ illumAngle: -30 });
  assert.equal(await p.getAttribute('#cAngle', 'aria-valuetext'), '30 degrees, from the right');
  await p.focus('#cBright');
  await p.keyboard.press('Home');
  assert.equal((await state()).controls.brightness, 0.1);
  assert.equal(await p.textContent('#cBrightOut'), '10%');
});

// Layout
for (const width of [390, 375, 320]) {
  page(`nothing is wider than a ${width} px phone, and everything is big enough to press`, async ({ p }) => {
    for (const hash of ['#learn', '#learn/one', '#cases', '#procedures/one', '#practice']) {
      await p.evaluate((x) => { location.hash = x; }, hash);
      await p.waitForSelector('.screen-root h2', { state: 'attached' });
      assert.ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, hash);
    }
    await p.click('#helpBtn');
    assert.ok((await p.evaluate(() => help.scrollWidth - help.clientWidth)) <= 0, 'help');
    const small = await p.$$eval('button, select, nav a, summary', (els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.id || e.textContent));
    assert.deepEqual(small, []);
  }, { viewport: { width, height: 740 } });
}

page('on a laptop, the step, the lamp and the eye fit without scrolling', async ({ p }) => {
  await p.waitForSelector('#showMe');
  // The description under the view may run past the fold; the eye and the coach's line may not
  const bottoms = await p.$$eval('.now, .eyepiece, .lamp-fig', (els) => els.map((e) => e.getBoundingClientRect().bottom));
  assert.ok(bottoms.every((b) => b <= 900), `${bottoms}`);
}, { hash: '#learn/one', viewport: { width: 1440, height: 900 } });

page('on a phone, the view and the step stay in sight at the end of the page', async ({ p }) => {
  await p.waitForSelector('#showMe');
  await p.evaluate(() => scrollTo(0, document.querySelector('#screen').offsetTop + scrollY - 300));
  const [stage, now] = await p.$$eval('.stage, .now', (els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
  assert.ok(stage[0] >= -1 && now[0] >= stage[1] - 2 && now[1] < 500, `${stage} ${now}`);
}, { hash: '#learn/one', viewport: { width: 390, height: 844 } });

page('on a phone, opening a lesson from far down the list shows the lamp from its top', async ({ p, title }) => {
  await p.waitForSelector('.item');
  await p.evaluate(() => scrollTo(0, 1e5));
  await p.evaluate(() => { location.hash = '#learn/one'; });
  await title('About one');
  await p.waitForTimeout(300);
  const [now, room] = await p.$$eval('.now, .room', (els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
  assert.ok(room[0] >= now[1] - 1, `strip ends at ${now[1]}, lamp starts at ${room[0]}`);
}, { viewport: { width: 390, height: 844 } });

page('on paper there is only the panel, on white', async ({ p }) => {
  await p.waitForSelector('#showMe');
  await p.emulateMedia({ media: 'print', colorScheme: 'dark' });
  for (const s of ['.top', '.stage', '.room', '.now', '.sliders', '.foot']) assert.equal(await p.isVisible(s), false, s);
  assert.ok(await p.isVisible('#body'));
  assert.equal(await p.innerText('#printTitle'), 'About one');
  assert.ok(await p.isVisible('.print-note'));
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)');
}, { hash: '#learn/one', colorScheme: 'dark' });

test('without JavaScript there is an explanation and a figure, and nothing that does not work', { skip: !chromium && 'Playwright not installed' }, async () => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const p = await ctx.newPage();
  await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
  await p.goto(base);
  assert.ok(await p.locator('.noscript p').first().isVisible());
  assert.ok(await p.locator('.ref svg').isVisible());
  for (const s of ['.sim', '#helpBtn', '#places', '#tour']) assert.equal(await p.locator(s).isVisible(), false, s);
  await ctx.close();
});

for (const [width, height] of [[1440, 900], [1280, 720]]) {
  page(`at ${width} px, an item puts its panel, the lamp and the view side by side, with the sliders last`, async ({ p }) => {
    await p.waitForSelector('#showMe');
    const box = (s) => p.$eval(s, (e) => { const r = e.getBoundingClientRect(); return { x: r.left, right: r.right, y: r.top, bottom: r.bottom }; });
    const [panel, room, stage, sliders, now] = [await box('#screen'), await box('.room'), await box('.stage'), await box('#sliders'), await box('#now')];
    assert.ok(panel.right <= room.x && room.right <= stage.x, 'panel, lamp, view from left to right');
    assert.ok(panel.y >= now.bottom && Math.abs(panel.y - room.y) < 2 && panel.bottom <= height, `${panel.y} to ${panel.bottom}`);
    assert.ok(sliders.y >= room.bottom);
    await p.$eval('#body', (e) => { e.style.height = '3000px'; });
    assert.ok((await box('#screen')).bottom <= height, 'a long panel scrolls by itself');
  }, { hash: '#learn/one', viewport: { width, height } });
}

page('on a phone, the panel comes before the sliders, and before the lamp when the work is there', async ({ p }) => {
  await p.waitForSelector('#showMe');
  const order = () => p.$$eval('.room, #screen, #sliders', (els) => els.map((e) => [e.id || 'room', e.getBoundingClientRect().top]).sort((a, b) => a[1] - b[1]).map((e) => e[0]));
  assert.deepEqual(await order(), ['room', 'screen', 'sliders']);
  await p.evaluate(() => window.__api.setNow({ work: 'panel' }));
  assert.deepEqual(await order(), ['screen', 'room', 'sliders']);
}, { hash: '#learn/one', viewport: { width: 390, height: 844 } });

test('new code never loses to an old saved copy: the version in index.html matches the files', () => {
  assert.equal(stamped(), stamped(stamped()), 'stamping twice changes nothing');
  assert.ok(readFileSync(new URL('../index.html', import.meta.url), 'utf8') === stamped(), 'run: node slitlamp/tests/stamp.mjs');
});

test('every script and style sheet is asked for by its version, and once', { skip: !chromium && 'Playwright not installed' }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
  const asked = [];
  p.on('request', (r) => /\/slitlamp\/.*\.(js|css)(\?|$)/.test(r.url()) && asked.push(r.url()));
  await p.goto(`${base}#learn/lens`);
  await p.waitForSelector('.step');
  for (const at of ['cases/case-1', 'cases', 'procedures', 'practice']) {
    await p.evaluate((h) => { location.hash = h; }, at);
    await p.waitForFunction(() => !/Loading/.test(document.getElementById('nowText').textContent));
  }
  await p.waitForTimeout(300);
  assert.ok(asked.length > 20, `${asked.length} files`);
  assert.deepEqual(asked.filter((u) => !/\?v=\w{8}$/.test(u)), []);
  assert.equal(new Set(asked).size, asked.length, 'nothing twice');
  await ctx.close();
});
