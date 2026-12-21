// Bookings, customers, inventory, finance, invoices, team and settings.
import { $, $$, esc, icon, money, compactMoney, fmtDate, relTime, toast, fail, busy, modal, confirmDialog, toDate, downloadCSV, setCurrency } from '../ui.js';
import { db, functions } from '../firebase.js';
import { doc, collection, addDoc, updateDoc, deleteDoc, setDoc, serverTimestamp, Timestamp, httpsCallable } from '../../vendor/firebase.js';
import { statusPill, ACTIVE } from '../data.js';
import { emptyHTML, deviceName } from '../components.js';
import { lineChart, hbars } from '../charts.js';
import { setHeader } from '../shell.js';
import { S, lowStock, monthlySeries, technicians } from './state.js';
import { loadDemoData, removeDemoData } from './demo.js';

const go = (h) => { location.hash = h; };
const callable = (name) => httpsCallable(functions, name);

/* ======================= BOOKINGS ======================= */
let bkFilter = 'pending';
export function bookings() {
  const counts = { pending: 0, converted: 0, cancelled: 0 };
  S.bookings.forEach((b) => { counts[b.status] = (counts[b.status] || 0) + 1; });
  setHeader('Booking Requests', `${counts.pending} waiting for drop-off`);
  const list = S.bookings.filter((b) => bkFilter === 'all' || b.status === bkFilter);
  $('#view').innerHTML = `<div class="toolbar"><div class="seg" id="seg">${[['pending', `Pending (${counts.pending})`], ['converted', 'Checked in'], ['cancelled', 'Cancelled'], ['all', 'All']].map(([k, l]) => `<button data-f="${k}" class="${bkFilter === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
  <div class="card">${list.length ? `<div class="list">${list.map((b) => `<div class="list-item" style="align-items:flex-start"><span class="li-icon">${icon('inbox')}</span><div class="li-main" style="white-space:normal"><div class="li-title">${esc(b.brand)} ${esc(b.model)} <span class="muted" style="font-weight:400">· ${esc(b.customerName)}</span></div><div class="li-sub" style="white-space:normal">${esc((b.categories || []).join(', '))}${b.categories?.length ? ' — ' : ''}${esc(b.issue)}</div><div class="t-micro muted" style="margin-top:4px">Drop-off ${esc(b.preferredDate)} · ${esc(b.phone)} · requested ${esc(relTime(b.createdAt))}</div></div>
    <div class="li-end">${b.status === 'pending' ? `${S.isAdmin ? `<a class="btn btn-sm" href="#new/${b.id}">Check in device</a>` : ''}<button class="btn btn-sm btn-soft" data-cancel="${b.id}">Cancel</button>` : b.status === 'converted' ? `<a class="link-arrow t-small" href="#repair/${b.repairId}">Open repair</a>` : '<span class="pill bad">Cancelled</span>'}</div></div>`).join('')}</div>` : emptyHTML('inbox', 'Nothing here', 'Repair requests submitted on the website appear here.')}</div>`;
  $$('#seg button').forEach((b) => b.addEventListener('click', () => { bkFilter = b.dataset.f; bookings(); }));
  $$('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Cancel request?', message: 'The customer will see it as cancelled.', confirm: 'Cancel request', danger: true })) updateDoc(doc(db, 'bookings', b.dataset.cancel), { status: 'cancelled', updatedAt: serverTimestamp() }).then(() => toast('Request cancelled')).catch(fail);
  }));
}

/* ======================= CUSTOMERS ======================= */
let cq = '';
export function customers() {
  setHeader('Customers', `${S.customers.length} registered`, `<button class="btn btn-sm" id="addC">${icon('plus')}Register customer</button>`);
  $('#view').innerHTML = `<div class="toolbar"><label class="search"><svg class="icon"><use href="#i-search"/></svg><input id="q" placeholder="Search name, phone or email" value="${esc(cq)}"></label></div><div class="card flush" id="tbl"></div>`;
  const draw = () => {
    const q = cq.toLowerCase();
    const rows = S.customers.filter((c) => !q || [c.name, c.phone, c.email].join(' ').toLowerCase().includes(q));
    $('#tbl').innerHTML = rows.length ? `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>Customer</th><th>Contact</th><th>Repairs</th><th>Portal</th><th>Since</th></tr></thead><tbody>${rows.map((c) => {
      const n = S.repairs.filter((r) => r.customerId === c.id).length;
      return `<tr class="click" data-id="${c.id}"><td class="strong">${esc(c.name)}</td><td data-l="">${esc(c.phone || '')}<div class="t-micro muted">${esc(c.email || '')}</div></td><td data-l="Repairs">${n}</td><td class="hide-m">${c.uid ? '<span class="pill good">Active</span>' : '<span class="pill plain">No login</span>'}</td><td class="muted hide-m">${esc(fmtDate(c.createdAt))}</td></tr>`;
    }).join('')}</tbody></table></div>` : `<div style="padding:24px">${emptyHTML('users', 'No customers found', 'Register a customer to start a repair.')}</div>`;
    $$('#tbl tr[data-id]').forEach((tr) => tr.addEventListener('click', () => go(`customer/${tr.dataset.id}`)));
  };
  $('#q').addEventListener('input', (e) => { cq = e.target.value; draw(); });
  $('#addC').addEventListener('click', () => customerModal());
  draw();
}

function customerModal(c = null) {
  const m = modal({ title: c ? 'Edit customer' : 'Register customer', body: `<div class="form-grid"><div class="field full"><label for="cn">Full name</label><input class="input" id="cn" value="${esc(c?.name || '')}" maxlength="120" autofocus></div><div class="field"><label for="cp">Mobile</label><input class="input" id="cp" type="tel" value="${esc(c?.phone || '')}" maxlength="40"></div><div class="field"><label for="ce">Email</label><input class="input" id="ce" type="email" value="${esc(c?.email || '')}" maxlength="200" ${c?.uid ? 'disabled' : ''}></div><div class="field full"><label for="ca">Address</label><input class="input" id="ca" value="${esc(c?.address || '')}" maxlength="300"></div>
    ${!c ? '<label class="field full row" style="gap:10px;font-size:15px"><input type="checkbox" id="cinv"> Create a portal login and email them a temporary password</label>' : ''}</div><div class="form-error"></div>`, foot: `<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="cs">${c ? 'Save' : 'Register'}</button>` });
  $('#cs', m.root).addEventListener('click', (e) => {
    const data = { name: $('#cn', m.root).value.trim(), phone: $('#cp', m.root).value.trim(), address: $('#ca', m.root).value.trim() };
    if (!c?.uid) data.email = $('#ce', m.root).value.trim().toLowerCase();
    if (!data.name || !data.phone) { $('.form-error', m.root).textContent = 'Name and mobile are required.'; return; }
    const invite = $('#cinv', m.root)?.checked;
    if (invite && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { $('.form-error', m.root).textContent = 'A valid email is needed for portal access.'; return; }
    busy(e.target, async () => {
      try {
        if (c) { await updateDoc(doc(db, 'customers', c.id), data); m.close(); toast('Customer updated'); return; }
        const ref = await addDoc(collection(db, 'customers'), { ...data, uid: null, source: 'shop', createdAt: serverTimestamp() });
        m.close(); toast('Customer registered');
        if (invite) await inviteCustomer(ref.id);
        else go(`customer/${ref.id}`);
      } catch (x) { fail(x); }
    });
  });
}

async function inviteCustomer(customerId) {
  try {
    const res = await callable('inviteCustomer')({ customerId });
    const { email, password, uid } = res.data;
    modal({ title: 'Portal access created', body: `<p class="muted">Share these sign-in details with the customer. They can change the password from their profile.</p><dl class="kv" style="margin-top:16px"><dt>Sign-in page</dt><dd>${esc(location.origin)}/login.html</dd><dt>Email</dt><dd>${esc(email)}</dd><dt>Temporary password</dt><dd class="mono" style="font-size:18px">${esc(password)}</dd></dl>`, foot: '<button class="btn" data-close>Done</button>' });
    go(`customer/${uid}`);
  } catch (x) {
    fail(x.code === 'functions/not-found' || x.code === 'functions/internal' || x.code === 'functions/unavailable' ? Object.assign(x, { message: 'Portal invites need the Cloud Functions to be deployed (see README).' }) : x);
  }
}

export function customer(id) {
  const c = S.customers.find((x) => x.id === id);
  if (!c) { setHeader('Customer'); $('#view').innerHTML = `<div class="card">${emptyHTML('users', 'Customer not found', '', '<a class="btn" href="#customers">All customers</a>')}</div>`; return; }
  const rs = S.repairs.filter((r) => r.customerId === c.id);
  const spent = (S.payments || []).filter((p) => p.customerId === c.id).reduce((s, p) => s + p.amount, 0);
  setHeader(c.name, c.phone || c.email || '', `${S.isAdmin && !c.uid && c.email ? '<button class="btn btn-sm btn-soft" id="invite">Give portal access</button>' : ''}<button class="btn btn-sm btn-soft" id="editC">Edit</button>${S.isAdmin ? '<a class="btn btn-sm" href="#new">New repair</a>' : ''}`);
  $('#view').innerHTML = `<div class="grid g-4"><div class="kpi"><div class="k-label">${icon('wrench')}Repairs</div><div class="k-value">${rs.length}</div></div><div class="kpi"><div class="k-label">${icon('clock')}Active</div><div class="k-value">${rs.filter((r) => ACTIVE.includes(r.status)).length}</div></div>${S.isAdmin ? `<div class="kpi"><div class="k-label">${icon('wallet')}Lifetime spend</div><div class="k-value">${money(spent)}</div></div>` : ''}<div class="kpi"><div class="k-label">${icon('user')}Portal</div><div class="k-value" style="font-size:22px">${c.uid ? 'Active' : 'No login'}</div></div></div>
  <div class="grid g-main" style="margin-top:20px"><div class="card flush" style="margin:0"><div class="card-head"><h3>Repair history</h3></div>${rs.length ? `<div class="table-wrap"><table class="tbl stack"><tbody>${rs.map((r) => `<tr class="click" data-go="repair/${r.id}"><td><div class="strong">${esc(deviceName(r.device))}</div><div class="t-micro muted mono">${esc(r.code)}</div></td><td>${statusPill(r.status)}</td><td class="muted hide-m">${esc(fmtDate(r.createdAt))}</td><td class="r strong num">${money(r.totals?.total)}</td></tr>`).join('')}</tbody></table></div>` : `<div style="padding:0 24px 24px"><p class="muted">No repairs yet.</p></div>`}</div>
  <div class="card" style="margin:0"><div class="card-head"><h3>Details</h3></div><dl class="kv"><dt>Mobile</dt><dd>${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : '—'}</dd><dt>Email</dt><dd>${esc(c.email || '—')}</dd><dt>Address</dt><dd>${esc(c.address || '—')}</dd><dt>Registered</dt><dd>${esc(fmtDate(c.createdAt))}</dd><dt>Source</dt><dd>${c.source === 'self' ? 'Online sign-up' : 'In shop'}</dd></dl></div></div>`;
  $$('[data-go]').forEach((tr) => tr.addEventListener('click', () => go(tr.dataset.go)));
  $('#editC').addEventListener('click', () => customerModal(c));
  $('#invite')?.addEventListener('click', (e) => busy(e.target, () => inviteCustomer(c.id)));
}

/* ======================= INVENTORY ======================= */
let iq = ''; let iFilter = 'all';
export function inventory() {
  const low = lowStock();
  const value = S.inventory.reduce((s, p) => s + p.qty * (p.purchasePrice || 0), 0);
  const retail = S.inventory.reduce((s, p) => s + p.qty * (p.sellingPrice || 0), 0);
  setHeader('Inventory', `${S.inventory.length} spare parts`, S.isAdmin ? `<button class="btn btn-sm btn-soft" id="csv">${icon('download')}Export</button><button class="btn btn-sm" id="addP">${icon('plus')}Add part</button>` : '');
  $('#view').innerHTML = `
    <div class="grid g-4" style="margin-bottom:20px">
      <div class="kpi"><div class="k-label">${icon('box')}Units in stock</div><div class="k-value">${S.inventory.reduce((s, p) => s + (p.qty || 0), 0)}</div></div>
      <div class="kpi"><div class="k-label">${icon('wallet')}Stock value (cost)</div><div class="k-value">${compactMoney(value)}</div></div>
      <div class="kpi"><div class="k-label">${icon('tag')}Retail value</div><div class="k-value">${compactMoney(retail)}</div><div class="k-foot">${compactMoney(retail - value)} potential margin</div></div>
      <div class="kpi"><div class="k-label">${icon('alert')}Low stock</div><div class="k-value" style="color:${low.length ? 'var(--warn)' : 'inherit'}">${low.length}</div><div class="k-foot">${low.filter((p) => p.qty <= 0).length} out of stock</div></div>
    </div>
    ${low.length ? `<div class="banner warn" style="margin-bottom:16px">${icon('bell')}<span><b>${low.length} part${low.length > 1 ? 's' : ''} need restocking:</b> ${esc(low.slice(0, 4).map((p) => p.name).join(', '))}${low.length > 4 ? '…' : ''}</span></div>` : ''}
    <div class="toolbar"><div class="seg" id="seg">${[['all', 'All'], ['low', 'Low stock']].map(([k, l]) => `<button data-f="${k}" class="${iFilter === k ? 'on' : ''}">${l}</button>`).join('')}</div><label class="search"><svg class="icon"><use href="#i-search"/></svg><input id="q" placeholder="Search parts, SKU, brand" value="${esc(iq)}"></label></div>
    <div class="card flush" id="tbl"></div>`;
  const draw = () => {
    const q = iq.toLowerCase(); const lowIds = new Set(lowStock().map((p) => p.id));
    const rows = S.inventory.filter((p) => (iFilter === 'all' || lowIds.has(p.id)) && (!q || [p.name, p.sku, p.category, p.compatible].join(' ').toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
    $('#tbl').innerHTML = rows.length ? `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>Part</th><th>Stock</th><th class="r">Purchase</th><th class="r">Selling</th><th class="r">Margin</th>${S.isAdmin ? '<th></th>' : ''}</tr></thead><tbody>${rows.map((p) => {
      const min = Number(p.minQty ?? S.settings.lowStockDefault) || 0;
      const pct = Math.min(100, (p.qty / Math.max(1, min * 3)) * 100);
      const cls = p.qty <= 0 ? 'out' : p.qty <= min ? 'low' : '';
      const margin = (p.sellingPrice || 0) - (p.purchasePrice || 0);
      return `<tr><td><div class="strong">${esc(p.name)}</div><div class="t-micro muted">${esc([p.sku, p.category, p.compatible].filter(Boolean).join(' · '))}</div></td>
      <td data-l=""><div class="row" style="gap:10px;flex-wrap:nowrap"><span class="num strong" style="min-width:28px">${p.qty}</span><span class="stock-meter"><i class="${cls}" style="width:${pct}%"></i></span>${cls ? `<span class="pill ${cls === 'out' ? 'bad' : 'warn'}">${cls === 'out' ? 'Out' : 'Low'}</span>` : ''}</div></td>
      <td class="r num hide-m">${money(p.purchasePrice)}</td><td class="r num" data-l="Sell">${money(p.sellingPrice)}</td><td class="r num hide-m" style="color:${margin < 0 ? 'var(--bad)' : 'var(--good)'}">${money(margin)}</td>
      ${S.isAdmin ? `<td class="r"><div class="row" style="justify-content:flex-end;gap:4px;flex-wrap:nowrap"><button class="btn btn-sm btn-soft" data-stock="${p.id}">Stock</button><button class="icon-btn" data-edit="${p.id}" aria-label="Edit ${esc(p.name)}">${icon('edit')}</button></div></td>` : ''}</tr>`;
    }).join('')}</tbody></table></div>` : `<div style="padding:24px">${emptyHTML('box', 'No parts', iq ? 'Try another search.' : 'Add spare parts to track stock and use them in estimates.')}</div>`;
    $$('[data-edit]').forEach((b) => b.addEventListener('click', () => partModal(S.inventory.find((p) => p.id === b.dataset.edit))));
    $$('[data-stock]').forEach((b) => b.addEventListener('click', () => restockModal(S.inventory.find((p) => p.id === b.dataset.stock))));
  };
  $$('#seg button').forEach((b) => b.addEventListener('click', () => { iFilter = b.dataset.f; $$('#seg button').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
  $('#q').addEventListener('input', (e) => { iq = e.target.value; draw(); });
  $('#addP')?.addEventListener('click', () => partModal());
  $('#csv')?.addEventListener('click', () => downloadCSV('inventory.csv', [['Name', 'SKU', 'Category', 'Compatible', 'Qty', 'Min qty', 'Purchase price', 'Selling price', 'Supplier'], ...S.inventory.map((p) => [p.name, p.sku, p.category, p.compatible, p.qty, p.minQty, p.purchasePrice, p.sellingPrice, p.supplier])]));
  draw();
}
function partModal(p = null) {
  const f = (k, l, type = 'text', extra = '') => `<div class="field"><label for="f-${k}">${l}</label><input class="input" id="f-${k}" type="${type}" value="${esc(p?.[k] ?? '')}" ${extra}></div>`;
  const m = modal({ title: p ? 'Edit part' : 'Add spare part', body: `<div class="form-grid"><div class="field full"><label for="f-name">Part name</label><input class="input" id="f-name" value="${esc(p?.name || '')}" maxlength="120" autofocus></div>${f('sku', 'SKU')}${f('category', 'Category', 'text', 'list="cats"')}<datalist id="cats"><option>Display</option><option>Battery</option><option>Charging port</option><option>Camera</option><option>Back glass</option><option>Speaker</option><option>Microphone</option><option>IC / Chip</option><option>Consumables</option></datalist>${f('compatible', 'Compatible models')}${f('supplier', 'Supplier')}${f('qty', 'Quantity in stock', 'number', 'min="0" step="1"')}${f('minQty', 'Low-stock alert at', 'number', `min="0" step="1" placeholder="${S.settings.lowStockDefault}"`)}${f('purchasePrice', 'Purchase price', 'number', 'min="0" step="1"')}${f('sellingPrice', 'Selling price', 'number', 'min="0" step="1"')}</div><div class="form-error"></div>`,
    foot: `${p ? '<button class="btn btn-danger" id="pdel" style="margin-right:auto">Delete</button>' : ''}<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="psave">Save part</button>` });
  $('#psave', m.root).addEventListener('click', (e) => {
    const v = (k) => $(`#f-${k}`, m.root).value.trim();
    const n = (k) => Number(v(k)) || 0;
    const data = { name: v('name'), sku: v('sku'), category: v('category'), compatible: v('compatible'), supplier: v('supplier'), qty: Math.max(0, Math.round(n('qty'))), minQty: v('minQty') === '' ? S.settings.lowStockDefault : Math.round(n('minQty')), purchasePrice: n('purchasePrice'), sellingPrice: n('sellingPrice'), updatedAt: serverTimestamp() };
    if (!data.name) { $('.form-error', m.root).textContent = 'Name is required.'; return; }
    if (data.sellingPrice < data.purchasePrice && !confirm('Selling price is below purchase price. Save anyway?')) return;
    busy(e.target, () => (p ? updateDoc(doc(db, 'inventory', p.id), data) : addDoc(collection(db, 'inventory'), { ...data, createdAt: serverTimestamp() })).then(() => { m.close(); toast(p ? 'Part updated' : 'Part added'); }).catch(fail));
  });
  $('#pdel', m.root)?.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: `Delete ${p.name}?`, message: 'Existing repairs keep their line items.', confirm: 'Delete', danger: true }))) return;
    deleteDoc(doc(db, 'inventory', p.id)).then(() => { m.close(); toast('Part deleted'); }).catch(fail);
  });
}
function restockModal(p) {
  const m = modal({ title: `Stock · ${p.name}`, body: `<p class="muted">Currently <b style="color:var(--ink)">${p.qty}</b> in stock.</p>
    <div class="seg" id="mode" style="margin-top:14px"><button type="button" data-m="add" class="on">Add stock</button><button type="button" data-m="remove">Remove stock</button></div>
    <div class="form-grid" style="margin-top:14px"><div class="field"><label for="rq">Units</label><input class="input" id="rq" type="number" min="1" step="1" value="${Math.max(1, (p.minQty || 3) * 2 - p.qty)}" autofocus></div>
    <div class="field" id="costF"><label for="rc">Unit cost</label><input class="input" id="rc" type="number" min="0" value="${p.purchasePrice || 0}"></div>
    <div class="field" id="whyF" hidden><label for="rw">Reason</label><select class="select" id="rw"><option>Damaged / faulty</option><option>Sold over the counter</option><option>Returned to supplier</option><option>Stock count correction</option></select></div>
    <label class="field full row" style="gap:10px;font-size:15px" id="rxF"><input type="checkbox" id="rx" checked> Record the purchase as an expense</label></div><div class="form-error"></div>`,
    foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="rs">Add stock</button>' });
  let mode = 'add';
  $$('#mode button', m.root).forEach((b) => b.addEventListener('click', () => {
    mode = b.dataset.m; $$('#mode button', m.root).forEach((x) => x.classList.toggle('on', x === b));
    $('#costF', m.root).hidden = mode !== 'add'; $('#rxF', m.root).hidden = mode !== 'add'; $('#whyF', m.root).hidden = mode !== 'remove';
    $('#rs', m.root).textContent = mode === 'add' ? 'Add stock' : 'Remove stock';
    if (mode === 'remove') $('#rq', m.root).value = 1;
  }));
  $('#rs', m.root).addEventListener('click', (e) => {
    const q = Math.round(Number($('#rq', m.root).value)); const cost = Number($('#rc', m.root).value) || 0;
    if (!(q > 0)) { $('.form-error', m.root).textContent = 'Enter a number of units.'; return; }
    if (mode === 'remove' && q > p.qty) { $('.form-error', m.root).textContent = `Only ${p.qty} in stock.`; return; }
    busy(e.target, async () => {
      try {
        if (mode === 'add') {
          await updateDoc(doc(db, 'inventory', p.id), { qty: p.qty + q, purchasePrice: cost, updatedAt: serverTimestamp() });
          if ($('#rx', m.root).checked && cost * q > 0) await addDoc(collection(db, 'expenses'), { category: 'Parts purchase', description: `${q} × ${p.name}`, amount: cost * q, date: Timestamp.now(), partId: p.id, createdAt: serverTimestamp() });
          toast(`${q} units added`);
        } else {
          await updateDoc(doc(db, 'inventory', p.id), { qty: p.qty - q, updatedAt: serverTimestamp(), lastRemoval: { qty: q, reason: $('#rw', m.root).value, at: Timestamp.now() } });
          toast(`${q} units removed`);
        }
        m.close();
      } catch (x) { fail(x); }
    });
  });
}

/* ======================= FINANCE ======================= */
let period = 'month';
let reportMonth = null;
function periodRange(p) {
  const now = new Date(); const y = now.getFullYear(); const mo = now.getMonth();
  return {
    month: [new Date(y, mo, 1), new Date(y, mo + 1, 1), 'This month'],
    last: [new Date(y, mo - 1, 1), new Date(y, mo, 1), 'Last month'],
    quarter: [new Date(y, mo - 2, 1), new Date(y, mo + 1, 1), 'Last 3 months'],
    year: [new Date(y, 0, 1), new Date(y + 1, 0, 1), String(y)],
    all: [new Date(2000, 0, 1), new Date(3000, 0, 1), 'All time'],
  }[p];
}
export function finance() {
  const [from, to, label] = periodRange(period);
  const inRange = (t) => { const d = toDate(t); return d && d >= from && d < to; };
  const pays = S.payments.filter((p) => inRange(p.receivedAt));
  const exps = S.expenses.filter((e) => inRange(e.date));
  const done = S.repairs.filter((r) => r.stockDeducted && inRange(r.completedAt));
  const revenue = pays.reduce((s, p) => s + p.amount, 0);
  const expenses = exps.reduce((s, e) => s + e.amount, 0);
  const partsPurchases = exps.filter((e) => e.category === 'Parts purchase').reduce((s, e) => s + e.amount, 0);
  const cogs = done.reduce((s, r) => s + (r.totals?.partsCost || 0), 0);
  const opex = expenses - partsPurchases; // parts purchases become COGS when used
  const gross = revenue - cogs;
  const net = gross - opex;
  const receivable = S.repairs.filter((r) => ['completed', 'delivered', 'in_progress'].includes(r.status)).reduce((s, r) => s + Math.max(0, (r.totals?.total || 0) - (r.amountPaid || 0)), 0);
  const byCat = {}; exps.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + e.amount; });
  const byMethod = {}; pays.forEach((p) => { byMethod[p.method] = (byMethod[p.method] || 0) + p.amount; });
  const ser = monthlySeries(12);
  const profitSeries = ser.rev.map((v, i) => v - ser.cogs[i] - ser.opex[i]);

  setHeader('Finance', label, `<button class="btn btn-sm btn-soft" id="csv">${icon('download')}Export report</button><button class="btn btn-sm" id="addE">${icon('plus')}Add expense</button>`);
  $('#view').innerHTML = `
    ${monthlyReportHTML()}
    <div class="toolbar" style="margin-top:28px"><h2 class="t-title" style="font-size:22px;margin-right:auto">Profit &amp; loss</h2><div class="seg" id="seg">${[['month', 'This month'], ['last', 'Last month'], ['quarter', '3 months'], ['year', 'This year'], ['all', 'All time']].map(([k, l]) => `<button data-p="${k}" class="${period === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="grid g-4">
      <div class="kpi hero"><div class="k-label">${icon('chart')}Net profit</div><div class="k-value" style="color:${net < 0 ? '#ff6961' : '#f5f5f7'}">${money(net)}</div><div class="k-foot">Revenue − parts used − operating expenses</div></div>
      <div class="kpi"><div class="k-label">${icon('wallet')}Revenue</div><div class="k-value">${money(revenue)}</div><div class="k-foot">${pays.length} payments</div></div>
      <div class="kpi"><div class="k-label">${icon('receipt')}Expenses</div><div class="k-value">${money(expenses)}</div><div class="k-foot">${exps.length} entries</div></div>
      <div class="kpi"><div class="k-label">${icon('box')}Parts used (COGS)</div><div class="k-value">${money(cogs)}</div><div class="k-foot">${done.length} completed repairs</div></div>
      <div class="kpi"><div class="k-label">${icon('trendUp')}Gross profit</div><div class="k-value">${money(gross)}</div><div class="k-foot">${revenue ? Math.round((gross / revenue) * 100) : 0}% margin</div></div>
      <div class="kpi"><div class="k-label">${icon('clock')}Receivables</div><div class="k-value">${money(receivable)}</div><div class="k-foot">Unpaid on active &amp; completed repairs</div></div>
    </div>
    <div class="card" style="margin-top:20px"><div class="card-head"><div><h2>Profit &amp; loss trend</h2><div class="sub">Last 12 months</div></div><div class="right legend"><span><i style="background:var(--series-1)"></i>Revenue</span><span><i style="background:var(--series-2)"></i>Expenses</span></div></div><div id="pl"></div>
      <div class="table-wrap" style="margin-top:12px"><table class="tbl"><thead><tr><th>Month</th><th class="r">Revenue</th><th class="r">Expenses</th><th class="r">Parts used</th><th class="r">Net profit</th></tr></thead><tbody>${ser.months.map((m, i) => ({ m, i })).reverse().slice(0, 6).map(({ m, i }) => `<tr><td>${esc(m.label)}</td><td class="r num">${money(ser.rev[i])}</td><td class="r num">${money(ser.exp[i])}</td><td class="r num">${money(ser.cogs[i])}</td><td class="r num strong" style="color:${profitSeries[i] < 0 ? 'var(--bad)' : 'inherit'}">${money(profitSeries[i])}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="grid g-2" style="margin-top:20px">
      <div class="card" style="margin:0"><div class="card-head"><h3>Expenses by category</h3></div><div id="cats">${Object.keys(byCat).length ? '' : '<p class="muted">No expenses in this period.</p>'}</div></div>
      <div class="card" style="margin:0"><div class="card-head"><h3>Payments by method</h3></div><div id="methods">${Object.keys(byMethod).length ? '' : '<p class="muted">No payments in this period.</p>'}</div></div>
    </div>
    <div class="grid g-2" style="margin-top:20px">
      <div class="card flush" style="margin:0"><div class="card-head"><h3>Payments</h3></div>${pays.length ? `<div class="table-wrap"><table class="tbl stack"><tbody>${pays.slice(0, 50).map((p) => `<tr class="click" data-go="repair/${p.repairId}"><td><div class="strong">${esc(p.customerName)}</div><div class="t-micro muted mono">${esc(p.repairCode)}${p.invoiceNumber ? ` · ${esc(p.invoiceNumber)}` : ''}</div></td><td class="muted" data-l="">${esc(fmtDate(p.receivedAt))} · ${esc(p.method)}</td><td class="r strong num">${money(p.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="padding:0 24px 24px">No payments.</p>'}</div>
      <div class="card flush" style="margin:0"><div class="card-head"><h3>Expenses</h3></div>${exps.length ? `<div class="table-wrap"><table class="tbl stack"><tbody>${exps.map((e) => `<tr><td><div class="strong">${esc(e.description || e.category)}</div><div class="t-micro muted">${esc(e.category)}</div></td><td class="muted" data-l="">${esc(fmtDate(e.date))}</td><td class="r strong num">${money(e.amount)}</td><td class="r"><button class="icon-btn" data-del-exp="${e.id}" aria-label="Delete expense">${icon('trash')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="padding:0 24px 24px">No expenses.</p>'}</div>
    </div>`;
  lineChart($('#pl'), { labels: ser.months.map((m) => m.label), series: [{ name: 'Revenue', color: 'var(--series-1)', values: ser.rev, area: true }, { name: 'Expenses', color: 'var(--series-2)', values: ser.exp }], format: (v, axis) => (axis ? compactMoney(v) : money(v)) });
  if (Object.keys(byCat).length) hbars($('#cats'), Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })), { format: money, color: 'var(--series-2)' });
  if (Object.keys(byMethod).length) hbars($('#methods'), Object.entries(byMethod).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label: label[0].toUpperCase() + label.slice(1), value })), { format: money });
  $$('#seg button').forEach((b) => b.addEventListener('click', () => { period = b.dataset.p; finance(); }));
  $('#rm').addEventListener('change', (e) => { reportMonth = e.target.value; finance(); });
  $('#rmPrint').addEventListener('click', () => { document.body.classList.add('print-report'); print(); document.body.classList.remove('print-report'); });
  $$('[data-go]').forEach((tr) => tr.addEventListener('click', () => go(tr.dataset.go)));
  $$('[data-del-exp]').forEach((b) => b.addEventListener('click', async () => { if (await confirmDialog({ title: 'Delete expense?', message: 'This cannot be undone.', confirm: 'Delete', danger: true })) deleteDoc(doc(db, 'expenses', b.dataset.delExp)).then(() => toast('Expense deleted')).catch(fail); }));
  $('#addE').addEventListener('click', expenseModal);
  $('#csv').addEventListener('click', () => downloadCSV(`financial-report-${label.replace(/\s+/g, '-').toLowerCase()}.csv`, [
    ['SmartFix financial report', label], [], ['Revenue', revenue], ['Parts used (COGS)', cogs], ['Gross profit', gross], ['Operating expenses', opex], ['Net profit', net], ['Receivables', receivable], [],
    ['Payments'], ['Date', 'Customer', 'Repair', 'Invoice', 'Method', 'Amount'], ...pays.map((p) => [fmtDate(p.receivedAt), p.customerName, p.repairCode, p.invoiceNumber || '', p.method, p.amount]), [],
    ['Expenses'], ['Date', 'Category', 'Description', 'Amount'], ...exps.map((e) => [fmtDate(e.date), e.category, e.description, e.amount]),
  ]));
}
// Monthly report: repairs done, expenses and profit for one calendar month.
function monthlyReportHTML() {
  const now = new Date();
  const months = [];
  for (let i = 0; i < 12; i++) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
  reportMonth = reportMonth || months[0];
  const [y, mo] = reportMonth.split('-').map(Number);
  const from = new Date(y, mo - 1, 1); const to = new Date(y, mo, 1);
  const inM = (t) => { const d = toDate(t); return d && d >= from && d < to; };
  const done = S.repairs.filter((r) => inM(r.completedAt)).sort((a, b) => toDate(b.completedAt) - toDate(a.completedAt));
  const received = S.repairs.filter((r) => inM(r.createdAt));
  const revenue = S.payments.filter((p) => inM(p.receivedAt)).reduce((s, p) => s + p.amount, 0);
  const exps = S.expenses.filter((e) => inM(e.date));
  const expenseTotal = exps.reduce((s, e) => s + e.amount, 0);
  const opex = exps.filter((e) => e.category !== 'Parts purchase').reduce((s, e) => s + e.amount, 0);
  const partsUsed = done.reduce((s, r) => s + (r.totals?.partsCost || 0), 0);
  const profit = revenue - partsUsed - opex;
  const name = from.toLocaleString(undefined, { month: 'long', year: 'numeric' });
  return `<section class="card report" id="report"><div class="card-head"><div><h2>Monthly report</h2><div class="sub">${esc(name)} · from live Firebase data</div></div>
    <div class="right"><select class="select sm" id="rm" aria-label="Month">${months.map((k) => { const [yy, mm] = k.split('-').map(Number); return `<option value="${k}" ${k === reportMonth ? 'selected' : ''}>${esc(new Date(yy, mm - 1, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' }))}</option>`; }).join('')}</select><button class="btn btn-sm btn-soft" id="rmPrint">${icon('print')}Print</button></div></div>
    <div class="grid g-4">
      <div class="kpi" style="background:var(--grey-1)"><div class="k-label">${icon('checkCircle')}Mobiles repaired</div><div class="k-value">${done.length}</div><div class="k-foot">${received.length} received this month</div></div>
      <div class="kpi" style="background:var(--grey-1)"><div class="k-label">${icon('wallet')}Income</div><div class="k-value">${money(revenue)}</div><div class="k-foot">Payments received</div></div>
      <div class="kpi" style="background:var(--grey-1)"><div class="k-label">${icon('receipt')}Expenses</div><div class="k-value">${money(expenseTotal)}</div><div class="k-foot">Incl. ${money(expenseTotal - opex)} parts purchases</div></div>
      <div class="kpi" style="background:${profit < 0 ? 'var(--bad-tint)' : 'var(--good-tint)'}"><div class="k-label">${icon(profit < 0 ? 'trendDown' : 'trendUp')}${profit < 0 ? 'Loss' : 'Profit'}</div><div class="k-value" style="color:${profit < 0 ? 'var(--bad)' : 'var(--good)'}">${money(Math.abs(profit))}</div><div class="k-foot">Income − parts used (${money(partsUsed)}) − other expenses</div></div>
    </div>
    ${done.length ? `<div class="table-wrap" style="margin-top:18px"><table class="tbl stack"><thead><tr><th>Repaired mobile</th><th>Customer</th><th>Done on</th><th class="r">Charged</th><th class="r">Parts cost</th></tr></thead><tbody>${done.map((r) => `<tr class="click" data-go="repair/${r.id}"><td><div class="strong">${esc(deviceName(r.device))}</div><div class="t-micro muted mono">${esc(r.code)}</div></td><td data-l="">${esc(r.customerName)}</td><td class="muted hide-m">${esc(fmtDate(r.completedAt))}</td><td class="r num strong">${money(r.totals?.total)}</td><td class="r num hide-m">${money(r.totals?.partsCost)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin-top:16px">No repairs were marked Done in this month.</p>'}
  </section>`;
}

function expenseModal() {
  const today = new Date().toISOString().slice(0, 10);
  const m = modal({ title: 'Add expense', body: `<div class="form-grid"><div class="field"><label for="ec">Category</label><select class="select" id="ec">${['Rent', 'Utilities', 'Salaries', 'Parts purchase', 'Tools & equipment', 'Marketing', 'Transport', 'Other'].map((c) => `<option>${c}</option>`).join('')}</select></div><div class="field"><label for="ea">Amount</label><input class="input" id="ea" type="number" min="1" autofocus></div><div class="field"><label for="ed">Date</label><input class="input" id="ed" type="date" value="${today}" max="${today}"></div><div class="field"><label for="es">Description</label><input class="input" id="es" maxlength="200"></div></div><div class="form-error"></div>`, foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="esave">Add expense</button>' });
  $('#esave', m.root).addEventListener('click', (e) => {
    const amount = Number($('#ea', m.root).value);
    if (!(amount > 0)) { $('.form-error', m.root).textContent = 'Enter an amount.'; return; }
    const [y, mo, d] = $('#ed', m.root).value.split('-').map(Number);
    busy(e.target, () => addDoc(collection(db, 'expenses'), { category: $('#ec', m.root).value, description: $('#es', m.root).value.trim(), amount, date: Timestamp.fromDate(new Date(y, mo - 1, d, 12)), createdAt: serverTimestamp() }).then(() => { m.close(); toast('Expense added'); }).catch(fail));
  });
}

/* ======================= INVOICES ======================= */
export function invoices() {
  const outstanding = S.invoices.reduce((s, i) => s + Math.max(0, i.balance || 0), 0);
  setHeader('Invoices', `${S.invoices.length} issued · ${money(outstanding)} outstanding`);
  $('#view').innerHTML = `<div class="card flush">${S.invoices.length ? `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>Invoice</th><th>Customer</th><th>Issued</th><th class="r">Total</th><th class="r">Status</th></tr></thead><tbody>${S.invoices.map((i) => `<tr class="click" data-id="${i.id}"><td><div class="strong mono">${esc(i.number)}</div><div class="t-micro muted mono">${esc(i.repairCode)}</div></td><td data-l="">${esc(i.customerName)}<div class="t-micro muted">${esc(deviceName(i.device))}</div></td><td class="muted hide-m">${esc(fmtDate(i.issuedAt))}</td><td class="r num strong">${money(i.totals?.total)}</td><td class="r">${i.balance > 0 ? `<span class="pill warn">${money(i.balance)} due</span>` : '<span class="pill good">Paid</span>'}</td></tr>`).join('')}</tbody></table></div>` : `<div style="padding:24px">${emptyHTML('receipt', 'No invoices yet', 'Generate an invoice from a repair once work is done.')}</div>`}</div>`;
  $$('tr[data-id]').forEach((tr) => tr.addEventListener('click', () => window.open(`invoice.html?id=${tr.dataset.id}`, '_blank', 'noopener')));
}

/* ======================= TEAM ======================= */
export function team() {
  setHeader('Team', `${S.staff.length} staff accounts`, `<button class="btn btn-sm" id="addS">${icon('plus')}Add staff</button>`);
  $('#view').innerHTML = `<div class="card flush"><div class="table-wrap"><table class="tbl stack"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Assigned repairs</th><th></th></tr></thead><tbody>${S.staff.map((u) => `<tr><td class="strong">${esc(u.name)}${u.id === S.uid ? ' <span class="pill plain">You</span>' : ''}</td><td data-l="">${esc(u.email)}</td><td><span class="pill ${u.role === 'admin' ? 'dark' : 'blue'} plain" style="text-transform:capitalize">${esc(u.role)}</span>${u.active === false ? ' <span class="pill bad">Disabled</span>' : ''}</td><td data-l="Active">${S.repairs.filter((r) => r.technicianId === u.id && ACTIVE.includes(r.status)).length}</td><td class="r">${u.id !== S.uid ? `<select class="select sm" data-role="${u.id}" aria-label="Change role"><option value="">Change…</option><option value="technician">Make technician</option><option value="admin">Make admin</option><option value="${u.active === false ? 'enable' : 'disable'}">${u.active === false ? 'Enable account' : 'Disable account'}</option></select>` : ''}</td></tr>`).join('')}</tbody></table></div></div>
  <p class="t-small muted" style="margin-top:14px">Staff accounts are created on the server with the Firebase Admin SDK (Cloud Functions), so no admin credentials ever reach the browser.</p>`;
  $('#addS').addEventListener('click', () => {
    const m = modal({ title: 'Add staff member', body: `<div class="form-grid"><div class="field full"><label for="sn">Full name</label><input class="input" id="sn" autofocus></div><div class="field full"><label for="se">Email</label><input class="input" id="se" type="email"></div><div class="field"><label for="sr">Role</label><select class="select" id="sr"><option value="technician">Technician</option><option value="admin">Admin</option></select></div><div class="field"><label for="sp">Password</label><input class="input" id="sp" type="text" placeholder="Leave blank to generate" minlength="8"></div></div><div class="form-error"></div>`, foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="ss">Create account</button>' });
    $('#ss', m.root).addEventListener('click', (e) => busy(e.target, async () => {
      try {
        const res = await callable('createStaff')({ name: $('#sn', m.root).value, email: $('#se', m.root).value, role: $('#sr', m.root).value, password: $('#sp', m.root).value });
        m.close();
        modal({ title: 'Staff account created', body: `<dl class="kv"><dt>Email</dt><dd>${esc($('#se', m.root).value)}</dd><dt>Password</dt><dd class="mono" style="font-size:18px">${esc(res.data.password)}</dd></dl><p class="muted t-small" style="margin-top:14px">Share it securely. They can change it after signing in.</p>`, foot: '<button class="btn" data-close>Done</button>' });
      } catch (x) { $('.form-error', m.root).textContent = x.message || 'Could not create account.'; }
    }));
  });
  $$('[data-role]').forEach((s) => s.addEventListener('change', async () => {
    const v = s.value; s.value = '';
    if (!v) return;
    const payload = v === 'enable' || v === 'disable' ? { uid: s.dataset.role, active: v === 'enable' } : { uid: s.dataset.role, role: v };
    try { await callable('setUserRole')(payload); toast('Updated'); } catch (x) { fail(x); }
  }));
}

/* ======================= SETTINGS ======================= */
export function settings() {
  const st = S.settings;
  setHeader('Settings', 'Shop details used on invoices and the website');
  $('#view').innerHTML = `<form class="card" id="sf" style="max-width:760px" data-editing="true"><div class="form-grid">
    <div class="field full"><label for="s-name">Shop name</label><input class="input" id="s-name" value="${esc(st.shopName)}" required></div>
    <div class="field full"><label for="s-address">Address</label><input class="input" id="s-address" value="${esc(st.address)}"></div>
    <div class="field"><label for="s-phone">Phone</label><input class="input" id="s-phone" value="${esc(st.phone)}"></div>
    <div class="field"><label for="s-email">Email</label><input class="input" id="s-email" type="email" value="${esc(st.email)}"></div>
    <div class="field"><label for="s-currency">Currency</label><select class="select" id="s-currency">${['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'INR'].map((c) => `<option ${c === st.currency ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
    <div class="field"><label for="s-tax">Default tax %</label><input class="input" id="s-tax" type="number" min="0" max="100" step="0.5" value="${st.taxRate}"></div>
    <div class="field"><label for="s-rate">Default labour rate / hour</label><input class="input" id="s-rate" type="number" min="0" step="50" value="${st.labourRate}"></div>
    <div class="field"><label for="s-low">Default low-stock level</label><input class="input" id="s-low" type="number" min="0" step="1" value="${st.lowStockDefault}"></div>
    <div class="field full"><label for="s-terms">Invoice footer / warranty terms</label><textarea class="textarea" id="s-terms" maxlength="1000">${esc(st.terms || '')}</textarea></div>
  </div><div class="row" style="justify-content:flex-end;margin-top:20px"><button class="btn">Save settings</button></div></form>
  <div class="card" style="max-width:760px;margin-top:20px"><div class="card-head"><h3>Demo data</h3><span class="sub">For trying the system or showing it to someone</span></div>
    <p class="muted" style="font-size:15px">Adds ${S.inventory.some((p) => p.demo) ? 'another set of ' : ''}26 sample spare parts, about 80 fake repair orders (done this month and over the last five months), invoices, payments and monthly expenses. Every demo record is marked, so “Remove demo data” deletes only these — never your real customers, repairs or stock.</p>
    <div class="row" style="margin-top:16px"><button class="btn" id="demoLoad">${icon('sparkle')}Load demo data</button><button class="btn btn-danger" id="demoRemove">${icon('trash')}Remove demo data</button><span class="t-small muted" id="demoMsg"></span></div></div>`;
  $('#demoLoad').addEventListener('click', async (e) => {
    if (!(await confirmDialog({ title: 'Load demo data?', message: 'Sample parts, fake repair orders, payments and expenses will be added to this Firebase project. You can remove them later with one click.', confirm: 'Load demo data' }))) return;
    busy(e.target, async () => {
      try {
        const res = await loadDemoData({ technicians: technicians().filter((t) => t.role === 'technician'), onProgress: (t) => { $('#demoMsg').textContent = t; } });
        $('#demoMsg').textContent = ''; toast(`Added ${res.parts} parts and ${res.repairs} repair orders`);
      } catch (x) { $('#demoMsg').textContent = ''; fail(x); }
    });
  });
  $('#demoRemove').addEventListener('click', async (e) => {
    if (!(await confirmDialog({ title: 'Remove demo data?', message: 'Deletes every demo part, repair, invoice, payment and expense. Your real records stay.', confirm: 'Remove demo data', danger: true }))) return;
    busy(e.target, async () => {
      try { const n = await removeDemoData({ onProgress: (t) => { $('#demoMsg').textContent = t; } }); $('#demoMsg').textContent = ''; toast(n ? `Removed ${n} demo records` : 'No demo data found'); }
      catch (x) { $('#demoMsg').textContent = ''; fail(x); }
    });
  });
  $('#sf').addEventListener('submit', (e) => {
    e.preventDefault();
    const data = { shopName: $('#s-name').value.trim() || 'SmartFix', address: $('#s-address').value.trim(), phone: $('#s-phone').value.trim(), email: $('#s-email').value.trim(), currency: $('#s-currency').value, taxRate: Number($('#s-tax').value) || 0, labourRate: Number($('#s-rate').value) || 0, lowStockDefault: Math.round(Number($('#s-low').value) || 0), terms: $('#s-terms').value.trim(), updatedAt: serverTimestamp() };
    busy($('#sf .btn'), () => setDoc(doc(db, 'settings', 'shop'), data, { merge: true }).then(() => { Object.assign(S.settings, data); setCurrency(data.currency); toast('Settings saved'); }).catch(fail));
  });
}
