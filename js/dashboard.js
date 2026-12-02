import { sb, configured, logUsage } from './supabase-client.js';
const $ = id => document.getElementById(id);
let locs = [];
const label = l => `${l.room_code ? l.room_code + ' · ' : ''}${l.name_en}${l.name_ms && l.name_ms !== l.name_en ? ' / ' + l.name_ms : ''} (Block ${l.block}, Level ${l.floors?.level_no})`;
const msg = (t, bad) => { $('msg').textContent = t; $('msg').className = bad ? 'err' : 'muted'; };
const menu = o => { $('drawer').hidden = !o; $('scrim').hidden = !o; $('menuBtn').setAttribute('aria-expanded', o); };
$('menuBtn').onclick = () => menu($('drawer').hidden); $('scrim').onclick = () => menu(false);
$('drawer').onclick = e => e.target.tagName === 'A' && menu(false);
document.addEventListener('keydown', e => e.key === 'Escape' && menu(false));
const opts = list => list.map(l => `<option value="${l.node_id}">${label(l).replace(/</g, '&lt;')}</option>`).join('');
function showCur() {
  const n = sessionStorage.getItem('wf_from'), l = locs.find(x => String(x.node_id) === n);
  $('cur').textContent = l ? label(l) + ' (' + (sessionStorage.getItem('wf_method') === 'qr' ? 'QR scan' : 'manual') + ')' : 'Not set';
  $('go').disabled = !(l && $('dest').value);
}
async function init() {
  if (!configured) return msg('Supabase is not configured yet. Edit js/config.js (see README).', true);
  const { data, error } = await sb.from('locations').select('id,node_id,block,room_code,name_ms,name_en,floors(level_no)').order('block').order('room_code');
  if (error) return msg('Could not load locations: ' + error.message, true);
  locs = data;
  const routable = locs.filter(l => l.node_id);
  if (!routable.length) return msg('No routable location data yet. Import the real FTMK data first (see README).', true);
  $('dest').innerHTML = opts(routable); $('manual').innerHTML = '<option value="">Choose…</option>' + opts(routable); showCur();
}
$('manualBtn').onclick = () => { $('manual').hidden = false; $('manual').focus(); };
$('manual').onchange = e => { if (e.target.value) { sessionStorage.setItem('wf_from', e.target.value); sessionStorage.setItem('wf_method', 'manual'); showCur(); } };
$('dest').onchange = showCur;
$('q').oninput = e => {
  const t = e.target.value.trim().toLowerCase();
  $('results').innerHTML = !t ? '' : locs.filter(l => label(l).toLowerCase().includes(t)).slice(0, 15)
    .map(l => `<li data-id="${l.id}" data-node="${l.node_id ?? ''}">${label(l).replace(/</g, '&lt;')}${l.node_id ? '' : ' (no route data)'}</li>`).join('') || '<li>No matching location</li>';
};
$('results').onclick = e => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  logUsage({ activity_type: 'search', search_query: $('q').value.trim().slice(0, 100), destination_location_id: Number(li.dataset.id) });
  if (li.dataset.node) { $('dest').value = li.dataset.node; showCur(); msg('Destination selected.'); } else msg('This location has no route data yet.', true);
  $('results').innerHTML = '';
};
$('go').onclick = () => { location.href = 'navigation.html?to=' + $('dest').value; };
init();
