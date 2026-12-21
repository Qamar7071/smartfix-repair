// End-to-end workflow test against the Firebase Emulator Suite.
// Prereq: `npm run emulators` (and `npm run seed`) in another terminal.
//   BASE=http://127.0.0.1:5000 SHOTS=./shots node tests/e2e.mjs
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';

const BASE = process.env.BASE || 'http://127.0.0.1:5000';
const SHOTS = process.env.SHOTS || '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const PW = 'Demo@12345';
const results = [];
let failures = 0;
const ok = (name) => { results.push(`✓ ${name}`); console.log(`✓ ${name}`); };
const bad = (name, e) => { failures++; const msg = String(e.message || e).split('\n').filter((l) => !/retrying|waiting|scrolling|visible, enabled/.test(l)).join('\n').slice(0, 900); results.push(`✗ ${name}`); console.log(`✗ ${name}: ${msg}`); if (process.env.STOP) process.exit(1); };
let stepNo = 0;
async function step(name, fn) { stepNo++; try { await fn(); ok(name); } catch (e) { if (SHOTS && typeof admin !== 'undefined') await admin.page.screenshot({ path: `${SHOTS}/fail-${stepNo}.png` }).catch(() => {}); bad(name, e); } }

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const photoPath = '/tmp/e2e-photo.jpg';
await sharp('public/img/cracked-screen-800.webp').jpeg().toFile(photoPath);

async function session(viewport = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_|net::/.test(m.text())) page.errors.push(m.text()); });
  return { ctx, page };
}
async function login(page, email, pw = PW) {
  await page.goto(`${BASE}/login.html`);
  await page.fill('#si-email', email);
  await page.fill('#si-pw', pw);
  await page.click('#signinForm button.btn');
  await page.waitForURL(/(admin|portal)\.html/, { timeout: 15000 });
}
const shot = async (page, name, full = false) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full }); };
const settle = (page, ms = 900) => page.waitForTimeout(ms);
const toastText = (page) => page.locator('.toast').last().textContent();

const stamp = Date.now().toString(36);
const newEmail = `sana.${stamp}@example.com`;
let repairUrl = ''; let repairCode = '';

/* 1. Landing page */
await step('Landing page renders hero, sections and working CTAs', async () => {
  const { page, ctx } = await session();
  await page.goto(BASE + '/');
  await page.waitForSelector('h1#hero-title');
  const h1 = await page.textContent('#hero-title');
  if (!/Your Device\.\s*Our Expertise\./.test(h1)) throw new Error(`hero: ${h1}`);
  for (const id of ['precision', 'transparency', 'tracking', 'technicians', 'journey']) await page.waitForSelector(`#${id}`);
  const broken = await page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.loading !== 'lazy').map((i) => i.src));
  if (broken.length) throw new Error(`broken images ${broken}`);
  if (page.errors.length) throw new Error(page.errors.join(' | '));
  await ctx.close();
});

/* 2. Customer signs up and books a repair */
await step('Customer self-registration and booking request', async () => {
  const { page, ctx } = await session({ width: 390, height: 844 });
  await page.goto(`${BASE}/login.html?mode=signup`);
  await page.fill('#su-name', 'Sana Iqbal');
  await page.fill('#su-phone', '+92 300 7654321');
  await page.fill('#su-email', newEmail);
  await page.fill('#su-pw', 'Sana@12345');
  await page.click('#signupForm button.btn');
  await page.waitForURL(/portal\.html/);
  await page.waitForSelector('.kpi.hero');
  await shot(page, '10-portal-new-customer-mobile');
  await page.goto(`${BASE}/book.html`);
  await page.fill('#brand', 'Apple');
  await page.fill('#model', 'iPhone 13');
  await page.fill('#color', 'Blue');
  await page.fill('#imei', '356938035643809');
  await page.click('label.chip:has-text("Screen")');
  await page.fill('#issue', 'Screen cracked after a drop, touch works.');
  await page.click('#bookForm button.btn');
  await page.waitForSelector('#done:not([hidden])');
  await page.goto(`${BASE}/portal.html#bookings`);
  await page.waitForSelector('text=Awaiting drop-off');
  await page.goto(`${BASE}/portal.html#devices`);
  await page.waitForSelector('.device-card:has-text("iPhone 13")');
  if (page.errors.length) throw new Error(page.errors.join(' | '));
  await ctx.close();
});

/* 3. Admin converts booking into a repair, documents inspection and sends the estimate */
const admin = await session();
await step('Admin dashboard loads with live KPIs, chart and low-stock alerts', async () => {
  const { page } = admin;
  await login(page, 'admin@smartfix.test');
  await page.waitForSelector('#revChart svg');
  await page.waitForSelector('text=Low-stock alerts');
  const kpis = await page.locator('.kpi').count();
  if (kpis < 7) throw new Error(`only ${kpis} KPI tiles`);
  await settle(page, 1600);
  await shot(page, '20-admin-dashboard', true);
});

await step('Admin checks in the booked device (customer + device + repair)', async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin.html#bookings`);
  await page.locator('.list-item', { hasText: 'Sana Iqbal' }).getByText('Check in device').click();
  await page.waitForSelector('#nf');
  await page.selectOption('#tech', { label: 'Bilal Ahmed (technician)' });
  await page.fill('#acc', 'Clear case');
  await page.click('#nf button.btn:not(.btn-soft)');
  await page.waitForURL(/#repair\//);
  await page.waitForSelector('.htl');
  repairUrl = page.url().split('#')[1];
  const sub = await page.textContent('#subtitle');
  repairCode = sub.split(' · ')[0].trim();
  if (!/^SR-[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(repairCode)) throw new Error(`bad code ${repairCode}`);
});

await step('Upload inspection photo to Storage', async () => {
  const { page } = admin;
  await page.setInputFiles('#fileIn', photoPath);
  await page.waitForFunction(() => document.querySelectorAll('#photos .photo img[src*="9199"]').length >= 1, null, { timeout: 20000 });
});

await step('Record identified problem', async () => {
  const { page } = admin;
  await page.click('#addProb');
  await page.fill('#pt', 'Cracked display');
  await page.fill('#pd', 'OLED glass shattered; touch still works.');
  await page.click('#sv button[data-s="critical"]');
  await page.click('#ps');
  try { await page.waitForSelector('#probs .problem:has-text("Cracked display")'); }
  catch (e) { await shot(page, 'debug-problem', true); throw new Error(`${e.message} | errors: ${page.errors.join(' | ')} | toasts: ${await page.locator('.toast').allTextContents()}`); }
});

let stockBefore = 0;
await step('Add spare part from inventory + labour, totals calculate automatically', async () => {
  const { page } = admin;
  await settle(page, 600);
  const opt = await page.locator('#partPick option', { hasText: 'iPhone 13 OLED display' }).getAttribute('value');
  stockBefore = Number((await page.locator('#partPick option', { hasText: 'iPhone 13 OLED display' }).textContent()).match(/\((\d+) in stock\)/)[1]);
  await page.selectOption('#partPick', opt);
  await page.fill('#lh', '1.5');
  const total = await page.textContent('#totals .total td:last-child');
  // 38,500 + 1.5 × 1,500 = 40,750
  if (!total.replace(/[^\d]/g, '').startsWith('40750')) throw new Error(`total shown ${total}`);
  await page.click('#saveEst');
  await page.waitForSelector('.toast:has-text("Estimate saved")');
  await settle(page);
  await shot(page, '30-admin-repair-workspace', true);
});

await step('Send estimate to customer', async () => {
  const { page } = admin;
  await page.click('[data-stage="estimate_sent"]');
  await page.click('.modal [data-ok]');
  await page.waitForSelector('.pill:has-text("Estimate Sent")');
});

await step('Public tracking page shows status without exposing private data', async () => {
  const { page, ctx } = await session();
  await page.goto(`${BASE}/track.html?code=${repairCode}`);
  await page.waitForSelector('.htl');
  const txt = await page.textContent('#result');
  if (!txt.includes('Estimate Sent')) throw new Error('status missing');
  if (txt.includes('356938035643809') || txt.includes('+92 300 7654321')) throw new Error('PII leaked');
  if (await page.locator('#result .photo').count()) throw new Error('photos visible to public');
  await ctx.close();
});

/* 4. Customer reviews and approves */
await step('Customer sees photos, problems and estimate; opening it moves to Awaiting Approval; approves', async () => {
  const { page, ctx } = await session();
  await login(page, newEmail, 'Sana@12345');
  await page.waitForSelector('.banner.warn:has-text("Action needed")');
  await page.click('.banner.warn a.btn');
  await page.waitForSelector('#approve');
  await page.waitForSelector('.photo img');
  await page.waitForSelector('.problem:has-text("Cracked display")');
  await page.waitForSelector('.htl-step.now:has-text("Waiting for Approval")');
  await settle(page, 1200);
  await shot(page, '40-portal-estimate-approval', true);
  await page.click('#approve');
  await page.click('.modal [data-ok]');
  await page.waitForSelector('.htl-step.now:has-text("In Processing")');
  if (page.errors.length) throw new Error(page.errors.join(' | '));
  await ctx.close();
});

await step('Security rules: customer cannot read others’ repairs, escalate role, or edit prices', async () => {
  const { page, ctx } = await session();
  await login(page, newEmail, 'Sana@12345');
  const out = await page.evaluate(async () => {
    const fb = await import('/vendor/firebase.js');
    const { db, auth } = await import('/js/firebase.js');
    const res = {};
    const tryIt = async (k, fn) => { try { await fn(); res[k] = 'ALLOWED'; } catch (e) { res[k] = e.code; } };
    await tryIt('listAllRepairs', () => fb.getDocs(fb.collection(db, 'repairs')));
    await tryIt('makeMeAdmin', () => fb.updateDoc(fb.doc(db, 'users', auth.currentUser.uid), { role: 'admin' }));
    const mine = await fb.getDocs(fb.query(fb.collection(db, 'repairs'), fb.where('customerUid', '==', auth.currentUser.uid)));
    await tryIt('editOwnRepairPrice', () => fb.updateDoc(mine.docs[0].ref, { 'totals.total': 1 }));
    await tryIt('readInventory', () => fb.getDocs(fb.collection(db, 'inventory')));
    await tryIt('readExpenses', () => fb.getDocs(fb.collection(db, 'expenses')));
    await tryIt('listTracking', () => fb.getDocs(fb.collection(db, 'tracking')));
    return res;
  });
  const leaks = Object.entries(out).filter(([, v]) => v === 'ALLOWED');
  if (leaks.length) throw new Error(`allowed: ${leaks.map(([k]) => k).join(', ')}`);
  await ctx.close();
});

/* 5. Technician sees their bench but cannot open inventory; admin marks Done -> stock deducted */
await step('Technician bench works; inventory is hidden from technicians', async () => {
  const { page, ctx } = await session();
  await login(page, 'tech@smartfix.test');
  await page.waitForSelector('text=On the bench');
  await shot(page, '50-technician-bench');
  if (await page.locator('#sideNav a[data-route="inventory"]').count()) throw new Error('inventory link visible');
  const denied = await page.evaluate(async () => {
    const fb = await import('/vendor/firebase.js'); const { db } = await import('/js/firebase.js');
    try { await fb.getDocs(fb.collection(db, 'inventory')); return 'ALLOWED'; } catch (e) { return e.code; }
  });
  if (denied === 'ALLOWED') throw new Error('technician can read inventory');
  if (page.errors.length) throw new Error(page.errors.join(' | '));
  await ctx.close();
});

await step('Admin marks repair Done and inventory is deducted', async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin.html#${repairUrl}`);
  await page.waitForSelector('[data-stage="completed"]');
  await page.click('[data-stage="completed"]');
  await page.click('.modal [data-ok]');
  await page.waitForSelector('.pill:has-text("Done")');
  await page.goto(`${BASE}/admin.html#inventory`);
  await page.waitForSelector('#tbl tr:has-text("iPhone 13 OLED display")');
  const qty = Number(await page.locator('#tbl tr', { hasText: 'iPhone 13 OLED display' }).locator('.num.strong').first().textContent());
  if (qty !== stockBefore - 1) throw new Error(`stock ${stockBefore} -> ${qty}`);
});

/* 6. Admin: invoice, payment, delivery */
await step('Admin generates invoice, records payment and marks delivered', async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin.html#${repairUrl}`);
  await page.waitForSelector('#genInv:not([disabled])');
  const [inv] = await Promise.all([page.context().waitForEvent('page'), page.click('#genInv')]);
  await inv.waitForSelector('.sheet h2:has-text("Invoice")');
  const invText = await inv.textContent('.sheet');
  if (!/INV-\d{4}-\d{4}/.test(invText) || !invText.replace(/[^\d]/g, '').includes('40750')) throw new Error('invoice content');
  await shot(inv, '60-invoice', true);
  await inv.close();
  await page.click('#pay');
  await page.click('#paySave');
  await page.waitForSelector('.toast:has-text("Payment of")');
  await page.waitForSelector('#pay[disabled]');
  await page.click('[data-stage="delivered"]');
  await page.click('.modal [data-ok]');
  await page.waitForSelector('.htl-step.done:has-text("Delivered")');
});

await step('Finance: monthly report (repaired count, expense, profit), add expense, CSV', async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin.html#finance`);
  await page.waitForSelector('#pl svg');
  const repaired = Number(await page.locator('#report .kpi').first().locator('.k-value').textContent());
  if (!(repaired >= 1)) throw new Error(`mobiles repaired this month = ${repaired}`);
  await page.click('#addE');
  await page.selectOption('#ec', 'Marketing');
  await page.fill('#ea', '5000');
  await page.fill('#es', 'Social media ads');
  await page.click('#esave');
  await page.waitForSelector('text=Social media ads');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#csv')]);
  if (!dl.suggestedFilename().endsWith('.csv')) throw new Error('no csv');
  await settle(page, 1400);
  await shot(page, '70-finance', true);
});

await step('Inventory: add part, add stock, remove stock', async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin.html#inventory`);
  await page.click('#addP');
  await page.fill('#f-name', 'Galaxy A54 battery');
  await page.fill('#f-qty', '2');
  await page.fill('#f-minQty', '3');
  await page.fill('#f-purchasePrice', '2500');
  await page.fill('#f-sellingPrice', '4800');
  await page.click('#psave');
  await page.waitForSelector('#tbl tr:has-text("Galaxy A54 battery") .pill:has-text("Low")');
  await page.locator('#tbl tr', { hasText: 'Galaxy A54 battery' }).getByText('Stock').click();
  await page.fill('#rq', '10');
  await page.click('#rs');
  await page.waitForSelector('.toast:has-text("10 units added")');
  await page.locator('#tbl tr', { hasText: 'Galaxy A54 battery' }).getByText('Stock').click();
  await page.click('#mode button[data-m="remove"]');
  await page.fill('#rq', '2');
  await page.click('#rs');
  await page.waitForSelector('.toast:has-text("2 units removed")');
  await page.waitForFunction(() => [...document.querySelectorAll('#tbl tr')].some((tr) => tr.textContent.includes('Galaxy A54 battery') && tr.querySelector('.num.strong')?.textContent.trim() === '10'), null, { timeout: 5000 })
    .catch(() => { throw new Error('expected 10 units after +10 −2'); });
  await settle(page);
  await shot(page, '80-inventory', true);
});

await step('Walk-in repair linked to the account the customer creates on the website', async () => {
  const { page } = admin;
  const em = `walkin.${stamp}@example.com`;
  const c = await session();
  await c.page.goto(`${BASE}/login.html?mode=signup`);
  await c.page.fill('#su-name', 'Kamran Ali'); await c.page.fill('#su-phone', '+92 311 1112223');
  await c.page.fill('#su-email', em); await c.page.fill('#su-pw', 'Kamran@123');
  await c.page.click('#signupForm button.btn'); await c.page.waitForURL(/portal\.html/);
  await page.goto(`${BASE}/admin.html#repairs`);
  await page.click('#seg button[data-f="all"]');
  await page.locator('#tbl tr', { hasText: 'Zain Malik' }).first().click();
  await page.waitForSelector('#linkAcc');
  await page.click('#linkAcc');
  const opt = await page.locator(`#laList option[value*="${em}"]`).getAttribute("value");
  await page.fill('#la', opt);
  await page.click('#laGo');
  await page.waitForSelector('.toast:has-text("Linked to Kamran Ali")');
  await c.page.goto(`${BASE}/portal.html#repairs`);
  await c.page.waitForSelector('.list-item:has-text("Galaxy A54")', { timeout: 15000 });
  await c.ctx.close();
});

await step('Server-side: invite walk-in customer to portal (Cloud Function)', async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin.html#customers`);
  await page.locator('#tbl tr', { hasText: 'Fatima Noor' }).click();
  await page.click('#invite');
  await page.waitForSelector('.modal:has-text("Portal access created")', { timeout: 30000 });
  const pw = (await page.textContent('.modal dd.mono')).trim();
  await page.click('.modal [data-close]');
  const { page: p2, ctx } = await session();
  await login(p2, 'fatima@example.com', pw);
  await p2.waitForSelector('text=iPhone 11');
  await ctx.close();
});

await step('Server-side: admin creates technician account (Cloud Function)', async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin.html#team`);
  await page.click('#addS');
  await page.fill('#sn', 'Ali Hassan');
  await page.fill('#se', `ali.${stamp}@smartfix.test`);
  await page.click('#ss');
  await page.waitForSelector('.modal:has-text("Staff account created")', { timeout: 30000 });
  await page.click('.modal [data-close]');
  await page.waitForSelector('#view td:has-text("Ali Hassan")');
});

await step('Settings save and persist', async () => {
  const { page } = admin;
  await page.goto(`${BASE}/admin.html#settings`);
  await page.fill('#s-phone', '+92 51 555 0199');
  await page.click('#sf .btn');
  await page.waitForSelector('.toast:has-text("Settings saved")');
  if (admin.page.errors.length) throw new Error(admin.page.errors.join(' | '));
});

/* 7. Responsive screenshots */
if (SHOTS) {
  await step('Responsive screenshots', async () => {
    const { page, ctx } = await session({ width: 390, height: 844 });
    await login(page, 'admin@smartfix.test');
    await page.waitForSelector('#revChart svg'); await settle(page, 1500);
    await shot(page, '90-admin-mobile', true);
    await page.goto(`${BASE}/track.html?code=SR-9MZC-6TRE`); await page.waitForSelector('.htl'); await settle(page, 1500);
    await shot(page, '91-track-mobile', true);
    await ctx.close();
    const t = await session({ width: 820, height: 1180 });
    await login(t.page, 'ayesha@example.com');
    await t.page.waitForSelector('.htl'); await settle(t.page, 1500);
    await shot(t.page, '92-portal-tablet', true);
    await t.ctx.close();
  });
}

await browser.close();
console.log(`\n${results.length - failures}/${results.length} passed`);
process.exit(failures ? 1 : 0);
