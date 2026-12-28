import { db, isConfigured } from './supabase-client.js';
import { getRole } from './auth.js';
import { LOCATION_TYPES } from './utils.js';

const cache = {};
function memo(key, fn) { if (!cache[key]) cache[key] = fn().catch((e) => { delete cache[key]; throw e; }); return cache[key]; }

// Supabase returns at most 1000 rows per request, so page through results.
export async function fetchAll(make, page = 1000, max = 50000) {
  const out = [];
  for (let from = 0; from < max; from += page) {
    const { data, error } = await make().range(from, from + page - 1);
    if (error) throw error;
    out.push(...data);
    if (data.length < page) break;
  }
  return out;
}

export const loadFloors = () => memo('floors', () => fetchAll(() => db().from('floors').select('id, level_no, name, plan_svg').order('level_no')));
export const loadLocations = () => memo('locs', () => fetchAll(() => db().from('locations').select('id, floor_id, node_id, block, room_code, name_ms, name_en, location_type').eq('is_accessible', true).order('id')));
export const loadStaff = () => memo('staff', () => fetchAll(() => db().from('staff_members').select('id, full_name, title, department, email, office_location_id').order('id')));
export const loadGraph = () => memo('graph', async () => {
  const [nodes, edges] = await Promise.all([
    fetchAll(() => db().from('route_nodes').select('id, floor_id, node_type, x, y, label').eq('is_active', true).order('id')),
    fetchAll(() => db().from('route_edges').select('id, from_node_id, to_node_id, distance, edge_type, is_active').eq('is_active', true).order('id')),
  ]);
  return { nodes, edges };
});

export function floorLookup(floors) {
  const byId = new Map(floors.map((f) => [f.id, f]));
  return { byId, name: (id) => byId.get(id)?.name ?? `Floor ${id}`, level: (id) => byId.get(id)?.level_no ?? 0 };
}

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9/ -]/g, ' ').replace(/\s+/g, ' ').trim();

export function searchAll(locs, staff, query, limit = 12) {
  const q = norm(query);
  if (!q) return [];
  const tokens = q.split(' ');
  const byId = new Map(locs.map((l) => [l.id, l]));
  const out = [];
  for (const l of locs) {
    const hay = norm([l.room_code, l.name_en, l.name_ms, `block ${l.block}`, `blok ${l.block}`, LOCATION_TYPES[l.location_type], l.location_type?.replace('_', ' ')].join(' | '));
        const words = hay.split(' ');
    if (!tokens.every((t) => (t.length === 1 ? words.includes(t) : hay.includes(t)))) continue;
    let score = 0;
    const code = norm(l.room_code);
    if (code && code === q) score += 100;
    if (code && code.startsWith(q)) score += 40;
    if (norm(l.name_en).startsWith(q) || norm(l.name_ms).startsWith(q)) score += 30;
    out.push({ loc: l, score: score + 10 - Math.min(10, hay.length / 20) });
  }
  for (const s of staff) {
    const l = byId.get(s.office_location_id);
    if (!l) continue;
    const hay = norm([s.full_name, s.title, s.department].join(' '));
    if (tokens.every((t) => hay.includes(t))) out.push({ loc: l, staff: s, score: 20 + (norm(s.full_name).startsWith(q) ? 30 : 0) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

// Usage log for admin reports. The database checks user_type against the real account (migration 001).
export async function logActivity({ activity_type, destination_location_id = null, search_query = null, start_method = null }) {
  if (!isConfigured) return;
  try {
    const user_type = await getRole();
    const { error } = await db().from('navigation_logs').insert({ activity_type, destination_location_id, search_query: search_query ? String(search_query).slice(0, 200) : null, start_method, user_type });
    if (error) throw error;
  } catch (e) { console.warn('Usage log skipped:', e?.message || e); }
}