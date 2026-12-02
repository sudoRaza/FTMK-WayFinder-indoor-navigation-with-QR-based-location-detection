import { sb, configured, logUsage } from './supabase-client.js';
import { buildGraph, dijkstra } from './route-engine.js';
const $ = id => document.getElementById(id); const say = (t, bad) => { $('msg').textContent = t; $('msg').className = bad ? 'err' : ''; };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
(async () => {
  const from = Number(sessionStorage.getItem('wf_from')), to = Number(new URLSearchParams(location.search).get('to'));
  if (!configured) return say('Supabase is not configured yet (js/config.js).', true);
  if (!from) return say('Set your current location first (scan a QR code or select it manually).', true);
  if (!to) return say('Choose a destination first.', true);
  const [n, e, f, l] = await Promise.all([
    sb.from('route_nodes').select('id,floor_id,x,y,label'), sb.from('route_edges').select('*'),
    sb.from('floors').select('id,level_no,plan_svg'), sb.from('locations').select('id,node_id,name_en,room_code')]);
  const err = n.error || e.error || f.error || l.error; if (err) return say('Could not load route data: ' + err.message, true);
  const node = new Map(n.data.map(x => [x.id, x])), floor = new Map(f.data.map(x => [x.id, x])), loc = new Map(l.data.filter(x => x.node_id).map(x => [x.node_id, x]));
  if (!node.has(from) || !node.has(to)) return say('A selected point is inactive or unavailable. Pick another.', true);
  const r = dijkstra(buildGraph(e.data), from, to);
  if (!r) return say('No connected route found between these points (route data may be incomplete).', true);
  const name = id => loc.get(id)?.name_en || node.get(id)?.label || 'next point';
  say(r.steps.length ? `Route found · total distance ${r.total} (plan units)` : 'You are already at the destination.');
  $('steps').innerHTML = r.steps.map(s => s.type === 'walkway' ? `<li>Walk to ${esc(name(s.to))}</li>`
    : `<li>Take the ${s.type} to Level ${floor.get(node.get(s.to).floor_id)?.level_no}</li>`).join('');
  const byFloor = new Map();
  r.nodes.forEach(id => { const fl = node.get(id).floor_id; (byFloor.get(fl) || byFloor.set(fl, []).get(fl)).push(node.get(id)); });
  $('maps').innerHTML = [...byFloor].map(([fid, pts]) => { const fl = floor.get(fid);
    return `<section class="card"><h2>Level ${fl.level_no}</h2><svg viewBox="0 0 1308 925" role="img" aria-label="Route on level ${fl.level_no}">${fl.plan_svg ? `<image href="${esc(fl.plan_svg)}" width="1308" height="925"/>` : ''}<polyline fill="none" stroke="#FFD43B" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" points="${pts.map(p => p.x + ',' + p.y).join(' ')}"/></svg>${fl.plan_svg ? '' : '<p class="muted">Floor plan image not set yet (floors.plan_svg).</p>'}</section>`; }).join('');
  logUsage({ activity_type: 'navigation', destination_location_id: loc.get(to)?.id ?? null, start_method: sessionStorage.getItem('wf_method') });
})();
