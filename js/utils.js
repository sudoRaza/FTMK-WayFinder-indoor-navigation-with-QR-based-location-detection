import { icon } from './icons.js';

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const rootUrl = (p = '') => new URL('../' + p, import.meta.url).href;

export function assetUrl(p) {
  if (!p) return null;
  if (/^(https?:)?\/\//i.test(p) || p.startsWith('data:')) return p;
  if (p.startsWith('/')) return new URL(p, location.origin).href;
  return rootUrl(p);
}
export const safeNext = (n) => (n && n.startsWith('/') && !n.startsWith('//') && !n.includes('\\') ? n : null);
export function debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const todayDow = () => ((new Date().getDay() + 6) % 7) + 1; // 1 = Monday ... 7 = Sunday
export const LOCATION_TYPES = { lecture_room: 'Lecture room', laboratory: 'Laboratory', office: 'Office', facility: 'Facility', common_area: 'Common area' };
export const fmtTime = (t) => (t ? String(t).slice(0, 5) : '');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-MY', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const fmtDist = (d) => `${Math.round(Number(d) || 0)} m`;
export const locationLabel = (l) => (l ? [l.room_code, l.name_en].filter(Boolean).join(' · ') : 'Unknown location');
export const initials = (n = '') => n.trim().split(/\s+/).slice(0, 2).map((w) => (w[0] || '').toUpperCase()).join('') || '?';

export function friendlyError(err) {
  const m = String(err?.message || err || 'Unknown error');
  const code = err?.code;
  if (/Failed to fetch|NetworkError|network request failed/i.test(m)) return 'Network error: check your internet connection and try again.';
  if (code === '42501' || /row-level security|permission denied/i.test(m)) return 'You do not have permission to do that.';
  if (/Invalid login credentials/i.test(m)) return 'Incorrect email or password.';
  if (/Email not confirmed/i.test(m)) return 'Please confirm your email address first (check your inbox).';
  if (code === '23505' || /duplicate key/i.test(m)) return 'A record with the same unique value already exists.' + (err?.details ? ` (${err.details})` : '');
  if (code === '23503') return 'This record is linked to other data (or refers to a record that does not exist), so the change was blocked.';
  if (code === '23514') return 'A value breaks a database rule: ' + m;
  if (/Database error saving new user/i.test(m)) return 'The account could not be created. Use your UTeM email (@student.utem.edu.my or @utem.edu.my).';
  return m;
}

export function stateBox(kind, title, text = '') {
  const ic = { empty: 'info', error: 'alert', blocked: 'alert', success: 'check' }[kind];
  return `<div class="state-box state-${kind}" ${kind === 'error' ? 'role="alert"' : ''}>${kind === 'loading' ? '<span class="spinner lg" aria-hidden="true"></span>' : icon(ic || 'info')}<div><strong>${esc(title)}</strong>${text ? `<p>${esc(text)}</p>` : ''}</div></div>`;
}

export function toast(message, type = 'info', ms = 4500) {
  let host = document.getElementById('toast-host');
  if (!host) { host = document.createElement('div'); host.id = 'toast-host'; host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
  const t = document.createElement('div');
  t.className = `toast-wf toast-${type}`;
  if (type === 'error') t.setAttribute('role', 'alert');
  t.innerHTML = `${icon(type === 'error' ? 'alert' : type === 'success' ? 'check' : 'info')}<span>${esc(message)}</span>`;
  host.appendChild(t);
  setTimeout(() => { t.classList.add('leaving'); setTimeout(() => t.remove(), 300); }, ms);
}

export function setBusy(btn, busy, text = 'Please wait…') {
  if (!btn) return;
  if (busy) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner" aria-hidden="true"></span>${esc(text)}`; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}

/* ---------- modals (stackable, focus-trapped) ---------- */
let modalSeq = 0;
const isTop = (wrap) => { const all = document.querySelectorAll('.modal-backdrop-wf'); return all[all.length - 1] === wrap; };
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
function mount(wrap, close) {
  const onKey = (e) => {
    if (!isTop(wrap)) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') {
      const f = [...wrap.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  return () => {
    document.removeEventListener('keydown', onKey);
    wrap.remove();
    if (!document.querySelector('.modal-backdrop-wf') && !document.querySelector('.drawer.open')) document.body.classList.remove('no-scroll');
  };
}

export function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const id = ++modalSeq;
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop-wf';
    wrap.innerHTML = `<div class="modal-wf glass" role="alertdialog" aria-modal="true" aria-labelledby="cT${id}" aria-describedby="cM${id}">
      <h2 class="h5 mb-2" id="cT${id}">${esc(title)}</h2><p class="text-muted-wf mb-0" id="cM${id}">${esc(message)}</p>
      <div class="modal-actions"><button type="button" class="btn-wf btn-ghost" data-act="cancel">${esc(cancelText)}</button>
      <button type="button" class="btn-wf ${danger ? 'btn-danger-wf' : 'btn-primary-wf'}" data-act="ok">${esc(confirmText)}</button></div></div>`;
    let unmount;
    const done = (v) => { unmount(); prev?.focus?.(); resolve(v); };
    unmount = mount(wrap, () => done(false));
    wrap.addEventListener('click', (e) => { if (e.target === wrap) done(false); const a = e.target.closest('[data-act]'); if (a) done(a.dataset.act === 'ok'); });
    wrap.querySelector('[data-act="cancel"]').focus();
  });
}

export function openModal({ title, html = '', wide = false, onClose } = {}) {
  const prev = document.activeElement;
  const id = ++modalSeq;
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop-wf';
  wrap.innerHTML = `<div class="modal-wf glass ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="mT${id}">
    <div class="modal-head"><h2 class="h5 m-0" id="mT${id}">${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
    <div class="modal-body-wf">${html}</div></div>`;
  let unmount;
  const close = () => { unmount(); onClose?.(); prev?.focus?.(); };
  unmount = mount(wrap, close);
  wrap.addEventListener('click', (e) => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  (wrap.querySelector('input,select,textarea') || wrap.querySelector('[data-close]')).focus();
  return { el: wrap.querySelector('.modal-wf'), close };
}

/* ---------- CSV ---------- */
export function parseCSV(text) {
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const data = rows.filter((r) => r.some((v) => v.trim() !== ''));
  if (!data.length) return [];
  const headers = data[0].map((h) => h.trim().replace(/^\uFEFF/, ''));
  return data.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
}
export function toCSV(headers, rows) {
  const q = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => q(r[h])).join(','))].join('\r\n') + '\r\n';
}
export function downloadText(name, text, mime = 'text/csv;charset=utf-8') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ---------- UTeM email + password rules (database checks the email again: migration 003) ---------- */
export const normEmail = (v) => String(v ?? '').trim().toLowerCase();
export function roleForEmail(v) {
  const e = normEmail(v);
  if (/^[a-z][0-9]{6,12}@student\.utem\.edu\.my$/.test(e)) return 'student';
  if (/^[a-z0-9][a-z0-9._-]*@utem\.edu\.my$/.test(e)) return 'lecturer';
  return null;
}

const PW_RULES = [
  ['At least 8 characters', (p) => p.length >= 8],
  ['An uppercase letter', (p) => /[A-Z]/.test(p)],
  ['A lowercase letter', (p) => /[a-z]/.test(p)],
  ['A number', (p) => /\d/.test(p)],
];
export function passwordProblem(p) {
  const missing = PW_RULES.filter(([, ok]) => !ok(p)).map(([t]) => t.toLowerCase());
  return missing.length ? `Password still needs: ${missing.join(', ')}.` : null;
}
export function mountPasswordMeter(input) {
  const box = document.createElement('div');
  box.className = 'pw-meter';
  box.innerHTML = `<div class="pw-bar" aria-hidden="true"><span></span></div><div class="pw-label" aria-live="polite"></div>
    <ul>${PW_RULES.map(([t]) => `<li>${esc(t)}</li>`).join('')}</ul>`;
  input.after(box);
  const items = [...box.querySelectorAll('li')];
  const update = () => {
    const p = input.value;
    const passed = PW_RULES.map(([, ok]) => ok(p));
    const n = passed.filter(Boolean).length;
    let level = 0;
    if (p) level = n < 3 ? 1 : n < 4 ? 2 : (p.length >= 12 || /[^A-Za-z0-9]/.test(p)) ? 4 : 3;
    box.dataset.level = level;
    box.querySelector('.pw-label').textContent = ['', 'Weak', 'Fair', 'Good', 'Strong'][level];
    items.forEach((li, i) => li.classList.toggle('ok', passed[i]));
  };
  input.addEventListener('input', update);
  input.form?.addEventListener('reset', () => setTimeout(update));
  update();
}