// Reusable rendered pieces: progress timeline, estimate lines, problems, photos.
import { STAGES, stageIndex, SEVERITY } from './data.js';
import { esc, icon, fmtDate, money, toDate } from './ui.js';

/** Horizontal (vertical on phones) six-stage timeline with timestamps. */
export function timelineHTML(r) {
  const rejected = r.status === 'rejected' || r.status === 'cancelled';
  const cur = rejected ? stageIndex('awaiting_approval') : stageIndex(r.status);
  const when = {};
  (r.timeline || []).forEach((t) => { when[t.stage] = t.at; });
  const steps = STAGES.map((s, i) => {
    const state = i < cur || (i === cur && (r.status === 'delivered')) ? 'done' : i === cur ? 'now' : '';
    const ic = rejected && i === cur ? 'xCircle' : state === 'done' ? 'check' : s.icon;
    const label = rejected && i === cur ? 'Estimate Declined' : s.label;
    return `<div class="htl-step ${state}" style="--d:${i * 0.12}s"><span class="htl-dot">${icon(ic)}</span><b>${esc(label)}</b><time>${when[s.key] ? esc(fmtDate(when[s.key], true)) : (state ? '' : 'Pending')}</time></div>`;
  }).join('');
  const pct = cur <= 0 ? 0 : (cur / (STAGES.length - 1)) * 100;
  return `<div class="htl ${rejected ? 'bad' : ''}" data-pct="${pct}"><span class="htl-fill"></span>${steps}</div>`;
}
/** Call after inserting timeline HTML to animate the fill. */
export function animateTimeline(root) {
  root.querySelectorAll('.htl').forEach((t) => {
    const f = t.querySelector('.htl-fill');
    const pct = Number(t.dataset.pct) || 0;
    requestAnimationFrame(() => setTimeout(() => {
      const vertical = matchMedia('(max-width: 700px)').matches;
      if (vertical) f.style.height = `calc((100% - 40px) * ${pct / 100})`;
      else f.style.width = `calc((100% - 100% / 6) * ${pct / 100})`;
    }, 60));
  });
}

/** Activity log (newest first) — every timeline entry with its note. */
export function activityHTML(r) {
  const items = [...(r.timeline || [])].sort((a, b) => toDate(b.at) - toDate(a.at));
  if (!items.length) return '<p class="muted">No activity yet.</p>';
  const label = Object.fromEntries(STAGES.map((s) => [s.key, s.label]));
  label.rejected = 'Estimate Declined';
  return `<div class="list">${items.map((t) => `<div class="list-item"><span class="li-icon">${icon(STAGES.find((s) => s.key === t.stage)?.icon || 'xCircle')}</span><div class="li-main"><div class="li-title">${esc(label[t.stage] || t.stage)}</div><div class="li-sub">${esc(t.note || '')}</div></div><div class="li-end t-small muted">${esc(fmtDate(t.at, true))}</div></div>`).join('')}</div>`;
}

export function problemsHTML(problems = []) {
  if (!problems.length) return '<p class="muted">No problems recorded yet.</p>';
  return problems.map((p) => `<div class="problem"><span class="sev ${esc(p.severity || 'moderate')}"></span><div><b>${esc(p.title)}</b>${p.description ? `<p>${esc(p.description)}</p>` : ''}</div><span class="pill plain">${esc(SEVERITY[p.severity] || 'Moderate')}</span></div>`).join('');
}

export function estimateLinesHTML(r) {
  const t = r.totals || {};
  const rows = (r.parts || []).map((p) => `<tr><td>${esc(p.name)}${p.qty > 1 ? ` <span class="muted">× ${p.qty}</span>` : ''}</td><td>${money(p.qty * p.unitPrice)}</td></tr>`).join('');
  return `<table class="lines">${rows}
    <tr><td>Labour${r.labourHours ? ` <span class="muted">· ${esc(r.labourHours)} h</span>` : ''}</td><td>${money(t.labour)}</td></tr>
    ${t.discount ? `<tr class="sub"><td>Discount</td><td>−${money(t.discount)}</td></tr>` : ''}
    ${t.tax ? `<tr class="sub"><td>Tax (${esc(t.taxRate)}%)</td><td>${money(t.tax)}</td></tr>` : ''}
    <tr class="total"><td>Total</td><td>${money(t.total)}</td></tr></table>`;
}

export function photosHTML(images = [], { deletable = false } = {}) {
  return images.map((im, i) => `<div class="photo" data-i="${i}" tabindex="0" role="button" aria-label="Open photo ${i + 1}"><img src="${esc(im.url)}" alt="${esc(im.caption || `Inspection photo ${i + 1}`)}" loading="lazy">${deletable ? `<button class="del" data-del="${i}" aria-label="Delete photo">${icon('trash')}</button>` : ''}</div>`).join('');
}

export function emptyHTML(ic, title, text, action = '') {
  return `<div class="empty"><div class="e-icon">${icon(ic)}</div><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
}

export const deviceName = (d = {}) => [d.brand, d.model].filter(Boolean).join(' ') || 'Device';
