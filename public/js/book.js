import { $, $$, icon, esc, busy, errorText, toast } from './ui.js';
import { requireRole } from './auth.js';
import { db } from './firebase.js';
import { doc, collection, writeBatch, serverTimestamp } from '../vendor/firebase.js';
import { isValidImei } from './data.js';

const ISSUES = [['screen', 'Screen'], ['battery', 'Battery'], ['plug', 'Charging'], ['water', 'Liquid damage'], ['camera', 'Camera'], ['speaker', 'Audio'], ['chip', 'Not powering on'], ['gear', 'Software'], ['tag', 'Other']];
$('#issues').innerHTML = ISSUES.map(([ic, l]) => `<label class="chip"><input type="checkbox" value="${esc(l)}"><span>${icon(ic)}${esc(l)}</span></label>`).join('');
const date = $('#date');
const now = new Date();
date.min = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
date.value = date.min;

const { user, profile } = await requireRole(['customer']);
$('#phone').value = profile.phone || '';

$('#imei').addEventListener('input', (e) => {
  const v = e.target.value.replace(/\D/g, ''); e.target.value = v;
  $('#imeiHint').textContent = v.length === 15 ? (isValidImei(v) ? '✓ Valid IMEI' : 'This IMEI doesn’t pass the checksum — please re-check.') : '';
});

$('#bookForm').addEventListener('input', (e) => { if (e.target.getAttribute('aria-invalid') === 'true' && e.target.checkValidity()) e.target.setAttribute('aria-invalid', 'false'); });
$('#bookForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget; const err = $('.form-error', f); err.textContent = '';
  // Name every problem and take the user to the first one (it may be far above this button).
  const LABEL = { brand: 'Brand', model: 'Model', issue: 'Describe the problem', date: 'Preferred date', phone: 'Contact number', imei: 'IMEI' };
  const bad = [];
  $$('input[required],textarea[required]', f).forEach((i) => { i.value = i.value.trim(); const v = i.checkValidity(); i.setAttribute('aria-invalid', String(!v)); if (!v) bad.push(i); });
  const imeiEl = $('#imei');
  const imei = imeiEl.value;
  if (imei && !isValidImei(imei)) { imeiEl.setAttribute('aria-invalid', 'true'); bad.push(imeiEl); } else imeiEl.setAttribute('aria-invalid', 'false');
  if (bad.length) {
    const names = bad.map((i) => LABEL[i.id] || i.id);
    err.textContent = bad.includes(imeiEl) && imei
      ? `Please check: ${names.join(', ')}. The IMEI must be 15 digits (dial *#06#) — or leave it empty.`
      : `Please fill in: ${names.join(', ')}.`;
    bad[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    bad[0].focus({ preventScroll: true });
    return;
  }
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
