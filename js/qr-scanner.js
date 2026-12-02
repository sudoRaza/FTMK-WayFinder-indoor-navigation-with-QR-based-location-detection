import { initLayout } from './layout.js';
import { isConfigured, db } from './supabase-client.js';
import { loadFloors, loadLocations, floorLookup } from './map-data.js';
import { fillStartSelect } from './location-picker.js';
import { getStart, setStart } from './start-state.js';
import { $, esc, friendlyError, locationLabel, rootUrl, toast } from './utils.js';
import { icon } from './icons.js';

const params = new URLSearchParams(location.search);
const toId = Number(params.get('to')) || null;
let scanner = null, handling = false, floors = [], locs = [], F = floorLookup([]);
const navUrl = () => rootUrl(toId ? `navigation.html?to=${toId}` : 'navigation.html');

await initLayout({ active: 'scan' });
renderCurrent();
$('#startScan').addEventListener('click', startCamera);
$('#stopScan').addEventListener('click', stopCamera);
$('#fileBtn').addEventListener('click', () => $('#qrFile').click());
$('#qrFile').addEventListener('change', scanFile);
$('#manualSave').addEventListener('click', saveManual);
window.addEventListener('pagehide', () => { stopCamera(); });

if (!isConfigured) {
  ['#startScan', '#fileBtn', '#manualSave', '#manualSel'].forEach((s) => { $(s).disabled = true; });
  status('error', 'Supabase is not configured yet, so QR codes cannot be checked.');
} else {
  try {
    [floors, locs] = await Promise.all([loadFloors(), loadLocations()]);
    F = floorLookup(floors);
    if (!fillStartSelect($('#manualSel'), locs, floors, getStart()?.nodeId)) $('#manualSave').disabled = true;
    renderCurrent();
  } catch (e) { toast('Could not load locations: ' + friendlyError(e), 'error'); }
  if (params.get('qr')) resolveCode(params.get('qr'));
}

function status(kind, text) { const s = $('#scanStatus'); s.className = `status-box ${kind}`; s.textContent = text; }
function setScanning(on) { $('#startScan').hidden = on; $('#stopScan').hidden = !on; }
function renderCurrent() {
  const s = getStart();
  $('#currentLoc').textContent = s ? `${s.label}${floors.length ? ' · ' + F.name(s.floorId) : ''} (${s.method === 'qr' ? 'QR' : 'manual'})` : 'Not set';
}

function supportProblem() {
  if (!window.isSecureContext) return 'Camera access needs a secure (HTTPS) connection. Open the site through its https:// address, or use http://localhost or http://127.0.0.1 for local testing.';
  if (!navigator.mediaDevices?.getUserMedia) return 'This browser does not support camera access. Scan an image of the QR code or choose your location manually below.';
  if (typeof window.Html5Qrcode === 'undefined') return 'The QR scanner library could not be loaded. Check your internet connection and reload the page.';
  return null;
}
function cameraError(e) {
  const n = e?.name || '', m = String(e?.message || e || '');
  if (n === 'NotAllowedError' || /permission|notallowed/i.test(m)) return 'Camera permission was denied. Allow camera access in your browser settings, then tap “Start camera” again, or choose your location manually below.';
  if (n === 'NotFoundError' || /notfound|requested device not found/i.test(m)) return 'No camera was found on this device. Choose your location manually below.';
  if (n === 'NotReadableError' || /notreadable|could not start video/i.test(m)) return 'The camera is being used by another app. Close that app and try again.';
  return 'The camera could not be started: ' + m;
}

async function startCamera() {
  const problem = supportProblem();
  if (problem) { status('error', problem); return; }
  $('#resultCard').hidden = true;
  scanner ??= new window.Html5Qrcode('reader', { verbose: false, formatsToSupport: [window.Html5QrcodeSupportedFormats.QR_CODE], experimentalFeatures: { useBarCodeDetectorIfSupported: true } });
  // No qrbox: scan the WHOLE camera frame, at HD resolution, with continuous focus where supported.
  const hd = { fps: 15, videoConstraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 }, advanced: [{ focusMode: 'continuous' }] } };
  status('info', 'Requesting camera permission…');
  try {
    await scanner.start({ facingMode: 'environment' }, hd, onDecoded, () => {});
  } catch (first) {
    try {
      const cams = await window.Html5Qrcode.getCameras();
      if (!cams.length) throw first;
      const back = cams.find((c) => /back|rear|environment/i.test(c.label)) || cams[cams.length - 1];
      await scanner.start(back.id, { fps: 15 }, onDecoded, () => {});
    } catch (e) { setScanning(false); status('error', cameraError(e)); return; }
  }
  setScanning(true);
  status('info', 'Point your camera at a FTMK WayFinder QR checkpoint.');
}

async function stopCamera() {
  try { if (scanner?.isScanning) await scanner.stop(); } catch (e) { console.warn(e); }
  setScanning(false);
}

async function onDecoded(text) {
  if (handling) return;
  handling = true;
  await stopCamera();
  await resolveCode(text);
  handling = false;
}

async function scanFile() {
  const file = $('#qrFile').files[0];
  $('#qrFile').value = '';
  if (!file) return;
  if (typeof window.Html5Qrcode === 'undefined') { status('error', 'The QR scanner library could not be loaded. Reload the page.'); return; }
  try {
    await stopCamera();
    scanner ??= new window.Html5Qrcode('reader', { verbose: false });
    status('info', 'Reading QR code from image…');
    const text = await scanner.scanFile(file, false);
    await resolveCode(text);
  } catch { showResult('error', 'No QR code found', 'No QR code could be read from that image. Try a clearer photo or choose your location manually.'); }
}

function extractCode(raw) {
  let t = String(raw ?? '').trim();
  if (!t) return '';
  try { const u = new URL(t); const q = u.searchParams.get('qr'); if (q) t = q; } catch { /* plain text code */ }
  return t.slice(0, 200);
}

// The scanned text is never trusted as a location ID: it is looked up in the database.
async function resolveCode(raw) {
  const code = extractCode(raw);
  if (!code) { showResult('error', 'Unreadable QR code', 'This QR code is empty or could not be read.'); return; }
  if (!isConfigured) return;
  status('info', 'Checking QR checkpoint…');
  try {
    const { data, error } = await db().rpc('resolve_qr', { p_code: code });
    if (error) throw error;
    if (!data) { showResult('error', 'Not a registered checkpoint', 'This QR code is not a registered FTMK WayFinder checkpoint. Try another checkpoint or choose your location manually.'); return; }
    if (data.status !== 'ok') { showResult('error', 'Checkpoint inactive', 'This QR checkpoint is currently inactive. Use a nearby checkpoint or choose your location manually.'); return; }
    setStart({ nodeId: data.node_id, label: data.label || data.node_label || 'QR checkpoint', method: 'qr', floorId: data.floor_id });
    renderCurrent();
    showResult('success', 'Location detected', `You are at ${data.label || data.node_label || 'the scanned checkpoint'} (${F.name(data.floor_id)}).`, true);
  } catch (e) { showResult('error', 'Could not check the QR code', friendlyError(e)); }
}

function saveManual() {
  const l = locs.find((x) => x.id === Number($('#manualSel').value));
  if (!l) { toast('Choose a location from the list.', 'error'); return; }
  setStart({ nodeId: l.node_id, label: locationLabel(l), method: 'manual', floorId: l.floor_id });
  renderCurrent();
  showResult('success', 'Location set', `Your current location is ${locationLabel(l)} (${F.name(l.floor_id)}).`, true);
}

function showResult(kind, title, text, success = false) {
  const c = $('#resultCard');
  c.hidden = false;
  c.innerHTML = `<div class="state-box state-${success ? 'success' : 'error'}" role="${success ? 'status' : 'alert'}">${icon(success ? 'check' : 'alert')}<div><strong>${esc(title)}</strong><p>${esc(text)}</p></div></div>
    <div class="btn-row mt-3">${success
      ? `<a class="btn-wf btn-primary-wf" href="${navUrl()}">${icon('route')}${toId ? 'Continue to route' : 'Choose destination'}</a>`
      : `<button class="btn-wf btn-accent-wf" type="button" data-retry>${icon('camera')}Scan again</button>`}</div>`;
  c.querySelector('[data-retry]')?.addEventListener('click', () => { c.hidden = true; startCamera(); });
  status(success ? 'success' : 'error', title);
  c.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}