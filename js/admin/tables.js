import { MAP_UNITS_PER_METRE } from '../config.js';
import { esc, openModal, rootUrl, assetUrl, toast, LOCATION_TYPES } from '../utils.js';

const NODE_TYPES = { corridor: 'Corridor', junction: 'Junction', room_entrance: 'Room entrance', staircase: 'Staircase', lift: 'Lift' };
const EDGE_TYPES = { walkway: 'Walkway (same floor)', stairs: 'Stairs (between floors)', lift: 'Lift (between floors)' };
const BLOCKS = { A: 'Block A', B: 'Block B', C: 'Block C', D: 'Block D', E: 'Block E' };

const qrUrl = (code) => `${rootUrl('scan-qr.html')}?qr=${encodeURIComponent(code)}`;

function showQr(row) {
  if (typeof window.QRCode === 'undefined') { toast('The QR library failed to load. Check your connection and reload.', 'error'); return; }
  const url = qrUrl(row.qr_code);
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const m = openModal({
    title: `QR checkpoint #${row.id}`,
    html: `<div class="text-center">
      ${local ? '<div class="state-box state-blocked text-start mb-3"><div><strong>You are on a local address</strong><p>Phones cannot open this link. Generate printable QR codes from your deployed https:// site.</p></div></div>' : ''}
      <div id="qrBox" class="qr-box"></div>
      <p class="fw-semibold mt-3 mb-1">${esc(row.label || 'FTMK WayFinder checkpoint')}</p>
      <p class="small text-muted-wf text-break mb-1">${esc(url)}</p>
      ${row.is_active ? '' : '<p><span class="badge-wf off">Inactive: scans will be rejected</span></p>'}</div>
      <div class="modal-actions"><button type="button" class="btn-wf btn-ghost" data-dl>Download PNG</button><button type="button" class="btn-wf btn-primary-wf" data-print>Print</button></div>`,
  });

  // Draw the QR code
  const box = m.el.querySelector('#qrBox');
  new window.QRCode(box, { text: url, width: 240, height: 240, correctLevel: window.QRCode.CorrectLevel.M });

  // QR image with a white quiet-zone border so it scans reliably on any background
  const dataUrl = () => {
    const src = box.querySelector('canvas');
    if (!src) return box.querySelector('img')?.src;
    const pad = 32, c = document.createElement('canvas');
    c.width = src.width + pad * 2; c.height = src.height + pad * 2;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(src, pad, pad);
    return c.toDataURL('image/png');
  };

  // Download (phones open the share sheet → "Save Image"; desktop downloads normally)
  m.el.querySelector('[data-dl]').addEventListener('click', async () => {
    const img = dataUrl(), name = `qr-${row.qr_code}.png`;
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
      try {
        const file = new File([await (await fetch(img)).blob()], name, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
      } catch (e) { if (e?.name === 'AbortError') return; }
    }
    const a = document.createElement('a'); a.href = img; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  });

  // Print
  m.el.querySelector('[data-print]').addEventListener('click', () => {
    const w = window.open('', '_blank');
    if (!w) { toast('Allow pop-ups for this site to print.', 'error'); return; }
    w.document.write(`<!doctype html><html><head><title>QR ${esc(row.qr_code)}</title><style>body{font-family:Arial,sans-serif;text-align:center;padding:30px;background:#fff}img{width:70mm;height:70mm}h1{font-size:20px;margin:0 0 12px}p{margin:6px 0}</style></head><body><h1>FTMK WayFinder</h1><img src="${dataUrl()}" alt="QR code"><p><strong>${esc(row.label || 'Checkpoint')}</strong></p><p>Scan to set your current location</p><p style="font-size:11px;color:#555">${esc(row.qr_code)}</p><script>window.onload=function(){window.print()}<\/script></body></html>`);
    w.document.close();
  });
}

function nodeOf(st, id) { return st.fk.route_nodes?.map.get(Number(id)); }

export const TABLES = {
  floors: {
    table: 'floors', title: 'Floors', singular: 'floor', order: ['level_no', true], needs: [],
    description: 'Levels of the FTMK building and the official floor-plan image for each level.',
    emptyHint: 'The schema inserts Level 1–4 automatically. If this list is empty, run database/schema.sql.',
    deleteWarning: 'A floor that still has route nodes or locations cannot be deleted.',
    columns: [
      { key: 'level_no', label: 'Level number', type: 'number', required: true, step: 1 },
      { key: 'name', label: 'Name', type: 'text', required: true, placeholder: 'Level 1', maxlength: 50 },
      { key: 'plan_svg', label: 'Floor-plan file', type: 'text', placeholder: 'assets/floors/level-1.jpg', help: 'Path or URL of the image exported from the official FTMK PnP plan. Route coordinates use a 1308 × 925 grid over this image.' },
    ],
    validate(p) { if (!Number.isInteger(p.level_no) || p.level_no < 1) throw new Error('Level number must be a whole number above 0.'); },
    rowActions: [{ label: 'View plan', icon: 'map', show: (r) => !!r.plan_svg, run: (r) => window.open(assetUrl(r.plan_svg), '_blank', 'noopener') }],
  },

  route_nodes: {
    table: 'route_nodes', title: 'Route nodes', singular: 'route node', order: ['id', true], needs: ['floors'], graph: 'nodes',
    description: 'Points of the walking network: corridors, junctions, room entrances, stairs and lifts.',
    emptyHint: 'Turn on “Click map to add node” above and click along the corridors of the official floor plan.',
    deleteWarning: 'Its route connections and QR checkpoints will also be deleted, and any linked location will be unlinked.',
    columns: [
      { key: 'floor_id', label: 'Floor', type: 'fk', fk: 'floors', required: true },
      { key: 'node_type', label: 'Type', type: 'select', options: NODE_TYPES, required: true, default: 'corridor' },
      { key: 'x', label: 'X position', type: 'number', required: true, help: '0 (left) to 1308 (right) on the floor-plan grid.' },
      { key: 'y', label: 'Y position', type: 'number', required: true, help: '0 (top) to 925 (bottom) on the floor-plan grid.' },
      { key: 'label', label: 'Label', type: 'text', maxlength: 100, placeholder: 'e.g. Block B staircase', help: 'Shown in turn-by-turn directions.' },
      { key: 'is_active', label: 'Active', type: 'bool', default: true },
    ],
    validate(p) { if (p.x < 0 || p.x > 1308 || p.y < 0 || p.y > 925) throw new Error('X must be 0–1308 and Y must be 0–925 (the floor-plan grid).'); },
  },

  route_edges: {
    table: 'route_edges', title: 'Route connections', singular: 'connection', order: ['id', true], needs: ['floors', 'route_nodes'], graph: 'edges',
    description: 'Walkable links between two nodes. Each link is stored once and works in both directions.',
    emptyHint: 'Click two nodes on the map above to create a connection.',
    columns: [
      { key: 'from_node_id', label: 'From node', type: 'fk', fk: 'route_nodes', required: true },
      { key: 'to_node_id', label: 'To node', type: 'fk', fk: 'route_nodes', required: true },
      { key: 'distance', label: 'Distance (metres)', type: 'number', required: true, help: 'Measured walking distance. Dijkstra uses this as the edge weight.' },
      { key: 'edge_type', label: 'Type', type: 'select', options: EDGE_TYPES, required: true, default: 'walkway' },
      { key: 'is_active', label: 'Active', type: 'bool', default: true },
    ],
    validate(p, st) {
      if (p.from_node_id === p.to_node_id) throw new Error('A connection needs two different nodes.');
      if (!(p.distance > 0)) throw new Error('Distance must be greater than 0.');
      const a = nodeOf(st, p.from_node_id), b = nodeOf(st, p.to_node_id);
      if (!a || !b) throw new Error('Both nodes must exist.');
      if (p.edge_type === 'walkway' && a.floor_id !== b.floor_id) throw new Error('A walkway must connect two nodes on the same floor.');
      if (p.edge_type !== 'walkway' && a.floor_id === b.floor_id) throw new Error('Stairs and lifts must connect nodes on different floors.');
    },
    onFormMount(form, st) {
      const out = document.createElement('div');
      out.className = 'form-text';
      form.elements.distance.closest('.mb-3').appendChild(out);
      const upd = () => {
        const a = nodeOf(st, form.elements.from_node_id.value), b = nodeOf(st, form.elements.to_node_id.value);
        if (!a || !b) { out.textContent = ''; return; }
        if (a.floor_id !== b.floor_id) { out.textContent = 'These nodes are on different floors: choose Stairs or Lift and enter the real travel distance.'; return; }
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        out.textContent = `Straight-line distance on the plan grid: ${d.toFixed(1)} units${MAP_UNITS_PER_METRE ? ` ≈ ${(d / MAP_UNITS_PER_METRE).toFixed(1)} m` : ' (set MAP_UNITS_PER_METRE in config.js to convert)'}. Enter the measured walking distance.`;
      };
      form.elements.from_node_id.addEventListener('change', upd);
      form.elements.to_node_id.addEventListener('change', upd);
      upd();
    },
  },

  locations: {
    table: 'locations', title: 'Locations', singular: 'location', order: ['name_en', true], needs: ['floors', 'route_nodes'],
    description: 'Classrooms, labs, offices and facilities. Turn off “Public” to hide restricted rooms.',
    emptyHint: 'Run database/seeds/002_locations_from_pnp.sql to load every room on the official PnP, then link each one to a route node.',
    deleteWarning: 'Issue reports about this location will also be deleted, and schedules or staff records will lose the link.',
    columns: [
      { key: 'name_en', label: 'Name (English)', type: 'text', required: true, maxlength: 150 },
      { key: 'name_ms', label: 'Name (Malay)', type: 'text', maxlength: 150 },
      { key: 'room_code', label: 'Room code', type: 'text', maxlength: 30, help: 'Official code, e.g. as used in the staff directory. Leave empty if unknown.' },
      { key: 'block', label: 'Block', type: 'select', options: BLOCKS, required: true },
      { key: 'floor_id', label: 'Floor', type: 'fk', fk: 'floors', required: true },
      { key: 'location_type', label: 'Type', type: 'select', options: LOCATION_TYPES, required: true, default: 'lecture_room' },
      { key: 'node_id', label: 'Route node (entrance)', type: 'fk', fk: 'route_nodes', help: 'Must be on the same floor. Needed before anyone can navigate here.' },
      { key: 'is_accessible', label: 'Public (visible to users)', type: 'bool', default: true },
    ],
    validate(p, st) {
      if (p.node_id) {
        const n = nodeOf(st, p.node_id);
        if (n && n.floor_id !== p.floor_id) throw new Error('The selected route node is on a different floor from this location.');
      }
    },
  },

  qr_checkpoints: {
    table: 'qr_checkpoints', title: 'QR checkpoints', singular: 'QR checkpoint', order: ['id', true], needs: ['floors', 'route_nodes'],
    description: 'Printed QR codes placed around FTMK. Each one points to a route node.',
    emptyHint: 'Add a checkpoint for each printed QR location, then use “QR” to print it.',
    deleteWarning: 'Printed copies of this QR code will stop working.',
    columns: [
      { key: 'node_id', label: 'Route node', type: 'fk', fk: 'route_nodes', required: true },
      { key: 'qr_code', label: 'QR value', type: 'text', required: true, generate: true, maxlength: 200, help: 'Unique value stored inside the QR code. Use “Generate” for a random one.' },
      { key: 'label', label: 'Label', type: 'text', maxlength: 100, placeholder: 'e.g. Level 1 Lobby (Block A)', help: 'Shown to users as their detected location.' },
      { key: 'is_active', label: 'Active', type: 'bool', default: true },
    ],
    rowActions: [{ label: 'QR', icon: 'qr', run: showQr }],
  },

  staff_members: {
    table: 'staff_members', title: 'Staff directory', singular: 'staff member', order: ['full_name', true], needs: ['locations'],
    description: 'Lecturers and staff with their office location, so users can search by name.',
    emptyHint: 'Import the official FTMK staff directory (staff_members.csv template).',
    columns: [
      { key: 'full_name', label: 'Full name', type: 'text', required: true, maxlength: 150 },
      { key: 'title', label: 'Title', type: 'text', maxlength: 50, placeholder: 'e.g. Dr., Ts.' },
      { key: 'department', label: 'Department', type: 'text', maxlength: 100 },
      { key: 'email', label: 'Email', type: 'email', maxlength: 150 },
      { key: 'office_location_id', label: 'Office location', type: 'fk', fk: 'locations' },
    ],
    validate(p) { if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) throw new Error('Email address is not valid.'); },
  },
};