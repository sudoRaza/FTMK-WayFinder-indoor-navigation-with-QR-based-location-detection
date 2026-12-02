import { initLayout } from './layout.js';
import { isConfigured } from './supabase-client.js';
import { loadFloors, loadLocations, loadStaff, loadGraph, floorLookup, logActivity } from './map-data.js';
import { mountSearch, fillStartSelect, locationMeta } from './location-picker.js';
import { buildGraph, shortestPath, buildDirections, splitByFloor } from './route-engine.js';
import { FloorMap } from './map-viewer.js';
import { getStart, setStart, clearStart } from './start-state.js';
import { $, $$, esc, friendlyError, stateBox, assetUrl, locationLabel, setBusy, fmtDist, rootUrl } from './utils.js';
import { icon } from './icons.js';

const params = new URLSearchParams(location.search);
let floors = [], locs = [], staff = [], F = floorLookup([]), dest = null, map = null, route = null;
const TYPE_NAME = { corridor: 'the corridor point', junction: 'the junction', room_entrance: 'the room entrance', staircase: 'the staircase', lift: 'the lift' };

await initLayout({ active: 'navigation' });
if (!isConfigured) $('#navApp').innerHTML = stateBox('blocked', 'Setup required', 'Paste your Supabase Project URL and Publishable Key into js/config.js to load FTMK locations.');
else await start();

async function start() {
  try { [floors, locs, staff] = await Promise.all([loadFloors(), loadLocations(), loadStaff()]); F = floorLookup(floors); }
  catch (e) { $('#navApp').innerHTML = stateBox('error', 'Could not load FTMK locations', friendlyError(e)); return; }

  map = new FloorMap($('#mapHost'));
  renderTabs([]);
  if (floors.length) showFloor(floors[0].id);

  $('#floorTabs').addEventListener('click', (e) => { const t = e.target.closest('[data-floor]'); if (t) showFloor(Number(t.dataset.floor)); });
  $('#steps').addEventListener('click', (e) => { const li = e.target.closest('li[data-floor]'); if (li) showFloor(Number(li.dataset.floor)); });
  $('#steps').addEventListener('keydown', (e) => { const li = e.target.closest('li[data-floor]'); if (li && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showFloor(Number(li.dataset.floor)); } });
  $('#startSelect').addEventListener('change', (e) => {
    const l = locs.find((x) => x.id === Number(e.target.value));
    if (!l) return;
    setStart({ nodeId: l.node_id, label: locationLabel(l), method: 'manual', floorId: l.floor_id });
    clearRoute(); renderStart();
  });
  $('#clearStart').addEventListener('click', () => { clearStart(); clearRoute(); renderStart(); });
  $('#findBtn').addEventListener('click', findRoute);

  if (params.get('from')) {
    const l = locs.find((x) => x.id === Number(params.get('from')));
    if (l?.node_id) setStart({ nodeId: l.node_id, label: locationLabel(l), method: 'manual', floorId: l.floor_id });
  }
  renderStart();

  const search = mountSearch({
    input: $('#destInput'), list: $('#destResults'), getData: () => ({ locs, staff }), floorName: (id) => F.name(id),
    onPick: (r, q) => { selectDest(r.loc); logActivity({ activity_type: 'search', search_query: q, destination_location_id: r.loc.id }); },
  });

  const to = Number(params.get('to'));
  if (to) {
    const l = locs.find((x) => x.id === to);
    if (l) selectDest(l); else msg('error', 'Destination unavailable', 'That location is not available. It may be restricted or removed.');
  } else if (params.get('q')) {
    const q = params.get('q').slice(0, 200);
    search.run(q); $('#destInput').focus();
    logActivity({ activity_type: 'search', search_query: q });
  }
  if (dest && getStart()) findRoute();
}

function msg(kind, title = '', text = '') { $('#routeMsg').innerHTML = title ? stateBox(kind, title, text) : ''; }

function renderStart() {
  const s = getStart();
  $('#startCard').classList.toggle('is-set', !!s);
  $('#startLabel').textContent = s ? s.label : 'Not set';
  $('#startMeta').textContent = s ? `${s.method === 'qr' ? 'Detected by QR checkpoint' : 'Selected manually'} · ${F.name(s.floorId)}` : 'Scan a QR checkpoint, or choose a known location below.';
  $('#clearStart').hidden = !s;
  fillStartSelect($('#startSelect'), locs, floors, s?.method === 'manual' ? s.nodeId : null);
}

function selectDest(l) {
  dest = l; clearRoute();
  $('#destInput').value = locationLabel(l);
  const u = new URL(location.href); u.searchParams.set('to', l.id); u.searchParams.delete('q'); u.searchParams.delete('from');
  history.replaceState(null, '', u);
  $('#scanLink').href = rootUrl(`scan-qr.html?to=${l.id}`);
  const inOffice = staff.filter((s) => s.office_location_id === l.id);
  const card = $('#destCard'); card.hidden = false;
  card.innerHTML = `<div class="dest-title">${esc(l.name_en)}</div>${l.name_ms ? `<div class="small text-muted-wf">${esc(l.name_ms)}</div>` : ''}
    <div class="chip-meta">${l.room_code ? `<span class="badge-wf info">${esc(l.room_code)}</span>` : ''}<span class="badge-wf off">${esc(locationMeta(l, F.name))}</span></div>
    ${inOffice.length ? `<div class="mt-2 small"><strong>Office of:</strong> ${inOffice.map((s) => esc([s.title, s.full_name].filter(Boolean).join(' '))).join(', ')}</div>` : ''}
    ${!l.node_id ? `<div class="state-box state-blocked mt-2">${icon('info')}<div><strong>Not on the route network yet</strong><p>An administrator still needs to link this location to a route node, so a route cannot be drawn.</p></div></div>` : ''}`;
  showFloor(l.floor_id);
}

function renderTabs(routeFloors) {
  $('#floorTabs').innerHTML = floors.map((f) => `<button type="button" role="tab" class="floor-tab ${routeFloors.includes(f.id) ? 'has-route' : ''}" data-floor="${f.id}" aria-selected="false">${esc(f.name)}</button>`).join('');
}

function clearRoute() {
  route = null; msg();
  $('#routeSummary').hidden = true; $('#stepsCard').hidden = true;
  renderTabs([]);
  map?.drawRoutes([]); map?.setMarkers([]);
}

async function findRoute() {
  const s = getStart(); msg();
  if (!s) return msg('error', 'Set your current location', 'Scan a QR checkpoint or choose a location manually first.');
  if (!dest) return msg('error', 'Choose a destination', 'Search for the room, lab or office you want to reach.');
  if (!dest.node_id) return msg('blocked', 'Route data missing', `${locationLabel(dest)} is not linked to a route node yet. An administrator needs to connect it to the route network.`);
  const btn = $('#findBtn'); setBusy(btn, true, 'Calculating route…');
  try {
    const { nodes, edges } = await loadGraph();
    const graph = buildGraph(nodes, edges);
    const res = shortestPath(graph, s.nodeId, dest.node_id);
    if (res.error) {
      const t = {
        START_UNAVAILABLE: ['Starting point unavailable', 'Your starting point is no longer active on the route network. Scan again or choose another location.'],
        DESTINATION_UNAVAILABLE: ['Destination unavailable', 'The destination’s route point is inactive right now.'],
        NO_ROUTE: ['No connected route', 'No connected route was found between these points. Some corridors, stairs or lifts may not be connected in the route data yet.'],
      }[res.error];
      clearRoute(); msg('error', t[0], t[1]); return;
    }
    const locByNode = new Map(locs.filter((l) => l.node_id).map((l) => [l.node_id, l]));
    const nodeName = (n) => n.label || (locByNode.get(n.id) ? locationLabel(locByNode.get(n.id)) : TYPE_NAME[n.node_type] || 'the next point');
    const steps = buildDirections(graph, res, { floorName: F.name, levelOf: F.level, nodeName, startLabel: s.label, destLabel: locationLabel(dest) });
    route = { graph, res, steps, segments: splitByFloor(graph, res) };
    renderRoute();
    logActivity({ activity_type: 'navigation', destination_location_id: dest.id, start_method: s.method });
  } catch (e) { msg('error', 'Could not calculate the route', friendlyError(e)); }
  finally { setBusy(btn, false); }
}

function renderRoute() {
  const { res, steps, segments } = route;
  const routeFloors = [...new Set(segments.map((s) => s.floor_id))];
  const sum = $('#routeSummary'); sum.hidden = false;
  sum.innerHTML = `<div class="sum-item"><span>Distance</span><strong>${fmtDist(res.distance)}</strong></div><div class="sum-item"><span>Floors</span><strong>${routeFloors.map((id) => esc(F.name(id))).join(' → ')}</strong></div><div class="sum-item"><span>Start via</span><strong>${getStart()?.method === 'qr' ? 'QR scan' : 'Manual'}</strong></div>`;
  renderTabs(routeFloors);
  $('#steps').innerHTML = steps.map((s, i) => `<li class="k-${s.kind}" data-floor="${s.floor_id}" tabindex="0"><span class="num">${i + 1}</span><span>${esc(s.text)}</span></li>`).join('');
  $('#stepsCard').hidden = false;
  showFloor(routeFloors[0]);
  if (matchMedia('(max-width: 991.98px)').matches) sum.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function showFloor(fid) {
  const f = F.byId.get(fid);
  map.setPlan(assetUrl(f?.plan_svg), f?.name ?? 'this floor');
  $$('#floorTabs [role=tab]').forEach((t) => t.setAttribute('aria-selected', String(Number(t.dataset.floor) === fid)));
  if (!route) { map.drawRoutes([]); map.setMarkers([]); map.reset(); return; }
  const segs = route.segments.filter((s) => s.floor_id === fid);
  map.drawRoutes(segs.map((s) => s.points));
  const startId = route.res.path[0], endId = route.res.path[route.res.path.length - 1];
  const markers = [];
  for (const s of segs) {
    s.nodeIds.forEach((id, i) => {
      const n = route.graph.byId.get(id);
      if (id === startId) markers.push({ x: n.x, y: n.y, kind: 'start', text: 'You', title: 'Starting point' });
      else if (id === endId) markers.push({ x: n.x, y: n.y, kind: 'end', text: 'Destination', title: locationLabel(dest) });
      else if (i === 0 || i === s.nodeIds.length - 1) markers.push({ x: n.x, y: n.y, kind: 'transition', text: n.node_type === 'lift' ? 'Lift' : 'Stairs' });
    });
  }
  map.setMarkers(markers);
  map.fit(segs.flatMap((s) => s.points));
}