// Customer portal
import { $, $$, esc, icon, money, fmtDate, relTime, toast, fail, busy, modal, confirmDialog, lightbox, setCurrency, errorText } from './ui.js';
import { requireRole } from './auth.js';
import { db, auth } from './firebase.js';
import { collection, query, where, onSnapshot, doc, updateDoc, addDoc, serverTimestamp, writeBatch, updatePassword, EmailAuthProvider, reauthenticateWithCredential } from '../vendor/firebase.js';
import { ACTIVE, STATUS_LABEL, STAGES, statusPill, customerViewedEstimate, customerDecision, loadSettings, isValidImei } from './data.js';
import { timelineHTML, animateTimeline, problemsHTML, estimateLinesHTML, photosHTML, emptyHTML, deviceName, activityHTML } from './components.js';
import { initShell, setHeader, startRouter, setBadge } from './shell.js';

const { user, profile } = await requireRole(['customer']);
const settings = await loadSettings();
setCurrency(settings.currency);

initShell({
  profile,
  nav: [
    { route: 'overview', title: 'Overview', icon: 'grid' },
    { route: 'repairs', title: 'My Repairs', icon: 'wrench' },
    { route: 'devices', title: 'My Devices', icon: 'phone' },
    { route: 'bookings', title: 'Repair Requests', icon: 'inbox' },
    { label: 'Billing' },
    { route: 'invoices', title: 'Invoices', icon: 'receipt' },
    { route: 'payments', title: 'Payments', icon: 'wallet' },
    { label: 'Account' },
    { route: 'profile', title: 'Profile', icon: 'user' },
  ],
});

const S = { repairs: null, devices: null, invoices: null, payments: null, bookings: null };
const by = (k) => (a, b) => (b[k]?.toMillis?.() || 0) - (a[k]?.toMillis?.() || 0);
const live = (col, key, sortKey) => onSnapshot(query(collection(db, col), where('customerUid', '==', user.uid)), (s) => {
  S[key] = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort(by(sortKey));
  refresh();
}, fail);
live('repairs', 'repairs', 'createdAt');
live('devices', 'devices', 'createdAt');
live('invoices', 'invoices', 'issuedAt');
live('payments', 'payments', 'receivedAt');
live('bookings', 'bookings', 'createdAt');

let current = null;
const viewed = new Set();
const ready = () => Object.values(S).every((v) => v !== null);
function refresh() {
  if (!ready()) return;
  const pending = S.repairs.filter((r) => ['estimate_sent', 'awaiting_approval'].includes(r.status)).length;
  setBadge('repairs', pending, 'warn');
  if (current && current.name !== 'profile') current.fn(current.arg, true);
}
const wrap = (name, fn) => (arg, isRefresh) => {
  current = { name, fn, arg };
  if (!ready()) return;
  // Don't clobber a view the user is interacting with (open modals etc.).
  if (isRefresh && document.querySelector('.modal-backdrop')) { clearTimeout(wrap.t); wrap.t = setTimeout(() => current.fn === fn && refresh(), 400); return; }
  fn(arg, isRefresh);
};

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const outstanding = () => S.repairs.reduce((s, r) => s + (['completed', 'delivered'].includes(r.status) ? Math.max(0, (r.totals?.total || 0) - (r.amountPaid || 0)) : 0), 0);

/* ---------------- Overview ---------------- */
function overview() {
  const first = (profile.name || '').split(' ')[0];
  setHeader(`${greeting()}, ${first}.`, 'Here’s everything happening with your devices.', '<a class="btn btn-sm" href="book.html">Book a Repair</a>');
  const active = S.repairs.filter((r) => ACTIVE.includes(r.status));
  const awaiting = S.repairs.filter((r) => ['estimate_sent', 'awaiting_approval'].includes(r.status));
  const hero = active[0] || S.repairs[0];
  $('#view').innerHTML = `
    ${awaiting.map((r) => `<div class="banner warn" style="margin-bottom:16px">${icon('clock')}<span><b>Action needed:</b> your estimate for ${esc(deviceName(r.device))} (${money(r.totals?.total)}) is waiting for your approval.</span><a class="btn btn-sm" href="#repair/${r.id}">Review</a></div>`).join('')}
    <div class="grid g-4">
      <div class="kpi hero"><div class="k-label">${icon('wrench')}Active repairs</div><div class="k-value">${active.length}</div><div class="k-foot">${S.repairs.length} repair${S.repairs.length === 1 ? '' : 's'} in total</div></div>
      <div class="kpi"><div class="k-label">${icon('phone')}Devices</div><div class="k-value">${S.devices.length}</div><div class="k-foot">Registered with us</div></div>
      <div class="kpi"><div class="k-label">${icon('wallet')}Balance due</div><div class="k-value">${money(outstanding())}</div><div class="k-foot">${S.payments.length} payment${S.payments.length === 1 ? '' : 's'} made</div></div>
    </div>
    ${hero ? `<div class="card" style="margin-top:20px"><div class="card-head"><div><div class="t-micro muted mono">${esc(hero.code)}</div><h2 style="font-size:24px">${esc(deviceName(hero.device))}</h2></div><div class="right">${statusPill(hero.status)}<a class="btn btn-sm btn-soft" href="#repair/${hero.id}">Details</a></div></div>${timelineHTML(hero)}</div>`
    : `<div class="card" style="margin-top:20px">${emptyHTML('wrench', 'No repairs yet', 'Book a repair and follow every step right here.', '<a class="btn" href="book.html">Book a Repair</a>')}</div>`}
    <div class="grid g-2" style="margin-top:20px">
      <div class="card" style="margin:0"><div class="card-head"><h3>Recent repairs</h3><a class="right link-arrow t-small" href="#repairs">See all</a></div>${repairList(S.repairs.slice(0, 4))}</div>
      <div class="card" style="margin:0"><div class="card-head"><h3>Latest updates</h3></div>${updates()}</div>
    </div>`;
  animateTimeline($('#view'));
}
function updates() {
  const items = S.repairs.flatMap((r) => (r.timeline || []).map((t) => ({ ...t, r }))).sort((a, b) => (b.at?.toMillis?.() || 0) - (a.at?.toMillis?.() || 0)).slice(0, 5);
  if (!items.length) return '<p class="muted">Updates on your repairs will appear here.</p>';
  return `<div class="list">${items.map((t) => `<a class="list-item" href="#repair/${t.r.id}"><span class="li-icon">${icon(STAGES.find((s) => s.key === t.stage)?.icon || 'xCircle')}</span><div class="li-main"><div class="li-title">${esc(STATUS_LABEL[t.stage] || t.stage)}</div><div class="li-sub">${esc(deviceName(t.r.device))} · ${esc(t.note || '')}</div></div><span class="li-end t-small muted">${esc(relTime(t.at))}</span></a>`).join('')}</div>`;
}
function repairList(list) {
  if (!list.length) return '<p class="muted">No repairs yet.</p>';
  return `<div class="list">${list.map((r) => `<a class="list-item" href="#repair/${r.id}"><span class="li-icon">${icon('phone')}</span><div class="li-main"><div class="li-title">${esc(deviceName(r.device))}</div><div class="li-sub mono">${esc(r.code)} · ${esc(fmtDate(r.createdAt))}</div></div><div class="li-end">${statusPill(r.status)}<span class="t-small num">${r.status === 'inspection' ? '' : money(r.totals?.total)}</span></div></a>`).join('')}</div>`;
}

/* ---------------- Repairs ---------------- */
function repairs() {
  setHeader('My Repairs', `${S.repairs.length} total`, '<a class="btn btn-sm" href="book.html">Book a Repair</a>');
  $('#view').innerHTML = `<div class="card">${S.repairs.length ? repairList(S.repairs) : emptyHTML('wrench', 'No repairs yet', 'Once your device is checked in, its repair appears here.', '<a class="btn" href="book.html">Book a Repair</a>')}</div>`;
}

function repairDetail(id) {
  const r = S.repairs.find((x) => x.id === id);
  if (!r) { setHeader('Repair'); $('#view').innerHTML = `<div class="card">${emptyHTML('search', 'Repair not found', 'It may have been removed or is not linked to your account.', '<a class="btn" href="#repairs">Back to repairs</a>')}</div>`; return; }
  if (r.status === 'estimate_sent' && !viewed.has(r.id)) { viewed.add(r.id); customerViewedEstimate(r).catch(fail); }
  const decide = ['estimate_sent', 'awaiting_approval'].includes(r.status);
  const inv = S.invoices.find((i) => i.repairId === r.id);
  const pays = S.payments.filter((p) => p.repairId === r.id);
  const balance = Math.max(0, (r.totals?.total || 0) - (r.amountPaid || 0));
  setHeader(deviceName(r.device), `Repair ${r.code}`, `<a class="btn btn-sm btn-soft" href="track.html?code=${encodeURIComponent(r.code)}">${icon('external')}Share tracking</a>`);
  $('#view').innerHTML = `
    ${decide ? `<div class="card" style="background:#1d1d1f;color:#f5f5f7"><div class="row" style="align-items:flex-start;gap:20px"><div style="flex:1;min-width:240px"><span class="pill warn">Your approval is needed</span><h2 class="t-title" style="margin-top:12px">Estimated total ${money(r.totals?.total)}</h2><p style="color:#a1a1a6;margin-top:6px">Review the inspection photos, problems and the itemised estimate below. Work begins only after you approve.</p></div><div class="row"><button class="btn btn-soft" id="decline" style="--bg:#2c2c2e;--fg:#f5f5f7;--bg-hover:#3a3a3c">Decline</button><button class="btn" id="approve">Approve estimate</button></div></div></div>` : ''}
    ${r.status === 'rejected' ? `<div class="banner bad" style="margin-bottom:20px">${icon('xCircle')}<span>You declined this estimate${r.approval?.note ? `: “${esc(r.approval.note)}”` : ''}. Please collect your device from the shop.</span></div>` : ''}
    <div class="card"><div class="card-head"><h3>Progress</h3><span class="right">${statusPill(r.status)}</span></div>${timelineHTML(r)}</div>
    <div class="grid g-main" style="margin-top:20px">
      <div>
        <div class="card"><div class="card-head"><h3>Inspection photos</h3><span class="sub">${r.images?.length || 0} photo${r.images?.length === 1 ? '' : 's'}</span></div>${r.images?.length ? `<div class="photos">${photosHTML(r.images)}</div>` : '<p class="muted">Photos will appear here after inspection.</p>'}</div>
        <div class="card"><div class="card-head"><h3>Identified problems</h3></div>${problemsHTML(r.problems)}</div>
        <div class="card"><div class="card-head"><h3>Activity</h3></div>${activityHTML(r)}</div>
      </div>
      <div>
        <div class="card"><div class="card-head"><h3>Estimate</h3></div>${r.status === 'inspection' ? '<p class="muted">Your estimate is being prepared.</p>' : estimateLinesHTML(r)}</div>
        <div class="card"><div class="card-head"><h3>Device</h3></div><dl class="kv"><dt>Brand</dt><dd>${esc(r.device?.brand)}</dd><dt>Model</dt><dd>${esc(r.device?.model)}</dd>${r.device?.color ? `<dt>Colour</dt><dd>${esc(r.device.color)}</dd>` : ''}${r.device?.imei ? `<dt>IMEI</dt><dd class="mono">${esc(r.device.imei)}</dd>` : ''}<dt>Technician</dt><dd>${esc(r.technicianName || 'To be assigned')}</dd><dt>Received</dt><dd>${esc(fmtDate(r.createdAt))}</dd></dl></div>
        <div class="card"><div class="card-head"><h3>Billing</h3></div><dl class="kv"><dt>Paid</dt><dd>${money(r.amountPaid)}</dd><dt>Balance</dt><dd>${money(balance)}</dd></dl>
          ${inv ? `<a class="btn btn-block btn-soft" style="margin-top:16px" href="invoice.html?id=${inv.id}" target="_blank" rel="noopener">${icon('receipt')}View invoice ${esc(inv.number)}</a>` : '<p class="muted t-small" style="margin-top:12px">Your invoice will appear here once the repair is completed.</p>'}
          ${pays.length ? `<div class="list" style="margin-top:8px">${pays.map((p) => `<div class="list-item"><span class="li-icon">${icon(p.method === 'card' ? 'card' : 'cash')}</span><div class="li-main"><div class="li-title">${money(p.amount)}</div><div class="li-sub">${esc(fmtDate(p.receivedAt))} · ${esc(p.method)}</div></div></div>`).join('')}</div>` : ''}
        </div>
      </div>
    </div>`;
  animateTimeline($('#view'));
  $$('.photo').forEach((p) => p.addEventListener('click', () => lightbox(r.images[p.dataset.i].url, r.images[p.dataset.i].caption || 'Inspection photo')));
  $('#approve')?.addEventListener('click', async (e) => {
    if (!(await confirmDialog({ title: 'Approve this estimate?', message: `Your technician will begin the repair. Estimated total: ${money(r.totals?.total)}.`, confirm: 'Approve' }))) return;
    busy(e.target, () => customerDecision(r, true).then(() => toast('Estimate approved. Your repair is now in progress.')).catch(fail));
  });
  $('#decline')?.addEventListener('click', () => {
    const m = modal({ title: 'Decline estimate', body: '<p class="muted">Let us know why (optional). Your device will be ready for collection.</p><div class="field" style="margin-top:14px"><label for="why">Reason</label><textarea class="textarea" id="why" maxlength="500"></textarea></div>', foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn btn-danger" id="doDecline">Decline estimate</button>' });
    $('#doDecline', m.root).addEventListener('click', (e) => busy(e.target, () => customerDecision(r, false, $('#why', m.root).value.trim()).then(() => { m.close(); toast('Estimate declined.'); }).catch(fail)));
  });
}

/* ---------------- Devices ---------------- */
function devices() {
  setHeader('My Devices', `${S.devices.length} registered`, `<button class="btn btn-sm" id="addDev">${icon('plus')}Add device</button>`);
  $('#view').innerHTML = S.devices.length ? `<div class="grid g-3">${S.devices.map((d) => {
    const rs = S.repairs.filter((r) => r.deviceId === d.id || (d.imei && r.device?.imei === d.imei));
    const last = rs[0];
    return `<div class="device-card"><svg class="icon icon-xl"><use href="#i-phone"/></svg><h3>${esc(deviceName(d))}</h3><div class="muted t-small">${esc(d.color || '')}</div>${d.imei ? `<div class="mono" style="margin-top:6px">IMEI ${esc(d.imei)}</div>` : ''}<div class="row" style="margin-top:16px;justify-content:space-between"><span class="t-small muted">${rs.length} repair${rs.length === 1 ? '' : 's'}</span>${last ? `<a class="link-arrow t-small" href="#repair/${last.id}">${esc(STATUS_LABEL[last.status])}</a>` : '<a class="link-arrow t-small" href="book.html">Book repair</a>'}</div></div>`;
  }).join('')}</div>` : `<div class="card">${emptyHTML('phone', 'No devices yet', 'Add a device or book a repair to register it.')}</div>`;
  $('#addDev').addEventListener('click', () => {
    const m = modal({ title: 'Add a device', body: `<div class="form-grid"><div class="field"><label for="d-brand">Brand</label><input class="input" id="d-brand" required maxlength="60"></div><div class="field"><label for="d-model">Model</label><input class="input" id="d-model" required maxlength="80"></div><div class="field"><label for="d-color">Colour</label><input class="input" id="d-color" maxlength="40"></div><div class="field"><label for="d-imei">IMEI</label><input class="input mono" id="d-imei" inputmode="numeric" maxlength="15"></div></div><div class="form-error"></div>`, foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="saveDev">Add device</button>' });
    $('#saveDev', m.root).addEventListener('click', (e) => {
      const brand = $('#d-brand', m.root).value.trim(); const model = $('#d-model', m.root).value.trim(); const imei = $('#d-imei', m.root).value.replace(/\D/g, '');
      if (!brand || !model) { $('.form-error', m.root).textContent = 'Brand and model are required.'; return; }
      if (imei && !isValidImei(imei)) { $('.form-error', m.root).textContent = 'That IMEI doesn’t look valid (15 digits, checksum).'; return; }
      busy(e.target, () => addDoc(collection(db, 'devices'), { brand, model, color: $('#d-color', m.root).value.trim(), imei, customerUid: user.uid, customerId: user.uid, createdAt: serverTimestamp() }).then(() => { m.close(); toast('Device added'); }).catch(fail));
    });
  });
}

/* ---------------- Bookings ---------------- */
function bookings() {
  setHeader('Repair Requests', 'Requests you sent from the website', '<a class="btn btn-sm" href="book.html">New request</a>');
  const tone = { pending: 'warn', converted: 'good', cancelled: 'bad' };
  const label = { pending: 'Awaiting drop-off', converted: 'Checked in', cancelled: 'Cancelled' };
  $('#view').innerHTML = `<div class="card">${S.bookings.length ? `<div class="list">${S.bookings.map((b) => `<div class="list-item"><span class="li-icon">${icon('inbox')}</span><div class="li-main"><div class="li-title">${esc(b.brand)} ${esc(b.model)}</div><div class="li-sub">${esc((b.categories || []).join(', ') || b.issue)} · drop-off ${esc(b.preferredDate)}</div></div><div class="li-end"><span class="pill ${tone[b.status] || ''}">${esc(label[b.status] || b.status)}</span>${b.status === 'pending' ? `<button class="btn btn-sm btn-soft" data-cancel="${b.id}">Cancel</button>` : b.repairId ? `<a class="link-arrow t-small" href="#repair/${b.repairId}">View repair</a>` : ''}</div></div>`).join('')}</div>` : emptyHTML('inbox', 'No requests', 'Book a repair online and it shows up here.', '<a class="btn" href="book.html">Book a Repair</a>')}</div>`;
  $$('[data-cancel]').forEach((b) => b.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Cancel this request?', message: 'You can always book again later.', confirm: 'Cancel request', danger: true }))) return;
    updateDoc(doc(db, 'bookings', b.dataset.cancel), { status: 'cancelled', updatedAt: serverTimestamp() }).then(() => toast('Request cancelled')).catch(fail);
  }));
}

/* ---------------- Invoices & payments ---------------- */
function invoices() {
  setHeader('Invoices', `${S.invoices.length} invoice${S.invoices.length === 1 ? '' : 's'}`);
  $('#view').innerHTML = `<div class="card flush">${S.invoices.length ? `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>Invoice</th><th>Device</th><th>Date</th><th class="r">Total</th><th class="r">Balance</th><th></th></tr></thead><tbody>${S.invoices.map((i) => `<tr class="click" data-href="invoice.html?id=${i.id}"><td class="strong mono">${esc(i.number)}</td><td>${esc(deviceName(i.device))}</td><td data-l="Issued" class="muted">${esc(fmtDate(i.issuedAt))}</td><td class="r num strong">${money(i.totals?.total)}</td><td class="r num" data-l="Balance">${i.balance > 0 ? `<span class="pill warn">${money(i.balance)}</span>` : '<span class="pill good">Paid</span>'}</td><td class="r hide-m">${icon('chevronRight')}</td></tr>`).join('')}</tbody></table></div>` : `<div style="padding:24px">${emptyHTML('receipt', 'No invoices yet', 'Invoices appear here once a repair is completed.')}</div>`}</div>`;
  $$('tr[data-href]').forEach((tr) => tr.addEventListener('click', () => window.open(tr.dataset.href, '_blank', 'noopener')));
}
function payments() {
  const total = S.payments.reduce((s, p) => s + (p.amount || 0), 0);
  setHeader('Payments', `${money(total)} paid in total`);
  $('#view').innerHTML = `<div class="grid g-3" style="margin-bottom:20px"><div class="kpi"><div class="k-label">${icon('wallet')}Total paid</div><div class="k-value">${money(total)}</div></div><div class="kpi"><div class="k-label">${icon('receipt')}Balance due</div><div class="k-value">${money(outstanding())}</div></div><div class="kpi"><div class="k-label">${icon('clock')}Last payment</div><div class="k-value" style="font-size:22px">${esc(S.payments[0] ? fmtDate(S.payments[0].receivedAt) : '—')}</div></div></div>
  <div class="card flush">${S.payments.length ? `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>Date</th><th>Repair</th><th>Invoice</th><th>Method</th><th class="r">Amount</th></tr></thead><tbody>${S.payments.map((p) => `<tr><td>${esc(fmtDate(p.receivedAt, true))}</td><td class="mono" data-l="Repair">${esc(p.repairCode)}</td><td class="mono hide-m">${esc(p.invoiceNumber || '—')}</td><td data-l="Method" style="text-transform:capitalize">${esc(p.method)}</td><td class="r strong num">${money(p.amount)}</td></tr>`).join('')}</tbody></table></div>` : `<div style="padding:24px">${emptyHTML('wallet', 'No payments yet', 'Payments you make at the shop are recorded here.')}</div>`}</div>`;
}

/* ---------------- Profile ---------------- */
function profileView() {
  setHeader('Profile', profile.email);
  $('#view').innerHTML = `<div class="grid g-2">
    <form class="card" id="pf" style="margin:0"><div class="card-head"><h3>Your details</h3></div><div class="form-grid"><div class="field full"><label for="p-name">Full name</label><input class="input" id="p-name" value="${esc(profile.name)}" required maxlength="120"></div><div class="field full"><label for="p-phone">Mobile number</label><input class="input" id="p-phone" value="${esc(profile.phone || '')}" maxlength="40"></div><div class="field full"><label>Email</label><input class="input" value="${esc(profile.email)}" disabled></div></div><button class="btn" style="margin-top:18px">Save changes</button></form>
    <form class="card" id="pw" style="margin:0"><div class="card-head"><h3>Change password</h3></div><div class="form-grid"><div class="field full"><label for="pw-cur">Current password</label><input class="input" id="pw-cur" type="password" autocomplete="current-password" required></div><div class="field full"><label for="pw-new">New password</label><input class="input" id="pw-new" type="password" autocomplete="new-password" minlength="8" required></div></div><div class="form-error"></div><button class="btn" style="margin-top:8px">Update password</button></form></div>`;
  $('#pf').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#p-name').value.trim(); const phone = $('#p-phone').value.trim();
    if (!name) return;
    busy($('#pf .btn'), async () => {
      try {
        const b = writeBatch(db);
        b.update(doc(db, 'users', user.uid), { name, phone });
        b.update(doc(db, 'customers', user.uid), { name, phone });
        await b.commit(); profile.name = name; profile.phone = phone; $('#meName').textContent = name; toast('Profile updated');
      } catch (err) { fail(err); }
    });
  });
  $('#pw').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('#pw .form-error'); err.textContent = '';
    const cur = $('#pw-cur').value; const nw = $('#pw-new').value;
    if (nw.length < 8) { err.textContent = 'Use at least 8 characters.'; return; }
    busy($('#pw .btn'), async () => {
      try {
        await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(auth.currentUser.email, cur));
        await updatePassword(auth.currentUser, nw);
        e.target.reset(); toast('Password updated');
      } catch (x) { err.textContent = errorText(x); }
    });
  });
}

startRouter({
  overview: wrap('overview', overview),
  repairs: wrap('repairs', repairs),
  repair: wrap('repair', repairDetail),
  devices: wrap('devices', devices),
  bookings: wrap('bookings', bookings),
  invoices: wrap('invoices', invoices),
  payments: wrap('payments', payments),
  profile: wrap('profile', profileView),
}, 'overview');
