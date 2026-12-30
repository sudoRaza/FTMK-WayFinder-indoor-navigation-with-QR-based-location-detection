import { initLayout } from './layout.js';
import { isConfigured, db } from './supabase-client.js';
import { loadFloors, loadLocations, loadStaff, floorLookup, logActivity } from './map-data.js';
import { mountSearch, fillStartSelect, locationMeta } from './location-picker.js';
import { getStart, setStart, clearStart } from './start-state.js';
import { $, esc, toast, openModal, friendlyError, assetUrl, locationLabel, fmtTime, todayDow, rootUrl } from './utils.js';
import { icon } from './icons.js';

let floors = [], locs = [], staff = [], F = floorLookup([]);
let chosen = null, chosenStaff = null, search = null;

const { profile, role } = await initLayout({ active: 'home' });
$('#greeting').textContent = profile ? `Hi, ${profile.full_name.split(' ')[0]}` : 'Welcome to FTMK';
$('#guestCta').hidden = !!profile;
$('#lecturerPanel').hidden = role !== 'lecturer';
$('#adminLink').hidden = role !== 'admin';
renderDest(); renderStart();

$('#destChange').addEventListener('click', () => {
  chosen = null; chosenStaff = null;
  $('#destInput').value = '';
  $('#destResults').hidden = true;
  renderDest();
  $('#destInput').focus();
});
$('#startChange').addEventListener('click', () => { clearStart(); renderStart(); $('#scanLink').focus(); });
$('#manualBtn').addEventListener('click', openManual);
$('#tripForm').addEventListener('submit', (e) => { e.preventDefault(); findRoute(); });
// Coming back with the browser's Back button: show the latest scanned location.
window.addEventListener('pageshow', (e) => { if (e.persisted) renderStart(); });

if (!isConfigured) {
  ['#destInput', '#manualBtn', '#findBtn'].forEach((s) => { $(s).disabled = true; });
  $('#mapPreview').innerHTML = '<p class="text-muted-wf m-0">The map preview appears after Supabase is configured.</p>';
} else {
  try { [floors, locs, staff] = await Promise.all([loadFloors(), loadLocations(), loadStaff()]); F = floorLookup(floors); }
  catch (e) { toast('Could not load FTMK locations: ' + friendlyError(e), 'error'); }
  search = mountSearch({
    input: $('#destInput'), list: $('#destResults'), getData: () => ({ locs, staff }), floorName: (id) => F.name(id),
    onPick: (r, q) => {
      chosen = r.loc; chosenStaff = r.staff ?? null;
      renderDest(); focusNext();
      logActivity({ activity_type: 'search', search_query: q, destination_location_id: r.loc.id });
    },
  });
  renderStart(); renderPreview();
  if (role === 'lecturer') loadToday();
}

/* ---------- two-step route card ---------- */
function setStep(name, number, done) {
  $(`#${name}Step`).classList.toggle('is-done', done);
  $(`#${name}Num`).innerHTML = done ? icon('check') : String(number);
  $(`#${name}Pick`).hidden = done;
  $(`#${name}Done`).hidden = !done;
  $(`#${name}Change`).hidden = !done;
}

function renderDest() {
  setStep('dest', 1, !!chosen);
  // Keep the destination when the user goes to the QR scanner.
  $('#scanLink').href = rootUrl(chosen ? `scan-qr.html?to=${chosen.id}` : 'scan-qr.html');
  if (!chosen) return;
  const meta = locationMeta(chosen, F.name);
  $('#destValue').textContent = chosenStaff ? chosenStaff.full_name : locationLabel(chosen);
  $('#destMeta').textContent = chosenStaff ? `${chosen.room_code || chosen.name_en} · ${meta}` : meta;
}

function renderStart() {
  const s = getStart();
  setStep('start', 2, !!s);
  if (!s) return;
  $('#startValue').textContent = s.label;
  $('#startMeta').textContent = `${floors.length ? F.name(s.floorId) + ' · ' : ''}${s.method === 'qr' ? 'Detected by QR checkpoint' : 'Selected manually'}`;
}

function focusNext() {
  if (!chosen) return;
  $(getStart() ? '#findBtn' : '#scanLink').focus();
}

function findRoute() {
  if (!chosen) {
    const q = $('#destInput').value.trim();
    if (!q) { toast('Step 1: choose where you want to go.', 'error'); $('#destInput').focus(); return; }
    // Text typed but nothing picked: choose the best match and let the user check it first.
    if (!search?.pickFirst()) {
      logActivity({ activity_type: 'search', search_query: q });
      toast('No matching FTMK location. Try a room name, lab or lecturer.', 'error');
      $('#destInput').focus();
    }
    return;
  }
  if (!getStart()) { toast('Step 2: scan a QR code or choose where you are now.', 'error'); $('#scanLink').focus(); return; }
  location.href = rootUrl(`navigation.html?to=${chosen.id}`);
}

function openManual() {
  const m = openModal({ title: 'Where are you now?', html: `<p class="text-muted-wf">Choose the room or area you are at right now.</p><label class="form-label" for="manualSel">Current location</label><select id="manualSel" class="form-select mb-2"></select><div class="modal-actions"><button type="button" class="btn-wf btn-ghost" data-close>Cancel</button><button type="button" class="btn-wf btn-primary-wf" id="manualSave">Set location</button></div>` });
  const sel = $('#manualSel', m.el);
  if (!fillStartSelect(sel, locs, floors, getStart()?.nodeId)) $('#manualSave', m.el).disabled = true;
  $('#manualSave', m.el).addEventListener('click', () => {
    const l = locs.find((x) => x.id === Number(sel.value));
    if (!l) { toast('Choose a location from the list.', 'error'); return; }
    setStart({ nodeId: l.node_id, label: locationLabel(l), method: 'manual', floorId: l.floor_id });
    m.close(); renderStart(); focusNext(); toast('Current location set.', 'success');
  });
}

/* ---------- floor plan preview + lecturer schedule ---------- */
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