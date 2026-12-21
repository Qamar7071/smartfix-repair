import { $, $$, toast, errorText, busy } from './ui.js';
import { signIn, registerCustomer, resetPassword, currentUser, getProfile, homeFor } from './auth.js';
import { usingEmulators } from './firebase.js';

const params = new URLSearchParams(location.search);
const next = params.get('next');
const safeNext = next && /^[a-z]+\.html([?#].*)?$/i.test(next) ? next : null;

function setMode(mode) {
  $$('[data-mode]').forEach((el) => { el.hidden = el.dataset.mode !== mode; });
  const first = $(`[data-mode="${mode}"] input`); first?.focus();
  document.title = `${{ signin: 'Sign in', signup: 'Create account', reset: 'Reset password' }[mode]} — SmartFix`;
  history.replaceState(null, '', mode === 'signin' ? location.pathname + (next ? `?next=${encodeURIComponent(next)}` : '') : `?mode=${mode}${next ? `&next=${encodeURIComponent(next)}` : ''}`);
}
$$('[data-go]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.go)));
setMode(['signup', 'reset'].includes(params.get('mode')) ? params.get('mode') : 'signin');

$$('[data-toggle-pw]').forEach((b) => b.addEventListener('click', () => {
  const i = b.previousElementSibling; const show = i.type === 'password';
  i.type = show ? 'text' : 'password'; b.textContent = show ? 'Hide' : 'Show';
}));

const go = (role) => { location.href = safeNext && (role !== 'customer' || !safeNext.startsWith('admin')) ? safeNext : homeFor(role); };

// Already signed in? Skip the form.
currentUser().then(async (u) => { if (u) { const p = await getProfile(u.uid).catch(() => null); if (p) go(p.role); } });

function validate(form) {
  let ok = true;
  $$('input', form).forEach((i) => { const v = i.checkValidity(); i.setAttribute('aria-invalid', String(!v)); if (!v && ok) { ok = false; i.focus(); } });
  if (!ok) $('.form-error', form).textContent = 'Please check the highlighted fields.';
  return ok;
}

$('#signinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget; $('.form-error', f).textContent = '';
  if (!validate(f)) return;
  busy($('button.btn', f), async () => {
    try {
      const { profile } = await signIn($('#si-email').value, $('#si-pw').value);
      if (!profile) throw new Error('Your account profile is missing. Please contact the shop.');
      if (profile.active === false) throw new Error('This account has been disabled.');
      go(profile.role);
    } catch (err) { $('.form-error', f).textContent = errorText(err); }
  });
});

$('#signupForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget; $('.form-error', f).textContent = '';
  if (!validate(f)) return;
  busy($('button.btn', f), async () => {
    try {
      await registerCustomer({ name: $('#su-name').value, phone: $('#su-phone').value, email: $('#su-email').value, password: $('#su-pw').value });
      toast('Welcome to SmartFix');
      go('customer');
    } catch (err) { $('.form-error', f).textContent = errorText(err); }
  });
});

$('#resetForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget; $('.form-error', f).textContent = '';
  if (!validate(f)) return;
  busy($('button.btn', f), async () => {
    try { await resetPassword($('#rs-email').value); toast('If that email has an account, a reset link is on its way.'); setMode('signin'); }
    catch (err) { $('.form-error', f).textContent = errorText(err); }
  });
});

if (usingEmulators) {
  const n = $('#emuNote'); n.hidden = false;
  n.innerHTML = '<b>Local demo (Firebase Emulator).</b><br>Admin: admin@smartfix.test · Technician: tech@smartfix.test · Customer: ayesha@example.com — password <span class="mono">Demo@12345</span>';
}
