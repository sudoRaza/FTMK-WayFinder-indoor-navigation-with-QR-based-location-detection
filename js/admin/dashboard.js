import { initLayout } from '../layout.js';
import { requireRole } from '../guards.js';
import { db } from '../supabase-client.js';
import { fetchAll } from '../map-data.js';
import { $, esc, stateBox, friendlyError, rootUrl, fmtDateTime, locationLabel } from '../utils.js';
import { icon } from '../icons.js';

await initLayout({ active: 'dashboard', admin: true });
const me = await requireRole(['admin']);
if (me) await render();

async function count(table, filter = (q) => q) {
  const { count: n, error } = await filter(db().from(table).select('id', { count: 'exact', head: true }));
  if (error) throw error;
  return n ?? 0;
}

async function render() {
  $('#page').innerHTML = `<div class="page-head"><div><h1 class="page-title">Admin dashboard</h1><p class="text-muted-wf m-0">Live figures from Supabase. Welcome, ${esc(me.full_name)}.</p></div></div>
    <div id="stats">${stateBox('loading', 'Loading figures…')}</div>
    <div class="grid-2">
      <section class="card-wf glass"><h2 class="h6">Activity, last 14 days</h2><div class="chart-box"><canvas id="actChart" role="img" aria-label="Searches and navigations per day"></canvas></div></section>
      <section class="card-wf glass"><h2 class="h6">Data readiness</h2><ul class="check-list" id="ready"></ul></section>
    </div>
    <section class="card-wf glass"><div class="d-flex justify-content-between align-items-center gap-2"><h2 class="h6 m-0">Pending issue reports</h2>
      <a href="${rootUrl('admin/issue-reports.html')}" class="btn-wf btn-ghost btn-sm-wf">View all</a></div><div id="pending" class="mt-2"></div></section>`;
  try {
    const since7 = new Date(Date.now() - 7 * 864e5).toISOString();
    const [locations, unlinked, floorsN, noPlan, nodes, edges, qrActive, users, pending, logs7] = await Promise.all([
      count('locations'), count('locations', (q) => q.is('node_id', null)),
      count('floors'), count('floors', (q) => q.is('plan_svg', null)),
      count('route_nodes'), count('route_edges'),
      count('qr_checkpoints', (q) => q.eq('is_active', true)), count('profiles'),
      count('issue_reports', (q) => q.eq('status', 'pending')), count('navigation_logs', (q) => q.gte('created_at', since7)),
    ]);
    const stats = [['Pending reports', pending, 'accent'], ['Activity (7 days)', logs7], ['Locations', locations], ['Registered users', users], ['Route nodes', nodes], ['Route connections', edges], ['Active QR checkpoints', qrActive], ['Floors', floorsN]];
    $('#stats').innerHTML = `<div class="stat-grid">${stats.map(([l, v, c]) => `<div class="stat glass ${c || ''}"><div class="label">${l}</div><div class="value">${v}</div></div>`).join('')}</div>`;
    const items = [
      [floorsN > 0 && noPlan === 0, noPlan ? `${noPlan} floor(s) have no floor-plan file` : 'Every floor has a floor-plan file', 'floors'],
      [locations > 0, locations ? `${locations} locations recorded` : 'No locations yet (run the PnP seed)', 'locations'],
      [locations > 0 && unlinked === 0, unlinked ? `${unlinked} location(s) not linked to a route node` : 'All locations are linked to route nodes', 'locations'],
      [nodes > 0 && edges > 0, `${nodes} nodes and ${edges} connections in the route graph`, 'route-nodes'],
      [qrActive > 0, qrActive ? `${qrActive} active QR checkpoint(s)` : 'No active QR checkpoints yet', 'qr-checkpoints'],
    ];
    $('#ready').innerHTML = items.map(([ok, t, link]) => `<li class="${ok ? 'ok' : 'todo'}">${icon(ok ? 'check' : 'alert')}<a href="${rootUrl('admin/' + link + '.html')}">${esc(t)}</a></li>`).join('');
  } catch (e) { $('#stats').innerHTML = stateBox('error', 'Could not load figures', friendlyError(e)); }
  loadChart();
  loadPending();
}

async function loadChart() {
  const box = $('#actChart').parentElement;
  if (typeof window.Chart === 'undefined') { box.innerHTML = stateBox('error', 'Chart library not loaded', 'Check your internet connection and reload.'); return; }
  try {
    const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - 13);
    const logs = await fetchAll(() => db().from('navigation_logs').select('created_at, activity_type').gte('created_at', since.toISOString()).order('created_at'));
    const days = [...Array(14)].map((_, i) => { const d = new Date(since); d.setDate(d.getDate() + i); return d.toLocaleDateString('en-CA'); });
    const searches = Object.fromEntries(days.map((d) => [d, 0])), navs = { ...searches };
    for (const l of logs) {
      const k = new Date(l.created_at).toLocaleDateString('en-CA');
      const target = l.activity_type === 'search' ? searches : navs;
      if (k in target) target[k]++;
    }
    window.Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    new window.Chart($('#actChart'), {
      type: 'line',
      data: { labels: days.map((d) => d.slice(5)), datasets: [
        { label: 'Searches', data: days.map((d) => searches[d]), borderColor: '#8EC5E8', backgroundColor: 'rgba(142,197,232,.25)', fill: true, tension: 0.3 },
        { label: 'Navigations', data: days.map((d) => navs[d]), borderColor: '#253858', backgroundColor: 'rgba(255,212,59,.25)', fill: true, tension: 0.3 },
      ] },
      options: { maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
    });
    if (!logs.length) box.insertAdjacentHTML('afterend', '<p class="small text-muted-wf mt-2 mb-0">No activity recorded yet. Figures appear as people search and navigate.</p>');
  } catch (e) { box.innerHTML = stateBox('error', 'Could not load activity', friendlyError(e)); }
}

async function loadPending() {
  const box = $('#pending');
  const { data, error } = await db().from('issue_reports')
    .select('id, description, created_at, reporter:profiles!issue_reports_reporter_id_fkey(full_name), location:locations(name_en, room_code)')
    .eq('status', 'pending').order('created_at').limit(5);
  if (error) { box.innerHTML = stateBox('error', 'Could not load reports', friendlyError(error)); return; }
  box.innerHTML = data.length
    ? data.map((r) => `<div class="mini-item"><div class="min-w-0"><strong>#${r.id} · ${esc(r.location ? locationLabel(r.location) : 'Unknown location')}</strong><div class="small text-muted-wf text-truncate">${esc(r.description)}</div><div class="small text-muted-wf">${esc(r.reporter?.full_name || 'Unknown')} · ${fmtDateTime(r.created_at)}</div></div><a class="btn-wf btn-ghost btn-sm-wf" href="${rootUrl('admin/issue-reports.html?review=' + r.id)}">Review</a></div>`).join('')
    : '<p class="text-muted-wf m-0">No pending reports.</p>';
}