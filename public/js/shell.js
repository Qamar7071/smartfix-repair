// App shell: sidebar navigation, mobile drawer and a tiny hash router.
import { $, $$, icon, esc, initials } from './ui.js';
import { logout } from './auth.js';

export function initShell({ nav, profile }) {
  $('#meName').textContent = profile.name || profile.email;
  $('#meAvatar').textContent = initials(profile.name || profile.email);
  $('#sideNav').innerHTML = nav.map((n) => (n.label
    ? `<div class="side-label">${esc(n.label)}</div>`
    : `<a href="#${n.route}" data-route="${n.route}">${icon(n.icon)}<span>${esc(n.title)}</span><span class="count" data-count="${n.route}" hidden></span></a>`)).join('');
  const side = $('#side');
  $('#menuBtn').addEventListener('click', () => side.classList.add('open'));
  $('#scrim').addEventListener('click', () => side.classList.remove('open'));
  $('#sideNav').addEventListener('click', (e) => { if (e.target.closest('a')) side.classList.remove('open'); });
  $('#logout').addEventListener('click', logout);
}

export function setBadge(route, n, tone = '') {
  const b = $(`[data-count="${route}"]`);
  if (!b) return;
  b.hidden = !n; b.textContent = n; b.className = `count ${tone}`;
}

export function setHeader(title, sub = '', actions = '') {
  $('#title').textContent = title;
  $('#subtitle').textContent = sub;
  $('#actions').innerHTML = actions;
  document.title = `${title} — SmartFix`;
}

/** routes: { name: (arg) => void } ; hash format #name/arg */
export function startRouter(routes, fallback) {
  const run = () => {
    const [name, ...rest] = location.hash.replace(/^#/, '').split('/');
    const key = routes[name] ? name : fallback;
    $$('#sideNav a').forEach((a) => a.classList.toggle('active', a.dataset.route === key || (key === 'repair' && a.dataset.route === 'repairs') || (key === 'customer' && a.dataset.route === 'customers')));
    const view = $('#view');
    view.classList.remove('view'); void view.offsetWidth; view.classList.add('view');
    window.scrollTo({ top: 0 });
    routes[key](decodeURIComponent(rest.join('/')));
  };
  addEventListener('hashchange', run);
  run();
  return run;
}
