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
  // signedIn: reuse the host's saved sign-in (cookie on the Node server, localStorage id on Apps Script).
  const newPage = async (w, h = 900, signedIn = false) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, ...(signedIn ? { storageState: storage } : {}) });
    const p = await ctx.newPage();
    // Any red error toast the app shows is reported as an error (catches UI races, not just JS exceptions).
    await p.addInitScript(() => { new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('toast') && n.classList.contains('bad')) console.error('ERROR-TOAST: ' + n.textContent); }).observe(document, { childList: true, subtree: true }); });
    p.on('console', m => { if (m.type() === 'error') errors.push(`${w}px: ${m.text()}`); });
    p.on('pageerror', e => errors.push(`${w}px pageerror: ${e.message}`));
    return p;
  };
  // Wait for a toast whose text matches (an earlier toast may still be visible for ~3s).
  const toastLike = async (p, re) => { try { await p.waitForFunction((src) => [...document.querySelectorAll('.toast')].some(t => new RegExp(src).test(t.textContent)), re.source, { timeout: 15000 }); } catch {} return p.textContent('.toast').catch(() => ''); };
  const noHScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

  // ---- host login ----
  let p = await newPage(1440);
  await p.goto(BASE + '/host');
  await p.fill('#code', 'wrong-code-123');
  await p.click('button[type=submit]');
  await p.waitForSelector('#lerr:not(.hidden)');
  check('S01-ui', (await p.textContent('#lerr')).includes('Wrong'), 'wrong code shows inline error');
  { await p.click('#lgeye'); const shown = await p.getAttribute('#code', 'type'); await p.click('#lgeye'); const hidden = await p.getAttribute('#code', 'type');
    check('LG-eye', shown === 'text' && hidden === 'password', 'login: eye button shows and hides the code'); }
  await p.screenshot({ path: `${SHOTS}/host-login-1440.png` });
  await p.fill('#code', CODE);
  await p.click('button[type=submit]');
  await p.waitForSelector('.kpis');
  check('HOST-today', await p.isVisible('text=Action Centre'), 'Today with Action Centre after code');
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
  { const n1 = await p.textContent('#nbn'); await p.click('#nbx'); const stay = await p.isVisible('input[name=checkin_date]');
    check('NB-steps', /1 of 3|1 daripada 3/.test(n1) && !stay && await p.isVisible('input[name=guest_name]'), 'new booking: screen 1 room & dates → Next → screen 2 guest'); }
  await p.fill('input[name=guest_name]', 'Demo Zara');
  await p.fill('input[name=guest_phone]', '011-2345 6789');
  await p.click('label:has(input[name=source][value=direct]) span');
  await p.click('#nbx');
  await p.fill('input[name=internal_value]', '600');
  check('NB-review', /Demo Zara/.test(await p.textContent('#nbrev')), 'screen 3 shows the stay and guest to check, with Edit');
  const sum = await p.textContent('#sum');
  check('B01-ui', sum.includes('RM700.00'), 'live summary RM600 + RM100 deposit = RM700');
  await p.screenshot({ path: `${SHOTS}/host-newbooking-1440.png`, fullPage: false });
  await p.click('[data-nbgo="1"]'); await p.click('label:has(input[name=source][value=agoda]) span'); await p.click('#nbx');
  { const s3 = await p.textContent('#sum');
    check('B03-ui', s3.includes('RM100.00') && !s3.includes('RM600') && /Room price is paid on Agoda/.test(s3), 'Agoda: guest pays only the RM100 deposit here; room price stays on Agoda (internal value hidden)'); }
  await p.click('[data-nbgo="1"]'); await p.click('label:has(input[name=source][value=direct]) span'); await p.click('#nbx');
  await p.click('#bf button[type=submit]');
  await p.waitForSelector('#stext');
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  const shareText = await p.textContent('#stext');
  const link = shareText.match(/http\S+\/g\/[A-Za-z0-9_-]+/)[0];
  check('B01-ui-create', /SH-INV-/.test(await p.textContent('.note.ok')), `created with invoice; scripted fill+create ${secs}s`);
  check('B05-ui', true, 'see conflict check below');
  await p.click('#done');
  { // search: from any page, by a phone typed the local way, across every date (even with the Past tab on)
    await p.click('.topbar [data-act=find]'); await p.waitForSelector('#q');
    const focused = await p.evaluate(() => document.activeElement && document.activeElement.id === 'q');
    await p.click('[data-r=past]'); await p.fill('#q', '011 2345 6789');
    await p.waitForSelector('#bsn:not([hidden])', { timeout: 8000 }).catch(() => {});
    const found = !!(await p.$('#bl .bk:has-text("Demo Zara")'));
    const note = await p.textContent('#bsn');
    await p.fill('#q', 'SH-NO-SUCH'); await p.waitForSelector('#bl .empty:text-matches("matches|sepadan")', { timeout: 8000 }).catch(() => {});
    const none = await p.textContent('#bl .empty');
    await p.fill('#q', ''); await p.click('[data-r=up]'); await p.waitForTimeout(400);
    check('BK-search', focused && found && /found|dijumpai/.test(note) && /matches|sepadan/.test(none), `search icon opens Bookings with the box focused; "011 2345 6789" finds Demo Zara with the Past tab on (${note.trim()})`); }

  // conflict through UI: KK Room 1 overlapping Entire Home
  await p.click('.side [data-act=new]');
  await p.click('label:has(input[name=unit_id][value=kk-room1]) span');
  await p.fill('input[name=checkin_date]', ci); await p.fill('input[name=checkout_date]', co);
  await p.fill('input[name=pax]', '2'); await p.click('#nbx'); await p.fill('input[name=guest_name]', 'Demo Clash'); await p.fill('input[name=guest_phone]', '0112222222'); await p.click('#nbx');
  await p.click('#bf button[type=submit]');
  await p.waitForSelector('#berr:not(.hidden)');
  check('B05-ui-conflict', /Not available.*taken by booking SH-/.test(await p.textContent('#berr')), 'Room 1 vs Entire Home conflict shown inline');
  await p.keyboard.press('Escape');

  // bookings + calendar + detail
  await p.goto(BASE + '/host#calendar');
  await p.waitForSelector('.calm .mp');
  check('CAL-month-1440', (await p.$$eval('.calm .md', x => x.length)) >= 28 && (await p.$$eval('.calm .md', x => x.length)) % 7 === 0, 'whole month in week rows');
  await p.screenshot({ path: `${SHOTS}/host-calendar-1440.png` });
  check('CAL-lanes-all', (await p.getAttribute('.calm', 'data-lanes')) === '3', 'All homestays: a lane per room');
  const eh = await p.$$eval('.mp[title*="KK Entire Home"]', x => x.map(e => e.querySelector('i').textContent));
  check('CAL-entire-home', eh.length >= 1 && eh.every(t => t === 'EH') && /EH\s*KK Entire Home/.test(await p.textContent('.legend')), 'KK Entire Home shown once with its own EH tag: ' + eh.join(','));
  await p.click('.chip >> text=Kajang 2'); await p.waitForSelector('.calm[data-lanes="1"]');
  check('CAL-filter', !(await p.textContent('.legend')).includes('KK Room'), 'filter shows one homestay');
  await p.click('.mp:not(.blk) >> nth=0'); await p.waitForSelector('.sheet >> text=Payable to host');
  check('CAL-tap-bar', true, 'tapping a bar opens the booking');
  { await p.click('.sheet [data-bst="before"]'); await p.click('.sheet details.acc:has(#ef) > summary');
    const old = await p.inputValue('#ef [name=guest_name]'); await p.fill('#ef [name=guest_name]', old + ' Edited');
    await p.click('#ef [type=submit]'); await p.waitForSelector('.sheet .bk-hero', { state: 'detached' }).catch(() => {}); await p.waitForSelector('.sheet .bk-hero');
    const title = await p.textContent('.sheet-head');
    check('BK-edit-guest', title.includes(old + ' Edited'), `guest name fixed from the booking: "${old}" → "${old} Edited"`); }
  await p.keyboard.press('Escape');
  await p.goto(BASE + '/host#bookings');
  await p.waitForSelector('.bk');
  await p.click('.bk >> nth=0');
  await p.waitForSelector('.sheet >> text=Payable to host');
  check('HOST-detail', await p.isVisible('text=Payable to host'), 'booking detail opens');
  { const tabs = await p.$$eval('.sheet .bst [data-bst]', e => e.map(x => x.dataset.bst)), vis = await p.$$eval('.sheet [data-bstp]', e => e.filter(x => !x.hidden).length);
    await p.click('.sheet [data-bst=out]'); const outVis = await p.$$eval('.sheet [data-bstp]', e => e.filter(x => !x.hidden).map(x => x.dataset.bstp));
    await p.click('.sheet .danger-zone > summary'); p.once('dialog', dl => dl.accept('WRONG'));
    await p.click('.sheet [data-x=cancel]'); await p.waitForSelector('text=Code did not match');
    check('HOST-stages', tabs.join() === 'before,arrive,stay,out' && vis === 1 && outVis.join() === 'out' && await p.isVisible('.sheet .bstat'),
      'booking screen: 4 stage tabs, one shown at a time; cancel needs the booking code typed (wrong code changes nothing)');
    await p.click('.sheet [data-bst=before]'); }
  { const href = await p.getAttribute('.sheet #gpv', 'href');
    const pv = await browser.newPage(); const posts = []; pv.on('request', r => { if (r.method() !== 'GET' && /\/api\//.test(r.url())) posts.push(r.url()); });
    await pv.goto(href); await pv.waitForSelector('.next'); const bar = await pv.textContent('.pv-bar');
    await pv.evaluate(() => { SHG.show('arrival'); const fm = document.querySelector('#s-arrival form'); if (fm) fm.requestSubmit(); }); await pv.waitForTimeout(600);
    check('HOST-preview', /preview|pratonton/i.test(bar) && /[?&]preview=1/.test(href) && posts.length === 0, 'host opens the guest page read-only: banner shown, nothing sent (' + posts.length + ' writes)');
    await pv.close(); }
  { await p.keyboard.press('Escape'); await p.evaluate(() => localStorage.setItem('sh1_hlang', 'ms')); await p.reload(); await p.waitForSelector('.bk');
    const nav = await p.textContent('.bottom-nav'), top = await p.textContent('.topbar');
    await p.click('.bk >> nth=0'); await p.waitForSelector('.sheet .bst'); const tabs = await p.textContent('.sheet .bst'), wa = await p.$$eval('.sheet .share-box', e => e.length);
    check('HOST-bm', /Tempahan/.test(nav) && /Kalendar/.test(nav) && /Tempahan baru/.test(top) && /Sebelum/.test(tabs) && /Ketibaan/.test(tabs) && wa > 0,
      'host app in BM after choosing BM: nav, top bar and booking stages translated');
    await p.keyboard.press('Escape'); await p.evaluate(() => localStorage.setItem('sh1_hlang', 'en')); await p.reload(); await p.waitForSelector('.bk'); await p.click('.bk >> nth=0'); await p.waitForSelector('.sheet >> text=Payable to host'); }
  await p.screenshot({ path: `${SHOTS}/host-detail-1440.png` });

  // host responsive
  for (const w of WIDTHS) {
    const q = await browser.newContext({ viewport: { width: w, height: 900 }, storageState: storage });
    const pg = await q.newPage(); pg.on('pageerror', e => errors.push(`${w}px: ${e.message}`));
    await pg.goto(BASE + '/host#today'); await pg.waitForSelector('.kpis');
    check('UX01-host-' + w, await noHScroll(pg), `host Today no horizontal scroll at ${w}px`);
    await pg.screenshot({ path: `${SHOTS}/host-today-${w}.png`, fullPage: true });
    await pg.goto(BASE + '/host#calendar'); await pg.waitForSelector('.calm .md');
    const cols = await pg.$$eval('.calm .md', x => x.length);
    const fitsH = await pg.evaluate(() => document.querySelector('.calm').getBoundingClientRect().height < (window.innerWidth < 768 ? 520 : window.innerHeight));
    check('CAL-fit-' + w, await noHScroll(pg) && cols >= 28 && fitsH, `whole month (${cols} days) fits ${w}px wide, ${fitsH ? 'within' : 'taller than'} one screen`);
    await pg.screenshot({ path: `${SHOTS}/host-calendar-${w}.png` });
    if (w === 390) {
      await pg.click('.md:not(.out) >> nth=20'); await pg.waitForSelector('#bf');
      check('CAL-tap-empty', (await pg.$eval('#bf [name=checkin_date]', i => i.value)) > '2000', 'tapping an empty day opens New booking with that date'); await pg.keyboard.press('Escape');
      await pg.goto(BASE + '/host#finance'); await pg.waitForSelector('#ff');
      check('UX02-finance-390', await noHScroll(pg), 'finance filters fit 390'); await pg.screenshot({ path: `${SHOTS}/host-finance-390.png` });
      await pg.goto(BASE + '/host#today'); await pg.waitForSelector('.kpis');
    }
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
      { const tabs = await g.$$eval('.stg-t', e => e.map(x => x.dataset.stg)), vis = await g.$$eval('.stg-p', e => e.filter(x => !x.hidden).map(x => x.id));
        await g.click('.stg-t[data-stg=stay]'); const vis2 = await g.$$eval('.stg-p', e => e.filter(x => !x.hidden).map(x => x.id));
        await g.click('[data-bar=in]'); const vis3 = await g.$$eval('.stg-p', e => e.filter(x => !x.hidden).map(x => x.id));
        check('G-stg', tabs.join() === 'before,arrive,stay,out' && vis.join() === 'st-before' && vis2.join() === 'st-stay' && vis3.join() === 'st-arrive' && await g.isVisible('.gbar'),
          'stay shown as 4 stages left → right (one page at a time), bottom bar jumps to check-in');
        await g.click('.stg-t[data-stg=before]'); }
      { const td = await g.$$eval('.todo-l li', e => e.map(x => x.className)), cnt = await g.textContent('.todo-h span');
        check('G-todo', td.length >= 3 && td.every(c => c === 'td-todo') && /0 of/.test(cnt) && (await g.$$('.stg-t.need[data-stg=before]')).length === 1,
          `what-to-do-now checklist: ${td.length} items to do (${cnt}), Before stage flagged`); }
      const raw = await g.evaluate(() => document.body.innerText);
      check('B02-page', !raw.includes('600.00') || raw.includes('RM600.00'), 'direct guest sees accommodation (direct is allowed)');
      // arrival (KK: no car questions)
      await g.click('.next .btn');
      check('B04-kk', !(await g.$('#af input[name=mode]')) && await g.isVisible('#af a[href*="maps"]') && /DBKK/.test(await g.textContent('#af')), 'KK: no transport question — Google Maps, parking rates and the DBKK public-parking note');
      { // P3: the main button opens arrival full screen, one step at a time
        const top1 = await g.textContent('#s-arrival.focus .wz-top').catch(() => '');
        await g.click('#s-arrival.focus [data-wzn]'); const top2 = await g.textContent('#s-arrival.focus .wz-top');
        check('P3-steps', /1 (of|daripada) 3/.test(top1) && /2 (of|daripada) 3/.test(top2) && await g.isVisible('#af select[name=eta]'), `arrival opens full screen in steps: ${top1.trim()} → ${top2.trim()}`);
      }
      const etas = await g.$$eval('#af select[name=eta] option', o => o.map(x => x.value).filter(v => /^\d/.test(v)));
      check('B04-eta', etas[0] === '10:00' && etas.length >= 20, 'arrival time is picked from a list starting 10:00 AM: ' + etas[0] + '…' + etas[etas.length - 1]);
      await g.selectOption('#af select[name=eta]', '11:00');
      check('B04-eta-early', /early check-in/i.test(await g.textContent('[data-eta-tip]')), 'arriving before 3 PM points to the early check-in request');
      await g.selectOption('#af select[name=eta]', 'unsure');
      await g.click('#s-arrival.focus [data-wzn]');
      await g.check('input[name=agree_rules]');
      const ta = Date.now();
      await g.click('#af button[type=submit]');
      await g.waitForSelector('.res-pop'); const arrPop = await g.textContent('.res-pop'); await g.click('.res-pop [data-res=ok]');
      check('P1-result', /Arrival details saved|Butiran ketibaan disimpan/.test(arrPop), 'saving arrival shows the ✓ success popup: ' + arrPop.trim().slice(0, 40));
      check('B04-save', !(await g.textContent('.next h2')).includes('Confirm'), `arrival saved, next action moved (${((Date.now() - ta) / 1000).toFixed(1)}s)`);
      check('P3-home', !(await g.$('.sec.focus')) && await g.evaluate(() => !document.body.classList.contains('focus-on')), 'after saving, OK returns to the home view');
      // gallery
      await g.evaluate((id) => SHG.show(id), 'gallery'); await g.waitForTimeout(150);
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
      check('G01-bm', (await g.textContent('#s-booking .sec-h')).includes('Tempahan saya'), 'BM toggle works');
      await g.click('[data-l=en]');
      // check-in guide
      await g.evaluate((id) => SHG.show(id), 'in'); await g.waitForTimeout(150);
      await g.screenshot({ path: `${SHOTS}/guest-checkin-kk-390.png`, fullPage: false });
      const imgs = await g.$$eval('#s-in img', els => els.filter(e => e.complete && e.naturalWidth === 0).length);
      check('G06-kk-img', imgs === 0, 'KK step photos load');
      // video play
      await g.evaluate(() => { SHG.show('gallery'); });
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
  { // check-in day (seed stay starts today): tasks still open → next-step card on top, Today card below it
    const today = await k.$('.tdy'), order = await k.evaluate(() => { const n = document.querySelector('.next'), d = document.querySelector('.tdy'); return !!(n && d && (n.compareDocumentPosition(d) & 4)); });
    const steps = await k.$$('.tdy .tdy-s'), lock = await k.$('.tdy .tdy-s.lock [data-go=in]'), maps = await k.$('.tdy a[href*="maps"], .tdy a[href*="google"]');
    check('G-today-below', !!today && order && steps.length >= 3 && !!lock && !!maps, `arrival day with tasks open: Today card under the next step (${steps.length} steps: get there → park → get in → help; codes locked)`); }
  await k.click('.next .btn');
  await k.click('label:has(input[name=mode][value=multi]) span');
  const reqd = await k.$$eval('#af [data-car] input', els => els.map(e => e.name + ':' + e.required));
  check('B04-kj', reqd.length === 8 && reqd.every(x => x.endsWith(':true')) && ['plate', 'model', 'colour', 'driver'].every(n => reqd.some(x => x.startsWith(n))), '2+ cars → two car cards, plate/model/colour/driver all required');
  await k.click('[data-ncar="3"]');
  check('B04-kj-3', (await k.$$('#af [data-car]')).length === 3, 'choose 3 cars → three car cards');
  await k.screenshot({ path: `${SHOTS}/guest-arrival-kj-390.png`, fullPage: false });
  { await k.evaluate(() => SHG.stage('arrive')); await k.waitForTimeout(200);
    const rows = await k.$$eval('#s-in .ci-card .my-r', e => e.length), hidden = !(await k.isVisible('#s-in .ci-wz'));
    await k.click('#s-in .ci-card .btn-primary'); await k.waitForSelector('#s-in.focus');
    const top = await k.textContent('#s-in.focus .wz-top');
    check('P3-ci', rows === 3 && hidden && /1 (of|daripada) 3/.test(top) && !(await k.isVisible('#s-in .ci-card')), `check-in: small 3-row card on the dashboard, Start opens step 1 of 3 full screen (${top.trim()})`);
    await k.click('#s-in.focus .fx'); await k.waitForTimeout(200); }
  { await k.evaluate(() => SHG.show('home')); await k.waitForTimeout(300);
    const tabs = await k.$$eval('#s-home [data-hg]', x => x.map(e => e.dataset.hg)), vis = await k.$$eval('#s-home [data-hgp]', x => x.filter(e => !e.hidden).length);
    await k.click('#s-home [data-hg="kitchen"]'); const kit = await k.isVisible('#s-home [data-hgp="kitchen"] details.how'), room = await k.isVisible('#s-home [data-hgp="room"]');
    await k.evaluate(() => SHG.show('rules')); await k.waitForTimeout(300); const rt = await k.$$eval('#s-rules [data-hg]', x => x.length);
    await k.click('#s-rules [data-hg="care"]'); const care = await k.isVisible('#s-rules [data-hgp="care"] .care');
    check('GG-tabs', tabs.length >= 4 && vis === 1 && kit && !room && rt >= 2 && care, `house guide in ${tabs.length} topic tabs (one shown at a time; Kitchen has the stove/microwave how-tos); rules in ${rt} tabs`); }
  await k.evaluate(() => SHG.focus('in', 2)); await k.waitForTimeout(150);
  const steps = await k.$$eval('#s-in .gstep', els => els.length), strips = await k.$$eval('#s-in .strip .sp', els => els.length), vbtn = await k.$$eval('#s-in .gstep [data-vid]', els => els.length);
  check('G06-kj-steps', steps >= 8 && strips >= 20 && vbtn === steps, `detailed check-in: ${steps} steps, ${strips} route photos, a video on every step`);
  check('P3-ci-list', (await k.$$('#s-in .wiz-nav')).length === 0 && (await k.$$eval('#s-in .glist .gstep', e => e.filter(x => x.offsetParent).length)) === steps, `check-in step 3 is one photo list (${steps} cards), no pager inside the step`);
  { const c1 = await k.textContent('#s-in .gcar-c'); await k.click('#s-in [data-gn]'); await k.waitForTimeout(700);
    const c2 = await k.textContent('#s-in .gcar-c'), vb = await k.$$('#s-in .vbig'), att = await k.$$('#s-in [data-ws="0"] .ci-att, #s-in [data-ws="0"] .poster');
    await k.click('#s-in [data-vx] >> nth=0'); const vxOpen = await k.$eval('#s-in .vbig-p', e => !e.hidden && !!e.querySelector('[data-yt]'));
    await k.click('#s-in [data-vx] >> nth=0'); const vxShut = await k.$eval('#s-in .vbig-p', e => e.hidden);
    check('P3-ci-vx', vxOpen && vxShut, 'other video button opens the video inline and closes again');
    check('P3-ci-cards', /^1 \/ \d+/.test(c1.trim()) && /^2 \//.test(c2.trim()) && vb.length >= 1 && att.length >= 2 && !(await k.$eval('#s-in [data-gn]', e => e.classList.contains('btn-primary'))), `photo steps move right with Next (${c1.trim()} → ${c2.trim()}); light photo buttons; other video is a big button; step 1 shows ATTENTION + poster open`);
    await k.click('#s-in [data-gp]'); await k.waitForTimeout(700); }
  await k.click('#s-in .gstep .gs-more summary >> nth=0');
  await k.click('#s-in .gstep [data-vid] >> nth=0'); await k.waitForSelector('.sheet .vframe iframe');
  check('G06-kj-vid', /youtube-nocookie\.com\/embed\//.test(await k.getAttribute('.sheet .vframe iframe', 'src')), 'step video opens in a player');
  await k.keyboard.press('Escape');
  await k.evaluate(() => document.querySelectorAll('#s-in .gs-more').forEach(d => { d.open = true; }));
  await k.click('#s-in .gstep .strip .sp >> nth=0'); await k.waitForSelector('.lb');
  { const n1 = await k.textContent('#lbn'); await k.click('.lb [data-lbn]'); await k.click('.lb [data-lbn]');
    const n3 = await k.textContent('#lbn'), cap = await k.textContent('#lbs');
    check('P3-lb-steps', parseInt(n3) === parseInt(n1) + 2 && /\/ \d{2,}/.test(n1) && /(Step|Langkah) \d+ (of|daripada) \d+ ·/.test(cap), `photo viewer walks all step photos with Next (${n1.trim()} → ${n3.trim()}), caption: ${cap}`);
    await k.click('.lb [data-lbp]'); await k.click('.lb [data-lbp]'); }
  check('G06-kj-zoom', !!(await k.$('.lb .lb-stage img')) && !!(await k.$('#s-in.focus')), 'tapping a route photo enlarges it (full screen stays open)'); await k.keyboard.press('Escape');
  await k.screenshot({ path: `${SHOTS}/guest-checkin-kj-390.png`, fullPage: false });
  await k.evaluate(() => SHG.unfocus()); await k.evaluate(() => SHG.show('out')); await k.waitForTimeout(200);
  { // the step pager still runs the checkout route guide
    const bar = () => k.$eval('#s-out .wiz-bar i', e => Math.round(parseFloat(e.style.width)));
    const n = await k.$$eval('#s-out .wiz .gstep', e => e.length);
    const b1 = await bar(), vis1 = await k.$$eval('#s-out .gstep.on', e => e.length);
    await k.click('#s-out [data-wnext]'); await k.click('#s-out [data-wnext]');
    const b3 = await bar(), on3 = await k.$eval('#s-out .gstep.on', e => e.dataset.i);
    check('G06-kj-pager', vis1 === 1 && on3 === '2' && b3 > b1, `checkout route: one step at a time; Next → step 3, progress ${b1}% → ${b3}%`);
    for (let i = 0; i < n && !(await k.$('#s-out .wiz.done')); i++) await k.click('#s-out [data-wnext]');
    check('G06-kj-done', (await bar()) === 100 && await k.isVisible('#s-out .wiz-done'), 'last step → Done fills the progress bar'); }
  const broken = await k.evaluate(async () => { const ims = [...document.querySelectorAll('#s-in img')]; ims.forEach(i => i.loading = 'eager'); await new Promise(r => setTimeout(r, 1500)); return ims.filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src); });
  check('G06-kj-img', broken.length === 0, 'Kajang step-by-step photos load' + (broken.length ? ' broken: ' + broken.join(',') : ''));
  const kjTours = await k.$$eval('#s-gallery [data-yt]', els => els.length);
  check('G03-ui', kjTours === 0, 'Kajang gallery has no invented tour');
  await k.evaluate((id) => SHG.show(id), 'gallery'); await k.waitForTimeout(150);
  await k.screenshot({ path: `${SHOTS}/guest-gallery-kj-390.png` });
  await k.close();

  // ---- P03: payment centre end-to-end (demo images only) ----
  const mk = async (label, w, h) => { const q = await newPage(w, h); await q.setContent(`<div style="width:${w}px;height:${h}px;display:grid;place-items:center;background:#fff;font:700 22px sans-serif;border:6px dashed #604B3E;box-sizing:border-box;text-align:center">${label}</div>`); const f = path.join(SHOTS, label.replace(/\W+/g, '-') + '.png'); await q.screenshot({ path: f }); await q.close(); return f; };
  const demoQr = await mk('DEMO QR · NOT PAYABLE', 300, 300), demoReceipt = await mk('DEMO RECEIPT RM450 STAGING', 360, 640), demoVq = await mk('DEMO VISITOR QR', 300, 300);
  const hp = await newPage(1440, 900, true);
  await hp.goto(BASE + '/host#more'); await hp.waitForSelector('[data-recv=kajang2]');
  { await hp.click('[data-qr=suterabay]'); await hp.waitForSelector('#qrc');
    await hp.click('#qrc [data-wal=ms]'); await hp.click('#qrc summary:has-text("Entire Home")');
    const box = await hp.locator('#qrc details[open] .share-box').textContent(), href = await hp.getAttribute('#qrc details[open] a.btn-wa', 'href');
    check('R-ui-quick', /OKAY/.test(box) && /DEPOSIT KESELAMATAN: RM100/.test(box) && /Room 2 — 1 Bedroom/.test(box) && /^https:\/\/wa\.me\/\?text=/.test(href || ''), 'quick reply (Sutera Bay Entire Home, BM) ready to copy / WhatsApp');
    await hp.click('#qrc [data-wal=en]'); await hp.click('.sheet .x'); }
  await hp.click('[data-recv=kajang2]'); await hp.waitForSelector('#rf');
  await hp.setInputFiles('#rf input[name=qr]', demoQr);
  await hp.click('#rf button[type=submit]'); await hp.waitForSelector('#rf', { state: 'detached' });
  const g3 = await newPage(390, 844);
  await g3.goto(kjLink); await g3.waitForSelector('.next');
  await g3.evaluate(() => { SHG.show('arrival'); });
  await g3.click('label:has(input[name=mode][value=one]) span');
  await g3.fill('#af input[name=plate]', 'wxy 1234');
  await g3.selectOption('#af select[name=eta]', 'unsure');
  await g3.check('#af input[name=agree_rules]');
  await g3.click('#af button[type=submit]'); await g3.waitForSelector('#aerr:not(.hidden)');
  check('B04-kj-required', /model|colour|warna/i.test(await g3.textContent('#aerr')) && (await g3.$$('#af [aria-invalid=true]')).length === 2, 'missing car model/colour is refused on the page');
  await g3.fill('#af input[name=model]', 'Perodua Myvi'); await g3.fill('#af input[name=colour]', 'White');
  await g3.click('#af button[type=submit]'); await g3.waitForSelector('#s-arrival .pill.ok'); await g3.click('.res-pop [data-res=ok]');
  await g3.evaluate(() => { SHG.show('pay'); });
  const qrOk = await g3.evaluate(async () => { const i = document.querySelector('.payqr'); if (!i) return false; await i.decode().catch(() => {}); return i.naturalWidth > 0; });
  check('P-ui-qr', qrOk && await g3.isVisible('[data-pm=qr]') && !(await g3.isVisible('[data-pm=bank]')), 'DuitNow QR shown first when the host has one');
  await g3.click('label:has(input[name=pm][value=bank]) span');
  check('P-ui-bank', await g3.isVisible('text=0000 0000 0000') && !(await g3.isVisible('[data-pm=qr]')), 'switch to bank transfer shows DEMO bank details');
  const lockAmt = await g3.inputValue('#pf input[name=amount]');
  await g3.click('label:has(input[name=plan][value=full]) span');
  const fullAmt = await g3.inputValue('#pf input[name=amount]');
  check('P-ui-plan', lockAmt === '100.00' && fullAmt === '450.00', `direct guest chooses deposit only (${lockAmt}) or full (${fullAmt})`);
  await g3.screenshot({ path: `${SHOTS}/guest-pay-390.png`, fullPage: false });
  // Late checkout request → host answers in Today → guest sees the answer
  await g3.evaluate(() => { SHG.show('time'); });
  const chips = await g3.$$eval('fieldset[data-tm=late_checkout] .tchip', e => e.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  check('T-ui-one', (await g3.$$('#tmf button[type=submit]')).length === 1, 'one Send button for check-in and checkout together');
  await g3.click('fieldset[data-tm=late_checkout] label.tchip:has(input[value="13:00"]) span');
  await g3.click('#tmf button[type=submit]'); await g3.waitForSelector('#s-time .tm-st');
  check('T-ui-guest', chips.some(c => /12:00.*(Free|Percuma)/i.test(c)) && chips.some(c => /1:00.*\+RM/.test(c)) && /waiting|menunggu/i.test(await g3.textContent('#s-time .tm-st')) && (await g3.$$('#s-time a.btn-wa')).length === 1,
    'checkout choices (12:00 free, 1 PM +fee) → request pending + WhatsApp host button: ' + chips.slice(0, 3).join(' | '));
  await g3.locator('#s-time').screenshot({ path: `${SHOTS}/guest-times-390.png` });
  { await g3.evaluate(() => SHG.show('out')); await g3.waitForTimeout(300);
    const jr = await g3.$('#s-out .wiz-jump');
    if (jr) { const n = await g3.$$eval('#s-out .wiz-jump [data-wj]', e => e.length); await g3.click(`#s-out .wiz-jump [data-wj="${n - 2}"]`); await g3.waitForTimeout(300);
      const on = await g3.$eval('#s-out .wiz .gstep.on', e => Number(e.dataset.i)), cur = await g3.$eval('#s-out .wiz-jump [aria-current=step]', e => Number(e.dataset.wj));
      check('B-jump', on === n - 2 && cur === n - 2, `step-number row: tap ${n - 1} of ${n} → that step shows`); }
    else check('B-jump', false, 'no step-number row on the checkout route guide'); }
  { await g3.click('.gbar [data-bar=help]'); await g3.waitForSelector('.sheet .hp-list');
    const hrefs = await g3.$$eval('.sheet a.hp-t', e => e.map(x => x.href)), tb = await g3.$$('.sheet [data-hp-time]');
    await g3.click('.sheet [data-hp-time]'); await g3.waitForTimeout(400);
    check('B-help', hrefs.length >= 6 && hrefs.every(h => h.startsWith('https://wa.me/') && /SH-/.test(decodeURIComponent(h))) && tb.length === 1 && !(await g3.$('.sheet .hp-list')),
      'one help path: Help opens topics → WhatsApp with booking code; early/late goes to the in-app request'); }
  await hp.goto(BASE + '/host#bookings'); await hp.goto(BASE + '/host#today'); await hp.waitForSelector('[data-treq]');
  await hp.click('[data-treq]'); await hp.waitForSelector('#trf');
  const feeSug = await hp.inputValue('#trf input[name=fee]');
  await hp.screenshot({ path: `${SHOTS}/host-time-request-1440.png` });
  await hp.click('#trf [data-dec=decline]'); await hp.waitForSelector('.sheet a.btn-wa');
  const waHref = await hp.getAttribute('.sheet a.btn-wa', 'href');
  await hp.click('.sheet [data-close]'); await hp.goto(BASE + '/host#more');
  await g3.reload(); await g3.waitForSelector('.next, .tdy'); await g3.evaluate(() => { SHG.show('time'); });
  check('T-ui-host', Number(feeSug) > 0 && /^https:\/\/wa\.me\/\d+\?text=/.test(waHref) && /not available|tidak dapat/i.test(await g3.textContent('#s-time')), `host sees suggested fee RM${feeSug}, declines, gets a WhatsApp reply link; guest link shows the answer`);
  await g3.evaluate(() => { SHG.show('pay'); });
  await g3.click('label:has(input[name=pm][value=bank]) span'); await g3.click('label:has(input[name=plan][value=full]) span');
  await g3.locator('#s-pay').scrollIntoViewIfNeeded();
  await g3.setInputFiles('#pf input[name=file]', demoReceipt);
  await g3.click('#pf button[type=submit]');
  await g3.waitForSelector('.res-pop'); await g3.click('.res-pop [data-res=ok]');
  await g3.waitForSelector('#s-pay >> text=/Being checked|Sedang disemak/');
  check('P01-ui', (await g3.textContent('#s-pay')).match(/Being checked|Sedang disemak/) && !(await g3.$('#pf')), 'proof sent → "being checked", no receipt yet');
  { const pc = await g3.textContent('.next .pchip.wait').catch(() => '');
    check('GC-paychip', /RM\d/.test(pc) && /host/i.test(pc), `main card says the proof is being checked: "${pc.trim().slice(0, 70)}"`); }
  await hp.goto(BASE + '/host#today'); await hp.waitForSelector('[data-proof]');
  check('H-tier', (await hp.$$('.tg-host [data-proof]')).length >= 1 && (await hp.$$('.tg-guest [data-proof]')).length === 0 && (await hp.$$('.tg-guest [data-share]')).length >= 1 && (await hp.$$('.bk .tier')).length >= 1,
    'host Today: proof to check under Your move, guest-owed items under Waiting for guest, status chip on every booking row');
  await hp.click('[data-proof]'); await hp.waitForSelector('#pvn');
  await hp.waitForSelector('.proof-img[src^="blob:"]', { timeout: 15000 }).catch(() => {}); // private image loads through the API
  const imgOk = await hp.evaluate(async () => { const i = document.querySelector('.proof-img'); await i.decode().catch(() => {}); return i.naturalWidth > 0; });
  check('P-ui-review', imgOk, 'host sees the proof image next to the expected amounts');
  { const n1 = await hp.textContent('#pvn'); await hp.click('#pvx'); await hp.click('#pvx'); const stuck = await hp.textContent('#pvn');
    await hp.fill('#apf input[name=bank_ref]', 'DEMO-REF-0001'); await hp.click('#pvx');
    check('PV-steps', /1 of 3|1 daripada 3/.test(n1) && /2 of 3|2 daripada 3/.test(stuck) && /DEMO-REF-0001/.test(await hp.textContent('#pvsum')), 'check payment: proof → bank (needs the bank reference) → approve summary'); }
  await hp.screenshot({ path: `${SHOTS}/host-review-1440.png` });
  await hp.click('button[form=apf]');
  const toastTxt = await hp.waitForSelector('.toast >> text=/SH-OR-|wrong|fail|error/i', { timeout: 15000 }).then(t => t.textContent()).catch(async () => 'no result toast: ' + await hp.textContent('.toast').catch(() => '-'));
  check('P02-ui', /SH-OR-\d{4}-\d{4}/.test(toastTxt) && /SH-DR-/.test(toastTxt) && /SH-RV-/.test(toastTxt), 'Approve & record → ' + toastTxt);
  await hp.waitForSelector('#vqf');
  await hp.setInputFiles('#vqf input[type=file]', demoVq);
  await hp.click('#vqf button[type=submit]');
  await hp.waitForSelector('text=Parking form saved');
  await hp.waitForSelector('#vqf .pill.ok');
  await hp.screenshot({ path: `${SHOTS}/host-detail-paid-1440.png` });
  await g3.reload(); await g3.waitForSelector('.next, .tdy');
  { const full = await g3.$('.tdy:not(.next)'), next = await g3.$('section.next'), go = await g3.$('.tdy .tdy-s.go [data-go=in]'), cd = await g3.$('.hero-cd');
    const h = full ? await g3.textContent('.tdy h2') : '';
    check('G-today-full', !!full && !next && !!go && !cd && /Arrival day|Hari ketibaan/.test(h), 'arrival day, paid + arrival done: the Today card replaces the next-step card; "Open self check-in" is the main button'); }
  await g3.evaluate(() => { SHG.show('in'); SHG.show('pay'); });
  const docs = await g3.$$eval('#s-pay a.doc', as => as.map(a => a.getAttribute('data-api-href')));
  const pdf = await g3.evaluate(async (u) => { try { const x = await SH.fetchBlob(u); return { ok: true, type: x.blob.type }; } catch (e) { return { ok: false, type: e.message }; } }, docs[docs.length - 1]);
  check('D01-ui', docs.length === 3 && pdf.ok && pdf.type === 'application/pdf', `guest has ${docs.length} PDFs (INV, OR, DR), download OK`);
  { // tapping a receipt opens a new tab and loads the PDF through the API (same path on GitHub Pages + Apps Script)
    const [pop] = await Promise.all([g3.waitForEvent('popup', { timeout: 15000 }), g3.click('#s-pay a.doc >> nth=-1')]);
    const b = await g3.evaluate(async (u) => { const x = await SH.fetchBlob(u); const h = new Uint8Array(await x.blob.slice(0, 5).arrayBuffer()); return { type: x.blob.type, size: x.blob.size, head: String.fromCharCode(...h) }; }, docs[docs.length - 1]);
    check('D01-open', !!pop && b.type === 'application/pdf' && b.head === '%PDF-' && b.size > 500, `tapping a receipt opens a tab with the PDF (${b.type}, ${b.size} bytes)`); await pop.close().catch(() => {});
  }
  const mytHour = new Date(Date.now() + 8 * 3600e3).getUTCHours();
  const inTxt = await g3.textContent('#s-in');
  check('A01-ui', mytHour >= 12 ? inTxt.includes('DEMO-00') && inTxt.includes('demo-password') : /from|mulai|opens|dibuka/i.test(inTxt), mytHour >= 12 ? 'codes released after payment + arrival (after 12:00 MYT)' : 'codes scheduled for 12:00 MYT');
  { const big = await g3.$$eval('#s-in .codebig .cb b', e => e.map(x => x.textContent)), lock = await g3.$$('#s-in .codelock');
    check('A01-step-pin', mytHour >= 12 ? big.includes('0000') : lock.length >= 1, mytHour >= 12 ? 'mailbox step shows the PIN big: ' + big.join(',') : 'mailbox step shows a locked PIN placeholder'); }
  const vqOk = await g3.evaluate(async () => { const i = [...document.querySelectorAll('#s-in .vform')][0]; if (!i) return false; await i.decode().catch(() => {}); return i.naturalWidth > 0; });
  check('A02-ui', vqOk, 'guest sees the uploaded overnight parking form');
  await g3.evaluate(() => SHG.show('in')); await g3.waitForTimeout(150);
  await g3.screenshot({ path: `${SHOTS}/guest-access-390.png` });
  for (const w of [320, 1024]) { await g3.setViewportSize({ width: w, height: 800 }); check('UX01-pay-' + w, await noHScroll(g3), `pay/access sections fit at ${w}px`); }
  // ---- P04: checkout → housekeeping → inspect & refund → transfer ----
  await g3.setViewportSize({ width: 390, height: 844 });
  await g3.evaluate(() => { SHG.show('out'); });
  await g3.locator('#cof').scrollIntoViewIfNeeded();
  await g3.screenshot({ path: `${SHOTS}/guest-checkout-390.png` });
  const cosN = await g3.$$eval('#cof [data-cs]', e => e.length), cosVis = await g3.$$eval('#cof [data-cs]', e => e.filter(x => !x.hidden).length);
  await g3.click('#cof [data-cnext]');
  await g3.waitForSelector('#coerr:not(.hidden)');
  const g1 = await g3.textContent('#coerr');
  for (const cb of await g3.$$('#cof [data-cs="0"] input[name^=ck_]')) await cb.check();
  await g3.click('#cof [data-cnext]');
  let gKj = '';
  if (await g3.$('#cof [data-ck="kj"]:not([hidden])')) { // P3 Kajang: card & car order step (car Level 5 → 1, card to Block B mailbox)
    const kjTxt = await g3.textContent('#cof [data-ck="kj"]');
    await g3.click('#cof [data-cnext]'); gKj = await g3.textContent('#coerr');
    check('P3-kj-out', /Tingkat 5|Level 5/.test(kjTxt) && /Blok B|Block B/.test(kjTxt) && /sahkan setiap|confirm every/i.test(gKj), 'Kajang checkout: car Level 5 → 1 then card to Block B mailbox, both ticks required');
    { const vids = await g3.$$eval('#cof [data-ck="kj"] .tut [data-yt]', e => e.map(x => x.dataset.yt)), photos = await g3.$$eval('#cof [data-ck="kj"] .tut .gstep', e => e.length);
      check('P3-kj-tut', vids.length >= 2 && photos >= 5, `Kajang card & car step carries the checkout videos (car + Grab: ${vids.length}) and ${photos} photo steps`); }
    for (const cb of await g3.$$('#cof [data-ck="kj"] input[name^=ck_]')) await cb.check();
    await g3.click('#cof [data-cnext]');
  }
  await g3.click('#cof [data-cnext]'); const g2 = await g3.textContent('#coerr');
  check('A03-ui-guard', cosN >= 3 && cosVis === 1 && /confirm every item|sahkan setiap/i.test(g1) && /photo/i.test(g2), `checkout one step at a time (${cosN} steps); refuses unticked list, then no key photo: ${g1} / ${g2}`);
  const keyPhoto = await mk('DEMO KEY IN MAILBOX', 360, 480);
  await g3.setInputFiles('#cof input[name=key_photo]', keyPhoto);
  await g3.click('#cof [data-cnext]');
  await g3.selectOption('#cof select[name=bank_name]', 'Maybank');
  await g3.fill('#cof input[name=account]', '1234 5678 9012');
  await g3.click('#cof [data-cnext]');
  check('A03-ui-review', /9012/.test(await g3.textContent('#cosum')), 'last step shows what will be sent: ' + (await g3.textContent('#cosum')));
  { // P1: a plain tap on the swipe does not send; dragging the knob to the end does
    const sw = await g3.$('#cof button.swipe'); await sw.scrollIntoViewIfNeeded();
    await sw.click({ position: { x: 40, y: 30 } }); await g3.waitForTimeout(600);
    const stillOpen = !!(await g3.$('#cof')) && !(await g3.$('#flow'));
    const bx = await sw.boundingBox();
    await g3.mouse.move(bx.x + 40, bx.y + bx.height / 2); await g3.mouse.down();
    for (let i = 1; i <= 10; i++) await g3.mouse.move(bx.x + 40 + (bx.width - 50) * i / 10, bx.y + bx.height / 2);
    await g3.mouse.up();
    await g3.waitForSelector('#flow .tick-big');
    const done = await g3.textContent('#flow');
    await g3.screenshot({ path: `${SHOTS}/guest-checkout-done-390.png` });
    check('P1-swipe', stillOpen && /Checkout complete|Checkout selesai/.test(done), 'tap alone does not check out; swipe does → "Checkout complete" screen');
    await g3.click('#flow [data-fl="rate"]'); await g3.waitForSelector('#rvform');
    await g3.click('#rvform [data-star="5"]'); await g3.click('#rvform [data-tag="clean"]'); await g3.click('#rvform [data-tag="checkin"]');
    await g3.fill('#rvform textarea[name=comment]', 'Demo comment: clean and easy'); await g3.check('#rvform input[name=consent]');
    await g3.screenshot({ path: `${SHOTS}/guest-rating-390.png` });
    await g3.click('#rvform [type=submit]'); await g3.waitForSelector('#flow .past-card');
    const thx = await g3.textContent('#flow');
    check('P1-rate', /★★★★★/.test(thx) && /Book again|Tempah lagi/.test(thx), 'rating sent → thanks screen with past stay (5★) and Book again');
    await g3.click('#flow [data-fl="close"]');
  }
  await g3.waitForSelector('#rcard');
  const rc = await g3.textContent('#rcard');
  check('A03-ui-after', !(await g3.$('#s-in')) && !(await g3.$('#s-loc')) && !!(await g3.$('#s-pay')) && !(await g3.$('.codebig')), 'after checkout: check-in guide, location and codes gone; payment + refund stay');
  { const cur = await g3.textContent('#rcard .rf-trk .trk-t .c').catch(() => ''), must = await g3.$('#s-out .must');
    check('GA-track', /Inspected|Diperiksa/.test(cur) && !!(await g3.$('#rcard .rf-now')) && !must, `guest refund tracker now "${cur}", before-you-leave list hidden after checkout`); }
  check('A03-ui', rc.includes('•••• 9012') && !(await g3.textContent('body')).includes('DEMO-00'), 'checked out: refund to masked account, access codes gone');
  { // Past stays: import an old order with no number, then fill its costs from the sheet
    await hp.goto(BASE + '/host#more'); await hp.waitForSelector('#psopen');
    const dd = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
    const csv = `unit,checkin_date,checkout_date,guest_name,guest_phone,pax,source,booking_value_rm,platform_ref,remarks\nkj-entire,${dd(-800)},${dd(-798)},Demo Past Costs,,3,airbnb,0,HMDEMOUI01,\n`;
    await hp.setInputFiles('#impf', { name: 'past.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await hp.click('#imp-pre'); await hp.waitForSelector('#imp-go:not(.hidden)'); await hp.click('#imp-go'); await hp.waitForSelector('#imp-ps');
    await hp.click('#imp-ps'); await hp.waitForSelector('.ps-item:has-text("Demo Past Costs")');
    const it = '.ps-item:has-text("Demo Past Costs")';
    const before = await hp.textContent(it);
    await hp.click(`${it} [data-pso]`); await hp.waitForSelector(`${it} .ps-f`);
    await hp.fill(`${it} [name=cleaning]`, 'abc'); await hp.click(`${it} [type=submit]`); await hp.waitForSelector(`${it} .err:not(.hidden)`);
    await hp.fill(`${it} [name=cleaning]`, '45'); await hp.fill(`${it} [name=laundry]`, '15'); await hp.fill(`${it} [name=value]`, '320');
    await hp.click(`${it} .ps-more summary`); await hp.selectOption(`${it} [name=o_cat]`, 'toiletries'); await hp.fill(`${it} [name=o_desc]`, 'Toilet paper'); await hp.fill(`${it} [name=o_amt]`, '8');
    await hp.screenshot({ path: `${SHOTS}/host-pastcost-form-390.png` });
    await hp.click(`${it} [type=submit]`);
    await hp.waitForFunction(() => !document.querySelector('.ps-f') || !document.querySelector('.ps-f .err').classList.contains('hidden'));
    const psErr = await hp.$eval('.ps-f .err', e => e.textContent).catch(() => '');
    if (psErr) console.log('past-stays save error: ' + psErr);
    await hp.uncheck('#psm'); await hp.waitForSelector(`${it} .ps-done`);
    const after = await hp.textContent(it);
    await hp.screenshot({ path: `${SHOTS}/host-pastcost-390.png` });
    check('PAST-costs-ui', /missing/.test(before) && /RM\s?45\.00/.test(after) && /RM\s?15\.00/.test(after) && /Other RM\s?8\.00/.test(after) && /WhatsApp · none/.test(after) && !/missing/.test(after),
      'imported stay without a number shows what is missing; cleaning RM45 + laundry RM15 + other RM8 + value saved; number stays optional');
    await hp.keyboard.press('Escape');
  }
  { // P1 host: ratings sheet shows the guest's stars; the site switch only exists with the guest's permission
    await hp.goto(BASE + '/host#more'); await hp.waitForSelector('#rvopen'); await hp.click('#rvopen'); await hp.waitForSelector('#rvl .rv-item');
    const rvTxt = await hp.textContent('#rvl');
    await hp.click('#rvl .rv-item:has-text("Demo comment") label.swl'); await hp.waitForSelector('#rvl .rv-item:has-text("Demo comment") input[data-rvs]:checked');
    await hp.screenshot({ path: `${SHOTS}/host-ratings-390.png` });
    check('P1-host', /★★★★★/.test(rvTxt) && /Demo comment/.test(rvTxt) && /Clean/.test(rvTxt), 'host sees the rating (5★, tags, comment) and can show it on the site');
    await hp.keyboard.press('Escape');
  }
  await hp.goto(BASE + '/host#bookings'); await hp.goto(BASE + '/host#today'); await hp.waitForSelector('.kpis');
  await hp.click('.action:has-text("Waiting for housekeeping inspection") [data-hk]');
  await hp.waitForSelector('.share-box');
  const hkLink = await hp.getAttribute('.sh-body a[href*="/hk/"]', 'href');
  await hp.keyboard.press('Escape');
  const hkp = await newPage(390, 844);
  await hkp.goto(hkLink); await hkp.waitForSelector('#inf');
  const hkTxt = (await hkp.textContent('body')).replace(/SH-[A-Z0-9]{6}/g, ''); // a random booking code can contain RM + digit
  check('H01-ui', !/Demo Aina|9012|Maybank|RM\d/.test(hkTxt), 'housekeeping page shows no guest name, bank or amounts');
  await hkp.click('label:has(input[name=c_appliances][value=issue]) span');
  await hkp.fill('textarea[name=d_appliances]', 'Aircond in bedroom left running');
  await hkp.click('#insub');
  await hkp.waitForSelector('#inerr:not(.hidden)');
  check('H04-ui-photo', /Photo required|Gambar diperlukan/.test(await hkp.textContent('#inerr')), 'issue without photo is refused');
  await hkp.setInputFiles('input[name=p_appliances]', await mk('DEMO AIRCOND ON', 360, 480));
  await hkp.click('#insub');
  await hkp.waitForSelector('.hkx-tl :text-matches("masalah dihantar|Issues sent")');
  await hkp.click('[data-t=cleaning][data-s=completed]'); await hkp.waitForSelector('[data-t=laundry][data-s=completed]');
  await hkp.screenshot({ path: `${SHOTS}/hk-390.png`, fullPage: true });
  check('H05-ui', /Not ready|Belum sedia/.test(await hkp.textContent('body')), 'unit not ready while laundry pending');
  { await hkp.waitForSelector('.hkx-seg .c:has-text("Dobi")', { timeout: 8000 }).catch(() => {});
    const cur = await hkp.textContent('.hkx-seg .c'), dn = await hkp.$$('.hkx-seg .d'), now = await hkp.textContent('.hkx-st h2'), one = await hkp.$$('.hkx-card');
    check('HK-track', /Dobi/.test(cur) && dn.length === 2 && /tuala|cadar|dobi/i.test(now) && one.length === 1 && !!(await hkp.$('.hkx-bar [data-t=laundry]')) && /masalah dihantar|Issues sent/.test(await hkp.textContent('.hkx-tl')), `housekeeping: status card + 4-part bar (inspect ✓ clean ✓, now "${cur}"), one step shown — ${now.trim()}; timeline keeps the inspection result`); }
  { const bm = (await hkp.textContent('.hkx-hero')) + (await hkp.textContent('.hkx-tl'));
    await hkp.click('[data-l=en]'); await hkp.waitForSelector('.hkx-seg .c:has-text("Laundry")');
    const en = (await hkp.textContent('.hkx-hero')) + (await hkp.textContent('.hkx-tl')); await hkp.click('[data-l=ms]'); await hkp.waitForSelector('.hkx-seg .c:has-text("Dobi")');
    check('HK-lang', /Pengemasan/.test(bm) && !/Housekeeping|Cleaning/.test(bm) && /Housekeeping/.test(en) && !/Pengemasan|Mengemas/.test(en) && (await hkp.getAttribute('html', 'lang')) === 'ms', 'housekeeping: one language at a time (BM default), BM/EN switch'); }
  { // laundry left for the next batch: confirm step, then unit can be ready and the timeline says so
    await hkp.click('#skip'); await hkp.waitForSelector('#skc');
    const asked = /batch/.test(await hkp.textContent('#skc'));
    await hkp.click('#skno'); const back = !!(await hkp.$('#skip'));
    await hkp.click('#skip'); await hkp.click('#skyes'); await hkp.waitForSelector('.hkx-end', { timeout: 8000 }).catch(() => {});
    const tl = await hkp.textContent('.hkx-tl');
    check('HK-skip', asked && back && /batch seterusnya/.test(tl) && /Unit sedia|Sedia/.test(await hkp.textContent('.hkx-hero')), 'laundry: "skip wash — next batch" asks first (Cancel works), then the unit is ready and the timeline shows "Dilangkau · batch seterusnya"'); }
  await hkp.close();
  await hp.goto(BASE + '/host#bookings'); await hp.goto(BASE + '/host#today'); await hp.waitForSelector('[data-decide]');
  await hp.click('.action:has-text("Inspect & refund") [data-decide]'); await hp.waitForSelector('#rvn');
  check('RV-steps', /1 of 2|1 daripada 2/.test(await hp.textContent('#rvn')) && await hp.isVisible('[data-dk=ok]') && !(await hp.isVisible('#dcf')), 'inspect & refund opens on "What was found" with All good / Deduct choices');
  await hp.click('[data-dk=ded]');
  await hp.fill('.ded input[name=reason]', 'Aircond left running');
  await hp.fill('.ded input[name=amount]', '10');
  await hp.selectOption('.ded select[name=ev]', { index: 1 });
  check('R02-ui-calc', (await hp.textContent('#rtot')).includes('RM90.00'), 'live refund RM100 − RM10 = RM90');
  await hp.screenshot({ path: `${SHOTS}/host-decide-1440.png` });
  await hp.click('#dcs');
  await hp.waitForSelector('[data-rf=verify]');
  { const cur = await hp.textContent('.sheet .rtrk .trk-t .c'), done = await hp.$$('.sheet .rtrk u.d');
    check('RV-track', /Guest details|Butiran tetamu/.test(cur) && done.length === 2, `checkout tracker: inspection ✓, deductions ✓, now "${cur.trim()}"`); }
  { const bid = await hp.getAttribute('.sheet [data-decide]', 'data-decide');
    await hp.click('.sheet [data-decide]'); const opened = await hp.waitForSelector('#rvn', { timeout: 8000 }).then(() => true).catch(() => false);
    check('RV-sheet-btn', opened, '"Change decision" inside the booking sheet opens the decide steps');
    await hp.keyboard.press('Escape'); await hp.waitForSelector('#rvn', { state: 'detached' });
    await hp.click(`[data-bk="${bid}"] >> nth=0`); await hp.waitForSelector('[data-rf=verify]'); await hp.click('.sheet [data-bst="out"]').catch(() => {}); }
  await hp.click('[data-rf=reveal]'); await hp.waitForSelector('#reveal b');
  check('R-ui-reveal', (await hp.textContent('#reveal')).includes('123456789012'), 'host can reveal full account (audited)');
  await hp.click('[data-rf=verify]'); await hp.waitForSelector('#tff');
  await hp.fill('#tff input[name=bank_ref]', 'DEMO-OUT-0001');
  await hp.screenshot({ path: `${SHOTS}/host-refund-1440.png` });
  await hp.click('#tff button[type=submit]');
  await hp.waitForSelector('.toast:has-text("Refund recorded")');
  const rt = await hp.textContent('.toast');
  check('R01-ui', /SH-RF-/.test(rt) && /SH-DS-/.test(rt) && /SH-PV-/.test(rt), rt);
  await hp.waitForSelector('summary:has-text("Refund transferred")');
  await hp.click('summary:has-text("Refund transferred")');
  { const box = await hp.locator('details:has(summary:has-text("Refund transferred")) .share-box').textContent();
    const href = await hp.getAttribute('details:has(summary:has-text("Refund transferred")) a.btn-wa', 'href');
    check('R-ui-wa', box.includes('RM90') && box.includes('DEMO-OUT-0001') && /Deduction/.test(box) && /^https:\/\/wa\.me\/\d+\?text=/.test(href || ''), 'refund-transferred WhatsApp message ready with amount, bank ref and deduction'); }
  await g3.reload(); await g3.waitForSelector('.next, .tdy');
  await g3.evaluate(() => { SHG.show('pay'); SHG.show('out'); });
  const rc2 = await g3.textContent('#rcard');
  const gdocs = await g3.$$eval('#s-pay a.doc', as => as.map(a => a.textContent));
  check('R-ui-guest', /Refunded/.test(rc2) && rc2.includes('RM90.00') && gdocs.some(x => /SH-RF-/.test(x)) && gdocs.some(x => /SH-DS-/.test(x)) && !gdocs.some(x => /PV|RV/.test(x)), 'guest sees Refunded RM90 with itemised deduction + RF/DS (no PV/RV)');
  check('GA-done', (await g3.$$('#rcard .rf-trk u.d')).length === 4 && !!(await g3.$('#rcard.paid .rf-now [data-go=pay]')), 'refunded: all 4 steps ✓, green amount card, link to My documents');
  await g3.locator('#rcard').scrollIntoViewIfNeeded();
  await g3.screenshot({ path: `${SHOTS}/guest-refund-390.png` });
  for (const w of [320, 768]) { await g3.setViewportSize({ width: w, height: 800 }); check('UX01-refund-' + w, await noHScroll(g3), `refund view fits at ${w}px`); }
  await g3.close(); await hp.close();

  // ---- P05: Finance Centre ----
  const fp = await newPage(1440, 1000, 900, true);
  await fp.goto(BASE + '/host#finance'); await fp.waitForSelector('#fv .kpis');
  const ov = await fp.textContent('#fv');
  check('F-ui-overview', /Net cash movement/.test(ov) && /not profit/.test(ov) && /Deposits held/.test(ov), 'overview: cash in/out, net cash (not profit), deposit liability');
  // money out with receipt, paid now → PV
  await fp.click('#fv [data-fa=expense]'); await fp.waitForSelector('#fxf');
  await fp.selectOption('#fxf [name=category]', 'laundry');
  await fp.fill('#fxf [name=description]', 'Demo laundry — bedsheets + towels');
  await fp.fill('#fxf [name=amount]', '35');
  await fp.fill('#fxf [name=payee_name]', 'Demo Laundry');
  await fp.setInputFiles('#fxf [name=file]', await mk('DEMO LAUNDRY RECEIPT', 360, 480));
  await fp.fill('#fxf [name=bank_ref]', 'E2E-EXP-1');
  await fp.screenshot({ path: `${SHOTS}/host-expense-1440.png` });
  await fp.click('#fxf [type=submit]');
  const et = await toastLike(fp, /SH-PV-/);
  check('F04-ui', /SH-PV-/.test(et), 'expense with receipt, paid → PV: ' + et);
  // document register: RV / PV kept and filterable
  await fp.click('[data-ft=docs]'); await fp.waitForSelector('#docl .dsum');
  check('DOC-ui', await fp.evaluate(() => [...document.querySelectorAll('#docl .dt')].some(x => x.textContent === 'PV') && !!document.querySelector('#docl a[data-api-href$=".pdf"]')), 'Documents tab lists PV with Open PDF');
  await fp.click('[data-dg=pv]'); await fp.waitForFunction(() => document.querySelectorAll('#docl .dt').length && [...document.querySelectorAll('#docl .dt')].every(x => x.textContent === 'PV'));
  check('DOC-ui-filter', true, 'PV filter shows only PVs');
  await fp.screenshot({ path: `${SHOTS}/host-docs-1440.png` });
  await fp.click('[data-dg=""]'); await fp.click('[data-ft=overview]'); await fp.waitForSelector('#fv .kpis');
  // bill without paying → no PV
  await fp.click('[data-ft=expenses]'); await fp.waitForSelector('#fv [data-fa=expense]');
  await fp.click('#fv [data-fa=expense]'); await fp.waitForSelector('#fxf');
  await fp.selectOption('#fxf [name=category]', 'maintenance');
  await fp.fill('#fxf [name=description]', 'Demo aircond service (bill)'); await fp.fill('#fxf [name=amount]', '160');
  await fp.selectOption('#fxf [name=property_id]', 'split');
  await fp.fill('#fxf [name=split_kajang2]', '80'); await fp.fill('#fxf [name=split_suterabay]', '80');
  await fp.uncheck('#fxf [name=paid_now]');
  await fp.click('#fxf [type=submit]'); await fp.waitForSelector('#fxf', { state: 'detached' });
  await fp.waitForSelector('#fv [data-epay]');
  const ex = await fp.textContent('#fv');
  check('F05-ui', /To pay/.test(ex) && /No receipt/.test(ex) && /Kajang 2 RM80\.00 \+ Sutera Bay KK RM80\.00/.test(ex), 'bill saved as payable, split across properties, no PV');
  await fp.click('#fv [data-epay]'); await fp.waitForSelector('#fxf');
  await fp.fill('#fxf [name=bank_ref]', 'E2E-EXP-2');
  await fp.click('#fxf [type=submit]'); await fp.waitForSelector('#fxe:not(.hidden)');
  check('F05-ui-receipt', /receipt/i.test(await fp.textContent('#fxe')), 'cannot mark paid without the real receipt');
  await fp.setInputFiles('#fxf [name=file]', await mk('DEMO AIRCOND INVOICE', 360, 480));
  await fp.click('#fxf [type=submit]'); await fp.waitForSelector('#fxf', { state: 'detached' });
  await fp.screenshot({ path: `${SHOTS}/host-expenses-1440.png`, fullPage: true });
  // payees + agreement + settlement
  await fp.click('[data-ft=settle]'); await fp.waitForSelector('#fv [data-fa=payee]');
  await fp.click('#fv [data-fa=payee]'); await fp.waitForSelector('#fxf');
  await fp.selectOption('#fxf [name=kind]', 'host'); await fp.fill('#fxf [name=name]', 'Demo Co-host'); await fp.fill('#fxf [name=account]', '7009876543');
  await fp.click('#fxf [type=submit]'); await fp.waitForSelector('#fxf', { state: 'detached' });
  await fp.waitForSelector('#fv [data-fa=agreement]'); await fp.click('#fv [data-fa=agreement]'); await fp.waitForSelector('#fxf');
  await fp.selectOption('#fxf [name=basis]', 'host_per_booking'); await fp.fill('#fxf [name=amount]', '20'); await fp.fill('#fxf [name=effective_from]', '2026-01-01');
  await fp.click('#fxf [type=submit]'); await fp.waitForSelector('#fxf', { state: 'detached' });
  await fp.waitForSelector('#fv [data-fa=settle]'); await fp.click('#fv [data-fa=settle]'); await fp.waitForSelector('#fxf');
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  const plus = (n) => new Date(Date.parse(today) + n * 86400e3).toISOString().slice(0, 10);
  await fp.fill('#fxf [name=period_from]', '2026-01-01'); await fp.fill('#fxf [name=period_to]', plus(3)); // Demo Aina checked out (stay ends day+2)
  await fp.click('#spv'); await fp.waitForSelector('#spr .money-line.total');
  check('F03-ui-preview', /RM20\.00 × [1-9]/.test(await fp.textContent('#spr')) && !/RM0\.00$/.test(await fp.textContent('#spr .money-line.total')), 'settlement shows calculation before saving: ' + (await fp.textContent('#spr .money-line.total')));
  await fp.screenshot({ path: `${SHOTS}/host-settlement-1440.png` });
  await fp.click('#fxf [type=submit]'); await fp.waitForSelector('#fxf', { state: 'detached' });
  await fp.waitForSelector('#fv [data-sapp]'); await fp.click('#fv [data-sapp]'); await fp.waitForSelector('#fv [data-spay]');
  await fp.click('#fv [data-spay]'); await fp.waitForSelector('#fxf');
  await fp.fill('#fxf [name=bank_ref]', 'E2E-HC-1'); await fp.click('#fxf [type=submit]');
  const st = await toastLike(fp, /Paid ·/);
  check('F03-ui', /SH-HC-/.test(st) && /SH-PC-/.test(st) && /SH-PV-/.test(st), 'host commission paid → HC + PC + PV: ' + st);
  // ledger + report
  await fp.click('[data-ft=ledger]'); await fp.waitForSelector('#fv .ledger');
  const lg = await fp.textContent('#fv');
  check('F-ui-ledger', /E2E-EXP-1/.test(lg) && /E2E-HC-1/.test(lg), 'ledger lists each bank movement with reference');
  await fp.click('[data-ft=overview]'); await fp.waitForSelector('#rpt'); await fp.click('#rpt'); await fp.waitForSelector('#rptv .money-line.total');
  check('F07-ui', /Result before tax/.test(await fp.textContent('#rptv')) && /accountant/i.test(await fp.textContent('#rptv')), 'report with accountant-review note');
  await fp.screenshot({ path: `${SHOTS}/host-finance-1440.png`, fullPage: true });
  for (const w of [390, 320]) { await fp.setViewportSize({ width: w, height: 844 }); check('UX01-finance-' + w, await noHScroll(fp), `finance fits at ${w}px`); }
  await fp.setViewportSize({ width: 390, height: 844 }); await fp.screenshot({ path: `${SHOTS}/host-finance-390.png`, fullPage: true });
  await fp.close();

  // ---- P06: Operations ----
  const op = await newPage(1440, 1000, 900, true);
  await op.goto(BASE + '/host#ops'); await op.waitForSelector('#ov #sugst');
  await op.click('#sugst'); await op.waitForSelector('#lvf');
  check('F06-ui-list', (await op.$$('#lvf .stock-row')).length >= 10, 'suggested stock list added for Kajang');
  // housekeeper marks stock from the task link
  const hk2 = await newPage(390, 844);
  await hk2.goto(hkLink); await hk2.waitForSelector('#stf');
  { // tap an item to cycle Enough → Low → Out; the to-buy list and the save button follow; All enough resets
    const sp = hk2.locator('#stf .stock-row', { hasText: 'Shampoo' }).first();
    await sp.locator('[data-cy]').click(); const c1 = await sp.getAttribute('class');
    const buy1 = await hk2.textContent('#stbuy'), pill = await hk2.textContent('#stpill'), save = await hk2.textContent('#stsave');
    await sp.locator('[data-cy]').click(); const c2 = await sp.getAttribute('class');
    await hk2.click('#stall'); const buy0 = await hk2.textContent('#stbuy');
    check('HK-stock-ui', /lv-low/.test(c1) && /lv-empty/.test(c2) && /Shampoo/.test(buy1) && /Belum disimpan|Not saved/.test(pill) && /1 perlu dibeli|1 to buy/.test(save) && /Tiada apa|Nothing to buy/.test(buy0), 'stock: tap cycles Cukup → Sikit → Habis, live "Perlu dibeli" list, unsaved marker, "Semua cukup" resets'); }
  const tpRow = hk2.locator('#stf .stock-row', { hasText: 'Toilet paper' });
  await tpRow.locator('label:has(input[value=empty]) span').click();
  await hk2.locator('#stf .stock-row', { hasText: 'Sponge' }).locator('label:has(input[value=low]) span').click();
  await hk2.click('#stf [type=submit]');
  check('F06-ui-hk', /Stock saved|Stok disimpan/.test(await toastLike(hk2, /Stock saved|Stok disimpan/)) && !/RM\d/.test((await hk2.textContent('body')).replace(/SH-[A-Z0-9]{6}/g, '')), 'housekeeping marks Empty/Low from task link (no money shown)');
  await hk2.locator('#stf').scrollIntoViewIfNeeded(); await hk2.screenshot({ path: `${SHOTS}/hk-stock-390.png` });
  for (const w of [320]) { await hk2.setViewportSize({ width: w, height: 800 }); check('UX01-hk-stock-' + w, await noHScroll(hk2), `stock check fits at ${w}px`); }
  await hk2.close();
  await op.goto(BASE + '/host#today'); await op.waitForSelector('.kpis'); await op.goto(BASE + '/host#ops'); await op.waitForSelector('#shop');
  // the last copy shows at once, then the screen redraws with the housekeeper's update
  await op.waitForFunction(() => { const x = document.getElementById('shop'); return x && /Toilet paper/.test(x.textContent) && /Sponge/.test(x.textContent); }, null, { timeout: 15000 }).catch(() => {});
  const shopTxt = await op.textContent('#shop');
  check('F06-ui-shop', /Toilet paper/.test(shopTxt) && /Sponge/.test(shopTxt), 'shopping list built from Low/Empty');
  await op.screenshot({ path: `${SHOTS}/host-stock-1440.png`, fullPage: true });
  await op.click('#bought'); await op.waitForSelector('#opf');
  await op.fill('#opf [name=amount]', '23.50'); await op.fill('#opf [name=shop]', 'Demo Mart');
  await op.setInputFiles('#opf [name=file]', await mk('DEMO SHOP RECEIPT', 360, 480));
  await op.fill('#opf [name=bank_ref]', 'E2E-STK-1');
  await op.click('#opf [type=submit]');
  const bt = await toastLike(op, /Restocked/);
  check('F06-ui', /Restocked 2/.test(bt) && /SH-PV-/.test(bt), 'purchase with receipt restocks + PV: ' + bt);
  await op.waitForSelector('#shop .note.ok');
  // maintenance
  await op.click('[data-ot=maint]'); await op.waitForSelector('#sugm'); await op.click('#sugm'); await op.waitForSelector('[data-mdone]');
  await op.locator('.card', { hasText: 'Aircond servicing' }).locator('[data-mdone]').click(); await op.waitForSelector('#opf');
  await op.fill('#opf [name=vendor]', 'Demo Aircond'); await op.fill('#opf [name=amount]', '150');
  await op.setInputFiles('#opf [name=file]', await mk('DEMO AIRCOND INVOICE 2', 360, 480));
  await op.click('#opf [type=submit]');
  const mt = await toastLike(op, /Done · next/);
  check('M-ui-done', /Done · next/.test(mt), 'maintenance done → next due: ' + mt);
  await op.locator('.card', { hasText: 'Pest control' }).locator('[data-mblk]').click(); await op.waitForSelector('#opf');
  const far = new Date(Date.now() + 8 * 3600e3 + 200 * 86400e3).toISOString().slice(0, 10), far2 = new Date(Date.now() + 8 * 3600e3 + 201 * 86400e3).toISOString().slice(0, 10);
  await op.fill('#opf [name=from_date]', far); await op.fill('#opf [name=to_date]', far2); await op.fill('#opf [name=reason]', 'Demo: fumigation day');
  await op.click('#opf [type=submit]'); await op.waitForSelector('[data-mrel]');
  check('M-ui-block', /Unit blocked/.test(await op.textContent('#ov')), 'unsafe → unit blocked with reason');
  await op.screenshot({ path: `${SHOTS}/host-maintenance-1440.png`, fullPage: true });
  await op.click('[data-mrel]'); await op.waitForSelector('[data-mrel]', { state: 'detached' });
  // turnover rates
  await op.click('[data-ot=turn]'); await op.waitForSelector('#rtf');
  await op.fill('#rtf [name="kajang2|cleaning"]', '60'); await op.fill('#rtf [name="kajang2|laundry"]', '35');
  await op.click('#rtf [type=submit]');
  check('T-ui-rates', /Rates saved/.test(await toastLike(op, /Rates saved/)), 'standard turnover rates saved');
  // reports + filing + finance OS
  await op.click('[data-ot=reports]'); await op.waitForSelector('#orf');
  check('R-ui-occ', /Occupancy/.test(await op.textContent('#ov')) && /%/.test(await op.textContent('#ov')), 'occupancy report per unit');
  await op.screenshot({ path: `${SHOTS}/host-ops-reports-1440.png`, fullPage: true });
  await op.click('[data-ot=filing]'); await op.waitForSelector('#filerun');
  const remote = await op.evaluate(() => SH.remote); // GitHub Pages + Apps Script: files straight into Drive
  if (remote) {
    check('FIL-ui-honest', /Connected to Google Drive[\s\S]*_STAGING \(demo documents only\)/.test(await op.textContent('#ov')), 'Apps Script: filing goes to Google Drive, demo documents under _STAGING');
    await op.click('#fileping'); const pt = await toastLike(op, /Drive OK/);
    check('FIL-ui-ping', /Drive OK · SAFEHAUSS_ONE_V9\.1/.test(pt), pt);
    await op.click('#filerun');
    const ft = await toastLike(op, /filed to Google Drive/);
    check('FIL-ui', /^\d+ filed to Google Drive$/.test(ft.trim()), ft);
  } else {
    check('FIL-ui-honest', /Google Drive is not connected yet/.test(await op.textContent('#ov')), 'filing labelled as staging folder, not Drive');
    await op.click('#filerun');
    const ft = await toastLike(op, /Filed \d+ document/);
    check('FIL-ui', /Filed \d+ document/.test(ft), ft);
  }
  await op.waitForSelector('#jchk'); await op.click('#jchk'); await op.waitForSelector('#jres .note');
  check('FOS-ui', /all balance/.test(await op.textContent('#jres')), 'Finance OS journals balance: ' + await op.textContent('#jres .note'));
  await op.screenshot({ path: `${SHOTS}/host-filing-1440.png`, fullPage: true });
  await op.goto(BASE + '/host#ops'); await op.waitForSelector('[data-ot=stock]');
  for (const w of [390, 320]) { await op.setViewportSize({ width: w, height: 844 }); await op.click('[data-ot=stock]'); await op.waitForSelector('#lvf'); check('UX01-ops-' + w, await noHScroll(op), `operations fits at ${w}px (6-item bottom nav)`); }
  await op.screenshot({ path: `${SHOTS}/host-ops-320.png` });
  await op.close();

  // ---- P07: accessibility (axe-core), XSS rendering, two devices, 430px + landscape ----
  const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
  const axeRun = async (pg, label) => {
    await pg.evaluate(AXE); // evaluated through the devtools protocol, so the page CSP stays strict
    const r = await pg.evaluate(() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    const bad = r.violations.filter(v => ['serious', 'critical'].includes(v.impact));
    a11y[label] = r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes.slice(0, 2).map(n => n.target.join(' ')) }));
    check('A11Y-' + label, bad.length === 0, bad.length ? bad.map(v => `${v.id}(${v.nodes.length}: ${v.nodes.slice(0, 3).map(n => n.target.join(' ') + ' ' + ((n.any[0] || {}).message || '').slice(0, 90)).join(' | ')})`).join(', ') : `no serious/critical WCAG A/AA issues (${r.violations.length} minor)`);
  };
  const a11y = {};
  const ax = await newPage(1440, 1000);
  await ax.goto(BASE + '/host'); await ax.waitForSelector('#code'); await axeRun(ax, 'host-login');
  await ax.fill('#code', CODE); await ax.click('button[type=submit]'); await ax.waitForSelector('.kpis');
  await axeRun(ax, 'host-today');
  for (const [h, sel] of [['bookings', '.bk-list, .list, main'], ['calendar', 'main'], ['finance', 'main'], ['ops', '#lvf, main']]) {
    await ax.evaluate((x) => { location.hash = '#' + x; }, h); await ax.waitForTimeout(700); await ax.waitForSelector(sel); await axeRun(ax, 'host-' + h);
  }
  await ax.click('.side [data-act=new]'); await ax.waitForTimeout(500); await axeRun(ax, 'host-new-booking');
  await ax.keyboard.press('Escape').catch(() => {});
  // XSS: a hostile guest name must render as text, never as markup.
  const xssName = 'Demo <img src=x onerror="window.__xss=1"><script>window.__xss=2</script>';
  const made = await ax.evaluate(async (name) => {
    const d = new Date(Date.now() + 8 * 3600e3 + 40 * 86400e3).toISOString().slice(0, 10), d2 = new Date(Date.now() + 8 * 3600e3 + 41 * 86400e3).toISOString().slice(0, 10);
    return SH.api('POST', '/api/host/bookings', { unit_id: 'kk-room1', checkin_date: d, checkout_date: d2, pax: 1, guest_name: name, guest_phone: '0140000096', internal_value: '150', source: 'direct' });
  }, xssName);
  await ax.evaluate(() => { location.hash = '#bookings'; }); await ax.waitForTimeout(900);
  const xssShown = await ax.evaluate(() => document.body.textContent.includes('<img src=x'));
  const g9 = await newPage(390, 844); await g9.goto(made.share.link); await g9.waitForSelector('#s-booking'); await g9.waitForTimeout(500);
  const xssFired = await ax.evaluate(() => window.__xss) || await g9.evaluate(() => window.__xss);
  check('S02-xss', !xssFired && xssShown && !(await ax.$('img[src="x"]')) && !(await g9.$('img[src="x"]')), 'hostile guest name shown as plain text on host + guest pages, no script ran');
  await axeRun(g9, 'guest-390');
  await g9.click('[data-l=ms]').catch(() => {}); await g9.waitForTimeout(300); await axeRun(g9, 'guest-390-bm');
  // S04: second device sees what the first saved (server persistence, not local storage)
  const dev2 = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const d2 = await dev2.newPage();
  await d2.goto(BASE + '/host'); await d2.fill('#code', CODE); await d2.click('button[type=submit]'); await d2.waitForSelector('.kpis');
  await d2.evaluate(() => { location.hash = '#bookings'; }); await d2.waitForTimeout(900);
  check('S04-ui', await d2.evaluate((ref) => document.body.textContent.includes(ref), made.ref), `booking ${made.ref} made on device 1 appears on device 2 (separate browser, fresh login)`);
  await dev2.close();
  // UX01: 430 portrait and phone/tablet landscape
  for (const [w, h, label] of [[430, 932, '430'], [844, 390, 'phone-landscape'], [1024, 768, 'tablet-landscape']]) {
    await g9.setViewportSize({ width: w, height: h }); await g9.waitForTimeout(200);
    await ax.setViewportSize({ width: w, height: h }); await ax.evaluate(() => { location.hash = '#today'; }); await ax.waitForTimeout(600);
    check('UX01-' + label, await noHScroll(g9) && await noHScroll(ax), `guest + host fit at ${w}×${h}`);
  }
  await g9.screenshot({ path: `${SHOTS}/guest-phone-landscape.png` }); await ax.setViewportSize({ width: 844, height: 390 }); await ax.screenshot({ path: `${SHOTS}/host-phone-landscape.png` });
  // housekeeping page a11y (390)
  const hk9 = await newPage(390, 844); await hk9.goto(hkLink); await hk9.waitForSelector('#stf'); await axeRun(hk9, 'housekeeping-390'); await hk9.close();
  fs.writeFileSync(path.join(SHOTS, 'a11y-results.json'), JSON.stringify(a11y, null, 1));
  await g9.close(); await ax.close();

  // revoked / bad link page
  const bad = await newPage(375);
  await bad.goto(BASE + '/guest.html#/g/' + 'A'.repeat(43)); await bad.waitForSelector('h1');
  check('B07-ui', (await bad.textContent('h1')).includes('not active'), 'invalid link shows friendly message');
  await bad.close();

  const cspErr = errors.filter(e => /Content Security Policy|Refused/i.test(e));
  check('S03-csp', cspErr.length === 0, 'no CSP violations' + (cspErr.length ? ': ' + cspErr.slice(0, 3).join(' | ') : ''));
  // Expected HTTP failures exercised on purpose (wrong code 401, refused checkout 400, conflict 409, bad link 404) are logged by the browser; ignore only those.
  const real = errors.filter(e => !/Failed to load resource: the server responded with a status of (400|401|404|409)/.test(e));
  errors.length = 0; errors.push(...real);
  check('JS-errors', errors.length === 0, errors.length ? errors.slice(0, 5).join(' | ') : 'no console/page errors');
  await browser.close();
  fs.writeFileSync(path.join(SHOTS, 'ui-results.json'), JSON.stringify(results, null, 1));
  const fail = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - fail}/${results.length} UI checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
