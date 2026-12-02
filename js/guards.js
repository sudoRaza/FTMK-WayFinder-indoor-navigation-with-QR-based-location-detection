import { getProfile } from './auth.js';
import { isConfigured } from './supabase-client.js';
import { rootUrl, toast, friendlyError, stateBox } from './utils.js';

// UI guard only — the real protection is Row Level Security in the database.
export async function requireRole(roles) {
  const page = document.getElementById('page');
  if (!isConfigured) { if (page) page.innerHTML = stateBox('blocked', 'Setup required', 'This page needs Supabase. Paste your Project URL and Publishable Key into js/config.js.'); return null; }
  let p = null;
  try { p = await getProfile(); } catch (e) { toast(friendlyError(e), 'error'); }
  if (!p) { location.replace(rootUrl('login.html') + '?next=' + encodeURIComponent(location.pathname + location.search)); return null; }
  if (!roles.includes(p.role)) { location.replace(rootUrl(p.role === 'admin' ? 'admin/dashboard.html' : 'index.html') + '?denied=1'); return null; }
  return p;
}