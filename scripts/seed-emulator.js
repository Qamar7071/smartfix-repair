// Seeds the Firebase EMULATOR with demo accounts and realistic shop data.
// Refuses to run against a real project. Use: npm run seed (with emulators running).
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

// `npm run seed` (with emulators already running) passes --local: use the default emulator ports.
if (process.argv.includes('--local')) {
  process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ||= '127.0.0.1:9199';
}
if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  console.error('Refusing to seed: emulator environment variables are not set.');
  process.exit(1);
}
const projectId = process.env.GCLOUD_PROJECT && process.env.GCLOUD_PROJECT.startsWith('demo-') ? process.env.GCLOUD_PROJECT : 'demo-smartfix';
const bucketName = `${projectId}.appspot.com`;
initializeApp({ projectId, storageBucket: bucketName });
const auth = getAuth(); const db = getFirestore(); const bucket = getStorage().bucket();
const PASSWORD = 'Demo@12345';
const DAY = 864e5;
const ago = (days, h = 10, m = 0) => { const d = new Date(Date.now() - days * DAY); d.setHours(h, m, 0, 0); return Timestamp.fromDate(d); };

async function user(email, name, role, phone) {
  let u;
  try { u = await auth.getUserByEmail(email); } catch { u = await auth.createUser({ email, password: PASSWORD, displayName: name }); }
  await db.doc(`users/${u.uid}`).set({ name, email, phone, role, active: true, createdAt: ago(200) });
  return { uid: u.uid, name, email, phone };
}

console.log('Seeding emulator project', projectId);
// Start from a clean slate (emulator-only endpoints).
await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: 'DELETE' });
await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${projectId}/accounts`, { method: 'DELETE' });
await bucket.deleteFiles({ prefix: 'repairs/' }).catch(() => {});
const admin = await user('admin@smartfix.test', 'Hamza Raza', 'admin', '+92 300 5550101');
const tech1 = await user('tech@smartfix.test', 'Bilal Ahmed', 'technician', '+92 300 5550102');
const tech2 = await user('usman@smartfix.test', 'Usman Tariq', 'technician', '+92 300 5550103');
const ayesha = await user('ayesha@example.com', 'Ayesha Khan', 'customer', '+92 321 4567890');
const omar = await user('omar@example.com', 'Omar Farooq', 'customer', '+92 333 1234567');

await db.doc('settings/shop').set({ shopName: 'SmartFix Repair Centre', address: 'Shop 14, Jinnah Avenue, Blue Area, Islamabad', phone: '+92 51 555 0100', email: 'hello@smartfix.test', currency: 'PKR', taxRate: 0, labourRate: 1500, lowStockDefault: 3, terms: 'All repairs carry a 90-day warranty on parts and labour. Liquid-damaged devices are repaired without warranty.' });

const customers = {
  ayesha: { id: ayesha.uid, uid: ayesha.uid, name: ayesha.name, phone: ayesha.phone, email: ayesha.email, address: 'F-7/2, Islamabad', source: 'self', createdAt: ago(120) },
  omar: { id: omar.uid, uid: omar.uid, name: omar.name, phone: omar.phone, email: omar.email, address: 'Bahria Town, Rawalpindi', source: 'self', createdAt: ago(90) },
  fatima: { id: 'walkin-fatima', uid: null, name: 'Fatima Noor', phone: '+92 345 7654321', email: 'fatima@example.com', address: 'G-11, Islamabad', source: 'shop', createdAt: ago(60) },
  zain: { id: 'walkin-zain', uid: null, name: 'Zain Malik', phone: '+92 301 2223344', email: '', address: '', source: 'shop', createdAt: ago(150) },
  hira: { id: 'walkin-hira', uid: null, name: 'Hira Siddiqui', phone: '+92 312 9988776', email: 'hira@example.com', address: 'DHA II, Islamabad', source: 'shop', createdAt: ago(200) },
};
for (const c of Object.values(customers)) { const { id, ...data } = c; await db.doc(`customers/${id}`).set(data); }

const parts = [
  ['iphone13-oled', 'iPhone 13 OLED display', 'DSP-IP13', 'Display', 'iPhone 13', 6, 2, 29000, 38500],
  ['iphone11-lcd', 'iPhone 11 LCD display', 'DSP-IP11', 'Display', 'iPhone 11', 4, 2, 9500, 14500],
  ['s22-amoled', 'Galaxy S22 AMOLED display', 'DSP-S22', 'Display', 'Galaxy S22', 1, 2, 32000, 42000],
  ['iphone-bat-12', 'iPhone 12 battery', 'BAT-IP12', 'Battery', 'iPhone 12 / 12 Pro', 9, 3, 3800, 6500],
  ['iphone-bat-13', 'iPhone 13 battery', 'BAT-IP13', 'Battery', 'iPhone 13', 5, 3, 4200, 7000],
  ['redmi-port', 'Redmi Note 12 charging port board', 'CHG-RN12', 'Charging port', 'Redmi Note 12', 2, 3, 900, 2500],
  ['usbc-port', 'USB-C charging flex (universal)', 'CHG-USBC', 'Charging port', 'Various', 12, 4, 450, 1500],
  ['ip-cam-13', 'iPhone 13 rear camera module', 'CAM-IP13', 'Camera', 'iPhone 13', 0, 1, 11000, 16500],
  ['backglass-13', 'iPhone 13 back glass', 'BCK-IP13', 'Back glass', 'iPhone 13', 7, 2, 1800, 4500],
  ['speaker-a54', 'Galaxy A54 loudspeaker', 'SPK-A54', 'Speaker', 'Galaxy A54', 3, 2, 700, 2200],
  ['adhesive', 'Display adhesive kit', 'CON-ADH', 'Consumables', 'Various', 40, 10, 150, 400],
  ['iphone14-oled', 'iPhone 14 OLED display', 'DSP-IP14', 'Display', 'iPhone 14', 3, 2, 34000, 45000],
  ['iphonex-oled', 'iPhone X OLED display', 'DSP-IPX', 'Display', 'iPhone X / XS', 5, 2, 12500, 18500],
  ['a52-amoled', 'Galaxy A52 AMOLED display', 'DSP-A52', 'Display', 'Galaxy A52 / A52s', 4, 2, 9000, 13500],
  ['a14-lcd', 'Galaxy A14 LCD display', 'DSP-A14', 'Display', 'Galaxy A14', 6, 2, 3800, 6500],
  ['rn12-amoled', 'Redmi Note 12 AMOLED display', 'DSP-RN12', 'Display', 'Redmi Note 12', 3, 2, 7200, 11000],
  ['hot30-lcd', 'Infinix Hot 30 LCD display', 'DSP-HOT30', 'Display', 'Infinix Hot 30', 8, 3, 2600, 4800],
  ['spark10-lcd', 'Tecno Spark 10 LCD display', 'DSP-SPK10', 'Display', 'Tecno Spark 10', 7, 3, 2400, 4500],
  ['oppo-a57-lcd', 'Oppo A57 LCD display', 'DSP-A57', 'Display', 'Oppo A57', 2, 3, 3100, 5500],
  ['iphone-bat-11', 'iPhone 11 battery', 'BAT-IP11', 'Battery', 'iPhone 11', 8, 3, 3200, 5800],
  ['iphone-bat-x', 'iPhone X battery', 'BAT-IPX', 'Battery', 'iPhone X', 4, 2, 2600, 4800],
  ['sam-bat-a52', 'Galaxy A52 battery', 'BAT-A52', 'Battery', 'Galaxy A52', 5, 2, 2200, 4200],
  ['xiaomi-bat-bn5d', 'Redmi Note 11 battery (BN5D)', 'BAT-BN5D', 'Battery', 'Redmi Note 11', 6, 2, 1900, 3800],
  ['infinix-bat', 'Infinix Hot series battery', 'BAT-INFX', 'Battery', 'Infinix Hot 20 / 30', 9, 3, 1500, 3200],
  ['typec-port-sam', 'Samsung A-series charging board', 'CHG-SAMA', 'Charging port', 'Galaxy A14 / A24 / A34', 10, 4, 650, 1800],
  ['lightning-flex', 'iPhone charging flex (Lightning)', 'CHG-LTN', 'Charging port', 'iPhone 11 / 12 / 13', 6, 3, 1400, 3500],
  ['ip-cam-11', 'iPhone 11 rear camera module', 'CAM-IP11', 'Camera', 'iPhone 11', 2, 1, 6500, 10500],
  ['cam-lens-glass', 'Rear camera lens glass', 'CAM-LENS', 'Camera', 'Various', 25, 8, 150, 800],
  ['backglass-11', 'iPhone 11 back glass', 'BCK-IP11', 'Back glass', 'iPhone 11', 4, 2, 1500, 3800],
  ['earpiece-ip', 'iPhone earpiece speaker', 'SPK-EAR', 'Speaker', 'iPhone 11 / 12', 5, 2, 900, 2500],
  ['mic-flex', 'Bottom microphone flex', 'MIC-FLX', 'Microphone', 'Various', 7, 3, 600, 1800],
  ['power-flex', 'Power / volume button flex', 'FLX-PWR', 'IC / Chip', 'Various', 6, 3, 700, 2000],
  ['charging-ic', 'Charging IC (Tristar / PMIC)', 'IC-CHG', 'IC / Chip', 'Various', 4, 2, 1200, 4500],
  ['tempered-glass', 'Tempered glass protector', 'ACC-TG', 'Consumables', 'Various', 60, 20, 80, 350],
];
const inv = {};
for (const [id, name, sku, category, compatible, qty, minQty, purchasePrice, sellingPrice] of parts) {
  inv[id] = { name, purchasePrice, sellingPrice };
  await db.doc(`inventory/${id}`).set({ name, sku, category, compatible, qty, minQty, purchasePrice, sellingPrice, supplier: 'Hall Road Wholesale, Lahore', createdAt: ago(200), updatedAt: ago(5) });
}

// Inspection photos -> Storage emulator, with a download token like the client SDK produces.
async function photo(repairId, file, caption) {
  const buf = await sharp(readFileSync(`public/img/${file}-1600.webp`)).resize({ width: 1400 }).jpeg({ quality: 80 }).toBuffer();
  const path = `repairs/${repairId}/${randomUUID().slice(0, 8)}.jpg`;
  const token = randomUUID();
  await bucket.file(path).save(buf, { contentType: 'image/jpeg', metadata: { metadata: { firebaseStorageDownloadTokens: token } } });
  const host = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';
  return { path, caption, url: `http://${host}/v0/b/${bucketName}/o/${encodeURIComponent(path)}?alt=media&token=${token}` };
}

const line = (id, qty = 1) => ({ partId: id, name: inv[id].name, qty, unitPrice: inv[id].sellingPrice, unitCost: inv[id].purchasePrice });
function totals(r) {
  const parts = r.parts.reduce((s, p) => s + p.qty * p.unitPrice, 0);
  const labour = r.labourHours * r.labourRate;
  const taxable = parts + labour - (r.discount || 0);
  return { parts, labour, discount: r.discount || 0, taxRate: 0, tax: 0, total: taxable, partsCost: r.parts.reduce((s, p) => s + p.qty * (p.unitCost || 0), 0) };
}
const STAGES = ['inspection', 'estimate_sent', 'awaiting_approval', 'in_progress', 'completed', 'delivered'];
const NOTES = { inspection: 'Device received for inspection', estimate_sent: 'Estimate sent to customer', awaiting_approval: 'Estimate opened by customer', in_progress: 'Estimate approved by customer', completed: 'Repair completed and quality-checked', delivered: 'Handed over to customer' };

let invNo = 1; let n = 0;
async function repair({ code, c, tech, device, issue, problems, parts: ps, hours, stage, startDaysAgo, photos = [], paid = 'full', rejected = false }) {
  const ref = db.collection('repairs').doc();
  const cust = customers[c];
  const r = { parts: ps, labourHours: hours, labourRate: 1500, discount: 0 };
  const t = totals(r);
  const upto = rejected ? 2 : STAGES.indexOf(stage);
  const timeline = [];
  for (let i = 0; i <= upto; i++) timeline.push({ stage: STAGES[i], at: ago(Math.max(0, startDaysAgo - i * 0.6), 10 + i, 15 * i), note: NOTES[STAGES[i]], by: i === 2 || i === 3 ? cust.uid : admin.uid });
  if (rejected) timeline.push({ stage: 'rejected', at: ago(Math.max(0, startDaysAgo - 2)), note: 'Estimate declined by customer: Too expensive for an older phone', by: cust.uid });
  const status = rejected ? 'rejected' : stage;
  const done = ['completed', 'delivered'].includes(status);
  const images = [];
  for (const [f, cap] of photos) images.push(await photo(ref.id, f, cap));
  const amountPaid = done ? (paid === 'full' ? t.total : paid === 'part' ? Math.round(t.total / 2) : 0) : 0;
  const doc = {
    id: ref.id, code, status, customerId: cust.id, customerUid: cust.uid, customerName: cust.name, customerPhone: cust.phone, customerEmail: cust.email,
    deviceId: null, device, issueReported: issue, accessories: '', technicianId: tech.uid, technicianName: tech.name,
    problems, parts: ps, labourHours: hours, labourRate: 1500, discount: 0, taxRate: 0, totals: t, images, timeline,
    amountPaid, paidInFull: amountPaid >= t.total, stockDeducted: done, createdBy: admin.uid,
    createdAt: ago(startDaysAgo), updatedAt: timeline[timeline.length - 1].at,
    ...(upto >= 1 ? { estimateSentAt: timeline[1].at } : {}),
    ...(done ? { completedAt: timeline[4].at } : {}), ...(status === 'delivered' ? { deliveredAt: timeline[5].at } : {}),
    ...(upto >= 3 && !rejected ? { approval: { decision: 'approved', at: timeline[3].at, note: '' } } : {}),
    ...(rejected ? { approval: { decision: 'rejected', at: timeline[3].at, note: 'Too expensive for an older phone' } } : {}),
  };
  const dref = db.collection('devices').doc();
  await dref.set({ ...device, customerId: cust.id, customerUid: cust.uid, createdAt: ago(startDaysAgo) });
  doc.deviceId = dref.id;
  if (done) {
    const iref = db.collection('invoices').doc();
    const number = `INV-${new Date().getFullYear()}-${String(invNo++).padStart(4, '0')}`;
    const lines = ps.map((p) => ({ description: p.name, qty: p.qty, unitPrice: p.unitPrice, amount: p.qty * p.unitPrice }));
    lines.push({ description: `Labour (${hours} h)`, qty: 1, unitPrice: t.labour, amount: t.labour });
    await iref.set({ number, repairId: ref.id, repairCode: code, customerId: cust.id, customerUid: cust.uid, customerName: cust.name, customerPhone: cust.phone, customerEmail: cust.email, device, lines, totals: t, amountPaid, balance: t.total - amountPaid, issuedAt: timeline[4].at, issuedBy: admin.uid });
    doc.invoiceId = iref.id; doc.invoiceNumber = number;
    if (amountPaid) await db.collection('payments').add({ repairId: ref.id, repairCode: code, invoiceId: iref.id, invoiceNumber: number, customerId: cust.id, customerUid: cust.uid, customerName: cust.name, amount: amountPaid, method: ['cash', 'card', 'wallet', 'bank'][n++ % 4], note: '', receivedAt: timeline[timeline.length - 1].at, receivedBy: admin.uid });
  }
  await ref.set(doc);
  await db.doc(`tracking/${code}`).set({ code, ownerUid: cust.uid, repairId: ref.id, device: { brand: device.brand, model: device.model, color: device.color || '' }, status, estimateTotal: t.total, estimateSentAt: doc.estimateSentAt || null, technicianName: tech.name, timeline: timeline.map(({ stage: s, at, note }) => ({ stage: s, at, note })), customerFirstName: cust.name.split(' ')[0], updatedAt: doc.updatedAt });
  return ref.id;
}

const P = (title, severity, description) => ({ title, severity, description });
const iphone13 = { brand: 'Apple', model: 'iPhone 13', color: 'Midnight', imei: '356938035643809' };
await repair({ code: 'SR-7KQ2-M9TX', c: 'ayesha', tech: tech1, device: iphone13, issue: 'Dropped the phone, screen shattered and touch is unresponsive at the top.', problems: [P('Cracked display', 'critical', 'OLED panel shattered; touch dead in the upper third. Needs a full display assembly.'), P('Bent frame corner', 'minor', 'Top-left corner slightly bent — straightened during repair.')], parts: [line('iphone13-oled'), line('adhesive')], hours: 1.5, stage: 'awaiting_approval', startDaysAgo: 1, photos: [['cracked-screen', 'Front display damage'], ['hero-internals', 'Internal inspection']] });
await repair({ code: 'SR-4HPX-2WDN', c: 'ayesha', tech: tech1, device: { brand: 'Apple', model: 'iPhone 12', color: 'Blue', imei: '353918101234561' }, issue: 'Battery drains by mid-day, phone shuts down at 20%.', problems: [P('Battery degraded', 'moderate', 'Battery health 71%. Replacing restores full-day battery life.')], parts: [line('iphone-bat-12')], hours: 0.75, stage: 'delivered', startDaysAgo: 75, photos: [['charging-port', 'Port and housing check']] });
await repair({ code: 'SR-9MZC-6TRE', c: 'omar', tech: tech2, device: { brand: 'Samsung', model: 'Galaxy S22', color: 'Phantom Black', imei: '351756051523999' }, issue: 'Green line on the display after a fall.', problems: [P('Display panel damaged', 'critical', 'Vertical green line caused by a damaged AMOLED panel.')], parts: [line('s22-amoled'), line('adhesive')], hours: 1.5, stage: 'in_progress', startDaysAgo: 3, photos: [['phone-dark', 'Display under test pattern']] });
await repair({ code: 'SR-2BVN-8KLA', c: 'omar', tech: tech1, device: { brand: 'Xiaomi', model: 'Redmi Note 12', color: 'Onyx Gray', imei: '' }, issue: 'Not charging unless the cable is held at an angle.', problems: [P('Charging port worn', 'moderate', 'Port contacts are loose; replacing the charging board.')], parts: [line('redmi-port')], hours: 1, stage: 'completed', startDaysAgo: 6, paid: 'none', photos: [['charging-port', 'Charging port close-up']] });
await repair({ code: 'SR-5TQW-3JHM', c: 'fatima', tech: tech2, device: { brand: 'Apple', model: 'iPhone 11', color: 'White', imei: '' }, issue: 'Screen cracked.', problems: [P('Cracked LCD', 'critical', 'LCD cracked with ink bleed in the lower half.')], parts: [line('iphone11-lcd'), line('adhesive')], hours: 1, stage: 'inspection', startDaysAgo: 0.2, photos: [['cracked-screen', 'Display damage']] });
await repair({ code: 'SR-8RDF-7PGY', c: 'zain', tech: tech1, device: { brand: 'Samsung', model: 'Galaxy A54', color: 'Lime', imei: '' }, issue: 'No sound from the speaker.', problems: [P('Loudspeaker failed', 'moderate', 'Speaker coil open-circuit.')], parts: [line('speaker-a54')], hours: 0.75, stage: 'delivered', startDaysAgo: 40 });
await repair({ code: 'SR-3XNE-5UQB', c: 'hira', tech: tech2, device: { brand: 'Apple', model: 'iPhone 13', color: 'Pink', imei: '' }, issue: 'Back glass cracked.', problems: [P('Rear glass shattered', 'minor', 'Cosmetic damage; camera lens intact.')], parts: [line('backglass-13')], hours: 2, stage: 'delivered', startDaysAgo: 110, paid: 'full' });
await repair({ code: 'SR-6WCK-9ZSD', c: 'hira', tech: tech1, device: { brand: 'Apple', model: 'iPhone 13', color: 'Pink', imei: '' }, issue: 'Battery health low.', problems: [P('Battery degraded', 'moderate', 'Battery health 76%.')], parts: [line('iphone-bat-13')], hours: 0.75, stage: 'delivered', startDaysAgo: 160 });
await repair({ code: 'SR-QH4M-2NVT', c: 'zain', tech: tech2, device: { brand: 'Apple', model: 'iPhone 11', color: 'Black', imei: '' }, issue: 'Screen replacement.', problems: [P('Cracked LCD', 'critical', '')], parts: [line('iphone11-lcd')], hours: 1, stage: 'delivered', startDaysAgo: 140 });
await repair({ code: 'SR-YB7S-4KRC', c: 'fatima', tech: tech1, device: { brand: 'Apple', model: 'iPhone 13', color: 'Midnight', imei: '' }, issue: 'Rear camera blurry.', problems: [P('Camera module faulty', 'moderate', 'Autofocus stuck.')], parts: [line('ip-cam-13')], hours: 1, stage: 'inspection', startDaysAgo: 30, rejected: true });
await repair({ code: 'SR-CP8D-6FHW', c: 'omar', tech: tech2, device: { brand: 'Google', model: 'Pixel 7', color: 'Snow', imei: '' }, issue: 'USB-C port loose.', problems: [P('Charging flex worn', 'moderate', '')], parts: [line('usbc-port')], hours: 1, stage: 'delivered', startDaysAgo: 18 });
await repair({ code: 'SR-MT2K-8QWE', c: 'ayesha', tech: tech1, device: { brand: 'Apple', model: 'iPhone 13', color: 'Starlight', imei: '' }, issue: 'Display replacement for family member.', problems: [P('Cracked display', 'critical', '')], parts: [line('iphone13-oled')], hours: 1.5, stage: 'delivered', startDaysAgo: 55 });


// ---------- Extra demo repairs (fake data for the demo only) ----------
// Many repairs marked Done/Delivered this month, plus a steady flow in past months,
// so the dashboard, monthly report and charts look like a busy shop.
const FIRST = ['Ali', 'Ahmed', 'Bilal', 'Danish', 'Faisal', 'Hassan', 'Imran', 'Junaid', 'Kashif', 'Mudassir', 'Nadeem', 'Owais', 'Rizwan', 'Saad', 'Tahir', 'Usama', 'Waqas', 'Yasir', 'Zubair', 'Amna', 'Bushra', 'Iqra', 'Mahnoor', 'Nimra', 'Sadia', 'Zara'];
const LAST = ['Khan', 'Ahmed', 'Raza', 'Hussain', 'Malik', 'Butt', 'Qureshi', 'Shah', 'Abbasi', 'Chaudhry', 'Mirza', 'Sheikh'];
const JOBS = [
  [{ brand: 'Apple', model: 'iPhone 11', color: 'Black' }, 'Screen cracked', [P('Cracked LCD', 'critical', 'Display glass and LCD broken.')], ['iphone11-lcd', 'adhesive'], 1],
  [{ brand: 'Apple', model: 'iPhone 11', color: 'White' }, 'Battery drains quickly', [P('Battery degraded', 'moderate', 'Battery health below 80%.')], ['iphone-bat-11'], 0.75],
  [{ brand: 'Apple', model: 'iPhone X', color: 'Space Grey' }, 'Green lines on screen', [P('Display panel damaged', 'critical', 'OLED panel faulty.')], ['iphonex-oled', 'adhesive'], 1.5],
  [{ brand: 'Apple', model: 'iPhone 13', color: 'Blue' }, 'Phone not charging', [P('Charging flex faulty', 'moderate', 'Lightning flex worn out.')], ['lightning-flex'], 1],
  [{ brand: 'Apple', model: 'iPhone 14', color: 'Purple' }, 'Dropped, screen black', [P('Display damaged', 'critical', 'OLED not lighting up.')], ['iphone14-oled', 'adhesive'], 1.5],
  [{ brand: 'Samsung', model: 'Galaxy A52', color: 'Awesome Blue' }, 'Screen broken', [P('Cracked AMOLED', 'critical', 'Touch partially dead.')], ['a52-amoled', 'adhesive'], 1.25],
  [{ brand: 'Samsung', model: 'Galaxy A14', color: 'Black' }, 'Screen cracked', [P('Cracked LCD', 'moderate', '')], ['a14-lcd'], 1],
  [{ brand: 'Samsung', model: 'Galaxy A34', color: 'Lime' }, 'Not charging', [P('Charging port faulty', 'moderate', 'Port loose.')], ['typec-port-sam'], 0.75],
  [{ brand: 'Samsung', model: 'Galaxy A52', color: 'White' }, 'Battery swelling', [P('Battery swollen', 'critical', 'Back cover lifting; battery replaced for safety.')], ['sam-bat-a52'], 1],
  [{ brand: 'Xiaomi', model: 'Redmi Note 12', color: 'Ice Blue' }, 'Screen cracked', [P('Cracked AMOLED', 'critical', '')], ['rn12-amoled', 'adhesive'], 1.25],
  [{ brand: 'Xiaomi', model: 'Redmi Note 11', color: 'Graphite' }, 'Battery drains fast', [P('Battery degraded', 'moderate', '')], ['xiaomi-bat-bn5d'], 0.75],
  [{ brand: 'Infinix', model: 'Hot 30', color: 'Black' }, 'Screen broken', [P('Cracked LCD', 'moderate', '')], ['hot30-lcd', 'tempered-glass'], 0.75],
  [{ brand: 'Infinix', model: 'Hot 20', color: 'Blue' }, 'Battery weak', [P('Battery degraded', 'moderate', '')], ['infinix-bat'], 0.5],
  [{ brand: 'Tecno', model: 'Spark 10', color: 'Black' }, 'Touch not working', [P('Display / touch faulty', 'moderate', '')], ['spark10-lcd'], 0.75],
  [{ brand: 'Oppo', model: 'A57', color: 'Green' }, 'Screen lines', [P('LCD damaged', 'moderate', '')], ['oppo-a57-lcd'], 0.75],
  [{ brand: 'Apple', model: 'iPhone 11', color: 'Red' }, 'Camera blurry', [P('Rear lens cracked', 'minor', 'Lens glass replaced.')], ['cam-lens-glass'], 0.5],
  [{ brand: 'Apple', model: 'iPhone 12', color: 'Green' }, 'Caller cannot be heard', [P('Earpiece speaker faulty', 'moderate', '')], ['earpiece-ip'], 0.75],
  [{ brand: 'Samsung', model: 'Galaxy A14', color: 'Silver' }, 'Mic not working', [P('Microphone faulty', 'moderate', '')], ['mic-flex'], 0.75],
  [{ brand: 'Apple', model: 'iPhone 11', color: 'Purple' }, 'Back glass cracked', [P('Back glass shattered', 'minor', '')], ['backglass-11'], 1.5],
  [{ brand: 'Apple', model: 'iPhone X', color: 'Silver' }, 'No charging, board fault', [P('Charging IC failure', 'critical', 'Board-level IC replacement.')], ['charging-ic'], 2],
];
let seq = 0;
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
function extraCustomer() {
  const name = `${rnd(FIRST)} ${rnd(LAST)}`;
  const id = `walkin-demo-${++seq}`;
  customers[id] = { id, uid: null, name, phone: `+92 3${10 + (seq % 40)} ${String(1000000 + seq * 7919).slice(0, 7)}`, email: '', address: 'Islamabad', source: 'shop', createdAt: ago(200) };
  return id;
}
const codeOf = () => { const A = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; let s = ''; for (let i = 0; i < 8; i++) s += A[Math.floor(Math.random() * A.length)]; return `SR-${s.slice(0, 4)}-${s.slice(4)}`; };
async function extraRepair(startDaysAgo, stage) {
  const [device, issue, problems, partIds, hours] = rnd(JOBS);
  const c = extraCustomer();
  const { id, ...data } = customers[c];
  await db.doc(`customers/${id}`).set(data);
  return repair({ code: codeOf(), c, tech: Math.random() < 0.5 ? tech1 : tech2, device, issue, problems, parts: partIds.map((p) => line(p)), hours, stage, startDaysAgo, paid: Math.random() < 0.85 ? 'full' : 'part' });
}
const today = new Date().getDate();
// This month: repairs done every day or two
for (let d = today - 1; d >= 3; d -= 1) {
  await extraRepair(d + 2.6, Math.random() < 0.7 ? 'delivered' : 'completed');
  if (d % 3 === 0) await extraRepair(d + 2.6, 'delivered');
}
// Past six months: 9–14 repairs each
for (let m = 1; m <= 6; m++) {
  const count = 9 + Math.floor(Math.random() * 6);
  for (let i = 0; i < count; i++) await extraRepair(today + (m - 1) * 30 + 3 + Math.random() * 25, 'delivered');
}
// A few in progress right now
for (const st of ['inspection', 'estimate_sent', 'in_progress', 'in_progress']) await extraRepair(st === 'inspection' ? 0.3 : 1.5, st);

// Operating expenses for the last 7 months
for (let m = 0; m < 7; m++) {
  const d = new Date(); d.setDate(3); d.setMonth(d.getMonth() - m);
  const at = Timestamp.fromDate(d);
  await db.collection('expenses').add({ category: 'Rent', description: 'Shop rent', amount: 45000, date: at, createdAt: at });
  await db.collection('expenses').add({ category: 'Utilities', description: 'Electricity & internet', amount: 9000 + m * 700, date: at, createdAt: at });
  if (m % 3 === 1) await db.collection('expenses').add({ category: 'Tools & equipment', description: 'Soldering tips & flux', amount: 6500, date: at, createdAt: at });
}
await db.doc('counters/invoices').set({ year: new Date().getFullYear(), next: invNo });

await db.collection('bookings').add({ customerUid: ayesha.uid, customerName: ayesha.name, phone: ayesha.phone, email: ayesha.email, brand: 'Apple', model: 'iPad Air', color: 'Space Grey', imei: '', categories: ['Battery'], issue: 'Battery swelling, screen lifting slightly.', preferredDate: new Date(Date.now() + DAY).toISOString().slice(0, 10), status: 'pending', createdAt: ago(0.1) });

console.log('✓ Seed complete');
console.log(`  Admin       admin@smartfix.test   / ${PASSWORD}`);
console.log(`  Technician  tech@smartfix.test    / ${PASSWORD}`);
console.log(`  Customer    ayesha@example.com    / ${PASSWORD}`);
process.exit(0);
