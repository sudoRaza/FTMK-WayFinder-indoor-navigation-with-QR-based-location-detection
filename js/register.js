import { initLayout, ROLE_LABEL } from './layout.js';
import { isConfigured } from './supabase-client.js';
import { signUp, getProfile, homeFor } from './auth.js';
import { $, friendlyError, setBusy, stateBox, normEmail, roleForEmail, passwordProblem, mountPasswordMeter } from './utils.js';

await initLayout({ active: 'register' });
const form = $('#registerForm'), err = $('#registerError'), hint = $('#roleHint');
const EMAIL_HELP = 'Students: matric number@student.utem.edu.my. Lecturers: name@utem.edu.my.';

const showRole = () => {
  const role = roleForEmail(form.elements.email.value);
  hint.textContent = role ? `Detected as ${ROLE_LABEL[role]}.` : EMAIL_HELP;
};
form.elements.email.addEventListener('input', showRole);
showRole();
mountPasswordMeter(form.elements.password);

if (!isConfigured) form.querySelectorAll('input, button').forEach((x) => { x.disabled = true; });
else { try { const p = await getProfile(); if (p) location.replace(homeFor(p.role)); } catch { /* stay */ } }

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  err.hidden = true;
  const fail = (t) => { err.textContent = t; err.hidden = false; };
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const fullName = form.elements.full_name.value.trim();
  const email = normEmail(form.elements.email.value);
  const pw = form.elements.password.value;
  const role = roleForEmail(email);
  if (fullName.length < 2) return fail('Please enter your full name.');
  if (!role) return fail(`Please use a valid UTeM email. ${EMAIL_HELP}`);
  const problem = passwordProblem(pw);
  if (problem) return fail(problem);
  if (pw !== form.elements.password2.value) return fail('The two passwords do not match.');
  const btn = $('#registerBtn');
  setBusy(btn, true, 'Creating account…');
  try {
    const data = await signUp({ fullName, email, password: pw });
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error('This email is already registered. Please log in instead.');
    if (data.session) { location.replace(homeFor(role)); return; }
    form.hidden = true;
    $('#registerDone').innerHTML = stateBox('success', `Account created as ${ROLE_LABEL[role]}`, 'Check your UTeM email and click the confirmation link, then log in.');
  } catch (ex) { fail(friendlyError(ex)); setBusy(btn, false); }
});