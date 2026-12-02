import { initLayout } from '../layout.js';
import { requireRole } from '../guards.js';
import { db } from '../supabase-client.js';
import { fetchAll } from '../map-data.js';
import { $, esc, toast, friendlyError, stateBox, locationLabel, setBusy } from '../utils.js';

const charts = {};
await initLayout({ active: 'usage-reports', admin: true });
const me = await requireRole(['admin']);
if (me) init();

function ymd(d) { return d.toLocaleDateString('en-CA'); }

function init() {
  const to = new Date(), from = new Date(); from.setDate(from.getDate() - 29);
  $('#page').innerHTML = `<div class="page-head"><div><h1 class="page-title">Usage reports</h1><p class="text-muted-wf m-0">Location searches and navigation activity recorded by the system.</p></div></div>
    <section class="card-wf glass"><form id="rangeForm" class="toolbar align-items-end" novalidate>
      <div><label class="form-label small" for="dFrom">From</label><input type="date" id="dFrom" class="form-control" value="${ymd(from)}" required></div>
      <div><label class="form-label small" for="dTo">To</label><input type="date" id="dTo" class="form-control" value="${ymd(to)}" required></div>
      <button type="submit" class="btn-wf btn-primary-wf" id="runBtn">Apply</button></form></section>
    <div id="summary"></div>
    <div class="grid-2">
      <section class="card-wf glass"><h2 class="h6">Activity per day</h2><div class="chart-box"><canvas id="cDaily" role="img" aria-label="Activity per day"></canvas></div></section>
      <section class="card-wf glass"><h2 class="h6">Top destinations</h2><div class="chart-box"><canvas id="cTop" role="img" aria-label="Most requested destinations"></canvas></div></section>
      <section class="card-wf glass"><h2 class="h6">Users</h2><div class="chart-box"><canvas id="cUsers" role="img" aria-label="Activity by user type"></canvas></div></section>
      <section class="card-wf glass"><h2 class="h6">How navigation started</h2><div class="chart-box"><canvas id="cStart" role="img" aria-label="QR versus manual start"></canvas></div></section>
    </div>
    <section class="card-wf glass"><h2 class="h6">Top search terms</h2><div id="terms" class="table-wrap"></div></section>`;
  $('#rangeForm').addEventListener('submit', (e) => { e.preventDefault(); run(); });
  run();
}

async function run() {
  if (typeof window.Chart === 'undefined') { $('#summary').innerHTML = stateBox('error', 'Chart library not loaded', 'Check your internet connection and reload.'); return; }
  const from = new Date($('#dFrom').value + 'T00:00:00'), to = new Date($('#dTo').value + 'T23:59:59.999');
  if (isNaN(from) || isNaN(to) || from > to) { toast('Choose a valid date range (From must be before To).', 'error'); return; }
  if ((to - from) / 864e5 > 366) { toast('Please choose a range of one year or less.', 'error'); return; }
  const btn = $('#runBtn');
  setBusy(btn, true, 'Loading…');
  try {
    const [logs, locs] = await Promise.all([
      fetchAll(() => db().from('navigation_logs').select('created_at, activity_type, user_type, start_method, destination_location_id, search_query').gte('created_at', from.toISOString()).lte('created_at', to.toISOString()).order('created_at'), 1000, 20000),
      fetchAll(() => db().from('locations').select('id, name_en, room_code').order('id')),
    ]);
    const locMap = new Map(locs.map((l) => [l.id, l]));
    const nSearch = logs.filter((l) => l.activity_type === 'search').length;
    const nNav = logs.length - nSearch;
    $('#summary').innerHTML = `<div class="stat-grid">
      <div class="stat glass accent"><div class="label">Total activity</div><div class="value">${logs.length}</div></div>
      <div class="stat glass"><div class="label">Searches</div><div class="value">${nSearch}</div></div>
      <div class="stat glass"><div class="label">Navigations</div><div class="value">${nNav}</div></div>
      <div class="stat glass"><div class="label">Guest share</div><div class="value">${logs.length ? Math.round((100 * logs.filter((l) => l.user_type === 'guest').length) / logs.length) : 0}%</div></div></div>
      ${logs.length ? '' : stateBox('empty', 'No activity in this period', 'Figures appear once people search for locations and request routes.')}`;

    const days = [];
    for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) days.push(ymd(d));
    const s = Object.fromEntries(days.map((d) => [d, 0])), n = { ...s };
    logs.forEach((l) => { const k = ymd(new Date(l.created_at)); const t = l.activity_type === 'search' ? s : n; if (k in t) t[k]++; });
    draw('cDaily', { type: 'line', data: { labels: days.map((d) => d.slice(5)), datasets: [
      { label: 'Searches', data: days.map((d) => s[d]), borderColor: '#8EC5E8', backgroundColor: 'rgba(142,197,232,.25)', fill: true, tension: 0.3 },
      { label: 'Navigations', data: days.map((d) => n[d]), borderColor: '#253858', backgroundColor: 'rgba(255,212,59,.25)', fill: true, tension: 0.3 }] } });

    const destCount = new Map();
    logs.forEach((l) => { if (l.destination_location_id) destCount.set(l.destination_location_id, (destCount.get(l.destination_location_id) || 0) + 1); });
    const top = [...destCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    draw('cTop', { type: 'bar', data: { labels: top.map(([id]) => (locMap.get(id) ? locationLabel(locMap.get(id)) : `#${id}`).slice(0, 28)), datasets: [{ label: 'Requests', data: top.map(([, c]) => c), backgroundColor: '#253858', borderRadius: 6 }] }, options: { indexAxis: 'y', plugins: { legend: { display: false } } } });

    const tally = (key, vals) => vals.map((v) => logs.filter((l) => l[key] === v).length);
    draw('cUsers', { type: 'doughnut', data: { labels: ['Guest', 'Student', 'Lecturer', 'Admin'], datasets: [{ data: tally('user_type', ['guest', 'student', 'lecturer', 'admin']), backgroundColor: ['#8EC5E8', '#253858', '#FFD43B', '#111827'] }] } });
    const navLogs = logs.filter((l) => l.activity_type === 'navigation');
    draw('cStart', { type: 'doughnut', data: { labels: ['QR scan', 'Manual selection'], datasets: [{ data: ['qr', 'manual'].map((m) => navLogs.filter((l) => l.start_method === m).length), backgroundColor: ['#FFD43B', '#253858'] }] } });

    const terms = new Map();
    logs.forEach((l) => { const t = l.search_query?.trim().toLowerCase(); if (t) terms.set(t, (terms.get(t) || 0) + 1); });
    const topTerms = [...terms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    $('#terms').innerHTML = topTerms.length
      ? `<table class="table-wf"><thead><tr><th scope="col">Search term</th><th scope="col">Times</th></tr></thead><tbody>${topTerms.map(([t, c]) => `<tr><td data-label="Search term">${esc(t)}</td><td data-label="Times">${c}</td></tr>`).join('')}</tbody></table>`
      : '<p class="text-muted-wf m-0">No search terms in this period.</p>';
  } catch (e) { $('#summary').innerHTML = stateBox('error', 'Could not load usage data', friendlyError(e)); }
  finally { setBusy(btn, false); }
}

function draw(id, config) {
  charts[id]?.destroy();
  window.Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  charts[id] = new window.Chart(document.getElementById(id), { ...config, options: { maintainAspectRatio: false, ...(config.type !== 'doughnut' ? { scales: { x: { beginAtZero: true, ticks: { precision: 0 } }, y: { beginAtZero: true, ticks: { precision: 0 } } } } : {}), ...(config.options || {}) } });
}