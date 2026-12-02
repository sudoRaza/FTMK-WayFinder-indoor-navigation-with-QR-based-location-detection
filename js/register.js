import { initLayout } from './layout.js';
import { isConfigured } from './supabase-client.js';
import { signUp, getProfile, homeFor } from './auth.js';
import { $, friendlyError, setBusy, stateBox } from './utils.js';

await initLayout({ active: 'register' });
const form = $('#registerForm'), err = $('#registerError');

if (!isConfigured) form.querySelectorAll('input, button').forEach((x) => { x.disabled = true; });
else { try { const p = await getProfile(); if (p) location.replace(homeFor(p.role)); } catch { /* stay */ } }

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.hidden = true;
  const fail = (t) => { err.textContent = t; err.hidden = false; };
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const fullName = form.elements.full_name.value.trim();
  const email = form.elements.email.value.trim();
  const pw = form.elements.password.value, pw2 = form.elements.password2.value;
  if (fullName.length < 2) return fail('Please enter your full name.');
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return fail('Password must be at least 8 characters and include a letter and a number.');
  if (pw !== pw2) return fail('The two passwords do not match.');
  const btn = $('#registerBtn');
  setBusy(btn, true, 'Creating account…');
  try {
    const data = await signUp({ fullName, email, password: pw });
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error('This email is already registered. Please log in instead.');
    if (data.session) { location.replace(homeFor('student')); return; }
    form.hidden = true;
    $('#registerDone').innerHTML = stateBox('success', 'Account created', 'Check your email and click the confirmation link, then log in.');
  } catch (ex) { fail(friendlyError(ex)); setBusy(btn, false); }
});