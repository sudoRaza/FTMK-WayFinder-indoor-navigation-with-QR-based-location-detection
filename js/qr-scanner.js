import { sb, configured } from './supabase-client.js';
const $ = id => document.getElementById(id); const say = (t, bad) => { $('msg').textContent = t; $('msg').className = bad ? 'err' : 'muted'; };
let scanner, busy = false;
async function onScan(text) {
  if (busy) return; busy = true;
  const { data, error } = await sb.from('qr_checkpoints').select('node_id,label').eq('qr_code', text.trim()).eq('is_active', true).maybeSingle();
  if (error) { say('Network/database error: ' + error.message, true); busy = false; return; }
  if (!data) { say('Invalid or inactive QR code. Try again or choose a location manually.', true); $('retry').hidden = false; await scanner.stop().catch(() => {}); busy = false; return; }
  sessionStorage.setItem('wf_from', data.node_id); sessionStorage.setItem('wf_method', 'qr');
  await scanner.stop().catch(() => {}); say('Location detected: ' + (data.label || 'checkpoint') + '. Returning…'); setTimeout(() => location.href = 'index.html', 900);
}
async function start() {
  $('retry').hidden = true; busy = false;
  if (!configured) return say('Supabase is not configured yet (js/config.js).', true);
  if (!window.Html5Qrcode) return say('QR library failed to load. Check your connection.', true);
  scanner = new Html5Qrcode('reader');
  try { await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 240 }, onScan, () => {}); say('Point the camera at an FTMK QR checkpoint.'); }
  catch (e) { say('Camera unavailable or permission denied. Use manual selection instead.', true); $('retry').hidden = false; }
}
$('retry').onclick = start; start();
