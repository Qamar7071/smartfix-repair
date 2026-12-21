// Domain model: repair stages, estimate maths, Firestore operations shared by
// the admin console, the customer portal and the tracking page.
import { db, auth, storage } from './firebase.js';
import {
  doc, getDoc, getDocs, setDoc, addDoc, updateDoc, collection, query, where, orderBy,
  serverTimestamp, Timestamp, runTransaction, writeBatch, storageRef, uploadBytesResumable, getDownloadURL, deleteObject,
} from '../vendor/firebase.js';

export const STAGES = [
  { key: 'inspection', label: 'Inspection', icon: 'search', blurb: 'Your device is being examined by a technician.' },
  { key: 'estimate_sent', label: 'Estimate Sent', icon: 'receipt', blurb: 'A detailed estimate has been prepared and sent.' },
  { key: 'awaiting_approval', label: 'Waiting for Approval', icon: 'clock', blurb: 'Waiting for you to approve or decline the estimate.' },
  { key: 'in_progress', label: 'In Processing', icon: 'wrench', blurb: 'Approved. Your technician is repairing the device.' },
  { key: 'completed', label: 'Done', icon: 'checkCircle', blurb: 'Repair done and quality-checked. Ready for pickup.' },
  { key: 'delivered', label: 'Delivered', icon: 'truck', blurb: 'Handed back to you. Thank you for choosing us.' },
];
export const STATUS_LABEL = Object.fromEntries(STAGES.map((s) => [s.key, s.label]));
STATUS_LABEL.rejected = 'Estimate Declined';
STATUS_LABEL.cancelled = 'Cancelled';
export const stageIndex = (status) => STAGES.findIndex((s) => s.key === status);
export const ACTIVE = ['inspection', 'estimate_sent', 'awaiting_approval', 'in_progress'];
export function statusTone(status) {
  return ({ inspection: 'blue', estimate_sent: 'blue', awaiting_approval: 'warn', in_progress: 'blue', completed: 'good', delivered: 'plain-good', rejected: 'bad', cancelled: 'bad' })[status] || '';
}
export function statusPill(status) {
  const tone = statusTone(status);
  const cls = tone === 'plain-good' ? 'good' : tone;
  return `<span class="pill ${cls}">${STATUS_LABEL[status] || status}</span>`;
}

export const SEVERITY = { minor: 'Minor', moderate: 'Moderate', critical: 'Critical' };

/* ---------- Money maths ---------- */
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export function computeTotals(r, settings = {}) {
  const parts = r2((r.parts || []).reduce((s, p) => s + (Number(p.qty) || 0) * (Number(p.unitPrice) || 0), 0));
  const labourHours = Number(r.labourHours) || 0;
  const labourRate = Number(r.labourRate ?? settings.labourRate) || 0;
  const labour = r2(labourHours * labourRate + (Number(r.labourFlat) || 0));
  const discount = r2(Math.min(Number(r.discount) || 0, parts + labour));
  const taxRate = Number(r.taxRate ?? settings.taxRate) || 0;
  const taxable = parts + labour - discount;
  const tax = r2(taxable * taxRate / 100);
  const total = r2(taxable + tax);
  const partsCost = r2((r.parts || []).reduce((s, p) => s + (Number(p.qty) || 0) * (Number(p.unitCost) || 0), 0));
  return { parts, labour, discount, taxRate, tax, total, partsCost };
}

/* ---------- IDs ---------- */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function newRepairCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const s = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
  return `SR-${s.slice(0, 4)}-${s.slice(4)}`;
}
export const normaliseCode = (s) => {
  const c = String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^SR/, '');
  return c.length === 8 ? `SR-${c.slice(0, 4)}-${c.slice(4)}` : String(s || '').trim().toUpperCase();
};
export function isValidImei(imei) {
  const s = String(imei || '').replace(/\D/g, '');
  if (s.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = +s[i];
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

/* ---------- Settings ---------- */
export const DEFAULT_SETTINGS = { shopName: 'SmartFix', address: '', phone: '', email: '', currency: 'PKR', taxRate: 0, labourRate: 1500, lowStockDefault: 3 };
export async function loadSettings() {
  try {
    const s = await getDoc(doc(db, 'settings', 'shop'));
    return { ...DEFAULT_SETTINGS, ...(s.exists() ? s.data() : {}) };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

/* ---------- Tracking mirror ---------- */
// Public, minimal projection of a repair: readable by anyone who knows the code
// (rules allow `get` but not `list`). No phone, email, IMEI or photos.
export function trackingProjection(r) {
  return {
    code: r.code,
    ownerUid: r.customerUid || null,
    repairId: r.id,
    device: { brand: r.device?.brand || '', model: r.device?.model || '', color: r.device?.color || '' },
    status: r.status,
    estimateTotal: r.totals?.total ?? null,
    estimateSentAt: r.estimateSentAt || null,
    technicianName: r.technicianName || '',
    timeline: (r.timeline || []).map((t) => ({ stage: t.stage, at: t.at, note: t.note || '' })),
    customerFirstName: (r.customerName || '').split(' ')[0] || '',
    updatedAt: serverTimestamp(),
  };
}

function timelineEntry(stage, note = '') {
  return { stage, at: Timestamp.now(), note, by: auth.currentUser?.uid || null };
}

/* ---------- Repairs ---------- */
export async function createRepair(data) {
  const code = newRepairCode();
  const ref = doc(collection(db, 'repairs'));
  const repair = {
    ...data,
    id: ref.id,
    code,
    status: 'inspection',
    timeline: [timelineEntry('inspection', 'Device received for inspection')],
    images: [], problems: data.problems || [], parts: data.parts || [],
    amountPaid: 0, stockDeducted: false,
    createdBy: auth.currentUser.uid,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };
  repair.totals = computeTotals(repair);
  const batch = writeBatch(db);
  batch.set(ref, repair);
  batch.set(doc(db, 'tracking', code), trackingProjection(repair));
  await batch.commit();
  return { id: ref.id, code };
}

export async function saveRepair(id, patch, settings) {
  const ref = doc(db, 'repairs', id);
  const snap = await getDoc(ref);
  const cur = { id, ...snap.data() };
  const next = { ...cur, ...patch };
  next.totals = computeTotals(next, settings);
  const batch = writeBatch(db);
  batch.update(ref, { ...patch, totals: next.totals, updatedAt: serverTimestamp() });
  batch.set(doc(db, 'tracking', cur.code), trackingProjection(next));
  await batch.commit();
  return next;
}

// Move a repair to a stage (staff). Completing deducts spare parts from inventory atomically.
export async function setRepairStage(id, stage, note = '') {
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'repairs', id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Repair not found');
    const r = { id, ...snap.data() };
    const patch = { status: stage, timeline: [...(r.timeline || []), timelineEntry(stage, note)], updatedAt: serverTimestamp() };
    if (stage === 'estimate_sent') patch.estimateSentAt = Timestamp.now();
    if (stage === 'completed') patch.completedAt = Timestamp.now();
    if (stage === 'delivered') patch.deliveredAt = Timestamp.now();

    if ((stage === 'completed' || stage === 'delivered') && !r.stockDeducted && (r.parts || []).length) {
      const reads = [];
      for (const p of r.parts) {
        if (!p.partId) continue;
        const pref = doc(db, 'inventory', p.partId);
        reads.push({ p, pref, snap: await tx.get(pref) });
      }
      for (const { p, pref, snap: ps } of reads) {
        if (!ps.exists()) continue;
        const qty = Number(ps.data().qty) || 0;
        if (qty < p.qty) throw new Error(`Not enough stock for ${p.name} (have ${qty}, need ${p.qty}).`);
        tx.update(pref, { qty: qty - p.qty, updatedAt: serverTimestamp() });
      }
      patch.stockDeducted = true;
    }
    tx.update(ref, patch);
    tx.set(doc(db, 'tracking', r.code), trackingProjection({ ...r, ...patch }));
    return { ...r, ...patch };
  });
}

// Customer actions on their own repair (allowed by rules: only these fields).
export async function customerViewedEstimate(r) {
  if (r.status !== 'estimate_sent') return;
  const patch = { status: 'awaiting_approval', timeline: [...r.timeline, timelineEntry('awaiting_approval', 'Estimate opened by customer')], updatedAt: serverTimestamp() };
  const batch = writeBatch(db);
  batch.update(doc(db, 'repairs', r.id), patch);
  batch.update(doc(db, 'tracking', r.code), { status: patch.status, timeline: trackingProjection({ ...r, ...patch }).timeline, updatedAt: serverTimestamp() });
  await batch.commit();
}
export async function customerDecision(r, approve, note = '') {
  const stage = approve ? 'in_progress' : 'rejected';
  const msg = approve ? 'Estimate approved by customer' : 'Estimate declined by customer';
  const patch = {
    status: stage,
    approval: { decision: approve ? 'approved' : 'rejected', at: Timestamp.now(), note: String(note).slice(0, 500) },
    timeline: [...r.timeline, timelineEntry(stage, note ? `${msg}: ${String(note).slice(0, 200)}` : msg)],
    updatedAt: serverTimestamp(),
  };
  const batch = writeBatch(db);
  batch.update(doc(db, 'repairs', r.id), patch);
  batch.update(doc(db, 'tracking', r.code), { status: stage, timeline: trackingProjection({ ...r, ...patch }).timeline, updatedAt: serverTimestamp() });
  await batch.commit();
}

/* ---------- Images ---------- */
export function uploadRepairImage(repairId, file, onProgress) {
  return new Promise((resolve, reject) => {
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${(file.name.split('.').pop() || 'jpg').toLowerCase()}`;
    const path = `repairs/${repairId}/${name}`;
    const task = uploadBytesResumable(storageRef(storage, path), file, { contentType: file.type || 'image/jpeg' });
    task.on('state_changed', (s) => onProgress?.(s.bytesTransferred / s.totalBytes), reject, async () => {
      resolve({ path, url: await getDownloadURL(task.snapshot.ref) });
    });
  });
}
export async function removeRepairImage(path) {
  try { await deleteObject(storageRef(storage, path)); } catch (e) { if (e.code !== 'storage/object-not-found') throw e; }
}

/* ---------- Invoices & payments ---------- */
export async function generateInvoice(repairId) {
  return runTransaction(db, async (tx) => {
    const rref = doc(db, 'repairs', repairId);
    const cref = doc(db, 'counters', 'invoices');
    const [rs, cs] = [await tx.get(rref), await tx.get(cref)];
    const r = { id: repairId, ...rs.data() };
    if (r.invoiceId) return r.invoiceId;
    const year = new Date().getFullYear();
    const next = (cs.exists() && cs.data().year === year ? cs.data().next : 1);
    const number = `INV-${year}-${String(next).padStart(4, '0')}`;
    const iref = doc(collection(db, 'invoices'));
    const lines = [
      ...(r.parts || []).map((p) => ({ description: p.name, qty: p.qty, unitPrice: p.unitPrice, amount: r2(p.qty * p.unitPrice) })),
    ];
    if (r.totals?.labour) lines.push({ description: `Labour${r.labourHours ? ` (${r.labourHours} h)` : ''}`, qty: 1, unitPrice: r.totals.labour, amount: r.totals.labour });
    tx.set(iref, {
      number, repairId, repairCode: r.code,
      customerId: r.customerId || null, customerUid: r.customerUid || null,
      customerName: r.customerName || '', customerPhone: r.customerPhone || '', customerEmail: r.customerEmail || '',
      device: r.device || {}, lines, totals: r.totals,
      amountPaid: r.amountPaid || 0, balance: r2((r.totals?.total || 0) - (r.amountPaid || 0)),
      issuedAt: serverTimestamp(), issuedBy: auth.currentUser.uid,
    });
    tx.set(cref, { year, next: next + 1 });
    tx.update(rref, { invoiceId: iref.id, invoiceNumber: number, updatedAt: serverTimestamp() });
    return iref.id;
  });
}

export async function recordPayment(repairId, { amount, method, note }) {
  amount = r2(amount);
  if (!(amount > 0)) throw new Error('Enter an amount greater than zero.');
  return runTransaction(db, async (tx) => {
    const rref = doc(db, 'repairs', repairId);
    const rs = await tx.get(rref);
    const r = { id: repairId, ...rs.data() };
    let iref = null; let inv = null;
    if (r.invoiceId) { iref = doc(db, 'invoices', r.invoiceId); const is = await tx.get(iref); inv = is.exists() ? is.data() : null; }
    const paid = r2((r.amountPaid || 0) + amount);
    const pref = doc(collection(db, 'payments'));
    tx.set(pref, {
      repairId, repairCode: r.code, invoiceId: r.invoiceId || null, invoiceNumber: r.invoiceNumber || null,
      customerId: r.customerId || null, customerUid: r.customerUid || null, customerName: r.customerName || '',
      amount, method: method || 'cash', note: note || '', receivedAt: serverTimestamp(), receivedBy: auth.currentUser.uid,
    });
    tx.update(rref, { amountPaid: paid, paidInFull: paid >= (r.totals?.total || 0), updatedAt: serverTimestamp() });
    if (iref && inv) tx.update(iref, { amountPaid: paid, balance: r2((inv.totals?.total || 0) - paid) });
    return paid;
  });
}

/* ---------- Queries ---------- */
export async function myRepairs(uid) {
  const s = await getDocs(query(collection(db, 'repairs'), where('customerUid', '==', uid), orderBy('createdAt', 'desc')));
  return s.docs.map((d) => ({ id: d.id, ...d.data() }));
}
export { doc, getDoc, getDocs, setDoc, addDoc, updateDoc, collection, query, where, orderBy, serverTimestamp, Timestamp };
