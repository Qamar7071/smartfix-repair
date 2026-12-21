// Live data for the staff console. Every collection is a Firestore listener.
import { db } from '../firebase.js';
import { collection, onSnapshot, query, where } from '../../vendor/firebase.js';
import { fail, toDate } from '../ui.js';

export const S = {
  profile: null, uid: null, isAdmin: false, settings: null,
  repairs: null, customers: null, inventory: null, bookings: null, staff: null,
  payments: null, expenses: null, invoices: null,
};
const listeners = new Set();
export const onData = (fn) => listeners.add(fn);
const emit = (key) => listeners.forEach((fn) => fn(key));

const ts = (v) => v?.toMillis?.() || 0;
function watch(key, q, sortKey) {
  onSnapshot(q, (snap) => {
    S[key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (sortKey) S[key].sort((a, b) => ts(b[sortKey]) - ts(a[sortKey]));
    emit(key);
  }, (e) => { S[key] = S[key] || []; fail(e); emit(key); });
}

export function startData() {
  watch('repairs', collection(db, 'repairs'), 'createdAt');
  watch('customers', collection(db, 'customers'), 'createdAt');
  watch('bookings', collection(db, 'bookings'), 'createdAt');
  watch('staff', query(collection(db, 'users'), where('role', 'in', ['admin', 'technician'])));
  if (S.isAdmin) {
    watch('inventory', collection(db, 'inventory'));
    watch('payments', collection(db, 'payments'), 'receivedAt');
    watch('expenses', collection(db, 'expenses'), 'date');
    watch('invoices', collection(db, 'invoices'), 'issuedAt');
  } else {
    S.payments = []; S.expenses = []; S.invoices = []; S.inventory = [];
  }
}
export const ready = (...keys) => keys.every((k) => S[k] !== null);
export const lowStock = () => (S.inventory || []).filter((p) => (Number(p.qty) || 0) <= (Number(p.minQty ?? S.settings?.lowStockDefault) || 0));
export const technicians = () => (S.staff || []).filter((u) => u.active !== false);

export const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
function lastMonths(n) {
  const out = []; const d = new Date(); d.setDate(1);
  for (let i = n - 1; i >= 0; i--) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push({ key: monthKey(x), label: x.toLocaleString(undefined, { month: 'short' }) }); }
  return out;
}
export function monthlySeries(n = 12) {
  const months = lastMonths(n);
  const rev = Object.fromEntries(months.map((m) => [m.key, 0]));
  const exp = { ...rev }; const cogs = { ...rev }; const opex = { ...rev };
  (S.payments || []).forEach((p) => { const d = toDate(p.receivedAt); if (d) { const k = monthKey(d); if (k in rev) rev[k] += p.amount || 0; } });
  (S.expenses || []).forEach((e) => { const d = toDate(e.date); if (d) { const k = monthKey(d); if (k in exp) { exp[k] += e.amount || 0; if (e.category !== 'Parts purchase') opex[k] += e.amount || 0; } } });
  (S.repairs || []).forEach((r) => { const d = toDate(r.completedAt); if (d && r.stockDeducted) { const k = monthKey(d); if (k in cogs) cogs[k] += r.totals?.partsCost || 0; } });
  return { months, rev: months.map((m) => rev[m.key]), exp: months.map((m) => exp[m.key]), cogs: months.map((m) => cogs[m.key]), opex: months.map((m) => opex[m.key]) };
}

