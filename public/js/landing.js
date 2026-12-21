import { $, $$, initReveal, initNav, initPageTransitions, esc } from './ui.js';

initNav();
initReveal();
initPageTransitions();
$('#yr').textContent = new Date().getFullYear();

/* Hero: the photo settles from 92% to full width as you scroll, with a slow zoom-out. */
const frame = $('#heroFrame');
const techImg = $('#techHero img');
const tl = $('#vtimeline');
const items = tl ? $$('li', tl) : [];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let ticking = false;

function onScroll() {
  ticking = false;
  const vh = innerHeight;
  if (frame && !reduce) {
    const r = frame.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.9)));
    frame.style.setProperty('--hs', (0.92 + 0.08 * p).toFixed(4));
    frame.style.setProperty('--hz', (1.08 - 0.08 * p).toFixed(4));
  }
  if (techImg && !reduce) {
    const r = techImg.parentElement.getBoundingClientRect();
    const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / vh));
    techImg.style.setProperty('--py', `${(p * 28).toFixed(1)}px`);
  }
  if (tl) {
    // Timeline fills as it passes the middle of the viewport.
    const r = tl.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (vh * 0.62 - r.top) / r.height));
    tl.style.setProperty('--tp', p.toFixed(3));
    const lit = Math.round(p * (items.length - 1) + 0.25);
    items.forEach((li, i) => li.classList.toggle('on', i <= lit && p > 0));
    const bar = $('#miniBar i');
    if (bar) bar.style.setProperty('--p', `${Math.round(Math.min(1, p * 1.2) * 66)}%`);
  }
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
addEventListener('resize', onScroll);
onScroll();

/* Service gallery arrows */
const gal = $('#gallery');
const prev = $('[data-gal="-1"]');
const next = $('[data-gal="1"]');
function galState() {
  prev.disabled = gal.scrollLeft < 8;
  next.disabled = gal.scrollLeft + gal.clientWidth > gal.scrollWidth - 8;
}
$$('[data-gal]').forEach((b) => b.addEventListener('click', () => {
  const card = gal.querySelector('.g-card');
  gal.scrollBy({ left: (card.offsetWidth + 20) * Number(b.dataset.gal), behavior: 'smooth' });
}));
gal.addEventListener('scroll', galState, { passive: true });
galState();

/* Photo credits */
fetch('img/credits.json').then((r) => r.json()).then((list) => {
  $('#credits').innerHTML = list.map((c) => `<li>${esc(c.name.replace(/-/g, ' '))} — <a href="${esc(c.source)}" rel="noopener">${esc(c.source.replace('https://', ''))}</a></li>`).join('');
}).catch(() => {});

/* Firebase is loaded after first paint so the hero renders instantly. */
(async () => {
  try {
    const [{ auth, db }, fb, { homeFor, getProfile }] = await Promise.all([
      import('./firebase.js'), import('../vendor/firebase.js'), import('./auth.js'),
    ]);
    fb.onAuthStateChanged(auth, async (user) => {
      if (!user) return;
      const profile = await getProfile(user.uid).catch(() => null);
      const home = homeFor(profile?.role);
      $$('[data-auth-link]').forEach((a) => { a.textContent = profile?.role === 'customer' ? 'My Repairs' : 'Dashboard'; a.href = home; });
      const start = $('[data-start]'); if (start) start.href = home;
    });
    const s = await fb.getDoc(fb.doc(db, 'settings', 'shop'));
    if (s.exists()) {
      const d = s.data();
      $('#shopContact').innerHTML = [d.shopName && `<li>${esc(d.shopName)}</li>`, d.address && `<li>${esc(d.address)}</li>`, d.phone && `<li><a href="tel:${esc(d.phone)}">${esc(d.phone)}</a></li>`, d.email && `<li><a href="mailto:${esc(d.email)}">${esc(d.email)}</a></li>`].filter(Boolean).join('');
    }
  } catch (e) { console.warn('Firebase unavailable', e); }
})();
