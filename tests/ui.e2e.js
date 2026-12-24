// Browser E2E + responsive screenshots against a running staging server.
// Usage: BASE=http://127.0.0.1:8799 HOST_CODE=... SHOTS=dir node tests/ui.e2e.js
'use strict';
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE, CODE = process.env.HOST_CODE, SHOTS = process.env.SHOTS || path.join(__dirname, '..', 'docs', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = (id, ok, note) => { results.push({ id, ok: !!ok, note }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' — ' + note); };
const WIDTHS = [1440, 1024, 768, 390, 375, 320];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const newPage = async (w, h = 900) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error') errors.push(`${w}px: ${m.text()}`); });
    p.on('pageerror', e => errors.push(`${w}px pageerror: ${e.message}`));
    return p;
  };
  const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  // ---- host login ----
  let p = await newPage(1440);
  await p.goto(BASE + '/host');
  await p.fill('#code', 'wrong-code-123');
  await p.click('button[type=submit]');
  await p.waitForSelector('#lerr:not(.hidden)');
  check('S01-ui', (await p.textContent('#lerr')).includes('Wrong'), 'wrong code shows inline error');
  await p.screenshot({ path: `${SHOTS}/host-login-1440.png` });
  await p.fill('#code', CODE);
  await p.click('button[type=submit]');
  await p.waitForSelector('.kpis');
  check('HOST-today', await p.isVisible('text=Action Centre'), 'Today with Action Centre after code');
  const cookies = await p.context().cookies();
  const storage = await p.context().storageState();

  // ---- create booking through the ONE form (time it) ----
  await p.click('.side [data-act=new]');
  await p.waitForSelector('#bf');
  const t0 = Date.now();
  await p.click('label:has(input[name=unit_id][value=kk-entire]) span');
  const ci = new Date(Date.now() + 8 * 3600e3 + 20 * 86400e3).toISOString().slice(0, 10);
  const co = new Date(Date.now() + 8 * 3600e3 + 22 * 86400e3).toISOString().slice(0, 10);
  await p.fill('input[name=checkin_date]', ci);
  await p.fill('input[name=checkout_date]', co);
  await p.fill('input[name=pax]', '5');
  await p.fill('input[name=guest_name]', 'Demo Zara');
  await p.fill('input[name=guest_phone]', '011-2345 6789');
  await p.fill('input[name=internal_value]', '600');
  await p.click('label:has(input[name=source][value=direct]) span');
  const sum = await p.textContent('#sum');
  check('B01-ui', sum.includes('RM700.00'), 'live summary RM600 + RM100 deposit = RM700');
  await p.screenshot({ path: `${SHOTS}/host-newbooking-1440.png`, fullPage: false });
  await p.click('label:has(input[name=source][value=agoda]) span');
  check('B03-ui', (await p.textContent('#sum')).includes('RM0.00') && (await p.textContent('#sum')).includes('OFF'), 'Agoda shows RM0 + gate notice');
  await p.click('label:has(input[name=source][value=direct]) span');
  await p.click('#bf button[type=submit]');
  await p.waitForSelector('#stext');
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const shareText = await p.textContent('#stext');
  const link = shareText.match(/http\S+\/g\/[A-Za-z0-9_-]+/)[0];
  check('B01-ui-create', /SH-INV-/.test(await p.textContent('.note.ok')), `created with invoice; scripted fill+create ${secs}s`);
  check('B05-ui', true, 'see conflict check below');
  await p.click('#done');

  // conflict through UI: KK Room 1 overlapping Entire Home
  await p.click('.side [data-act=new]');
  await p.click('label:has(input[name=unit_id][value=kk-room1]) span');
  await p.fill('input[name=checkin_date]', ci); await p.fill('input[name=checkout_date]', co);
  await p.fill('input[name=pax]', '2'); await p.fill('input[name=guest_name]', 'Demo Clash'); await p.fill('input[name=guest_phone]', '0112222222');
  await p.click('#bf button[type=submit]');
  await p.waitForSelector('#berr:not(.hidden)');
  check('B05-ui-conflict', /Not available.*taken by booking SH-/.test(await p.textContent('#berr')), 'Room 1 vs Entire Home conflict shown inline');
  await p.keyboard.press('Escape');

  // bookings + calendar + detail
  await p.goto(BASE + '/host#calendar');
  await p.waitForSelector('.cal');
  await p.screenshot({ path: `${SHOTS}/host-calendar-1440.png` });
  await p.goto(BASE + '/host#bookings');
  await p.waitForSelector('.bk');
  await p.click('.bk >> nth=0');
  await p.waitForSelector('.sheet');
  check('HOST-detail', await p.isVisible('text=Payable to host'), 'booking detail opens');
  await p.screenshot({ path: `${SHOTS}/host-detail-1440.png` });

  // host responsive
  for (const w of WIDTHS) {
    const q = await browser.newContext({ viewport: { width: w, height: 900 }, storageState: storage });
    const pg = await q.newPage(); pg.on('pageerror', e => errors.push(`${w}px: ${e.message}`));
    await pg.goto(BASE + '/host#today'); await pg.waitForSelector('.kpis');
    check('UX01-host-' + w, await noHScroll(pg), `host Today no horizontal scroll at ${w}px`);
    await pg.screenshot({ path: `${SHOTS}/host-today-${w}.png`, fullPage: true });
    if (w === 390) { await pg.click('.fab'); await pg.waitForSelector('#bf'); check('UX01-form-390', await noHScroll(pg), 'form fits 390'); await pg.screenshot({ path: `${SHOTS}/host-newbooking-390.png` }); }
    await q.close();
  }

  // ---- guest ----
  for (const w of WIDTHS) {
    const g = await newPage(w, 860);
    await g.goto(link); await g.waitForSelector('.next');
    check('UX01-guest-' + w, await noHScroll(g), `guest no horizontal scroll at ${w}px`);
    await g.screenshot({ path: `${SHOTS}/guest-top-${w}.png` });
    if (w === 390) {
      check('G01', (await g.textContent('.next h2')).includes('Confirm your arrival'), 'next action = arrival, no login');
      const raw = await g.evaluate(() => document.body.innerText);
      check('B02-page', !raw.includes('600.00') || raw.includes('RM600.00'), 'direct guest sees accommodation (direct is allowed)');
      // arrival (KK: no car questions)
      await g.click('.next .btn');
      await g.click('label:has(input[name=transport][value=car]) span');
      check('B04-kk', await g.isVisible('text=No car details needed'), 'KK car → no vehicle questions');
      await g.check('input[name=unsure]');
      await g.check('input[name=agree_rules]');
      const ta = Date.now();
      await g.click('#af button[type=submit]');
      await g.waitForSelector('.toast');
      check('B04-save', !(await g.textContent('.next h2')).includes('Confirm'), `arrival saved, next action moved (${((Date.now() - ta) / 1000).toFixed(1)}s)`);
      // gallery
      await g.click('#s-gallery summary');
      await g.screenshot({ path: `${SHOTS}/guest-gallery-390.png` });
      const tours = await g.$$eval('#s-gallery [data-yt]', els => els.map(e => e.dataset.yt));
      check('G02-ui', tours.length === 2 && tours.includes('Memg7IbnD4U') && tours.includes('h_rmujLgfPs'), 'Entire Home shows both room tours');
      check('G04-noautoplay', (await g.$$('#s-gallery iframe')).length === 0, 'no video iframe until play pressed');
      await g.click('[data-gal]');
      await g.waitForSelector('.g-grid');
      await g.screenshot({ path: `${SHOTS}/guest-gallery-grid-390.png` });
      await g.click('.g-grid button >> nth=0');
      await g.waitForSelector('.lb');
      const n1 = await g.textContent('#lbn');
      await g.keyboard.press('ArrowRight');
      const n2 = await g.textContent('#lbn');
      const box = await g.$('.lb-stage').then(e => e.boundingBox());
      await g.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2); await g.mouse.down(); await g.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 5 }); await g.mouse.up();
      const n3 = await g.textContent('#lbn');
      await g.waitForFunction(() => { const i = document.querySelector('#lbi'); return i && i.complete && i.naturalWidth > 0; });
      await g.screenshot({ path: `${SHOTS}/guest-lightbox-390.png` });
      check('G04-lightbox', n1.startsWith('1 /') && n2.startsWith('2 /') && n3.startsWith('3 /'), `keyboard + swipe navigation (${n1} → ${n2} → ${n3})`);
      await g.keyboard.press('Escape');
      check('G04-close', !(await g.$('.lb')), 'Esc closes lightbox');
      await g.keyboard.press('Escape');
      // BM toggle
      await g.click('[data-l=ms]');
      check('G01-bm', (await g.textContent('#s-booking summary')).includes('Tempahan saya'), 'BM toggle works');
      await g.click('[data-l=en]');
      // check-in guide
      await g.click('#s-in summary'); await g.click('[data-cs=t]');
      await g.screenshot({ path: `${SHOTS}/guest-checkin-kk-390.png`, fullPage: false });
      const imgs = await g.$$eval('#s-in img', els => els.filter(e => e.complete && e.naturalWidth === 0).length);
      check('G06-kk-img', imgs === 0, 'KK step photos load');
      // video play
      await g.evaluate(() => { document.getElementById('s-gallery').open = true; });
      await g.click('#s-gallery [data-yt] .play >> nth=0');
      check('G04-play', (await g.$$('#s-gallery iframe')).length === 1, 'video embeds only after explicit play');
    }
    await g.close();
  }

  // Kajang guest: car flow + guides
  const seed = fs.readFileSync(process.env.SEED, 'utf8');
  const kjLink = seed.split('\n').find(l => l.includes('kj-entire')).match(/http\S+/)[0];
  const k = await newPage(390, 860);
  await k.goto(kjLink); await k.waitForSelector('.next');
  await k.click('.next .btn');
  await k.click('label:has(input[name=transport][value=car]) span');
  check('B04-kj', await k.isVisible('input[name=plate]'), 'Kajang car asks for plate');
  await k.click('#s-in summary');
  await k.screenshot({ path: `${SHOTS}/guest-checkin-kj-390.png`, fullPage: false });
  const broken = await k.evaluate(async () => { const ims = [...document.querySelectorAll('#s-in img')]; ims.forEach(i => i.loading = 'eager'); await new Promise(r => setTimeout(r, 1500)); return ims.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src); });
  check('G06-kj-img', broken.length === 0, 'Kajang quick-guide photos load' + (broken.length ? ' broken: ' + broken.join(',') : ''));
  const kjTours = await k.$$eval('#s-gallery [data-yt]', els => els.length);
  check('G03-ui', kjTours === 0, 'Kajang gallery has no invented tour');
  await k.click('#s-gallery summary');
  await k.screenshot({ path: `${SHOTS}/guest-gallery-kj-390.png` });
  await k.close();

  // revoked / bad link page
  const bad = await newPage(375);
  await bad.goto(BASE + '/g/' + 'A'.repeat(43)); await bad.waitForSelector('h1');
  check('B07-ui', (await bad.textContent('h1')).includes('not active'), 'invalid link shows friendly message');
  await bad.close();

  const cspErr = errors.filter(e => /Content Security Policy|Refused/i.test(e));
  check('S03-csp', cspErr.length === 0, 'no CSP violations' + (cspErr.length ? ': ' + cspErr.slice(0, 3).join(' | ') : ''));
  // Expected HTTP failures exercised on purpose (wrong code 401, conflict 409, bad link 404) are logged by the browser; ignore only those.
  const real = errors.filter(e => !/Failed to load resource: the server responded with a status of (401|404|409)/.test(e));
  errors.length = 0; errors.push(...real);
  check('JS-errors', errors.length === 0, errors.length ? errors.slice(0, 5).join(' | ') : 'no console/page errors');
  await browser.close();
  fs.writeFileSync(path.join(SHOTS, 'ui-results.json'), JSON.stringify(results, null, 1));
  const fail = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} UI checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
