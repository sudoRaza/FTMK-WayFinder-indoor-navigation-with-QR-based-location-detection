import { initLayout } from './layout.js';
import { isConfigured, db } from './supabase-client.js';
import { loadFloors, loadLocations, loadStaff, floorLookup, logActivity } from './map-data.js';
import { mountSearch, fillStartSelect, locationMeta } from './location-picker.js';
import { getStart, setStart, clearStart } from './start-state.js';
import { $, esc, toast, openModal, friendlyError, assetUrl, locationLabel, fmtTime, todayDow, rootUrl } from './utils.js';
import { icon } from './icons.js';

let floors = [], locs = [], staff = [], F = floorLookup([]), chosen = null, search = null;

const { profile, role } = await initLayout({ active: 'home' });
$('#greeting').textContent = profile ? `Hi, ${profile.full_name.split(' ')[0]}` : 'Welcome to FTMK';
$('#guestCta').hidden = !!profile;
$('#lecturerPanel').hidden = role !== 'lecturer';
$('#adminLink').hidden = role !== 'admin';
renderStart(); renderDest();

$('#clearStartBtn').addEventListener('click', () => { clearStart(); renderStart(); });
$('#manualBtn').addEventListener('click', openManual);
$('#findBtn').addEventListener('click', () => {
  if (!chosen) { toast('Search for and choose a destination first.', 'error'); $('#destInput').focus(); return; }
  location.href = rootUrl(`navigation.html?to=${chosen.id}`);
});
$('#heroSearch').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = $('#destInput').value.trim();
  if (!q) { toast('Type a room name, lab or block to search.', 'error'); return; }
  if (!search?.pickFirst()) location.href = rootUrl(`navigation.html?q=${encodeURIComponent(q)}`);
});

if (!isConfigured) {
  ['#destInput', '#manualBtn', '#findBtn'].forEach((s) => { $(s).disabled = true; });
  $('#mapPreview').innerHTML = '<p class="text-muted-wf m-0">The map preview appears after Supabase is configured.</p>';
} else {
  try { [floors, locs, staff] = await Promise.all([loadFloors(), loadLocations(), loadStaff()]); F = floorLookup(floors); }
  catch (e) { toast('Could not load FTMK locations: ' + friendlyError(e), 'error'); }
  search = mountSearch({
    input: $('#destInput'), list: $('#destResults'), getData: () => ({ locs, staff }), floorName: (id) => F.name(id),
    onPick: (r, q) => { chosen = r.loc; renderDest(r.staff); logActivity({ activity_type: 'search', search_query: q, destination_location_id: r.loc.id }); },
  });
  renderStart(); renderPreview();
  if (role === 'lecturer') loadToday();
}

function renderStart() {
  const s = getStart();
  $('#startCard').classList.toggle('is-set', !!s);
  $('#startValue').textContent = s ? s.label : 'Not set';
  $('#startMeta').textContent = s ? `${s.method === 'qr' ? 'Detected by QR checkpoint' : 'Selected manually'}${floors.length ? ' · ' + F.name(s.floorId) : ''}` : 'Scan a QR checkpoint or select your location manually.';
  $('#clearStartBtn').hidden = !s;
}
function renderDest(staffRow) {
  $('#destCard').classList.toggle('is-set', !!chosen);
  $('#destValue').textContent = chosen ? locationLabel(chosen) : 'Not chosen';
  $('#destMeta').textContent = chosen ? locationMeta(chosen, F.name) + (staffRow ? ` · Office of ${staffRow.full_name}` : '') : 'Search above to choose where you want to go.';
}
function openManual() {
  const m = openModal({ title: 'Select your current location', html: `<p class="text-muted-wf">Choose the room or area you are at right now.</p><label class="form-label" for="manualSel">Current location</label><select id="manualSel" class="form-select mb-2"></select><div class="modal-actions"><button type="button" class="btn-wf btn-ghost" data-close>Cancel</button><button type="button" class="btn-wf btn-primary-wf" id="manualSave">Set location</button></div>` });
  const sel = $('#manualSel', m.el);
  if (!fillStartSelect(sel, locs, floors, getStart()?.nodeId)) $('#manualSave', m.el).disabled = true;
  $('#manualSave', m.el).addEventListener('click', () => {
    const l = locs.find((x) => x.id === Number(sel.value));
    if (!l) { toast('Choose a location from the list.', 'error'); return; }
    setStart({ nodeId: l.node_id, label: locationLabel(l), method: 'manual', floorId: l.floor_id });
    m.close(); renderStart(); toast('Current location set.', 'success');
  });
}
function renderPreview() {
  const box = $('#mapPreview');
  const f = floors.find((x) => x.plan_svg);
  if (!f) { box.innerHTML = '<p class="text-muted-wf m-0">No floor-plan file has been set yet. An administrator adds it under Admin → Floors.</p>'; return; }
  box.innerHTML = `<a href="${rootUrl('navigation.html')}" aria-label="Open the map"><img src="${esc(assetUrl(f.plan_svg))}" alt="Official FTMK floor plan, ${esc(f.name)}" loading="lazy" class="preview-img"></a>`;
  box.querySelector('img').addEventListener('error', () => { box.innerHTML = '<p class="text-muted-wf m-0">The floor-plan image could not be loaded.</p>'; });
}
async function loadToday() {
  const box = $('#todayList');
  const { data, error } = await db().from('schedules').select('id, title, start_time, end_time, location_id, location:locations(name_en, room_code)').eq('profile_id', profile.id).eq('day_of_week', todayDow()).order('start_time');
  if (error) { box.innerHTML = `<p class="text-muted-wf m-0">${esc(friendlyError(error))}</p>`; return; }
  box.innerHTML = data.length ? data.map((s) => `<div class="mini-item"><div><strong>${fmtTime(s.start_time)}–${fmtTime(s.end_time)}</strong> ${esc(s.title)}<div class="small text-muted-wf">${esc(s.location ? locationLabel(s.location) : 'No location')}</div></div>${s.location ? `<a class="btn-wf btn-ghost btn-sm-wf" href="${rootUrl('navigation.html?to=' + s.location_id)}">${icon('route')}Navigate</a>` : ''}</div>`).join('') : '<p class="text-muted-wf m-0">Nothing scheduled for today.</p>';
}