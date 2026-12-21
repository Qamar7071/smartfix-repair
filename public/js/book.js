import { $, $$, icon, esc, busy, errorText, toast } from './ui.js';
import { requireRole } from './auth.js';
import { db } from './firebase.js';
import { doc, collection, writeBatch, serverTimestamp } from '../vendor/firebase.js';
import { isValidImei } from './data.js';

const ISSUES = [['screen', 'Screen'], ['battery', 'Battery'], ['plug', 'Charging'], ['water', 'Liquid damage'], ['camera', 'Camera'], ['speaker', 'Audio'], ['chip', 'Not powering on'], ['gear', 'Software'], ['tag', 'Other']];
$('#issues').innerHTML = ISSUES.map(([ic, l]) => `<label class="chip"><input type="checkbox" value="${esc(l)}"><span>${icon(ic)}${esc(l)}</span></label>`).join('');
const date = $('#date');
date.min = new Date().toISOString().slice(0, 10);
date.value = date.min;

const { user, profile } = await requireRole(['customer']);
$('#phone').value = profile.phone || '';

$('#imei').addEventListener('input', (e) => {
  const v = e.target.value.replace(/\D/g, ''); e.target.value = v;
  $('#imeiHint').textContent = v.length === 15 ? (isValidImei(v) ? '✓ Valid IMEI' : 'This IMEI doesn’t pass the checksum — please re-check.') : '';
});

$('#bookForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget; const err = $('.form-error', f); err.textContent = '';
  let ok = true;
  $$('input[required],textarea[required]', f).forEach((i) => { const v = i.checkValidity(); i.setAttribute('aria-invalid', String(!v)); if (!v) ok = false; });
  const imei = $('#imei').value;
  if (imei && !isValidImei(imei)) { ok = false; $('#imei').setAttribute('aria-invalid', 'true'); }
  if (!ok) { err.textContent = 'Please complete the highlighted fields.'; return; }
  busy($('button.btn', f), async () => {
    try {
      const batch = writeBatch(db);
      const device = { brand: $('#brand').value.trim(), model: $('#model').value.trim(), color: $('#color').value.trim(), imei };
      const dref = doc(collection(db, 'devices'));
      batch.set(dref, { ...device, customerUid: user.uid, customerId: user.uid, createdAt: serverTimestamp() });
      batch.set(doc(collection(db, 'bookings')), {
        customerUid: user.uid, customerName: profile.name || '', phone: $('#phone').value.trim(), email: profile.email || user.email,
        brand: device.brand, model: device.model, color: device.color, imei, deviceId: dref.id,
        categories: $$('#issues input:checked').map((i) => i.value), issue: $('#issue').value.trim(),
        preferredDate: date.value, status: 'pending', createdAt: serverTimestamp(),
      });
      await batch.commit();
      f.hidden = true; $('#done').hidden = false; scrollTo({ top: 0, behavior: 'smooth' });
      toast('Repair request sent');
    } catch (e2) { err.textContent = errorText(e2); }
  });
});
