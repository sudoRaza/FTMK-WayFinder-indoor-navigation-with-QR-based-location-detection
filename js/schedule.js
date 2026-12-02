import { initLayout } from './layout.js';
import { requireRole } from './guards.js';
import { db } from './supabase-client.js';
import { loadFloors, loadLocations, floorLookup } from './map-data.js';
import { $, esc, toast, confirmDialog, openModal, friendlyError, stateBox, setBusy, DAYS, todayDow, fmtTime, locationLabel, rootUrl } from './utils.js';
import { icon } from './icons.js';

const TYPES = { class: 'Class', meeting: 'Meeting', consultation: 'Consultation', other: 'Other' };
let profile = null, items = [], locs = [], floors = [], F = floorLookup([]);

await initLayout({ active: 'schedule' });
profile = await requireRole(['lecturer']);
if (profile) await init();

async function init() {
  $('#page').innerHTML = `<div class="page-head"><div><h1 class="page-title">My schedule</h1><p class="text-muted-wf m-0">Your classes, meetings and consultations. Only you can see them.</p></div>
    <button type="button" class="btn-wf btn-primary-wf" id="addBtn">${icon('plus')}Add item</button></div>
    <div id="list">${stateBox('loading', 'Loading your schedule…')}</div>`;
  $('#addBtn').addEventListener('click', () => openForm());
  $('#list').addEventListener('click', onListClick);
  try { [floors, locs] = await Promise.all([loadFloors(), loadLocations()]); F = floorLookup(floors); }
  catch (e) { toast('Locations could not be loaded: ' + friendlyError(e), 'error'); }
  await load();
}

async function load() {
  const { data, error } = await db().from('schedules')
    .select('id, title, schedule_type, day_of_week, start_time, end_time, notes, location_id, location:locations(id, name_en, room_code, block, floor_id)')
    .eq('profile_id', profile.id).order('day_of_week').order('start_time');
  if (error) { $('#list').innerHTML = stateBox('error', 'Could not load your schedule', friendlyError(error)); return; }
  items = data;
  render();
}

function render() {
  if (!items.length) { $('#list').innerHTML = stateBox('empty', 'No schedule items yet', 'Add your first class, meeting or consultation with “Add item”.'); return; }
  const today = todayDow();
  $('#list').innerHTML = DAYS.map((d, i) => {
    const rows = items.filter((x) => x.day_of_week === i + 1);
    return rows.length ? `<section class="day-group ${i + 1 === today ? 'today' : ''}"><h2>${d}</h2>${rows.map(itemHTML).join('')}</section>` : '';
  }).join('');
}

function itemHTML(s) {
  const loc = s.location
    ? `${esc(locationLabel(s.location))} · Block ${esc(s.location.block)} · ${esc(F.name(s.location.floor_id))}`
    : s.location_id ? 'Location no longer available' : 'No location';
  return `<article class="item-card"><div class="min-w-0">
      <div class="small fw-bold">${fmtTime(s.start_time)} – ${fmtTime(s.end_time)} <span class="badge-wf info ms-1">${TYPES[s.schedule_type]}</span></div>
      <div class="fw-semibold mt-1">${esc(s.title)}</div>
      <div class="small text-muted-wf">${icon('pin', 'ico-sm')} ${loc}</div>
      ${s.notes ? `<div class="small mt-1">${esc(s.notes)}</div>` : ''}</div>
    <div class="row-actions">
      ${s.location ? `<a class="btn-wf btn-accent-wf btn-sm-wf" href="${rootUrl('navigation.html?to=' + s.location.id)}">${icon('route')}Navigate</a>` : ''}
      <button type="button" class="btn-wf btn-ghost btn-sm-wf" data-act="edit" data-id="${s.id}">${icon('edit')}Edit</button>
      <button type="button" class="btn-wf btn-danger-ghost btn-sm-wf" data-act="del" data-id="${s.id}">${icon('trash')}Delete</button>
    </div></article>`;
}

function onListClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const item = items.find((x) => x.id === Number(b.dataset.id));
  if (b.dataset.act === 'edit') openForm(item);
  if (b.dataset.act === 'del') remove(item);
}

function locationOptions(item) {
  const groups = floors.map((f) => {
    const ls = locs.filter((l) => l.floor_id === f.id).sort((a, b) => a.block.localeCompare(b.block) || a.name_en.localeCompare(b.name_en));
    return ls.length ? `<optgroup label="${esc(f.name)}">${ls.map((l) => `<option value="${l.id}" ${item?.location_id === l.id ? 'selected' : ''}>${esc(locationLabel(l))} — Block ${esc(l.block)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  const hiddenCurrent = item?.location_id && !locs.some((l) => l.id === item.location_id)
    ? `<option value="${item.location_id}" selected>Current location (no longer public)</option>` : '';
  return `<option value="">— No location —</option>${hiddenCurrent}${groups}`;
}

function openForm(item = null) {
  const m = openModal({
    title: item ? 'Edit schedule item' : 'Add schedule item',
    html: `<form novalidate>
      <div class="mb-3"><label class="form-label" for="sTitle">Title <span class="req">*</span></label>
        <input id="sTitle" name="title" class="form-control" required maxlength="120" value="${esc(item?.title || '')}" placeholder="e.g. Lecture, Lecture Room 6"></div>
      <div class="row g-2">
        <div class="col-6 mb-3"><label class="form-label" for="sType">Type</label>
          <select id="sType" name="schedule_type" class="form-select">${Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${(item?.schedule_type || 'class') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="col-6 mb-3"><label class="form-label" for="sDay">Day <span class="req">*</span></label>
          <select id="sDay" name="day_of_week" class="form-select" required>${DAYS.map((d, i) => `<option value="${i + 1}" ${(item?.day_of_week || todayDow()) === i + 1 ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
        <div class="col-6 mb-3"><label class="form-label" for="sStart">Start <span class="req">*</span></label>
          <input type="time" id="sStart" name="start_time" class="form-control" required value="${fmtTime(item?.start_time)}"></div>
        <div class="col-6 mb-3"><label class="form-label" for="sEnd">End <span class="req">*</span></label>
          <input type="time" id="sEnd" name="end_time" class="form-control" required value="${fmtTime(item?.end_time)}"></div>
      </div>
      <div class="mb-3"><label class="form-label" for="sLoc">Location</label>
        <select id="sLoc" name="location_id" class="form-select">${locationOptions(item)}</select>
        <div class="form-text">Linking a location turns on the Navigate button.</div></div>
      <div class="mb-3"><label class="form-label" for="sNotes">Notes</label>
        <textarea id="sNotes" name="notes" class="form-control" rows="2" maxlength="500">${esc(item?.notes || '')}</textarea></div>
      <div class="form-error" role="alert" hidden></div>
      <div class="modal-actions"><button type="button" class="btn-wf btn-ghost" data-close>Cancel</button>
        <button type="submit" class="btn-wf btn-primary-wf">${item ? 'Save changes' : 'Add item'}</button></div>
    </form>`,
  });
  const form = m.el.querySelector('form');
  const err = form.querySelector('.form-error');
  const fail = (t) => { err.textContent = t; err.hidden = false; };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const fd = new FormData(form);
    const payload = {
      title: String(fd.get('title')).trim(),
      schedule_type: fd.get('schedule_type'),
      day_of_week: Number(fd.get('day_of_week')),
      start_time: fd.get('start_time'),
      end_time: fd.get('end_time'),
      location_id: fd.get('location_id') ? Number(fd.get('location_id')) : null,
      notes: String(fd.get('notes')).trim() || null,
    };
    if (!payload.title) return fail('Title is required.');
    if (payload.start_time >= payload.end_time) return fail('End time must be later than start time.');
    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true, 'Saving…');
    try {
      const q = item
        ? db().from('schedules').update(payload).eq('id', item.id).select('id')
        : db().from('schedules').insert({ ...payload, profile_id: profile.id }).select('id');
      const { data, error } = await q;
      if (error) throw error;
      if (!data?.length) throw new Error('Nothing was saved. You may not have permission.');
      m.close();
      toast(item ? 'Schedule item updated.' : 'Schedule item added.', 'success');
      await load();
    } catch (ex) { fail(friendlyError(ex)); setBusy(btn, false); }
  });
}

async function remove(item) {
  const ok = await confirmDialog({ title: 'Delete schedule item?', message: `“${item.title}” will be permanently deleted.`, confirmText: 'Delete', danger: true });
  if (!ok) return;
  const { data, error } = await db().from('schedules').delete().eq('id', item.id).select('id');
  if (error || !data?.length) { toast(error ? friendlyError(error) : 'Nothing was deleted.', 'error'); return; }
  toast('Schedule item deleted.', 'success');
  await load();
}