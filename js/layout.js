import { getProfile, signOut } from './auth.js';
import { isConfigured } from './supabase-client.js';
import { esc, rootUrl, confirmDialog, toast, initials } from './utils.js';
import { icon } from './icons.js';

const ALL = ['guest', 'student', 'lecturer', 'admin'];
const PUBLIC_LINKS = [
  { href: 'index.html', label: 'Home', icon: 'home', key: 'home', roles: ALL },
  { href: 'navigation.html', label: 'Find a route', icon: 'route', key: 'navigation', roles: ALL },
  { href: 'scan-qr.html', label: 'Scan QR / set location', icon: 'qr', key: 'scan', roles: ALL },
  { href: 'schedule.html', label: 'My schedule', icon: 'calendar', key: 'schedule', roles: ['lecturer'] },
  { href: 'issue-report.html', label: 'Report a location issue', icon: 'alert', key: 'issue', roles: ['lecturer'] },
  { href: 'profile.html', label: 'My profile', icon: 'user', key: 'profile', roles: ['student', 'lecturer', 'admin'] },
  { href: 'admin/dashboard.html', label: 'Admin dashboard', icon: 'chart', key: 'admin', roles: ['admin'] },
];
const ADMIN_LINKS = [
  { href: 'admin/dashboard.html', label: 'Dashboard', icon: 'chart', key: 'dashboard' },
  { href: 'admin/issue-reports.html', label: 'Issue reports', icon: 'alert', key: 'issue-reports' },
  { href: 'admin/locations.html', label: 'Locations', icon: 'building', key: 'locations' },
  { href: 'admin/floors.html', label: 'Floors', icon: 'layers', key: 'floors' },
  { href: 'admin/route-nodes.html', label: 'Route nodes', icon: 'node', key: 'route-nodes' },
  { href: 'admin/route-edges.html', label: 'Route connections', icon: 'link', key: 'route-edges' },
  { href: 'admin/qr-checkpoints.html', label: 'QR checkpoints', icon: 'qr', key: 'qr-checkpoints' },
  { href: 'admin/staff-members.html', label: 'Staff directory', icon: 'users', key: 'staff-members' },
  { href: 'admin/users.html', label: 'Users & roles', icon: 'user', key: 'users' },
  { href: 'admin/usage-reports.html', label: 'Usage reports', icon: 'chart', key: 'usage-reports' },
  { href: 'navigation.html', label: 'Public navigation', icon: 'route', key: 'public' },
];
export const ROLE_LABEL = { guest: 'Guest', student: 'Student', lecturer: 'Lecturer', admin: 'Admin' };

export async function confirmLogout() {
  const ok = await confirmDialog({ title: 'Log out', message: 'Are you sure you want to log out?', confirmText: 'Log out', danger: true });
  if (!ok) return;
  await signOut();
  location.href = rootUrl('index.html');
}

export async function initLayout({ active = '', admin = false } = {}) {
  document.querySelectorAll('[data-icon]').forEach((n) => { n.outerHTML = icon(n.dataset.icon); });
  let profile = null;
  if (isConfigured) { try { profile = await getProfile(); } catch (e) { console.error(e); toast('Could not load your account. Some features may be unavailable.', 'error'); } }
  const role = profile?.role ?? 'guest';
  const links = admin ? ADMIN_LINKS : PUBLIC_LINKS.filter((l) => l.roles.includes(role));
  document.body.classList.toggle('layout-admin', admin);
  if (admin && localStorage.getItem('wf_sidebar') === '0') document.body.classList.add('sidebar-collapsed');

  const first = profile ? esc(profile.full_name.split(' ')[0]) : '';
  document.getElementById('app-header').innerHTML = `
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="topbar glass-solid">
    <button type="button" class="icon-btn" id="menuBtn" aria-label="Open menu" aria-controls="wf-drawer" aria-expanded="false">${icon('menu')}</button>
    <a class="brand" href="${rootUrl(admin ? 'admin/dashboard.html' : 'index.html')}"><span class="brand-mark">${icon('nav')}</span><span class="brand-text">FTMK <b>WayFinder</b>${admin ? '<small>Admin</small>' : ''}</span></a>
    <div class="topbar-right">${profile
      ? `<a class="account-chip" href="${rootUrl('profile.html')}" aria-label="My profile"><span class="avatar">${esc(initials(profile.full_name))}</span><span class="d-none d-sm-inline">${first}</span><span class="role-badge role-${role}">${ROLE_LABEL[role]}</span></a>`
      : `<a class="btn-wf btn-sm-wf btn-primary-wf" href="${rootUrl('login.html')}">${icon('login')}<span>Log in</span></a>`}</div>
  </header>
  <div class="drawer-backdrop" id="drawerBackdrop" hidden></div>
  <nav class="drawer" id="wf-drawer" aria-label="Main menu">
    <div class="drawer-head"><span class="brand-text light">FTMK <b>WayFinder</b></span><button type="button" class="icon-btn light" id="drawerClose" aria-label="Close menu">${icon('x')}</button></div>
    <ul class="drawer-links">${links.map((l) => `<li><a href="${rootUrl(l.href)}" class="${l.key === active ? 'active' : ''}" ${l.key === active ? 'aria-current="page"' : ''}>${icon(l.icon)}<span>${esc(l.label)}</span></a></li>`).join('')}</ul>
    <div class="drawer-foot">${profile
      ? `<div class="drawer-user"><span class="avatar">${esc(initials(profile.full_name))}</span><div class="min-w-0"><div class="fw-semibold text-white text-truncate">${esc(profile.full_name)}</div><small>${esc(profile.email)} · ${ROLE_LABEL[role]}</small></div></div>
         <button type="button" class="btn-wf btn-danger-wf w-100" id="logoutBtn">${icon('logout')}Log out</button>`
      : `<a class="btn-wf btn-accent-wf w-100" href="${rootUrl('login.html')}">${icon('login')}Log in</a><a class="btn-wf btn-ghost-light w-100" href="${rootUrl('register.html')}">Create an account</a>`}</div>
  </nav>`;

  const btn = document.getElementById('menuBtn');
  const drawer = document.getElementById('wf-drawer');
  const backdrop = document.getElementById('drawerBackdrop');
  const mq = window.matchMedia('(min-width: 992px)');
  const desktopAdmin = () => admin && mq.matches;
  const isOpen = () => (desktopAdmin() ? !document.body.classList.contains('sidebar-collapsed') : drawer.classList.contains('open'));
  const sync = () => { const o = isOpen(); btn.setAttribute('aria-expanded', String(o)); btn.setAttribute('aria-label', o ? 'Close menu' : 'Open menu'); };
  function setOpen(open, focus = true) {
    if (desktopAdmin()) { document.body.classList.toggle('sidebar-collapsed', !open); localStorage.setItem('wf_sidebar', open ? '1' : '0'); sync(); return; }
    drawer.classList.toggle('open', open);
    backdrop.hidden = !open;
    document.body.classList.toggle('no-scroll', open);
    sync();
    if (focus) (open ? drawer.querySelector('a, button') : btn)?.focus();
  }
  btn.addEventListener('click', () => setOpen(!isOpen()));
  document.getElementById('drawerClose').addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  drawer.addEventListener('click', (e) => { if (e.target.closest('a') && !desktopAdmin()) setOpen(false, false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawer.classList.contains('open') && !document.querySelector('.modal-backdrop-wf')) setOpen(false); });
  mq.addEventListener('change', () => { drawer.classList.remove('open'); backdrop.hidden = true; document.body.classList.remove('no-scroll'); sync(); });
  sync();
  document.getElementById('logoutBtn')?.addEventListener('click', confirmLogout);

  const main = document.getElementById('main');
  if (!isConfigured && main) main.insertAdjacentHTML('afterbegin', `<div class="config-banner" role="alert">${icon('alert')}<div><strong>Supabase is not configured.</strong> Paste your Project URL and Publishable Key into <code>js/config.js</code> (see SETUP_SUPABASE.md). Data features stay disabled until then.</div></div>`);
  if (new URLSearchParams(location.search).has('denied')) toast('You do not have permission to open that page.', 'error');
  return { profile, role };
}