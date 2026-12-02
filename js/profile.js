import { initLayout, confirmLogout, ROLE_LABEL } from './layout.js';
import { requireRole } from './guards.js';
import { db, supabase } from './supabase-client.js';
import { $, esc, toast, friendlyError, setBusy, fmtDateTime } from './utils.js';
import { icon } from './icons.js';

await initLayout({ active: 'profile' });
const p = await requireRole(['student', 'lecturer', 'admin']);
if (p) init();

function init() {
  $('#page').innerHTML = `<div class="page-head"><div><h1 class="page-title">My profile</h1><p class="text-muted-wf m-0">Account details and security.</p></div></div>
  <div class="grid-2 align-items-start">
    <section class="card-wf glass" aria-labelledby="accH"><h2 class="h6" id="accH">Account</h2>
      <form id="nameForm" novalidate>
        <div class="mb-3"><label class="form-label" for="pName">Full name</label><input id="pName" name="full_name" class="form-control" required minlength="2" maxlength="100" value="${esc(p.full_name)}"></div>
        <div class="mb-3"><label class="form-label" for="pEmail">Email</label><input id="pEmail" class="form-control" value="${esc(p.email)}" readonly></div>
        <p class="small mb-3">Role: <span class="role-badge role-${p.role}">${ROLE_LABEL[p.role]}</span> · Member since ${fmtDateTime(p.created_at)}</p>
        ${p.role === 'student' ? '<p class="small text-muted-wf">Are you a lecturer? Ask the FTMK WayFinder administrator to verify your account and change your role.</p>' : ''}
        <button type="submit" class="btn-wf btn-primary-wf">Save name</button>
      </form></section>
    <section class="card-wf glass" id="pwCard" aria-labelledby="pwH"><h2 class="h6" id="pwH">Change password</h2>
      <form id="pwForm" novalidate>
        <div class="mb-3"><label class="form-label" for="pPw">New password</label><input type="password" id="pPw" name="password" class="form-control" required minlength="8" autocomplete="new-password"></div>
        <div class="mb-3"><label class="form-label" for="pPw2">Confirm new password</label><input type="password" id="pPw2" name="password2" class="form-control" required minlength="8" autocomplete="new-password"></div>
        <button type="submit" class="btn-wf btn-primary-wf">Update password</button>
      </form></section>
  </div>
  <section class="card-wf glass"><h2 class="h6">Session</h2><p class="text-muted-wf small">Log out of FTMK WayFinder on this device.</p>
    <button type="button" class="btn-wf btn-danger-wf" id="logoutBtn2">${icon('logout')}Log out</button></section>`;

  $('#logoutBtn2').addEventListener('click', confirmLogout);

  $('#nameForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    if (!f.checkValidity()) { f.reportValidity(); return; }
    const btn = f.querySelector('[type=submit]');
    setBusy(btn, true, 'Saving…');
    try {
      const { data, error } = await db().from('profiles').update({ full_name: f.elements.full_name.value.trim() }).eq('id', p.id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Nothing was saved.');
      toast('Name updated.', 'success');
      setTimeout(() => location.reload(), 700);
    } catch (ex) { toast(friendlyError(ex), 'error'); setBusy(btn, false); }
  });

  $('#pwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    if (!f.checkValidity()) { f.reportValidity(); return; }
    const pw = f.elements.password.value;
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) { toast('Use at least 8 characters with a letter and a number.', 'error'); return; }
    if (pw !== f.elements.password2.value) { toast('The two passwords do not match.', 'error'); return; }
    const btn = f.querySelector('[type=submit]');
    setBusy(btn, true, 'Updating…');
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
      f.reset();
      toast('Password updated.', 'success');
    } catch (ex) { toast(friendlyError(ex), 'error'); }
    finally { setBusy(btn, false); }
  });

  if (new URLSearchParams(location.search).get('reset') === '1') {
    $('#pwCard').classList.add('highlight');
    $('#pPw').focus();
    toast('Set your new password below.', 'info');
  }
}