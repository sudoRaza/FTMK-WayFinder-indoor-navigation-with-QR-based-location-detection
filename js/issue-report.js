import { initLayout } from './layout.js';
import { requireRole } from './guards.js';
import { db } from './supabase-client.js';
import { loadFloors, loadLocations, floorLookup } from './map-data.js';
import { $, esc, toast, friendlyError, stateBox, setBusy, fmtDateTime, locationLabel } from './utils.js';
import { icon } from './icons.js';

// The schema has no category column, so the category is stored as a prefix of the description.
const CATEGORIES = ['Incorrect or outdated location details', 'Missing facility', 'Damaged or missing QR checkpoint', 'Inaccurate route', 'Other'];
const STATUS = { pending: 'Pending review', approved: 'Approved', rejected: 'Rejected' };
let profile = null, locs = [], floors = [], F = floorLookup([]);

await initLayout({ active: 'issue' });
profile = await requireRole(['lecturer']);
if (profile) await init();

async function init() {
  $('#page').innerHTML = `<div class="page-head"><div><h1 class="page-title">Report a location issue</h1>
    <p class="text-muted-wf m-0">Tell the administrator about wrong location details, missing facilities, damaged QR checkpoints or inaccurate routes.</p></div></div>
    <div class="grid-2 align-items-start">
      <section class="card-wf glass" aria-labelledby="formH"><h2 class="h6" id="formH">New report</h2>
        <form id="issueForm" novalidate>
          <div class="mb-3"><label class="form-label" for="iLoc">Affected location <span class="req">*</span></label><select id="iLoc" name="location_id" class="form-select" required></select></div>
          <div class="mb-3"><label class="form-label" for="iCat">Issue type <span class="req">*</span></label>
            <select id="iCat" name="category" class="form-select" required>${CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
          <div class="mb-3"><label class="form-label" for="iDesc">Description <span class="req">*</span></label>
            <textarea id="iDesc" name="description" class="form-control" rows="4" required minlength="10" maxlength="1000" placeholder="What is wrong? Be as specific as possible."></textarea></div>
          <div class="mb-3"><label class="form-label" for="iFix">Suggested correction</label>
            <textarea id="iFix" name="suggested_correction" class="form-control" rows="3" maxlength="1000" placeholder="Optional: what should it say or be?"></textarea></div>
          <div class="form-error" role="alert" hidden></div>
          <button type="submit" class="btn-wf btn-primary-wf w-100">${icon('alert')}Submit report</button>
        </form><div id="confirmBox" class="mt-3"></div></section>
      <section class="card-wf glass" aria-labelledby="histH"><h2 class="h6" id="histH">My reports</h2><div id="history">${stateBox('loading', 'Loading your reports…')}</div></section>
    </div>`;
  try {
    [floors, locs] = await Promise.all([loadFloors(), loadLocations()]);
    F = floorLookup(floors);
    $('#iLoc').innerHTML = '<option value="">Choose a location…</option>' + floors.map((f) => {
      const ls = locs.filter((l) => l.floor_id === f.id).sort((a, b) => a.block.localeCompare(b.block) || a.name_en.localeCompare(b.name_en));
      return ls.length ? `<optgroup label="${esc(f.name)}">${ls.map((l) => `<option value="${l.id}">${esc(locationLabel(l))} — Block ${esc(l.block)}</option>`).join('')}</optgroup>` : '';
    }).join('');
  } catch (e) { toast('Locations could not be loaded: ' + friendlyError(e), 'error'); }
  $('#issueForm').addEventListener('submit', submit);
  await loadHistory();
}

async function submit(e) {
  e.preventDefault();
  const form = e.currentTarget, err = form.querySelector('.form-error');
  err.hidden = true;
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const fd = new FormData(form);
  const desc = String(fd.get('description')).trim();
  if (desc.length < 10) { err.textContent = 'Please describe the issue in at least 10 characters.'; err.hidden = false; return; }
  const btn = form.querySelector('[type=submit]');
  setBusy(btn, true, 'Submitting…');
  try {
    const { data, error } = await db().from('issue_reports').insert({
      reporter_id: profile.id,
      location_id: Number(fd.get('location_id')),
      description: `[${fd.get('category')}] ${desc}`,
      suggested_correction: String(fd.get('suggested_correction')).trim() || null,
    }).select('id').single();
    if (error) throw error;
    form.reset();
    $('#confirmBox').innerHTML = stateBox('success', `Report #${data.id} submitted`, 'The administrator will review it. You can follow its status under “My reports”.');
    toast('Report submitted.', 'success');
    await loadHistory();
  } catch (ex) { err.textContent = friendlyError(ex); err.hidden = false; }
  finally { setBusy(btn, false); }
}

async function loadHistory() {
  const box = $('#history');
  const { data, error } = await db().from('issue_reports')
    .select('id, description, suggested_correction, status, admin_remarks, created_at, reviewed_at, location:locations(name_en, room_code, block, floor_id)')
    .eq('reporter_id', profile.id).order('created_at', { ascending: false });
  if (error) { box.innerHTML = stateBox('error', 'Could not load your reports', friendlyError(error)); return; }
  if (!data.length) { box.innerHTML = stateBox('empty', 'No reports yet', 'Reports you submit will appear here with their status.'); return; }
  box.innerHTML = data.map((r) => `<article class="item-card"><div class="min-w-0 w-100">
      <div class="d-flex justify-content-between gap-2 flex-wrap"><strong>#${r.id} · ${esc(r.location ? locationLabel(r.location) : 'Location no longer public')}</strong><span class="badge-wf ${r.status}">${STATUS[r.status]}</span></div>
      <div class="small text-muted-wf">Submitted ${fmtDateTime(r.created_at)}${r.reviewed_at ? ` · Reviewed ${fmtDateTime(r.reviewed_at)}` : ''}</div>
      <p class="mb-1 mt-2">${esc(r.description)}</p>
      ${r.suggested_correction ? `<p class="small mb-1"><strong>Suggested:</strong> ${esc(r.suggested_correction)}</p>` : ''}
      ${r.admin_remarks ? `<p class="small mb-0 admin-remark"><strong>Admin remarks:</strong> ${esc(r.admin_remarks)}</p>` : ''}
    </div></article>`).join('');
}