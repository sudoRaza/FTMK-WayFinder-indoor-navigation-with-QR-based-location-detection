import { initLayout, ROLE_LABEL } from '../layout.js';
import { requireRole } from '../guards.js';
import { db } from '../supabase-client.js';
import { fetchAll } from '../map-data.js';
import { $, esc, toast, confirmDialog, friendlyError, stateBox, fmtDateTime, setBusy } from '../utils.js';

let rows = [], roleFilter = 'all', text = '';
await initLayout({ active: 'users', admin: true });
const me = await requireRole(['admin']);
if (me) init();

function init() {
  $('#page').innerHTML = `<div class="page-head"><div><h1 class="page-title">Users & roles</h1>
    <p class="text-muted-wf m-0">New accounts always start as Student. Verify a lecturer (e.g. by official staff email) before changing the role. The first administrator is created with SQL (see SETUP_SUPABASE.md).</p></div></div>
    <section class="card-wf glass"><div class="toolbar">
      <div class="chip-row" role="group" aria-label="Filter by role">${['all', 'student', 'lecturer', 'admin'].map((r) => `<button type="button" class="chip" data-role="${r}" aria-pressed="${r === 'all'}">${r === 'all' ? 'All' : ROLE_LABEL[r]}</button>`).join('')}</div>
      <div class="search-field sm"><input type="search" id="uSearch" placeholder="Search name or email…" aria-label="Search users"></div>
    </div><div class="table-wrap" id="uList">${stateBox('loading', 'Loading users…')}</div></section>`;
  $('.chip-row').addEventListener('click', (e) => {
    const b = e.target.closest('[data-role]');
    if (!b) return;
    roleFilter = b.dataset.role;
    document.querySelectorAll('.chip-row .chip').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    render();
  });
  $('#uSearch').addEventListener('input', (e) => { text = e.target.value.trim().toLowerCase(); render(); });
  $('#uList').addEventListener('change', (e) => {
    const sel = e.target.closest('select[data-id]');
    if (!sel) return;
    const r = rows.find((x) => x.id === sel.dataset.id);
    document.querySelector(`button[data-save="${sel.dataset.id}"]`).disabled = sel.value === r.role;
  });
  $('#uList').addEventListener('click', (e) => { const b = e.target.closest('button[data-save]'); if (b) save(b); });
  load();
}

async function load() {
  try {
    rows = await fetchAll(() => db().from('profiles').select('id, full_name, email, role, created_at').order('created_at', { ascending: false }));
    render();
  } catch (e) { $('#uList').innerHTML = stateBox('error', 'Could not load users', friendlyError(e)); }
}

function render() {
  const list = rows.filter((r) => (roleFilter === 'all' || r.role === roleFilter) && (!text || `${r.full_name} ${r.email}`.toLowerCase().includes(text)));
  if (!list.length) { $('#uList').innerHTML = stateBox('empty', 'No users match'); return; }
  $('#uList').innerHTML = `<table class="table-wf"><thead><tr><th scope="col">User</th><th scope="col">Registered</th><th scope="col">Role</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead><tbody>
    ${list.map((r) => {
      const self = r.id === me.id;
      return `<tr><td data-label="User"><div class="fw-semibold">${esc(r.full_name)}${self ? ' <span class="badge-wf info">You</span>' : ''}</div><div class="small text-muted-wf">${esc(r.email)}</div></td>
        <td data-label="Registered">${fmtDateTime(r.created_at)}</td>
        <td data-label="Role"><select class="form-select form-select-sm" data-id="${r.id}" aria-label="Role for ${esc(r.full_name)}" ${self ? 'disabled title="You cannot change your own role"' : ''}>${['student', 'lecturer', 'admin'].map((x) => `<option value="${x}" ${r.role === x ? 'selected' : ''}>${ROLE_LABEL[x]}</option>`).join('')}</select></td>
        <td class="row-actions"><button type="button" class="btn-wf btn-primary-wf btn-sm-wf" data-save="${r.id}" disabled>Save role</button></td></tr>`;
    }).join('')}</tbody></table>`;
}

async function save(btn) {
  const id = btn.dataset.save;
  const r = rows.find((x) => x.id === id);
  const newRole = document.querySelector(`select[data-id="${id}"]`).value;
  const ok = await confirmDialog({
    title: 'Change role?',
    message: `Change ${r.full_name} from ${ROLE_LABEL[r.role]} to ${ROLE_LABEL[newRole]}?${newRole === 'admin' ? ' Administrators get full control of all FTMK WayFinder data.' : ''}`,
    confirmText: 'Change role',
  });
  if (!ok) return;
  setBusy(btn, true, 'Saving…');
  try {
    const { error } = await db().rpc('set_user_role', { target_user: id, new_role: newRole });
    if (error) throw error;
    toast(`${r.full_name} is now ${ROLE_LABEL[newRole]}.`, 'success');
    await load();
  } catch (e) { toast(friendlyError(e), 'error'); setBusy(btn, false); }
}