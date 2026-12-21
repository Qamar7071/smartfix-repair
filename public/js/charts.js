// Lightweight SVG charts (no library). Thin marks, recessive grid, hover tooltips.
import { esc } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const niceMax = (v) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};
const smooth = (pts) => pts.map((p, i) => {
  if (!i) return `M${p[0]},${p[1]}`;
  const [x0, y0] = pts[i - 1];
  const cx = (x0 + p[0]) / 2;
  return `C${cx},${y0} ${cx},${p[1]} ${p[0]},${p[1]}`;
}).join('');

/**
 * Multi-series line/area chart with crosshair tooltip.
 * series: [{ name, color, values: number[], area?: boolean }]
 */
export function lineChart(el, { labels, series, format = (v) => v, height = 260 }) {
  const W = Math.max(320, el.clientWidth || 640);
  const H = height;
  const m = { t: 16, r: 12, b: 28, l: 56 };
  const iw = W - m.l - m.r; const ih = H - m.t - m.b;
  const max = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const x = (i) => m.l + (labels.length === 1 ? iw / 2 : (i * iw) / (labels.length - 1));
  const y = (v) => m.t + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const uid = Math.random().toString(36).slice(2, 7);

  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map((s) => s.name).join(' and '))} by month">
    <defs>${series.map((s, k) => `<linearGradient id="g${uid}${k}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".22"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`).join('')}</defs>
    <g class="axis">${ticks.map((t) => `<line class="gridline" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 10}" y="${y(t) + 4}" text-anchor="end">${esc(format(t, true))}</text>`).join('')}
    ${labels.map((l, i) => (labels.length > 8 && i % 2 && i !== labels.length - 1 ? '' : `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${esc(l)}</text>`)).join('')}</g>`;
  series.forEach((s, k) => {
    const pts = s.values.map((v, i) => [x(i), y(v)]);
    const d = smooth(pts);
    if (s.area) svg += `<path d="${d} L${x(labels.length - 1)},${y(0)} L${x(0)},${y(0)} Z" fill="url(#g${uid}${k})"/>`;
    svg += `<path class="ln" d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" pathLength="1" style="stroke-dasharray:1;stroke-dashoffset:1;transition:stroke-dashoffset 1.6s cubic-bezier(.16,1,.3,1) ${k * 0.15}s"/>`;
  });
  svg += `<line class="xh" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" stroke="#86868b" stroke-width="1" stroke-dasharray="3 3" opacity="0"/>`;
  series.forEach((s, k) => { svg += `<circle class="dot" data-k="${k}" r="5" fill="${s.color}" stroke="#fff" stroke-width="2" opacity="0"/>`; });
  svg += `<rect class="hit" x="${m.l}" y="${m.t}" width="${iw}" height="${ih}" fill="transparent"/></svg>`;
  el.classList.add('chart');
  el.innerHTML = `${svg}<div class="tip"></div>`;
  requestAnimationFrame(() => el.querySelectorAll('.ln').forEach((p) => { p.style.strokeDashoffset = 0; }));

  const s = el.querySelector('svg'); const tip = el.querySelector('.tip'); const xh = s.querySelector('.xh');
  const dots = [...s.querySelectorAll('.dot')];
  const show = (evt) => {
    const r = s.getBoundingClientRect();
    const px = ((evt.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(labels.length - 1, Math.round(((px - m.l) / iw) * (labels.length - 1))));
    xh.setAttribute('x1', x(i)); xh.setAttribute('x2', x(i)); xh.setAttribute('opacity', 1);
    dots.forEach((d, k) => { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(series[k].values[i])); d.setAttribute('opacity', 1); });
    tip.innerHTML = `<b>${esc(labels[i])}</b><br>${series.map((se) => `<span class="sw" style="background:${se.color}"></span>${esc(se.name)}: <b>${esc(format(se.values[i]))}</b>`).join('<br>')}`;
    tip.style.left = `${(x(i) / W) * 100}%`;
    tip.style.top = `${(Math.min(...series.map((se) => y(se.values[i]))) / H) * 100}%`;
    tip.classList.add('show');
  };
  const hide = () => { tip.classList.remove('show'); xh.setAttribute('opacity', 0); dots.forEach((d) => d.setAttribute('opacity', 0)); };
  const hit = s.querySelector('.hit');
  hit.addEventListener('pointermove', show);
  hit.addEventListener('pointerleave', hide);
}

/** Tiny sparkline for KPI tiles. */
export function sparkline(values, color = '#2997ff') {
  const W = 200; const H = 64;
  const max = Math.max(1, ...values); const min = Math.min(0, ...values);
  const pts = values.map((v, i) => [(i * W) / Math.max(1, values.length - 1), H - 4 - ((v - min) / (max - min || 1)) * (H - 8)]);
  const d = smooth(pts);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="spk" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${W},${H} L0,${H} Z" fill="url(#spk)"/><path d="${d}" fill="none" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

/** Progress ring: value 0..1. */
export function ring(value, { label = '', sub = '', color = '#0071e3', size = 168 } = {}) {
  const r = 70; const c = 2 * Math.PI * r;
  const id = `r${Math.random().toString(36).slice(2, 7)}`;
  setTimeout(() => { const el = document.getElementById(id); if (el) el.style.strokeDasharray = `${c * Math.max(0, Math.min(1, value))} ${c}`; }, 60);
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 168 168"><circle cx="84" cy="84" r="${r}" fill="none" stroke="#f0f0f3" stroke-width="12"/><circle id="${id}" cx="84" cy="84" r="${r}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" style="stroke-dasharray:0 ${c}"/></svg><div class="center"><div><b>${esc(label)}</b><span>${esc(sub)}</span></div></div></div>`;
}

/** Horizontal bars with labels and values (single hue: magnitude). */
export function hbars(el, rows, { color = 'var(--series-1)', format = (v) => v } = {}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  el.innerHTML = `<div class="hbar">${rows.map((r) => `<div class="hbar-row" title="${esc(r.label)}: ${esc(format(r.value))}"><span>${esc(r.label)}</span><div class="hbar-track"><i data-w="${(r.value / max) * 100}" style="background:${r.color || color}"></i></div><span class="n">${esc(format(r.value))}</span></div>`).join('')}</div>`;
  requestAnimationFrame(() => setTimeout(() => el.querySelectorAll('i[data-w]').forEach((i) => { i.style.width = `${i.dataset.w}%`; }), 30));
}
