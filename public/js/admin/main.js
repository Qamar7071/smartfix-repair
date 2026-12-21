// Staff console entry: auth guard, navigation, dashboard.
import { $, $$, esc, icon, money, compactMoney, fmtDate, relTime, setCurrency, toDate } from '../ui.js';
import { requireRole } from '../auth.js';
import { loadSettings, STATUS_LABEL, ACTIVE, statusPill } from '../data.js';
import { initShell, setHeader, startRouter, setBadge } from '../shell.js';
import { lineChart, sparkline, hbars, ring } from '../charts.js';
import { deviceName, emptyHTML } from '../components.js';
import { S, startData, onData, ready, lowStock, monthlySeries, monthKey } from './state.js';
import * as repairs from './repairs.js';
import * as biz from './business.js';

const { user, profile } = await requireRole(['admin', 'technician']);
S.profile = profile; S.uid = user.uid; S.isAdmin = profile.role === 'admin';
S.settings = await loadSettings();
setCurrency(S.settings.currency);
$('#meRole').textContent = profile.role;

const nav = S.isAdmin ? [
  { route: 'dashboard', title: 'Dashboard', icon: 'grid' },
  { label: 'Repairs' },
  { route: 'repairs', title: 'Repair Orders', icon: 'wrench' },
  { route: 'bookings', title: 'Booking Requests', icon: 'inbox' },
  { route: 'customers', title: 'Customers', icon: 'users' },
  { label: 'Business' },
  { route: 'inventory', title: 'Inventory', icon: 'box' },
  { route: 'finance', title: 'Finance', icon: 'chart' },
  { route: 'invoices', title: 'Invoices', icon: 'receipt' },
  { label: 'Admin' },
  { route: 'team', title: 'Team', icon: 'shield' },
  { route: 'settings', title: 'Settings', icon: 'gear' },
] : [
  { route: 'dashboard', title: 'My Bench', icon: 'grid' },
  { route: 'repairs', title: 'Repair Orders', icon: 'wrench' },
  { route: 'bookings', title: 'Booking Requests', icon: 'inbox' },
  { route: 'customers', title: 'Customers', icon: 'users' },
];
initShell({ nav, profile });
startData();

/* ---------- re-render current view when its data changes ---------- */
let current = null;
const NEEDS = {
  dashboard: ['repairs', 'customers', 'inventory', 'payments', 'expenses', 'bookings'],
  repairs: ['repairs', 'staff'], repair: ['repairs', 'inventory', 'staff', 'customers', 'payments', 'invoices'], new: ['customers', 'staff', 'inventory'],
  bookings: ['bookings'], customers: ['customers', 'repairs'], customer: ['customers', 'repairs', 'payments'],
  inventory: ['inventory'], finance: ['payments', 'expenses', 'repairs'], invoices: ['invoices'], team: ['staff'], settings: ['inventory', 'staff'],
};
function routeFn(name, fn) {
  return (arg) => {
    current = { name, fn, arg };
    if (!ready(...NEEDS[name])) return;
    fn(arg);
  };
}
onData((key) => {
  updateBadges();
  if (!current || !NEEDS[current.name].includes(key) || !ready(...NEEDS[current.name])) return;
  scheduleRefresh();
});
// Never re-render underneath an open dialog or a form being edited; retry once they are gone.
const busyUI = () => document.querySelector('.modal-backdrop, #view[data-editing], #view [data-editing="true"]');
let refreshTimer = null;
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  if (busyUI()) { refreshTimer = setTimeout(scheduleRefresh, 400); return; }
  current.fn(current.arg, true);
}
function updateBadges() {
  if (S.bookings) setBadge('bookings', S.bookings.filter((b) => b.status === 'pending').length);
  if (S.inventory) setBadge('inventory', lowStock().length, 'warn');
  if (S.repairs) setBadge('repairs', S.repairs.filter((r) => ACTIVE.includes(r.status) && (S.isAdmin || r.technicianId === S.uid)).length);
}

/* ---------- Dashboard ---------- */
function dashboard() {
  if (!S.isAdmin) return techDashboard();
  const all = S.repairs;
  const active = all.filter((r) => ACTIVE.includes(r.status));
  const completed = all.filter((r) => ['completed', 'delivered'].includes(r.status));
  const ser = monthlySeries(12);
  const thisM = ser.rev[11]; const lastM = ser.rev[10];
  const delta = lastM ? ((thisM - lastM) / lastM) * 100 : null;
  const low = lowStock();
  const stockValue = S.inventory.reduce((s, p) => s + (Number(p.qty) || 0) * (Number(p.purchasePrice) || 0), 0);
  const pendingBookings = S.bookings.filter((b) => b.status === 'pending');
  const awaiting = all.filter((r) => ['estimate_sent', 'awaiting_approval'].includes(r.status)).length;
  const now = new Date();
  setHeader('Dashboard', now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }), `<a class="btn btn-sm" href="#new">${icon('plus')}New repair</a>`);

  const statusCounts = ['inspection', 'estimate_sent', 'awaiting_approval', 'in_progress', 'completed', 'delivered', 'rejected'].map((k) => ({ label: STATUS_LABEL[k], value: all.filter((r) => r.status === k).length }));
  const completionRate = all.length ? completed.length / all.filter((r) => r.status !== 'rejected').length || 0 : 0;

  $('#view').innerHTML = `
    <div class="grid g-4">
      <div class="kpi hero"><div class="k-label">${icon('wallet')}Revenue · ${esc(now.toLocaleString(undefined, { month: 'long' }))}</div><div class="k-value">${money(thisM)}</div>
        <div class="k-foot">${delta === null ? 'First month of data' : `<span class="delta ${delta >= 0 ? 'up' : 'down'}">${icon(delta >= 0 ? 'trendUp' : 'trendDown')}${Math.abs(delta).toFixed(0)}%</span> vs ${esc(ser.months[10].label)}`}</div>${sparkline(ser.rev, '#2997ff')}</div>
      <div class="kpi"><div class="k-label">${icon('wrench')}Total repair orders</div><div class="k-value">${all.length}</div><div class="k-foot">${all.filter((r) => toDate(r.createdAt) && monthKey(toDate(r.createdAt)) === monthKey(now)).length} this month</div></div>
      <div class="kpi"><div class="k-label">${icon('users')}Registered customers</div><div class="k-value">${S.customers.length}</div><div class="k-foot">${S.customers.filter((c) => c.uid).length} with portal access</div></div>
      <div class="kpi"><div class="k-label">${icon('clock')}Active repairs</div><div class="k-value">${active.length}</div><div class="k-foot">${awaiting} awaiting approval</div></div>
      <div class="kpi"><div class="k-label">${icon('checkCircle')}Completed repairs</div><div class="k-value">${completed.length}</div><div class="k-foot">${all.filter((r) => r.status === 'completed').length} ready for pickup</div></div>
      <div class="kpi"><div class="k-label">${icon('box')}Inventory</div><div class="k-value">${S.inventory.length}<span class="muted" style="font-size:16px;font-weight:500"> parts</span></div><div class="k-foot">${compactMoney(stockValue)} at cost${low.length ? ` · <span style="color:var(--warn);font-weight:600">${low.length} low</span>` : ''}</div></div>
      <div class="kpi"><div class="k-label">${icon('inbox')}Booking requests</div><div class="k-value">${pendingBookings.length}</div><div class="k-foot"><a href="#bookings">Review requests</a></div></div>
    </div>

    <div class="grid g-main" style="margin-top:20px">
      <div class="card" style="margin:0"><div class="card-head"><div><h2>Monthly revenue</h2><div class="sub">Payments received vs. expenses, last 12 months</div></div><div class="right legend"><span><i style="background:var(--series-1)"></i>Revenue</span><span><i style="background:var(--series-2)"></i>Expenses</span></div></div><div id="revChart"></div>
        <details style="margin-top:10px"><summary class="t-small muted" style="cursor:pointer">Show as table</summary><div class="table-wrap"><table class="tbl"><thead><tr><th>Month</th><th class="r">Revenue</th><th class="r">Expenses</th></tr></thead><tbody>${ser.months.map((m, i) => `<tr><td>${esc(m.label)}</td><td class="r num">${money(ser.rev[i])}</td><td class="r num">${money(ser.exp[i])}</td></tr>`).join('')}</tbody></table></div></details></div>
      <div class="card" style="margin:0"><div class="card-head"><h2>Repair pipeline</h2></div><div class="row" style="gap:20px;align-items:center;margin-bottom:18px">${ring(completionRate, { label: `${Math.round(completionRate * 100)}%`, sub: 'completion rate', size: 128 })}<p class="t-small muted" style="flex:1;min-width:140px">${completed.length} of ${all.filter((r) => r.status !== 'rejected').length} accepted repairs have been completed.</p></div><div id="statusBars"></div></div>
    </div>

    <div class="grid g-main" style="margin-top:20px">
      <div class="card flush" style="margin:0"><div class="card-head"><h2>Recent repair orders</h2><a class="right link-arrow t-small" href="#repairs">View all</a></div>
        ${all.length ? `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>Repair</th><th>Customer</th><th>Status</th><th class="r">Estimate</th></tr></thead><tbody>${all.slice(0, 7).map((r) => `<tr class="click" data-go="#repair/${r.id}"><td><div class="strong">${esc(deviceName(r.device))}</div><div class="t-micro muted mono">${esc(r.code)}</div></td><td data-l="">${esc(r.customerName)}<div class="t-micro muted">${esc(relTime(r.createdAt))}</div></td><td>${statusPill(r.status)}</td><td class="r num strong">${money(r.totals?.total)}</td></tr>`).join('')}</tbody></table></div>` : `<div style="padding:0 24px 24px">${emptyHTML('wrench', 'No repairs yet', 'Create the first repair order to get started.', '<a class="btn" href="#new">New repair</a>')}</div>`}
      </div>
      <div class="card" style="margin:0"><div class="card-head"><h2>Low-stock alerts</h2><a class="right link-arrow t-small" href="#inventory">Inventory</a></div>
        ${low.length ? `<div class="list">${low.slice(0, 6).map((p) => `<a class="list-item" href="#inventory"><span class="li-icon" style="color:${p.qty <= 0 ? 'var(--bad)' : 'var(--warn)'}">${icon('alert')}</span><div class="li-main"><div class="li-title">${esc(p.name)}</div><div class="li-sub">Minimum ${esc(p.minQty ?? S.settings.lowStockDefault)}</div></div><span class="li-end"><span class="pill ${p.qty <= 0 ? 'bad' : 'warn'}">${p.qty <= 0 ? 'Out of stock' : `${p.qty} left`}</span></span></a>`).join('')}</div>` : `<div class="banner good">${icon('checkCircle')}<span>All parts are above their minimum stock level.</span></div>`}
      </div>
    </div>`;
  lineChart($('#revChart'), { labels: ser.months.map((m) => m.label), series: [{ name: 'Revenue', color: 'var(--series-1)', values: ser.rev, area: true }, { name: 'Expenses', color: 'var(--series-2)', values: ser.exp }], format: (v, axis) => (axis ? compactMoney(v) : money(v)) });
  hbars($('#statusBars'), statusCounts);
  $$('[data-go]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.go; }));
}

function techDashboard() {
  const mine = S.repairs.filter((r) => r.technicianId === S.uid);
  const active = mine.filter((r) => ACTIVE.includes(r.status));
  setHeader(`Hello, ${(S.profile.name || '').split(' ')[0]}.`, 'Your bench at a glance');
  const col = (title, list) => `<div class="card" style="margin:0"><div class="card-head"><h3>${esc(title)}</h3><span class="right pill plain">${list.length}</span></div>${list.length ? `<div class="list">${list.map((r) => `<a class="list-item" href="#repair/${r.id}"><span class="li-icon">${icon('phone')}</span><div class="li-main"><div class="li-title">${esc(deviceName(r.device))}</div><div class="li-sub mono">${esc(r.code)} · ${esc(r.customerName)}</div></div><span class="li-end t-small muted">${esc(relTime(r.updatedAt))}</span></a>`).join('')}</div>` : '<p class="muted">Nothing here.</p>'}</div>`;
  $('#view').innerHTML = `<div class="grid g-4"><div class="kpi hero"><div class="k-label">${icon('wrench')}Assigned to you</div><div class="k-value">${active.length}</div><div class="k-foot">${mine.length} repairs in total</div></div><div class="kpi"><div class="k-label">${icon('checkCircle')}Completed</div><div class="k-value">${mine.filter((r) => ['completed', 'delivered'].includes(r.status)).length}</div></div></div>
  <div class="grid g-3" style="margin-top:20px">${col('To inspect', active.filter((r) => r.status === 'inspection'))}${col('Waiting on customer', active.filter((r) => ['estimate_sent', 'awaiting_approval'].includes(r.status)))}${col('On the bench', active.filter((r) => r.status === 'in_progress'))}</div>`;
}

startRouter({
  dashboard: routeFn('dashboard', dashboard),
  repairs: routeFn('repairs', repairs.list),
  repair: routeFn('repair', repairs.detail),
  new: routeFn('new', repairs.create),
  bookings: routeFn('bookings', biz.bookings),
  customers: routeFn('customers', biz.customers),
  customer: routeFn('customer', biz.customer),
  ...(S.isAdmin ? {
    inventory: routeFn('inventory', biz.inventory),
    finance: routeFn('finance', biz.finance),
    invoices: routeFn('invoices', biz.invoices),
    team: routeFn('team', biz.team),
    settings: routeFn('settings', biz.settings),
  } : {}),
}, 'dashboard');
