import { initLayout } from '../layout.js';
import { requireRole } from '../guards.js';
import { db } from '../supabase-client.js';
import { fetchAll } from '../map-data.js';
import { $, esc, toast, confirmDialog, openModal, friendlyError, stateBox, fmtDateTime, locationLabel, rootUrl, setBusy } from '../utils.js';
import { icon } from '../icons.js';

const STATUS = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };
let rows = [], filter = 'pending';
await initLayout({ active: 'issue-reports', admin: true });
const me = await requireRole(['admin']);
if (me) await init();

async function init() {
  $('#page').innerHTML = `<div class="page-head"><div><h1 class="page-title">Issue reports</h1><p class="text-muted-wf m-0">Reports submitted by lecturers. Review them, add remarks, then correct the data.</p></div></div>
    <section class="card-wf glass"><div class="toolbar"><div class="chip-row" role="group" aria-label="Filter by status">
      ${['pending', 'approved', 'rejected', 'all'].map((s) => `<button type="button" class="chip" data-s="${s}" aria-pressed="${s === filter}">${s === 'all' ? 'All' : STATUS[s]}</button>`).join('')}
    </div></div><div id="rList">${stateBox('loading', 'Loading reports…')}</div></section>`;
  $('.chip-row').addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    filter = b.dataset.s;
    document.querySelectorAll('.chip-row .chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    render();
  });
  $('#rList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-review]');
    if (b) review(rows.find((r) => r.id === Number(b.dataset.review)));
  });
  await load();
  const rid = Number(new URLSearchParams(location.search).get('review'));
  if (rid) { const r = rows.find((x) => x.id === rid); if (r) review(r); }
}

async function load() {
  try {
    rows = await fetchAll(() => db().from('issue_reports')
      .select('id, description, suggested_correction, status, admin_remarks, created_at, reviewed_at, location_id, reporter:profiles!issue_reports_reporter_id_fkey(full_name, email), reviewer:profiles!issue_reports_reviewed_by_fkey(full_name), location:locations(id, name_en, room_code, block, floor_id, node_id)')
      .order('created_at', { ascending: false }));
    render();
  } catch (e) { $('#rList').innerHTML = stateBox('error', 'Could not load reports', friendlyError(e)); }
}

function render() {
  const list = rows.filter((r) => filter === 'all' || r.status === filter);
  if (!list.length) { $('#rList').innerHTML = stateBox('empty', filter === 'pending' ? 'No pending reports' : 'No reports in this view'); return; }
  $('#rList').innerHTML = list.map((r) => `<article class="item-card"><div class="min-w-0 w-100">
      <div class="d-flex justify-content-between gap-2 flex-wrap"><strong>#${r.id} · ${esc(r.location ? locationLabel(r.location) : 'Location deleted')}</strong><span class="badge-wf ${r.status}">${STATUS[r.status]}</span></div>
      <div class="small text-muted-wf">By ${esc(r.reporter?.full_name || 'Unknown')} (${esc(r.reporter?.email || '—')}) · ${fmtDateTime(r.created_at)}</div>
      <p class="mb-1 mt-2">${esc(r.description)}</p>
      ${r.suggested_correction ? `<p class="small mb-1"><strong>Suggested:</strong> ${esc(r.suggested_correction)}</p>` : ''}
      ${r.admin_remarks ? `<p class="small mb-1 admin-remark"><strong>Remarks:</strong> ${esc(r.admin_remarks)}</p>` : ''}
      ${r.reviewed_at ? `<p class="small text-muted-wf mb-0">Reviewed by ${esc(r.reviewer?.full_name || 'admin')} · ${fmtDateTime(r.reviewed_at)}</p>` : ''}
    </div><div class="row-actions"><button type="button" class="btn-wf ${r.status === 'pending' ? 'btn-primary-wf' : 'btn-ghost'} btn-sm-wf" data-review="${r.id}">${icon('edit')}${r.status === 'pending' ? 'Review' : 'Edit remarks'}</button></div></article>`).join('');
}

function review(r) {
  if (!r) return;
  const pending = r.status === 'pending';
  const loc = r.location;
  const m = openModal({
    title: `Report #${r.id}`, wide: true,
    html: `<div class="mb-3"><div class="kv-label">Location</div><div class="fw-semibold">${esc(loc ? locationLabel(loc) : 'Location deleted')}</div>
      <div class="kv-label mt-2">Description</div><p class="mb-1">${esc(r.description)}</p>
      ${r.suggested_correction ? `<div class="kv-label mt-2">Suggested correction</div><p class="mb-1">${esc(r.suggested_correction)}</p>` : ''}</div>
      ${loc ? `<div class="btn-row mb-3"><a class="btn-wf btn-ghost btn-sm-wf" href="${rootUrl('admin/locations.html?edit=' + loc.id)}" target="_blank" rel="noopener">${icon('building')}Edit location</a>
        <a class="btn-wf btn-ghost btn-sm-wf" href="${rootUrl('admin/route-nodes.html' + (loc.node_id ? '?edit=' + loc.node_id : ''))}" target="_blank" rel="noopener">${icon('node')}Route nodes</a>
        <a class="btn-wf btn-ghost btn-sm-wf" href="${rootUrl('admin/qr-checkpoints.html')}" target="_blank" rel="noopener">${icon('qr')}QR checkpoints</a></div>` : ''}
      <form novalidate>
        ${pending ? `<fieldset class="mb-3"><legend class="form-label">Decision <span class="req">*</span></legend>
          <div class="form-check"><input class="form-check-input" type="radio" name="status" id="stA" value="approved" required><label class="form-check-label" for="stA">Approve: the report is valid (fix the data using the links above)</label></div>
          <div class="form-check"><input class="form-check-input" type="radio" name="status" id="stR" value="rejected"><label class="form-check-label" for="stR">Reject: no change needed</label></div></fieldset>`
          : `<p class="small">Status: <span class="badge-wf ${r.status}">${STATUS[r.status]}</span>. A reviewed decision is final; you can still update the remarks.</p>`}
        <div class="mb-3"><label class="form-label" for="rRem">Admin remarks</label><textarea id="rRem" name="admin_remarks" class="form-control" rows="3" maxlength="1000" placeholder="Visible to the lecturer who reported it.">${esc(r.admin_remarks || '')}</textarea></div>
        <div class="form-error" role="alert" hidden></div>
        <div class="modal-actions"><button type="button" class="btn-wf btn-ghost" data-close>Cancel</button><button type="submit" class="btn-wf btn-primary-wf">${pending ? 'Save decision' : 'Save remarks'}</button></div>
      </form>`,
  });
  const form = m.el.querySelector('form'), err = form.querySelector('.form-error');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const remarks = form.elements.admin_remarks.value.trim() || null;
    const payload = { admin_remarks: remarks };
    if (pending) {
      const status = form.querySelector('input[name=status]:checked')?.value;
      if (!status) { err.textContent = 'Choose Approve or Reject.'; err.hidden = false; return; }
      if (status === 'rejected' && !remarks) { err.textContent = 'Please add a remark explaining why the report is rejected.'; err.hidden = false; return; }
      const ok = await confirmDialog({ title: status === 'approved' ? 'Approve report?' : 'Reject report?', message: 'The decision cannot be changed afterwards.', confirmText: status === 'approved' ? 'Approve' : 'Reject' });
      if (!ok) return;
      payload.status = status;
    }
    const btn = form.querySelector('[type=submit]');
    setBusy(btn, true, 'Saving…');
    try {
      const { data, error } = await db().from('issue_reports').update(payload).eq('id', r.id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Nothing was saved.');
      m.close();
      toast('Report updated.', 'success');
      await load();
    } catch (ex) { err.textContent = friendlyError(ex); err.hidden = false; setBusy(btn, false); }
  });
}