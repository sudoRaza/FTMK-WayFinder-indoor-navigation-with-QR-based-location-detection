import { initLayout } from './layout.js';
import { isConfigured } from './supabase-client.js';
import { signIn, getProfile, signOut, requestPasswordReset, homeFor } from './auth.js';
import { $, toast, friendlyError, setBusy, safeNext } from './utils.js';

await initLayout({ active: 'login' });
const form = $('#loginForm'), err = $('#loginError');
const next = safeNext(new URLSearchParams(location.search).get('next'));
const destFor = (p) => (p.role === 'admin'
  ? (next?.includes('/admin/') ? next : homeFor('admin'))
  : (next && !next.includes('/admin/') ? next : homeFor(p.role)));

if (!isConfigured) form.querySelectorAll('input, button').forEach((x) => { x.disabled = true; });
else { try { const p = await getProfile(); if (p) location.replace(destFor(p)); } catch { /* stay on login */ } }

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.hidden = true;
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const btn = $('#loginBtn');
  setBusy(btn, true, 'Logging in…');
  try {
    await signIn(form.elements.email.value.trim(), form.elements.password.value);
    const p = await getProfile(true);
    if (!p) { await signOut(); throw new Error('Your account profile was not found. Please contact the administrator.'); }
    location.replace(destFor(p));
  } catch (ex) { err.textContent = friendlyError(ex); err.hidden = false; setBusy(btn, false); }
});

$('#forgotBtn').addEventListener('click', async () => {
  const email = form.elements.email;
  if (!email.value.trim() || !email.checkValidity()) { toast('Enter your email address above first, then tap “Forgot password?”.', 'error'); email.focus(); return; }
  try { await requestPasswordReset(email.value.trim()); toast('If that email is registered, a password-reset link has been sent.', 'success'); }
  catch (ex) { toast(friendlyError(ex), 'error'); }
});