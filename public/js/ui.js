// Shared UI helpers: formatting, toasts, modals, reveal-on-scroll, nav, transitions.
import { injectIcons, icon } from './icons.js';
export { icon };

injectIcons();

/* ---------- Formatting ---------- */
let currency = localStorage.getItem('sf.currency') || 'PKR';
export function setCurrency(c) { if (c) { currency = c; localStorage.setItem('sf.currency', c); } }
export function money(n, opts = {}) {
  const v = Number(n) || 0;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: opts.decimals ?? 0, minimumFractionDigits: 0 }).format(v);
  } catch { return `${currency} ${v.toFixed(0)}`; }
}
export function compactMoney(n) {
  const v = Number(n) || 0;
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(v); }
  catch { return money(v); }
}
export const toDate = (t) => (t ? (t.toDate ? t.toDate() : t instanceof Date ? t : new Date(t)) : null);
export function fmtDate(t, withTime = false) {
  const d = toDate(t);
  if (!d || isNaN(d)) return '—';
  return d.toLocaleString(undefined, withTime
    ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}
export function relTime(t) {
  const d = toDate(t); if (!d) return '';
  const s = (Date.now() - d.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (Math.abs(s) < 60) return 'just now';
  if (Math.abs(s) < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (Math.abs(s) < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  if (Math.abs(s) < 86400 * 30) return rtf.format(-Math.round(s / 86400), 'day');
  return fmtDate(d);
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';

/* ---------- Toasts ---------- */
let toastHost;
export function toast(message, type = 'good', ms = 3200) {
  if (!toastHost) { toastHost = document.createElement('div'); toastHost.className = 'toasts'; toastHost.setAttribute('role', 'status'); toastHost.setAttribute('aria-live', 'polite'); document.body.append(toastHost); }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(type === 'bad' ? 'alert' : 'checkCircle')}<span>${esc(message)}</span>`;
  toastHost.append(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
}
export function errorText(err) {
  const code = err?.code || '';
  const map = {
    'permission-denied': 'You don’t have permission to do that.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/user-not-found': 'No account found with that email.',
    'auth/email-already-in-use': 'An account with this email already exists.',
    'auth/weak-password': 'Use at least 6 characters for the password.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
    'auth/network-request-failed': 'Network error. Check your connection.',
    'unavailable': 'The service is offline. Check your connection and try again.',
    'functions/not-found': 'Server function is not deployed yet.',
    'functions/internal': 'The server could not complete that request.',
  };
  return map[code] || err?.message?.replace(/^Firebase:\s*/, '').replace(/\s*\(.*\)\.?$/, '') || 'Something went wrong.';
}
export function fail(err) { console.error(err); toast(errorText(err), 'bad', 4800); }

/* ---------- Busy buttons ---------- */
export async function busy(btn, fn) {
  if (!btn) return fn();
  btn.setAttribute('aria-busy', 'true');
  try { return await fn(); } finally { btn.removeAttribute('aria-busy'); }
}

/* ---------- Modal ---------- */
export function modal({ title, body = '', foot = '', wide = false, onOpen } = {}) {
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="close-x" data-close aria-label="Close">${icon('x')}</button></div>
      <div class="modal-body">${body}</div>
      ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
    </div>`;
  const prevFocus = document.activeElement;
  const close = () => {
    back.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => back.remove(), 300);
    document.documentElement.style.overflow = '';
    prevFocus?.focus?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(back);
  document.documentElement.style.overflow = 'hidden';
  // Focus synchronously so a late frame can never steal focus from a field the user is already typing in.
  (back.querySelector('[autofocus]') || back.querySelector('input,select,textarea,button:not(.close-x)'))?.focus({ preventScroll: true });
  requestAnimationFrame(() => back.classList.add('open'));
  const api = { el: back, root: back.querySelector('.modal'), close };
  onOpen?.(api);
  return api;
}

export function confirmDialog({ title, message, confirm = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title,
      body: `<p class="muted">${esc(message)}</p>`,
      foot: `<button class="btn btn-soft" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : ''}" data-ok>${esc(confirm)}</button>`,
    });
    m.root.querySelector('[data-ok]').addEventListener('click', () => { done = true; resolve(true); m.close(); });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); if (!done) resolve(false); } });
    obs.observe(document.body, { childList: true });
  });
}

/* ---------- Reveal on scroll ---------- */
export function initReveal(root = document) {
  const els = $$('.reveal, .reveal-scale', root).filter((e) => !e.classList.contains('in'));
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.08 });
  els.forEach((e) => io.observe(e));
}

/* ---------- Global nav (mobile sheet) ---------- */
export function initNav() {
  const nav = $('.gnav');
  const btn = $('.gnav-toggle');
  if (!nav || !btn) return;
  btn.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    btn.setAttribute('aria-expanded', open);
    document.documentElement.style.overflow = open ? 'hidden' : '';
  });
  $$('.gnav-sheet a').forEach((a) => a.addEventListener('click', () => { nav.classList.remove('open'); document.documentElement.style.overflow = ''; }));
}

/* ---------- Soft page transitions between site pages ---------- */
export function initPageTransitions() {
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.defaultPrevented) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname || !/\.html$|\/$/.test(url.pathname)) return;
    e.preventDefault();
    document.body.classList.add('leaving');
    setTimeout(() => { location.href = url.href; }, 200);
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) document.body.classList.remove('leaving'); });
}

/* ---------- Image file helpers ---------- */
// Downscale photos in the browser before upload (keeps Storage costs and upload time low).
export function compressImage(file, maxSide = 1800, quality = 0.84) {
  return new Promise((resolve) => {
    if (!file.type.startsWith('image/') || file.type === 'image/gif') return resolve(file);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => resolve(b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' }) : file), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

export function lightbox(src, caption = '') {
  const m = modal({ title: caption || 'Inspection photo', wide: true, body: `<img src="${esc(src)}" alt="${esc(caption)}" style="width:100%;border-radius:16px;background:#f5f5f7">` });
  return m;
}

export function downloadCSV(filename, rows) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
