import { $, esc, icon, money, fmtDate, relTime, lightbox, initPageTransitions } from './ui.js';
import { db, auth } from './firebase.js';
import { doc, getDoc, onSnapshot, onAuthStateChanged } from '../vendor/firebase.js';
import { normaliseCode, STATUS_LABEL, STAGES, statusPill } from './data.js';
import { timelineHTML, animateTimeline, problemsHTML, photosHTML, deviceName, emptyHTML } from './components.js';
import { getProfile, homeFor, currentUser } from './auth.js';
import { loadSettings } from './data.js';
import { setCurrency } from './ui.js';

initPageTransitions();
const out = $('#result');
let unsub = null;
let user = null;

loadSettings().then((s) => setCurrency(s.currency));
const ready = currentUser().then((u) => { user = u; });
onAuthStateChanged(auth, async (u) => {
  user = u;
  if (u) { const p = await getProfile(u.uid).catch(() => null); const a = $('[data-auth-link]'); if (p && a) { a.textContent = p.role === 'customer' ? 'My Repairs' : 'Dashboard'; a.href = homeFor(p.role); } }
});

function skeleton() {
  out.innerHTML = `<div class="card"><div class="res-head"><div class="res-icon skel"></div><div><div class="skel skel-line" style="width:40%;height:28px"></div><div class="skel skel-line" style="width:25%"></div></div></div><div class="skel skel-block" style="margin-top:24px;height:90px"></div></div>`;
}

function render(t) {
  const stage = STAGES.find((s) => s.key === t.status);
  const isOwner = user && t.ownerUid === user.uid;
  out.innerHTML = `
    <div class="card">
      <div class="res-head">
        <div class="res-icon">${icon('phone')}</div>
        <div><div class="t-micro muted mono">${esc(t.code)}</div><h2>${esc(deviceName(t.device))}</h2>
          <div class="status-big">${esc(stage?.blurb || (t.status === 'rejected' ? 'The estimate was declined. Please collect your device or contact us.' : ''))}</div></div>
        <div style="display:grid;gap:8px;justify-items:end">${statusPill(t.status)}<span class="live">Live</span></div>
      </div>
      <div class="stat-row">
        <div><span>Current status</span><b>${esc(STATUS_LABEL[t.status] || t.status)}</b></div>
        <div><span>Estimated cost</span><b>${t.estimateTotal != null && t.status !== 'inspection' ? money(t.estimateTotal) : 'After inspection'}</b></div>
        <div><span>Last update</span><b>${esc(relTime(t.timeline?.[t.timeline.length - 1]?.at) || '—')}</b></div>
      </div>
    </div>
    <div class="card"><div class="card-head"><h3>Repair progress</h3>${t.technicianName ? `<span class="right t-small muted">Technician · <b style="color:var(--ink)">${esc(t.technicianName)}</b></span>` : ''}</div>${timelineHTML(t)}</div>
    <div id="ownerExtra"></div>
    ${!isOwner ? `<div class="card"><div class="banner">${icon('lock')}<span>Inspection photos and full estimate details are private. ${user ? 'This repair is not linked to your account.' : 'Sign in to see them.'}</span>${user ? '' : `<a class="btn btn-sm" href="login.html?next=${encodeURIComponent(`track.html?code=${t.code}`)}">Sign in</a>`}</div></div>` : ''}`;
  animateTimeline(out);
  if (isOwner) loadOwnerExtras(t);
}

async function loadOwnerExtras(t) {
  try {
    const s = await getDoc(doc(db, 'repairs', t.repairId));
    if (!s.exists()) return;
    const r = s.data();
    const box = $('#ownerExtra');
    box.innerHTML = `<div class="grid g-2" style="margin-top:20px">
      <div class="card" style="margin:0"><div class="card-head"><h3>Inspection photos</h3></div>${r.images?.length ? `<div class="photos">${photosHTML(r.images)}</div>` : '<p class="muted">No photos yet.</p>'}</div>
      <div class="card" style="margin:0"><div class="card-head"><h3>Identified problems</h3></div>${problemsHTML(r.problems)}</div></div>
      ${['estimate_sent', 'awaiting_approval'].includes(r.status) ? `<div class="card"><div class="banner warn">${icon('clock')}<span>Your estimate is waiting for your decision.</span><a class="btn btn-sm" href="portal.html#repair/${esc(t.repairId)}">Review estimate</a></div></div>` : `<p style="text-align:center;margin-top:20px"><a class="link-arrow" href="portal.html#repair/${esc(t.repairId)}">Open in your portal</a></p>`}`;
    box.querySelectorAll('.photo').forEach((p) => p.addEventListener('click', () => lightbox(r.images[p.dataset.i].url, r.images[p.dataset.i].caption)));
  } catch (e) { console.warn(e); }
}

async function track(raw) {
  const code = normaliseCode(raw);
  if (!code) return;
  await ready;
  $('#code').value = code;
  history.replaceState(null, '', `?code=${encodeURIComponent(code)}`);
  unsub?.();
  skeleton();
  unsub = onSnapshot(doc(db, 'tracking', code), (s) => {
    if (!s.exists()) { out.innerHTML = `<div class="card">${emptyHTML('search', 'No repair found', `We couldn’t find a repair with ID ${code}. Check the ID on your receipt and try again.`)}</div>`; return; }
    render(s.data());
  }, () => { out.innerHTML = `<div class="card">${emptyHTML('alert', 'Can’t reach the server', 'Check your connection and try again.')}</div>`; });
}

$('#trackForm').addEventListener('submit', (e) => { e.preventDefault(); track($('#code').value); });
const initial = new URLSearchParams(location.search).get('code');
if (initial) track(initial); else $('#code').focus();
