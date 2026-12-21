// One-click demo data for a fresh Firebase project (admin only).
// Every document written here carries `demo: true`, so "Remove demo data"
// deletes exactly these and never touches the shop's real records.
import { db, auth } from '../firebase.js';
import { collection, doc, getDocs, query, where, writeBatch, Timestamp } from '../../vendor/firebase.js';
import { computeTotals, newRepairCode, trackingProjection } from '../data.js';

const PARTS = [
  ['iPhone 11 LCD display', 'DSP-IP11', 'Display', 'iPhone 11', 6, 2, 9500, 14500],
  ['iPhone 12 OLED display', 'DSP-IP12', 'Display', 'iPhone 12', 4, 2, 18000, 26000],
  ['iPhone 13 OLED display', 'DSP-IP13', 'Display', 'iPhone 13', 5, 2, 29000, 38500],
  ['iPhone X OLED display', 'DSP-IPX', 'Display', 'iPhone X / XS', 3, 2, 12500, 18500],
  ['Galaxy A14 LCD display', 'DSP-A14', 'Display', 'Galaxy A14', 6, 2, 3800, 6500],
  ['Galaxy A52 AMOLED display', 'DSP-A52', 'Display', 'Galaxy A52', 4, 2, 9000, 13500],
  ['Redmi Note 12 AMOLED display', 'DSP-RN12', 'Display', 'Redmi Note 12', 3, 2, 7200, 11000],
  ['Infinix Hot 30 LCD display', 'DSP-HOT30', 'Display', 'Infinix Hot 30', 8, 3, 2600, 4800],
  ['Tecno Spark 10 LCD display', 'DSP-SPK10', 'Display', 'Tecno Spark 10', 7, 3, 2400, 4500],
  ['Oppo A57 LCD display', 'DSP-A57', 'Display', 'Oppo A57', 1, 3, 3100, 5500],
  ['iPhone 11 battery', 'BAT-IP11', 'Battery', 'iPhone 11', 8, 3, 3200, 5800],
  ['iPhone 12 battery', 'BAT-IP12', 'Battery', 'iPhone 12', 6, 3, 3800, 6500],
  ['Galaxy A52 battery', 'BAT-A52', 'Battery', 'Galaxy A52', 5, 2, 2200, 4200],
  ['Redmi Note 11 battery (BN5D)', 'BAT-BN5D', 'Battery', 'Redmi Note 11', 6, 2, 1900, 3800],
  ['Infinix Hot series battery', 'BAT-INFX', 'Battery', 'Infinix Hot 20 / 30', 9, 3, 1500, 3200],
  ['Samsung A-series charging board', 'CHG-SAMA', 'Charging port', 'Galaxy A14 / A34', 10, 4, 650, 1800],
  ['iPhone charging flex (Lightning)', 'CHG-LTN', 'Charging port', 'iPhone 11 / 12 / 13', 6, 3, 1400, 3500],
  ['USB-C charging flex (universal)', 'CHG-USBC', 'Charging port', 'Various', 12, 4, 450, 1500],
  ['iPhone 11 rear camera module', 'CAM-IP11', 'Camera', 'iPhone 11', 0, 1, 6500, 10500],
  ['Rear camera lens glass', 'CAM-LENS', 'Camera', 'Various', 25, 8, 150, 800],
  ['iPhone 11 back glass', 'BCK-IP11', 'Back glass', 'iPhone 11', 4, 2, 1500, 3800],
  ['iPhone earpiece speaker', 'SPK-EAR', 'Speaker', 'iPhone 11 / 12', 5, 2, 900, 2500],
  ['Bottom microphone flex', 'MIC-FLX', 'Microphone', 'Various', 7, 3, 600, 1800],
  ['Charging IC (Tristar / PMIC)', 'IC-CHG', 'IC / Chip', 'Various', 2, 2, 1200, 4500],
  ['Display adhesive kit', 'CON-ADH', 'Consumables', 'Various', 40, 10, 150, 400],
  ['Tempered glass protector', 'ACC-TG', 'Consumables', 'Various', 60, 20, 80, 350],
];
// [brand, model, colour, reported issue, problem, severity, part SKUs, labour hours]
const JOBS = [
  ['Apple', 'iPhone 11', 'Black', 'Screen cracked', 'Cracked LCD', 'critical', ['DSP-IP11', 'CON-ADH'], 1],
  ['Apple', 'iPhone 11', 'White', 'Battery drains quickly', 'Battery degraded', 'moderate', ['BAT-IP11'], 0.75],
  ['Apple', 'iPhone 12', 'Blue', 'Dropped, screen black', 'Display damaged', 'critical', ['DSP-IP12', 'CON-ADH'], 1.5],
  ['Apple', 'iPhone 12', 'Green', 'Battery health low', 'Battery degraded', 'moderate', ['BAT-IP12'], 0.75],
  ['Apple', 'iPhone 13', 'Midnight', 'Screen shattered', 'Cracked display', 'critical', ['DSP-IP13', 'CON-ADH'], 1.5],
  ['Apple', 'iPhone X', 'Silver', 'Green lines on screen', 'Display panel damaged', 'critical', ['DSP-IPX', 'CON-ADH'], 1.5],
  ['Apple', 'iPhone 13', 'Pink', 'Phone not charging', 'Charging flex faulty', 'moderate', ['CHG-LTN'], 1],
  ['Apple', 'iPhone 11', 'Red', 'Camera blurry', 'Rear lens cracked', 'minor', ['CAM-LENS'], 0.5],
  ['Apple', 'iPhone 12', 'Black', 'Caller cannot be heard', 'Earpiece faulty', 'moderate', ['SPK-EAR'], 0.75],
  ['Apple', 'iPhone 11', 'Purple', 'Back glass cracked', 'Back glass shattered', 'minor', ['BCK-IP11'], 1.5],
  ['Samsung', 'Galaxy A14', 'Black', 'Screen cracked', 'Cracked LCD', 'moderate', ['DSP-A14'], 1],
  ['Samsung', 'Galaxy A52', 'Blue', 'Screen broken', 'Cracked AMOLED', 'critical', ['DSP-A52', 'CON-ADH'], 1.25],
  ['Samsung', 'Galaxy A52', 'White', 'Battery swelling', 'Battery swollen', 'critical', ['BAT-A52'], 1],
  ['Samsung', 'Galaxy A34', 'Lime', 'Not charging', 'Charging port faulty', 'moderate', ['CHG-SAMA'], 0.75],
  ['Samsung', 'Galaxy A14', 'Silver', 'Mic not working', 'Microphone faulty', 'moderate', ['MIC-FLX'], 0.75],
  ['Xiaomi', 'Redmi Note 12', 'Ice Blue', 'Screen cracked', 'Cracked AMOLED', 'critical', ['DSP-RN12', 'CON-ADH'], 1.25],
  ['Xiaomi', 'Redmi Note 11', 'Graphite', 'Battery drains fast', 'Battery degraded', 'moderate', ['BAT-BN5D'], 0.75],
  ['Infinix', 'Hot 30', 'Black', 'Screen broken', 'Cracked LCD', 'moderate', ['DSP-HOT30', 'ACC-TG'], 0.75],
  ['Infinix', 'Hot 20', 'Blue', 'Battery weak', 'Battery degraded', 'moderate', ['BAT-INFX'], 0.5],
  ['Tecno', 'Spark 10', 'Black', 'Touch not working', 'Display / touch faulty', 'moderate', ['DSP-SPK10'], 0.75],
  ['Google', 'Pixel 7', 'Snow', 'USB-C port loose', 'Charging flex worn', 'moderate', ['CHG-USBC'], 1],
  ['Apple', 'iPhone X', 'Space Grey', 'No charging, board fault', 'Charging IC failure', 'critical', ['IC-CHG'], 2],
];
const FIRST = ['Ali', 'Ahmed', 'Bilal', 'Danish', 'Faisal', 'Hassan', 'Imran', 'Junaid', 'Kashif', 'Nadeem', 'Owais', 'Rizwan', 'Saad', 'Tahir', 'Usama', 'Waqas', 'Yasir', 'Zubair', 'Amna', 'Bushra', 'Iqra', 'Mahnoor', 'Nimra', 'Sadia', 'Zara'];
const LAST = ['Khan', 'Ahmed', 'Raza', 'Hussain', 'Malik', 'Butt', 'Qureshi', 'Shah', 'Abbasi', 'Chaudhry', 'Mirza', 'Sheikh'];
const STAGES = ['inspection', 'estimate_sent', 'awaiting_approval', 'in_progress', 'completed', 'delivered'];
const NOTES = { inspection: 'Device received for inspection', estimate_sent: 'Estimate sent to customer', awaiting_approval: 'Customer reviewing estimate', in_progress: 'Estimate approved by customer', completed: 'Repair done and quality-checked', delivered: 'Handed over to customer' };
// tracking docs can't be listed (rules), so they are found through their repairs' codes.
const COLLECTIONS = ['repairs', 'customers', 'devices', 'invoices', 'payments', 'expenses', 'inventory'];

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const at = (daysAgo, hour = 11) => { const d = new Date(Date.now() - daysAgo * 864e5); d.setHours(hour, Math.floor(Math.random() * 60), 0, 0); return Timestamp.fromDate(d); };

/** Writes demo data; returns counts. onProgress(text) for UI feedback. */
export async function loadDemoData({ technicians = [], onProgress = () => {} } = {}) {
  const ops = [];
  const set = (ref, data) => ops.push([ref, { ...data, demo: true }]);
  const uid = auth.currentUser.uid;

  // Spare parts
  const partBySku = {};
  for (const [name, sku, category, compatible, qty, minQty, purchasePrice, sellingPrice] of PARTS) {
    const ref = doc(collection(db, 'inventory'));
    partBySku[sku] = { id: ref.id, name, purchasePrice, sellingPrice };
    set(ref, { name, sku, category, compatible, qty, minQty, purchasePrice, sellingPrice, supplier: 'Hall Road Wholesale', createdAt: at(120), updatedAt: at(2) });
  }

  // Repairs: busy this month, steady before, a few still open
  const today = new Date().getDate();
  const plan = [];
  for (let d = Math.max(1, today - 1); d >= 2; d -= 1) { plan.push([d + 2.5, Math.random() < 0.7 ? 'delivered' : 'completed']); if (d % 3 === 0) plan.push([d + 2.5, 'delivered']); }
  for (let m = 1; m <= 5; m++) { const n = 8 + Math.floor(Math.random() * 5); for (let i = 0; i < n; i++) plan.push([today + (m - 1) * 30 + 3 + Math.random() * 25, 'delivered']); }
  plan.push([0.3, 'inspection'], [1.2, 'estimate_sent'], [2, 'in_progress'], [2.5, 'in_progress']);

  let invNo = 1; let repairs = 0;
  for (const [start, stage] of plan) {
    const [brand, model, color, issue, problem, severity, skus, hours] = pick(JOBS);
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const phone = `+92 3${String(Math.floor(Math.random() * 50)).padStart(2, '0')} ${String(Math.floor(1000000 + Math.random() * 8999999))}`;
    const cref = doc(collection(db, 'customers'));
    set(cref, { name, phone, email: '', address: 'Islamabad', uid: null, source: 'shop', createdAt: at(start) });
    const device = { brand, model, color, imei: '' };
    const dref = doc(collection(db, 'devices'));
    set(dref, { ...device, customerId: cref.id, customerUid: null, createdAt: at(start) });

    const parts = skus.map((s) => ({ partId: partBySku[s].id, name: partBySku[s].name, qty: 1, unitPrice: partBySku[s].sellingPrice, unitCost: partBySku[s].purchasePrice }));
    const r = { parts, labourHours: hours, labourRate: 1500, discount: 0, taxRate: 0 };
    const totals = computeTotals(r);
    const upto = STAGES.indexOf(stage);
    const timeline = STAGES.slice(0, upto + 1).map((s, i) => ({ stage: s, at: at(Math.max(0, start - i * 0.6), 10 + i), note: NOTES[s], by: uid }));
    const done = ['completed', 'delivered'].includes(stage);
    const tech = technicians.length ? pick(technicians) : null;
    const rref = doc(collection(db, 'repairs'));
    const code = newRepairCode();
    const paid = done ? (Math.random() < 0.85 ? totals.total : Math.round(totals.total / 2)) : 0;
    const repair = {
      id: rref.id, code, status: stage, customerId: cref.id, customerUid: null, customerName: name, customerPhone: phone, customerEmail: '',
      deviceId: dref.id, device, issueReported: issue, accessories: '',
      technicianId: tech?.id || null, technicianName: tech?.name || '',
      problems: [{ title: problem, severity, description: '' }], ...r, totals, images: [], timeline,
      amountPaid: paid, paidInFull: paid >= totals.total, stockDeducted: done, createdBy: uid,
      createdAt: at(start), updatedAt: timeline[timeline.length - 1].at,
      ...(upto >= 1 ? { estimateSentAt: timeline[1].at } : {}),
      ...(upto >= 3 ? { approval: { decision: 'approved', at: timeline[3].at, note: '' } } : {}),
      ...(done ? { completedAt: timeline[4].at } : {}), ...(stage === 'delivered' ? { deliveredAt: timeline[5].at } : {}),
    };
    if (done) {
      const iref = doc(collection(db, 'invoices'));
      const number = `INV-DEMO-${String(invNo++).padStart(4, '0')}`;
      const lines = parts.map((p) => ({ description: p.name, qty: 1, unitPrice: p.unitPrice, amount: p.unitPrice }));
      lines.push({ description: `Labour (${hours} h)`, qty: 1, unitPrice: totals.labour, amount: totals.labour });
      set(iref, { number, repairId: rref.id, repairCode: code, customerId: cref.id, customerUid: null, customerName: name, customerPhone: phone, customerEmail: '', device, lines, totals, amountPaid: paid, balance: totals.total - paid, issuedAt: timeline[4].at, issuedBy: uid });
      repair.invoiceId = iref.id; repair.invoiceNumber = number;
      set(doc(collection(db, 'payments')), { repairId: rref.id, repairCode: code, invoiceId: iref.id, invoiceNumber: number, customerId: cref.id, customerUid: null, customerName: name, amount: paid, method: pick(['cash', 'cash', 'card', 'wallet', 'bank']), note: '', receivedAt: timeline[timeline.length - 1].at, receivedBy: uid });
    }
    set(rref, repair);
    set(doc(db, 'tracking', code), { ...trackingProjection(repair), updatedAt: repair.updatedAt });
    repairs++;
  }

  // Monthly running costs
  for (let m = 0; m < 6; m++) {
    const d = new Date(); d.setDate(2); d.setMonth(d.getMonth() - m);
    const date = Timestamp.fromDate(d);
    set(doc(collection(db, 'expenses')), { category: 'Rent', description: 'Shop rent', amount: 40000, date, createdAt: date });
    set(doc(collection(db, 'expenses')), { category: 'Utilities', description: 'Electricity & internet', amount: 8000 + m * 600, date, createdAt: date });
    if (m % 2 === 0) set(doc(collection(db, 'expenses')), { category: 'Tools & equipment', description: 'Soldering tips, flux, screwdrivers', amount: 5500, date, createdAt: date });
  }

  // Commit in batches (Firestore allows up to 500 writes per batch)
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach(([ref, data]) => b.set(ref, data));
    await b.commit();
    onProgress(`Saved ${Math.min(i + 400, ops.length)} of ${ops.length}…`);
  }
  return { parts: PARTS.length, repairs };
}

/** Deletes every document marked demo: true. */
export async function removeDemoData({ onProgress = () => {} } = {}) {
  const refs = [];
  for (const c of COLLECTIONS) {
    const s = await getDocs(query(collection(db, c), where('demo', '==', true)));
    s.forEach((d) => { refs.push(d.ref); if (c === 'repairs' && d.get('code')) refs.push(doc(db, 'tracking', d.get('code'))); });
  }
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
    onProgress(`Removed ${Math.min(i + 400, refs.length)} of ${refs.length}…`);
  }
  return refs.length;
}
