// Repair orders: list, create, and the full repair workspace.
import { $, $$, esc, icon, money, fmtDate, relTime, toast, fail, busy, modal, confirmDialog, lightbox, compressImage, errorText } from '../ui.js';
import { db } from '../firebase.js';
import { doc, collection, writeBatch, serverTimestamp, updateDoc } from '../../vendor/firebase.js';
import {
  STAGES, STATUS_LABEL, ACTIVE, statusPill, computeTotals, createRepair, saveRepair, setRepairStage,
  uploadRepairImage, removeRepairImage, generateInvoice, recordPayment, isValidImei, SEVERITY,
} from '../data.js';
import { timelineHTML, animateTimeline, activityHTML, photosHTML, emptyHTML, deviceName } from '../components.js';
import { setHeader } from '../shell.js';
import { S, technicians } from './state.js';

/* ======================= LIST ======================= */
let filter = 'active';
let search = '';
export function list() {
  setHeader('Repair Orders', `${S.repairs.length} total`, S.isAdmin ? `<a class="btn btn-sm" href="#new">${icon('plus')}New repair</a>` : '');
  const tabs = [['active', 'Active'], ['mine', 'Assigned to me'], ['estimate', 'Awaiting customer'], ['done', 'Completed'], ['all', 'All']];
  $('#view').innerHTML = `
    <div class="toolbar"><div class="seg" id="seg">${tabs.map(([k, l]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <label class="search"><svg class="icon"><use href="#i-search"/></svg><input id="q" placeholder="Search ID, customer, device, IMEI" value="${esc(search)}" aria-label="Search repairs"></label></div>
    <div class="card flush" id="tbl"></div>`;
  const draw = () => {
    const q = search.toLowerCase();
    const rows = S.repairs.filter((r) => {
      if (filter === 'active' && !ACTIVE.includes(r.status)) return false;
      if (filter === 'mine' && r.technicianId !== S.uid) return false;
      if (filter === 'estimate' && !['estimate_sent', 'awaiting_approval'].includes(r.status)) return false;
      if (filter === 'done' && !['completed', 'delivered'].includes(r.status)) return false;
      if (!q) return true;
      return [r.code, r.customerName, r.customerPhone, r.device?.brand, r.device?.model, r.device?.imei, r.technicianName].join(' ').toLowerCase().includes(q);
    });
    $('#tbl').innerHTML = rows.length ? `<div class="table-wrap"><table class="tbl stack"><thead><tr><th>Repair</th><th>Customer</th><th>Technician</th><th>Status</th><th>Updated</th><th class="r">Total</th></tr></thead><tbody>${rows.map((r) => `
      <tr class="click" data-id="${r.id}"><td><div class="strong">${esc(deviceName(r.device))}</div><div class="t-micro muted mono">${esc(r.code)}</div></td>
      <td data-l="">${esc(r.customerName)}<div class="t-micro muted">${esc(r.customerPhone || '')}</div></td>
      <td class="hide-m">${esc(r.technicianName || '—')}</td><td>${statusPill(r.status)}</td>
      <td class="muted hide-m">${esc(relTime(r.updatedAt))}</td><td class="r strong num">${money(r.totals?.total)}</td></tr>`).join('')}</tbody></table></div>`
      : `<div style="padding:24px">${emptyHTML('wrench', 'No repairs here', search ? 'Try a different search.' : 'Repairs matching this filter will appear here.')}</div>`;
    $$('#tbl tr[data-id]').forEach((tr) => tr.addEventListener('click', () => { location.hash = `repair/${tr.dataset.id}`; }));
  };
  $$('#seg button').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; $$('#seg button').forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
  $('#q').addEventListener('input', (e) => { search = e.target.value; draw(); });
  draw();
}

/* ======================= CREATE ======================= */
export function create(bookingId) {
  if (!S.isAdmin) { setHeader('New repair'); $('#view').innerHTML = `<div class="card">${emptyHTML('lock', 'Admins only', 'Ask an administrator to check in new devices.')}</div>`; return; }
  const bk = bookingId ? S.bookings?.find((b) => b.id === bookingId) : null;
  const presetCustomer = bk ? S.customers.find((c) => c.uid === bk.customerUid) : null;
  setHeader('New repair order', bk ? `From booking request · ${bk.customerName}` : 'Register the customer and device, then start the inspection');
  const techs = technicians();
  $('#view').innerHTML = `<form id="nf" novalidate data-editing="true">
    <div class="grid g-2">
      <div class="card" style="margin:0"><div class="card-head"><h3>Customer</h3><div class="right seg" id="cmode"><button type="button" data-m="existing" class="on">Existing</button><button type="button" data-m="new">New customer</button></div></div>
        <div id="c-existing"><div class="field"><label for="c-pick">Search customer</label><input class="input" id="c-pick" list="c-list" placeholder="Name or phone" autocomplete="off"><datalist id="c-list">${S.customers.map((c) => `<option value="${esc(c.name)} · ${esc(c.phone || c.email || '')}" data-id="${c.id}"></option>`).join('')}</datalist><span class="hint" id="c-picked"></span></div></div>
        <div id="c-new" hidden><div class="form-grid"><div class="field full"><label for="c-name">Full name</label><input class="input" id="c-name" maxlength="120"></div><div class="field"><label for="c-phone">Mobile</label><input class="input" id="c-phone" type="tel" maxlength="40"></div><div class="field"><label for="c-email">Email <span class="muted">(for portal)</span></label><input class="input" id="c-email" type="email" maxlength="200"></div><div class="field full"><label for="c-address">Address</label><input class="input" id="c-address" maxlength="300"></div></div></div>
      </div>
      <div class="card" style="margin:0"><div class="card-head"><h3>Device</h3></div>
        <div class="form-grid"><div class="field"><label for="d-brand">Brand</label><input class="input" id="d-brand" required maxlength="60" value="${esc(bk?.brand || '')}" list="brands"><datalist id="brands">${['Apple', 'Samsung', 'Xiaomi', 'Oppo', 'Vivo', 'Infinix', 'Tecno', 'Realme', 'OnePlus', 'Google', 'Huawei', 'Nokia'].map((b) => `<option>${b}</option>`).join('')}</datalist></div>
        <div class="field"><label for="d-model">Model</label><input class="input" id="d-model" required maxlength="80" value="${esc(bk?.model || '')}"></div>
        <div class="field"><label for="d-color">Colour</label><input class="input" id="d-color" maxlength="40" value="${esc(bk?.color || '')}"></div>
        <div class="field"><label for="d-imei">IMEI</label><input class="input mono" id="d-imei" inputmode="numeric" maxlength="15" value="${esc(bk?.imei || '')}"><span class="hint" id="imeiHint">15 digits · dial *#06#</span></div></div>
      </div>
    </div>
    <div class="card" style="margin-top:20px"><div class="card-head"><h3>Intake</h3></div>
      <div class="form-grid"><div class="field full"><label for="issue">Problem reported by customer</label><textarea class="textarea" id="issue" required maxlength="2000">${esc(bk ? [bk.categories?.join(', '), bk.issue].filter(Boolean).join(' — ') : '')}</textarea></div>
      <div class="field"><label for="acc">Accessories received</label><input class="input" id="acc" placeholder="e.g. case, SIM tray" maxlength="200"></div>
      <div class="field"><label for="tech">Assign technician</label><select class="select" id="tech"><option value="">Assign later</option>${techs.map((t) => `<option value="${t.id}">${esc(t.name)} (${esc(t.role)})</option>`).join('')}</select></div></div>
      <div class="form-error" style="margin-top:12px"></div>
      <div class="row" style="justify-content:flex-end;margin-top:8px"><a class="btn btn-soft" href="#repairs">Cancel</a><button class="btn">Create repair &amp; start inspection</button></div>
    </div></form>`;

  let mode = 'existing'; let picked = presetCustomer || null;
  if (picked) { $('#c-pick').value = `${picked.name} · ${picked.phone || picked.email || ''}`; $('#c-picked').textContent = '✓ Linked to customer account'; }
  else if (bk) { setMode('new'); $('#c-name').value = bk.customerName || ''; $('#c-phone').value = bk.phone || ''; $('#c-email').value = bk.email || ''; }
  function setMode(m) { mode = m; $$('#cmode button').forEach((b) => b.classList.toggle('on', b.dataset.m === m)); $('#c-existing').hidden = m !== 'existing'; $('#c-new').hidden = m !== 'new'; }
  $$('#cmode button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m)));
  $('#c-pick').addEventListener('input', (e) => {
    const opt = [...$('#c-list').options].find((o) => o.value === e.target.value);
    picked = opt ? S.customers.find((c) => c.id === opt.dataset.id) : null;
    $('#c-picked').textContent = picked ? `✓ ${picked.name}${picked.uid ? ' · has portal access' : ''}` : '';
  });
  $('#d-imei').addEventListener('input', (e) => { const v = e.target.value.replace(/\D/g, ''); e.target.value = v; $('#imeiHint').textContent = !v ? '15 digits · dial *#06#' : v.length < 15 ? `${15 - v.length} more digits` : isValidImei(v) ? '✓ Valid IMEI' : '✗ Checksum failed — re-check the number'; });

  $('#nf').addEventListener('submit', (e) => {
    e.preventDefault();
    const err = $('#nf .form-error'); err.textContent = '';
    const device = { brand: $('#d-brand').value.trim(), model: $('#d-model').value.trim(), color: $('#d-color').value.trim(), imei: $('#d-imei').value.trim() };
    const issue = $('#issue').value.trim();
    if (mode === 'existing' && !picked) { err.textContent = 'Choose a customer, or switch to “New customer”.'; return; }
    if (mode === 'new' && (!$('#c-name').value.trim() || !$('#c-phone').value.trim())) { err.textContent = 'New customers need a name and mobile number.'; return; }
    if (!device.brand || !device.model || !issue) { err.textContent = 'Brand, model and the reported problem are required.'; return; }
    if (device.imei && !isValidImei(device.imei)) { err.textContent = 'The IMEI is not valid. Leave it blank if unknown.'; return; }
    busy($('#nf button.btn:not(.btn-soft)'), async () => {
      try {
        const batch = writeBatch(db);
        let customer = picked;
        if (mode === 'new') {
          const cref = doc(collection(db, 'customers'));
          customer = { id: cref.id, uid: null, name: $('#c-name').value.trim(), phone: $('#c-phone').value.trim(), email: $('#c-email').value.trim().toLowerCase(), address: $('#c-address').value.trim() };
          batch.set(cref, { name: customer.name, phone: customer.phone, email: customer.email, address: customer.address, uid: null, source: 'shop', createdAt: serverTimestamp() });
        }
        let deviceId = bk?.deviceId || null;
        if (!deviceId) {
          const dref = doc(collection(db, 'devices'));
          batch.set(dref, { ...device, customerId: customer.id, customerUid: customer.uid || null, createdAt: serverTimestamp() });
          deviceId = dref.id;
        }
        await batch.commit();
        const t = techs.find((x) => x.id === $('#tech').value);
        const { id } = await createRepair({
          customerId: customer.id, customerUid: customer.uid || null, customerName: customer.name, customerPhone: customer.phone || '', customerEmail: customer.email || '',
          deviceId, device, issueReported: issue, accessories: $('#acc').value.trim(),
          technicianId: t?.id || null, technicianName: t?.name || '',
          labourHours: 0, labourRate: S.settings.labourRate, taxRate: S.settings.taxRate, discount: 0, bookingId: bk?.id || null,
        });
        if (bk) await updateDoc(doc(db, 'bookings', bk.id), { status: 'converted', repairId: id, updatedAt: serverTimestamp() });
        toast('Repair created');
        location.hash = `repair/${id}`;
      } catch (x) { err.textContent = errorText(x); }
    });
  });
}

/* ======================= DETAIL ======================= */
const NEXT = {
  inspection: { stage: 'estimate_sent', label: 'Send estimate to customer', icon: 'receipt' },
  estimate_sent: null, awaiting_approval: null,
  in_progress: { stage: 'completed', label: 'Mark as Done', icon: 'checkCircle', admin: true },
  completed: { stage: 'delivered', label: 'Mark as delivered', icon: 'truck', admin: true },
};

let draft = null; // working copy of estimate fields while editing
export function detail(id, isRefresh) {
  const r = S.repairs.find((x) => x.id === id);
  if (!r) { setHeader('Repair'); $('#view').innerHTML = `<div class="card">${emptyHTML('search', 'Repair not found', 'It may have been deleted.', '<a class="btn" href="#repairs">All repairs</a>')}</div>`; return; }
  const canEditMoney = S.isAdmin;
  const isMine = r.technicianId === S.uid;
  const canWork = S.isAdmin || isMine;
  const locked = r.status === 'delivered';
  draft = { id, parts: structuredClone(r.parts || []), problems: structuredClone(r.problems || []), labourHours: r.labourHours || 0, labourRate: r.labourRate ?? S.settings.labourRate, labourFlat: r.labourFlat || 0, discount: r.discount || 0, taxRate: r.taxRate ?? S.settings.taxRate };
  const next = NEXT[r.status] && (!NEXT[r.status].admin || S.isAdmin) ? NEXT[r.status] : null;
  const inv = S.invoices?.find((i) => i.id === r.invoiceId);
  const pays = (S.payments || []).filter((p) => p.repairId === r.id);
  const balance = Math.max(0, (r.totals?.total || 0) - (r.amountPaid || 0));

  setHeader(deviceName(r.device), `${r.code} · ${r.customerName}`, `<a class="btn btn-sm btn-soft" href="track.html?code=${encodeURIComponent(r.code)}" target="_blank" rel="noopener">${icon('external')}Tracking page</a>`);
  $('#view').innerHTML = `
    ${!canWork ? `<div class="banner" style="margin-bottom:16px">${icon('lock')}<span>This repair is assigned to ${esc(r.technicianName || 'another technician')}. You can view it but not change it.</span></div>` : ''}
    <div class="card"><div class="card-head"><div class="row">${statusPill(r.status)}<span class="t-small muted">Updated ${esc(relTime(r.updatedAt))}</span></div>
      <div class="right">${canWork && next ? `<button class="btn btn-sm" data-stage="${next.stage}">${icon(next.icon)}${esc(next.label)}</button>` : ''}
        ${canWork && ['estimate_sent', 'awaiting_approval'].includes(r.status) && S.isAdmin ? `<button class="btn btn-sm btn-good" data-approve>${icon('check')}Customer approved</button><button class="btn btn-sm btn-danger" data-reject>Declined</button>` : ''}
        ${S.isAdmin ? `<select class="select sm" id="forceStage" aria-label="Set stage"><option value="">Set stage…</option>${[...STAGES.map((s) => [s.key, s.label]), ['rejected', 'Estimate Declined']].map(([k, l]) => `<option value="${k}" ${k === r.status ? 'disabled' : ''}>${esc(l)}</option>`).join('')}</select>` : ''}</div></div>
      ${timelineHTML(r)}</div>

    <div class="grid g-main" style="margin-top:20px">
      <div>
        <div class="card"><div class="card-head"><h3>Inspection photos</h3><span class="sub">${r.images?.length || 0} uploaded</span></div>
          <div class="photos" id="photos">${photosHTML(r.images || [], { deletable: canWork && !locked })}${canWork && !locked ? `<label class="dropzone" id="drop"><input type="file" accept="image/*" multiple hidden id="fileIn"><span>${icon('camera')}Add photos<br><span class="t-micro">or drop here</span></span></label>` : ''}</div></div>

        <div class="card"><div class="card-head"><h3>Identified problems</h3>${canWork && !locked ? `<button class="right btn btn-sm btn-soft" id="addProb">${icon('plus')}Add problem</button>` : ''}</div><div id="probs"></div>
          ${r.issueReported ? `<p class="t-small muted" style="margin-top:12px"><b>Customer reported:</b> ${esc(r.issueReported)}</p>` : ''}</div>

        <div class="card" id="estCard"><div class="card-head"><h3>Parts &amp; labour</h3><span class="sub">${canEditMoney ? 'Totals update automatically' : 'Pricing is managed by an admin'}</span></div>
          <div id="partsEd"></div>
          ${canEditMoney && !locked ? `<div class="row" style="margin:6px 0 18px"><select class="select sm" id="partPick" style="flex:1;min-width:200px"><option value="">Add part from inventory…</option>${S.inventory.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<option value="${p.id}" ${p.qty <= 0 ? 'disabled' : ''}>${esc(p.name)} — ${money(p.sellingPrice)} (${p.qty} in stock)</option>`).join('')}</select><button class="btn btn-sm btn-soft" id="customPart">${icon('plus')}Custom item</button></div>` : ''}
          <div class="form-grid" style="grid-template-columns:repeat(4,minmax(0,1fr))">
            <div class="field"><label for="lh">Labour hours</label><input class="input" id="lh" type="number" min="0" step="0.25" value="${draft.labourHours}" ${canEditMoney && !locked ? '' : 'disabled'}></div>
            <div class="field"><label for="lr">Rate / hour</label><input class="input" id="lr" type="number" min="0" step="50" value="${draft.labourRate}" ${canEditMoney && !locked ? '' : 'disabled'}></div>
            <div class="field"><label for="dc">Discount</label><input class="input" id="dc" type="number" min="0" step="50" value="${draft.discount}" ${canEditMoney && !locked ? '' : 'disabled'}></div>
            <div class="field"><label for="tx">Tax %</label><input class="input" id="tx" type="number" min="0" max="100" step="0.5" value="${draft.taxRate}" ${canEditMoney && !locked ? '' : 'disabled'}></div>
          </div>
          <div id="totals" style="margin-top:18px"></div>
          ${canEditMoney && !locked ? `<div class="row" style="justify-content:flex-end;margin-top:14px"><span class="t-small muted" id="dirty" hidden>Unsaved changes</span><button class="btn" id="saveEst">Save estimate</button></div>` : ''}
        </div>

        <div class="card"><div class="card-head"><h3>Technician notes</h3><span class="sub">Internal — not shown to the customer</span></div>
          <textarea class="textarea" id="notes" ${canWork ? '' : 'disabled'} maxlength="4000">${esc(r.techNotes || '')}</textarea>
          ${canWork ? '<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn btn-sm btn-soft" id="saveNotes">Save notes</button></div>' : ''}</div>
      </div>

      <div>
        <div class="card"><div class="card-head"><h3>Customer</h3>${r.customerId ? `<a class="right link-arrow t-small" href="#customer/${r.customerId}">Profile</a>` : ''}</div>
          <dl class="kv"><dt>Name</dt><dd>${esc(r.customerName)}</dd><dt>Mobile</dt><dd>${r.customerPhone ? `<a href="tel:${esc(r.customerPhone)}">${esc(r.customerPhone)}</a>` : '—'}</dd><dt>Email</dt><dd>${esc(r.customerEmail || '—')}</dd><dt>Portal</dt><dd>${r.customerUid ? '<span class="pill good">Linked</span>' : '<span class="pill plain">Not linked</span>'}</dd></dl>
          ${!r.customerUid && S.isAdmin ? `<div class="banner" style="margin-top:14px;font-size:14px">${icon('user')}<span>Ask the customer to create an account at <b>${esc(location.host)}/login.html</b>, then link it so they can approve the estimate.</span></div><button class="btn btn-sm btn-block" id="linkAcc" style="margin-top:10px">Link website account</button>` : ''}</div>
        <div class="card"><div class="card-head"><h3>Device</h3>${S.isAdmin && !locked ? '<button class="right btn btn-sm btn-soft" id="editDev">Edit</button>' : ''}</div>
          <dl class="kv"><dt>Brand</dt><dd>${esc(r.device?.brand)}</dd><dt>Model</dt><dd>${esc(r.device?.model)}</dd><dt>Colour</dt><dd>${esc(r.device?.color || '—')}</dd><dt>IMEI</dt><dd class="mono">${esc(r.device?.imei || '—')}</dd><dt>Accessories</dt><dd>${esc(r.accessories || '—')}</dd><dt>Received</dt><dd>${esc(fmtDate(r.createdAt, true))}</dd></dl></div>
        <div class="card"><div class="card-head"><h3>Technician</h3></div>
          ${S.isAdmin ? `<select class="select" id="assign"><option value="">Unassigned</option>${technicians().map((t) => `<option value="${t.id}" ${t.id === r.technicianId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : `<p>${esc(r.technicianName || 'Unassigned')}</p>`}</div>
        ${S.isAdmin ? `<div class="card"><div class="card-head"><h3>Billing</h3></div>
          <dl class="kv"><dt>Total</dt><dd>${money(r.totals?.total)}</dd><dt>Paid</dt><dd>${money(r.amountPaid)}</dd><dt>Balance</dt><dd><b>${money(balance)}</b></dd>${r.approval ? `<dt>Approval</dt><dd>${r.approval.decision === 'approved' ? '<span class="pill good">Approved</span>' : '<span class="pill bad">Declined</span>'}</dd>` : ''}</dl>
          <div style="display:grid;gap:10px;margin-top:16px">
            ${inv ? `<a class="btn btn-soft btn-block" href="invoice.html?id=${inv.id}" target="_blank" rel="noopener">${icon('receipt')}Invoice ${esc(inv.number)}</a>` : `<button class="btn btn-soft btn-block" id="genInv" ${['completed', 'delivered', 'in_progress'].includes(r.status) ? '' : 'disabled'}>${icon('receipt')}Generate invoice</button>`}
            <button class="btn btn-block" id="pay" ${balance > 0 && r.status !== 'rejected' ? '' : 'disabled'}>${icon('wallet')}Record payment</button>
          </div>
          ${pays.length ? `<div class="list" style="margin-top:10px">${pays.map((p) => `<div class="list-item"><span class="li-icon">${icon(p.method === 'card' ? 'card' : 'cash')}</span><div class="li-main"><div class="li-title">${money(p.amount)}</div><div class="li-sub">${esc(fmtDate(p.receivedAt, true))} · ${esc(p.method)}</div></div></div>`).join('')}</div>` : ''}
        </div>` : ''}
        <div class="card"><div class="card-head"><h3>Activity</h3></div>${activityHTML(r)}</div>
      </div>
    </div>`;
  animateTimeline($('#view'));
  drawProblems(r, canWork && !locked);
  drawParts(canEditMoney && !locked);

  // ---- photos ----
  const imgs = r.images || [];
  $$('#photos .photo').forEach((p) => p.addEventListener('click', (e) => { if (!e.target.closest('.del')) lightbox(imgs[p.dataset.i].url, `${deviceName(r.device)} · photo ${+p.dataset.i + 1}`); }));
  $$('#photos [data-del]').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!(await confirmDialog({ title: 'Delete this photo?', message: 'It will be removed for the customer too.', confirm: 'Delete', danger: true }))) return;
    const im = imgs[b.dataset.del];
    try { await removeRepairImage(im.path); await saveRepair(r.id, { images: imgs.filter((x) => x !== im) }, S.settings); toast('Photo deleted'); } catch (x) { fail(x); }
  }));
  const drop = $('#drop');
  if (drop) {
    const handle = async (files) => {
      files = [...files].filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      const added = [];
      for (const f of files) {
        const tile = document.createElement('div'); tile.className = 'photo'; tile.innerHTML = `<img alt="" src="${URL.createObjectURL(f)}"><div class="bar"><i></i></div>`;
        drop.before(tile);
        try {
          const small = await compressImage(f);
          const res = await uploadRepairImage(r.id, small, (p) => { tile.querySelector('.bar i').style.width = `${p * 100}%`; });
          added.push({ ...res, caption: '', uploadedAt: new Date().toISOString() });
        } catch (x) { tile.remove(); fail(x); }
      }
      if (added.length) {
        const latest = S.repairs.find((x) => x.id === r.id);
        await saveRepair(r.id, { images: [...(latest.images || []), ...added] }, S.settings).then(() => toast(`${added.length} photo${added.length > 1 ? 's' : ''} uploaded`)).catch(fail);
      }
    };
    $('#fileIn').addEventListener('change', (e) => handle(e.target.files));
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => handle(e.dataTransfer.files));
  }

  // ---- problems ----
  $('#addProb')?.addEventListener('click', () => problemModal(r));

  // ---- estimate editor ----
  const markDirty = () => { $('#view').dataset.editing = 'true'; const d = $('#dirty'); if (d) d.hidden = false; drawTotals(); };
  [['lh', 'labourHours'], ['lr', 'labourRate'], ['dc', 'discount'], ['tx', 'taxRate']].forEach(([el, k]) => $(`#${el}`).addEventListener('input', (e) => { draft[k] = Number(e.target.value) || 0; markDirty(); }));
  $('#partPick')?.addEventListener('change', (e) => {
    const p = S.inventory.find((x) => x.id === e.target.value); e.target.value = '';
    if (!p) return;
    const ex = draft.parts.find((x) => x.partId === p.id);
    if (ex) ex.qty += 1; else draft.parts.push({ partId: p.id, name: p.name, qty: 1, unitPrice: Number(p.sellingPrice) || 0, unitCost: Number(p.purchasePrice) || 0 });
    drawParts(true); markDirty();
  });
  $('#customPart')?.addEventListener('click', () => { draft.parts.push({ partId: null, name: '', qty: 1, unitPrice: 0, unitCost: 0 }); drawParts(true); markDirty(); $$('#partsEd .p-name').pop()?.focus(); });
  $('#partsEd').addEventListener('input', (e) => {
    const row = e.target.closest('[data-i]'); if (!row) return;
    const p = draft.parts[row.dataset.i];
    if (e.target.classList.contains('p-name')) p.name = e.target.value;
    if (e.target.classList.contains('p-qty')) p.qty = Math.max(1, Math.round(Number(e.target.value) || 1));
    if (e.target.classList.contains('p-price')) p.unitPrice = Number(e.target.value) || 0;
    if (e.target.classList.contains('p-cost')) p.unitCost = Number(e.target.value) || 0;
    markDirty();
  });
  $('#partsEd').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { draft.parts.splice(+b.dataset.rm, 1); drawParts(true); markDirty(); } });
  $('#saveEst')?.addEventListener('click', (e) => {
    if (draft.parts.some((p) => !p.name.trim())) { toast('Give every item a name.', 'bad'); return; }
    if (draft.parts.some((p) => p.partId && (S.inventory.find((i) => i.id === p.partId)?.qty ?? 0) < p.qty) && !r.stockDeducted) toast('Heads up: some parts exceed current stock.', 'bad');
    busy(e.target, async () => {
      try {
        await saveRepair(r.id, { parts: draft.parts, labourHours: draft.labourHours, labourRate: draft.labourRate, discount: draft.discount, taxRate: draft.taxRate }, S.settings);
        delete $('#view').dataset.editing; toast('Estimate saved');
        if (['estimate_sent', 'awaiting_approval', 'in_progress'].includes(r.status)) toast('The customer sees the updated estimate immediately.');
      } catch (x) { fail(x); }
    });
  });
  drawTotals();

  // ---- notes ----
  $('#notes')?.addEventListener('input', () => { $('#view').dataset.editing = 'true'; });
  $('#saveNotes')?.addEventListener('click', (e) => busy(e.target, () => saveRepair(r.id, { techNotes: $('#notes').value }, S.settings).then(() => { delete $('#view').dataset.editing; toast('Notes saved'); }).catch(fail)));

  // ---- stage actions ----
  $$('[data-stage]').forEach((b) => b.addEventListener('click', () => changeStage(r, b.dataset.stage, b)));
  $('[data-approve]')?.addEventListener('click', (e) => changeStage(r, 'in_progress', e.target, 'Approved by customer (recorded by staff)', { decision: 'approved' }));
  $('[data-reject]')?.addEventListener('click', (e) => changeStage(r, 'rejected', e.target, 'Declined by customer (recorded by staff)', { decision: 'rejected' }));
  $('#forceStage')?.addEventListener('change', (e) => { const v = e.target.value; e.target.value = ''; if (v) changeStage(r, v, null, 'Stage set manually by admin'); });

  // ---- technician ----
  $('#assign')?.addEventListener('change', (e) => {
    const t = technicians().find((x) => x.id === e.target.value);
    saveRepair(r.id, { technicianId: t?.id || null, technicianName: t?.name || '' }, S.settings).then(() => toast(t ? `Assigned to ${t.name}` : 'Unassigned')).catch(fail);
  });

  // ---- device edit ----
  $('#editDev')?.addEventListener('click', () => {
    const d = r.device || {};
    const m = modal({ title: 'Edit device', body: `<div class="form-grid"><div class="field"><label>Brand</label><input class="input" id="e-brand" value="${esc(d.brand)}"></div><div class="field"><label>Model</label><input class="input" id="e-model" value="${esc(d.model)}"></div><div class="field"><label>Colour</label><input class="input" id="e-color" value="${esc(d.color || '')}"></div><div class="field"><label>IMEI</label><input class="input mono" id="e-imei" value="${esc(d.imei || '')}" inputmode="numeric" maxlength="15"></div><div class="field full"><label>Accessories received</label><input class="input" id="e-acc" value="${esc(r.accessories || '')}"></div></div><div class="form-error"></div>`, foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="e-save">Save</button>' });
    $('#e-save', m.root).addEventListener('click', (ev) => {
      const imei = $('#e-imei', m.root).value.replace(/\D/g, '');
      if (imei && !isValidImei(imei)) { $('.form-error', m.root).textContent = 'Invalid IMEI.'; return; }
      const device = { brand: $('#e-brand', m.root).value.trim(), model: $('#e-model', m.root).value.trim(), color: $('#e-color', m.root).value.trim(), imei };
      busy(ev.target, async () => {
        try {
          await saveRepair(r.id, { device, accessories: $('#e-acc', m.root).value.trim() }, S.settings);
          if (r.deviceId) await updateDoc(doc(db, 'devices', r.deviceId), device).catch(() => {});
          m.close(); toast('Device updated');
        } catch (x) { fail(x); }
      });
    });
  });

  // ---- link a customer's own website account to this shop record ----
  $('#linkAcc')?.addEventListener('click', () => {
    const accounts = S.customers.filter((c) => c.uid);
    const m = modal({ title: 'Link website account', body: `<p class="muted">Choose the account the customer created on the website. All of this customer’s repairs will appear in their portal.</p><div class="field" style="margin-top:14px"><label for="la">Customer account</label><input class="input" id="la" list="laList" placeholder="Search name, email or phone" autocomplete="off"><datalist id="laList">${accounts.map((c) => `<option value="${esc(c.name)} · ${esc(c.email)} · ${esc(c.phone || '')}" data-id="${c.id}"></option>`).join('')}</datalist></div><div class="form-error"></div>`, foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="laGo">Link account</button>' });
    $('#laGo', m.root).addEventListener('click', (ev) => {
      const opt = [...$('#laList', m.root).options].find((o) => o.value === $('#la', m.root).value);
      const acc = opt && accounts.find((c) => c.id === opt.dataset.id);
      if (!acc) { $('.form-error', m.root).textContent = 'Pick an account from the list. If it isn’t there, the customer hasn’t signed up yet.'; return; }
      busy(ev.target, async () => {
        try {
          const oldId = r.customerId;
          const linked = S.repairs.filter((x) => x.id === r.id || (oldId && x.customerId === oldId && !x.customerUid));
          for (const x of linked) {
            await saveRepair(x.id, { customerId: acc.id, customerUid: acc.uid, customerName: acc.name, customerPhone: acc.phone || x.customerPhone, customerEmail: acc.email }, S.settings);
            if (x.deviceId) await updateDoc(doc(db, 'devices', x.deviceId), { customerId: acc.id, customerUid: acc.uid }).catch(() => {});
            for (const i of (S.invoices || []).filter((v) => v.repairId === x.id)) await updateDoc(doc(db, 'invoices', i.id), { customerId: acc.id, customerUid: acc.uid });
            for (const p of (S.payments || []).filter((v) => v.repairId === x.id)) await updateDoc(doc(db, 'payments', p.id), { customerId: acc.id, customerUid: acc.uid });
          }
          if (oldId && oldId !== acc.id) await updateDoc(doc(db, 'customers', oldId), { linkedUid: acc.uid }).catch(() => {});
          m.close(); toast(`Linked to ${acc.name}. They can now see ${linked.length} repair${linked.length > 1 ? 's' : ''} in their portal.`);
        } catch (x) { fail(x); }
      });
    });
  });

  // ---- billing ----
  $('#genInv')?.addEventListener('click', (e) => busy(e.target, async () => {
    try {
      if ($('#view').dataset.editing) { toast('Save the estimate first.', 'bad'); return; }
      const iid = await generateInvoice(r.id); toast('Invoice generated'); window.open(`invoice.html?id=${iid}`, '_blank', 'noopener');
    } catch (x) { fail(x); }
  }));
  $('#pay')?.addEventListener('click', () => {
    const m = modal({ title: 'Record payment', body: `<p class="muted">Balance due: <b style="color:var(--ink)">${money(balance)}</b></p><div class="form-grid" style="margin-top:14px"><div class="field"><label for="pa">Amount</label><input class="input" id="pa" type="number" min="1" step="1" value="${balance}"></div><div class="field"><label for="pm">Method</label><select class="select" id="pm"><option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="wallet">Mobile wallet</option></select></div><div class="field full"><label for="pn">Reference / note</label><input class="input" id="pn" maxlength="200"></div></div><div class="form-error"></div>`, foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="paySave">Record payment</button>' });
    $('#paySave', m.root).addEventListener('click', (ev) => {
      const amount = Number($('#pa', m.root).value);
      if (!(amount > 0)) { $('.form-error', m.root).textContent = 'Enter an amount greater than zero.'; return; }
      if (amount > balance + 0.001) { $('.form-error', m.root).textContent = `That’s more than the balance (${money(balance)}).`; return; }
      busy(ev.target, () => recordPayment(r.id, { amount, method: $('#pm', m.root).value, note: $('#pn', m.root).value.trim() }).then(() => { m.close(); toast(`Payment of ${money(amount)} recorded`); }).catch(fail));
    });
  });
}

function drawProblems(r, editable) {
  const probs = r.problems || [];
  $('#probs').innerHTML = probs.length ? probs.map((p, i) => `<div class="problem"><span class="sev ${esc(p.severity)}"></span><div><b>${esc(p.title)}</b>${p.description ? `<p>${esc(p.description)}</p>` : ''}</div><div class="row" style="gap:6px"><span class="pill plain">${esc(SEVERITY[p.severity] || '')}</span>${editable ? `<button class="icon-btn" data-edit-prob="${i}" aria-label="Edit">${icon('edit')}</button><button class="icon-btn" data-del-prob="${i}" aria-label="Remove">${icon('trash')}</button>` : ''}</div></div>`).join('') : '<p class="muted">No problems recorded yet. Add what you find during inspection.</p>';
  $$('[data-edit-prob]').forEach((b) => b.addEventListener('click', () => problemModal(r, +b.dataset.editProb)));
  $$('[data-del-prob]').forEach((b) => b.addEventListener('click', () => saveRepair(r.id, { problems: probs.filter((_, i) => i !== +b.dataset.delProb) }, S.settings).then(() => toast('Problem removed')).catch(fail)));
}
function problemModal(r, idx) {
  const p = idx != null ? r.problems[idx] : { title: '', description: '', severity: 'moderate' };
  const presets = ['Cracked display', 'Touch not responding', 'Battery degraded', 'Charging port faulty', 'Liquid damage', 'Rear camera faulty', 'Speaker not working', 'Microphone faulty', 'Bent frame', 'No power / board fault', 'Face ID / fingerprint fault', 'Software issue'];
  const m = modal({ title: idx != null ? 'Edit problem' : 'Add problem', body: `<div class="form-grid"><div class="field full"><label for="pt">Problem</label><input class="input" id="pt" list="presets" value="${esc(p.title)}" maxlength="120" autofocus><datalist id="presets">${presets.map((x) => `<option>${x}</option>`).join('')}</datalist></div><div class="field full"><label for="pd">Explanation for the customer</label><textarea class="textarea" id="pd" maxlength="600">${esc(p.description)}</textarea></div><div class="field full"><label>Severity</label><div class="seg" id="sv">${Object.entries(SEVERITY).map(([k, l]) => `<button type="button" data-s="${k}" class="${p.severity === k ? 'on' : ''}">${l}</button>`).join('')}</div></div></div><div class="form-error"></div>`, foot: '<button class="btn btn-soft" data-close>Cancel</button><button class="btn" id="ps">Save</button>' });
  let sev = p.severity;
  $$('#sv button', m.root).forEach((b) => b.addEventListener('click', () => { sev = b.dataset.s; $$('#sv button', m.root).forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#ps', m.root).addEventListener('click', (e) => {
    const title = $('#pt', m.root).value.trim();
    if (!title) { $('.form-error', m.root).textContent = 'Describe the problem.'; return; }
    const item = { title, description: $('#pd', m.root).value.trim(), severity: sev };
    const probs = [...(r.problems || [])];
    if (idx != null) probs[idx] = item; else probs.push(item);
    busy(e.target, () => saveRepair(r.id, { problems: probs }, S.settings).then(() => { m.close(); toast('Saved'); }).catch(fail));
  });
}
function drawParts(editable) {
  const el = $('#partsEd');
  if (!draft.parts.length) { el.innerHTML = '<p class="muted" style="margin-bottom:12px">No parts added.</p>'; return; }
  el.innerHTML = `<div class="editor-row t-micro muted" style="margin-bottom:4px"><span>Item</span><span>Qty</span><span class="hide-m">Unit price</span><span class="hide-m">Unit cost</span><span></span></div>${draft.parts.map((p, i) => `<div class="editor-row" data-i="${i}">
    <input class="input p-name" value="${esc(p.name)}" ${editable && !p.partId ? '' : 'readonly'} placeholder="Item name" aria-label="Item name">
    <input class="input p-qty" type="number" min="1" value="${p.qty}" ${editable ? '' : 'disabled'} aria-label="Quantity">
    <input class="input p-price hide-m" type="number" min="0" value="${p.unitPrice}" ${editable ? '' : 'disabled'} aria-label="Unit price">
    <input class="input p-cost hide-m" type="number" min="0" value="${p.unitCost || 0}" ${editable ? '' : 'disabled'} aria-label="Unit cost">
    ${editable ? `<button class="icon-btn" data-rm="${i}" aria-label="Remove item">${icon('x')}</button>` : '<span></span>'}</div>`).join('')}`;
}
function drawTotals() {
  const t = computeTotals(draft, S.settings);
  $('#totals').innerHTML = `<table class="lines"><tr class="sub"><td>Parts</td><td>${money(t.parts)}</td></tr><tr class="sub"><td>Labour</td><td>${money(t.labour)}</td></tr>${t.discount ? `<tr class="sub"><td>Discount</td><td>−${money(t.discount)}</td></tr>` : ''}${t.tax ? `<tr class="sub"><td>Tax (${t.taxRate}%)</td><td>${money(t.tax)}</td></tr>` : ''}<tr class="total"><td>Estimated total</td><td>${money(t.total)}</td></tr>${S.isAdmin ? `<tr class="sub"><td class="t-small">Parts cost · margin</td><td class="t-small">${money(t.partsCost)} · ${money(t.total - t.tax - t.partsCost)}</td></tr>` : ''}</table>`;
}

async function changeStage(r, stage, btn, note = '', approval = null) {
  if ($('#view').dataset.editing) { toast('Save your changes first.', 'bad'); return; }
  if (stage === 'estimate_sent') {
    if (!(r.totals?.total > 0)) { toast('Add parts or labour and save the estimate before sending.', 'bad'); return; }
    if (!(r.problems || []).length) { toast('Record at least one identified problem first.', 'bad'); return; }
    if (!(await confirmDialog({ title: 'Send estimate?', message: `${r.customerName} will see the photos, problems and the ${money(r.totals.total)} estimate${r.customerUid ? ' in their portal' : ' on the tracking page'}.`, confirm: 'Send estimate' }))) return;
    note = note || 'Estimate sent to customer';
  }
  if (stage === 'completed' && !(await confirmDialog({ title: 'Mark repair as Done?', message: r.parts?.some((p) => p.partId) ? 'Parts used in this repair will be deducted from inventory.' : 'The customer will be notified that the device is ready.', confirm: 'Mark as Done' }))) return;
  if (stage === 'delivered') {
    const bal = (r.totals?.total || 0) - (r.amountPaid || 0);
    if (!(await confirmDialog({ title: 'Mark as delivered?', message: bal > 0 ? `There is still ${money(bal)} unpaid on this repair.` : 'The device has been handed back to the customer.', confirm: 'Mark delivered' }))) return;
  }
  const run = async () => {
    try {
      await setRepairStage(r.id, stage, note || `${STATUS_LABEL[stage]}`);
      if (approval) await saveRepair(r.id, { approval: { ...approval, at: new Date(), note: 'Recorded by staff' } }, S.settings);
      toast(`Stage: ${STATUS_LABEL[stage]}`);
    } catch (x) { fail(x); }
  };
  btn ? busy(btn, run) : run();
}
