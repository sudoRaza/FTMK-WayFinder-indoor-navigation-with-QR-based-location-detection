import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
export const configured = !SUPABASE_URL.startsWith('PASTE');
export const sb = createClient(configured ? SUPABASE_URL : 'https://invalid.local', configured ? SUPABASE_KEY : 'x');
// role used for usage logs; computed by the database, never trusted from the client
export async function logUsage(row) { const { data } = await sb.rpc('current_user_type'); await sb.from('navigation_logs').insert({ ...row, user_type: data || 'guest' }); }
