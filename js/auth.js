import { supabase } from './supabase-client.js';
import { rootUrl } from './utils.js';

let cache; // undefined = not loaded yet, null = guest
supabase?.auth.onAuthStateChange((event) => {
  if (['SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED'].includes(event)) cache = undefined;
});

export async function getSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session ?? null;
}

export async function getProfile(force = false) {
  if (!supabase) return null;
  if (cache !== undefined && !force) return cache;
  const session = await getSession();
  if (!session) return (cache = null);
  const { data, error } = await supabase.from('profiles').select('id, full_name, email, role, created_at').eq('id', session.user.id).maybeSingle();
  if (error) throw error;
  return (cache = data ?? null);
}

export async function getRole() {
  try { return (await getProfile())?.role ?? 'guest'; } catch { return 'guest'; }
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  cache = undefined;
  return data;
}

// Role is NOT sent: the database always creates new accounts as 'student' (see migration 001).
export async function signUp({ fullName, email, password }) {
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName }, emailRedirectTo: rootUrl('login.html') } });
  if (error) throw error;
  return data;
}

export async function signOut() {
  try { await supabase?.auth.signOut(); } finally { cache = null; sessionStorage.removeItem('wf_start'); }
}

export async function requestPasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: rootUrl('profile.html?reset=1') });
  if (error) throw error;
}

export const homeFor = (role) => rootUrl(role === 'admin' ? 'admin/dashboard.html' : 'index.html');