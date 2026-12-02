import { db } from '../supabase-client.js';
import { fetchAll } from '../map-data.js';
import { FloorMap } from '../map-viewer.js';
import { MAP_UNITS_PER_METRE } from '../config.js';
import { esc, $, toast, confirmDialog, openModal, parseCSV, toCSV, downloadText, friendlyError, setBusy, stateBox, assetUrl } from '../utils.js';
import { icon } from '../icons.js';

export const FK_SOURCES = {
  floors: { select: 'id, level_no, name, plan_svg', order: 'level_no', label: (r) => r.name },
  route_nodes: {
    select: 'id, label, node_type, floor_id, x, y, is_active', order: 'id',
    label: (r, fk) => `#${r.id} ${r.label || r.node_type.replace('_', ' ')} · ${fk.floors?.map.get(r.floor_id)?.name ?? 'floor ' + r.floor_id}${r.is_active ? '' : ' (inactive)'}`,
  },
  locations: { select: 'id, name_en, room_code, block, floor_id', order: 'name_en', label: (r) => `${[r.room_code, r.name_en].filter(Boolean).join(' · ')} (Block ${r.block})` },
};

function genCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return 'FTMK-WF-' + [...crypto.getRandomValues(new Uint8Array(8))].map((x) => a[x % a.length]).join('');
}

export async function mountCrud(cfg, host) {
  const st = { rows: [], fk: {}, filter: '', floor: null, picking: false, pick: [], gNodes: [], gEdges: [], map: null };
  const writable = cfg.columns.filter((c) => !c.readonly);

  host.innerHTML = `
  <div class="page-head"><div><h1 class="page-title">${esc(cfg.title)}</h1><p class="text-muted-wf m-0">${esc(cfg.description || '')}</p></div>
    <div class="btn-row">
      <button type="button" class="btn-wf btn-primary-wf" data-a="add">${icon('plus')}Add ${esc(cfg.singular)}</button>
      <button type="button" class="btn-wf btn-ghost" data-a="import">${icon('upload')}Import CSV</button>
      <button type="button" class="btn-wf btn-ghost" data-a="template">${icon('download')}Template</button>
      <button type="button" class="btn-wf btn-ghost" data-a="export">${icon('download')}Export</button>
      <input type="file" accept=".csv,text/csv" hidden data-a="file">
    </div></div>
  ${cfg.graph ? `<section class="card-wf glass graph-panel"><div class="toolbar">
      <label class="d-flex align-items-center gap-2 m-0"><span class="small fw-semibold">Floor</span><select class="form-select form-select-sm w-auto" data-a="floor"></select></label>
      ${cfg.graph === 'nodes' ? `<button type="button" class="btn-wf btn-ghost btn-sm-wf" data-a="pickmode" aria-pressed="false">${icon('plus')}Click map to add node</button>` : ''}
    </div><div data-map></div><p class="small text-muted-wf mt-2 mb-0" data-hint></p></section>` : ''}
  <section class="card-wf glass"><div class="toolbar">
      <div class="search-field sm">${icon('search')}<input type="search" data-a="filter" placeholder="Filter records…" aria-label="Filter records"></div>
      <span class="small text-muted-wf" data-count></span></div>
    <div class="table-wrap" data-list></div></section>`;

  const list = $('[data-list]', host), countEl = $('[data-count]', host), fileInput = $('[data-a="file"]', host);
  $('[data-a="add"]', host).addEventListener('click', () => openForm());
  $('[data-a="import"]', host).addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => { const f = fileInput.files[0]; fileInput.value = ''; if (f) await guarded(() => importCsv(f)); });
  $('[data-a="template"]', host).addEventListener('click', () => downloadText(`${cfg.table}_template.csv`, writable.map((c) => c.key).join(',') + '\r\n'));
  $('[data-a="export"]', host).addEventListener('click', () => downloadText(`${cfg.table}_export.csv`, toCSV(['id', ...writable.map((c) => c.key)], st.rows)));
  $('[data-a="filter"]', host).addEventListener('input', (e) => { st.filter = e.target.value.trim().toLowerCase(); renderTable(); });
  list.addEventListener('click', onListClick);
  if (cfg.graph) setupGraph();

  await load();
  const editId = Number(new URLSearchParams(location.search).get('edit'));
  if (editId) { const r = st.rows.find((x) => x.id === editId); if (r) openForm(r); else toast(`Record #${editId} was not found.`, 'error'); }

  async function guarded(fn) { try { await fn(); } catch (e) { toast(friendlyError(e), 'error'); } }
  function fkLabel(t, id) { const r = st.fk[t]?.map.get(Number(id)); return r ? FK_SOURCES[t].label(r, st.fk) : `#${id} (not found)`; }

  async function loadFk() {
    for (const t of cfg.needs || []) {
      const src = FK_SOURCES[t];
      const rows = await fetchAll(() => { let q = db().from(t).select(src.select).order(src.order); if (src.order !== 'id') q = q.order('id'); return q; });
      rows.forEach((r) => { if ('x' in r) { r.x = Number(r.x); r.y = Number(r.y); } });
      st.fk[t] = { rows, map: new Map(rows.map((r) => [Number(r.id), r])) };
    }
  }

  async function load() {
    list.innerHTML = stateBox('loading', 'Loading records…');
    try {
      await loadFk();
      const [key, asc] = cfg.order || ['id', true];
      st.rows = await fetchAll(() => { let q = db().from(cfg.table).select('*').order(key, { ascending: asc }); if (key !== 'id') q = q.order('id'); return q; });
      if (cfg.graph) { await loadGraphData(); renderGraph(); }
      renderTable();
    } catch (e) { list.innerHTML = stateBox('error', 'Could not load records', friendlyError(e)); }
  }

  function display(c, r) {
    const v = r[c.key];
    if (v === null || v === undefined || v === '') return '';
    if (c.type === 'bool') return v ? 'Yes' : 'No';
    if (c.type === 'select') return c.options[v] ?? String(v);
    if (c.type === 'fk') return fkLabel(c.fk, v);
    return String(v);
  }
  function cell(c, r) {
    const v = r[c.key];
    if (v === null || v === undefined || v === '') return '<span class="text-muted-wf">—</span>';
    if (c.type === 'bool') return v ? '<span class="badge-wf ok">Yes</span>' : '<span class="badge-wf off">No</span>';
    return esc(display(c, r));
  }
  const rowText = (r) => [r.id, ...cfg.columns.map((c) => display(c, r))].join(' ').toLowerCase();

  function renderTable() {
    const rows = st.rows.filter((r) => !st.filter || rowText(r).includes(st.filter));
    countEl.textContent = `${rows.length} of ${st.rows.length} record(s)`;
    if (!st.rows.length) { list.innerHTML = stateBox('empty', `No ${cfg.title.toLowerCase()} yet`, cfg.emptyHint || 'Add a record, or import a CSV based on official FTMK data.'); return; }
    if (!rows.length) { list.innerHTML = stateBox('empty', 'No records match the filter'); return; }
    const cols = cfg.columns.filter((c) => c.list !== false);
    const actions = cfg.rowActions || [];
    list.innerHTML = `<table class="table-wf"><thead><tr><th scope="col">ID</th>${cols.map((c) => `<th scope="col">${esc(c.label)}</th>`).join('')}<th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
      <tbody>${rows.map((r) => `<tr><td data-label="ID">${r.id}</td>${cols.map((c) => `<td data-label="${esc(c.label)}">${cell(c, r)}</td>`).join('')}
        <td class="row-actions">${actions.map((a, i) => (!a.show || a.show(r)) ? `<button type="button" class="btn-wf btn-ghost btn-sm-wf" data-act="x${i}" data-id="${r.id}">${icon(a.icon)}${esc(a.label)}</button>` : '').join('')}
        <button type="button" class="btn-wf btn-ghost btn-sm-wf" data-act="edit" data-id="${r.id}" aria-label="Edit record ${r.id}">${icon('edit')}Edit</button>
        <button type="button" class="btn-wf btn-danger-ghost btn-sm-wf" data-act="del" data-id="${r.id}" aria-label="Delete record ${r.id}">${icon('trash')}Delete</button></td></tr>`).join('')}</tbody></table>`;
  }

  function onListClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const row = st.rows.find((r) => r.id === Number(b.dataset.id));
    if (!row) return;
    const a = b.dataset.act;
    if (a === 'edit') openForm(row);
    else if (a === 'del') remove(row);
    else if (a.startsWith('x')) cfg.rowActions[Number(a.slice(1))].run(row, st);
  }

  function fieldHTML(c, val) {
    const id = `f_${c.key}`, req = c.required ? 'required' : '', v = val ?? c.default;
    const lbl = `<label class="form-label" for="${id}">${esc(c.label)}${c.required ? ' <span class="req">*</span>' : ''}</label>`;
    const help = c.help ? `<div class="form-text">${esc(c.help)}</div>` : '';
    if (c.type === 'bool') return `<div class="form-check form-switch mb-3"><input class="form-check-input" type="checkbox" role="switch" id="${id}" name="${c.key}" ${v ? 'checked' : ''}><label class="form-check-label" for="${id}">${esc(c.label)}</label>${help}</div>`;
    if (c.type === 'select') return `<div class="mb-3">${lbl}<select class="form-select" id="${id}" name="${c.key}" ${req}>${c.required ? '' : '<option value="">— none —</option>'}${Object.entries(c.options).map(([k, l]) => `<option value="${esc(k)}" ${String(v ?? '') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${help}</div>`;
    if (c.type === 'fk') {
      const rows = st.fk[c.fk]?.rows || [];
      return `<div class="mb-3">${lbl}<select class="form-select" id="${id}" name="${c.key}" ${req}><option value="">${c.required ? 'Choose…' : '— none —'}</option>${rows.map((r) => `<option value="${r.id}" ${Number(v) === Number(r.id) ? 'selected' : ''}>${esc(fkLabel(c.fk, r.id))}</option>`).join('')}</select>${rows.length ? help : `<div class="form-text text-danger-wf">No ${esc(c.fk.replace('_', ' '))} records yet. Add them first.</div>`}</div>`;
    }
    if (c.type === 'textarea') return `<div class="mb-3">${lbl}<textarea class="form-control" id="${id}" name="${c.key}" rows="3" ${req}>${esc(v ?? '')}</textarea>${help}</div>`;
    const type = c.type === 'number' ? 'number' : c.type === 'email' ? 'email' : 'text';
    const input = `<input class="form-control" type="${type}" id="${id}" name="${c.key}" value="${esc(v ?? '')}" ${req} ${c.type === 'number' ? `step="${c.step ?? 'any'}"` : ''} ${c.maxlength ? `maxlength="${c.maxlength}"` : ''} ${c.placeholder ? `placeholder="${esc(c.placeholder)}"` : ''}>`;
    if (c.generate) return `<div class="mb-3">${lbl}<div class="input-group">${input}<button type="button" class="btn btn-outline-secondary" data-gen="${c.key}">Generate</button></div>${help}</div>`;
    return `<div class="mb-3">${lbl}${input}${help}</div>`;
  }

  function coerce(c, raw) {
    if (c.type === 'bool') {
      if (typeof raw === 'boolean') return raw;
      const s = String(raw ?? '').trim().toLowerCase();
      if (s === '') return c.default ?? false;
      return ['true', '1', 'yes', 'y', 't'].includes(s);
    }
    const s = String(raw ?? '').trim();
    if (s === '') return null;
    if (c.type === 'number' || c.type === 'fk') { const n = Number(s); if (!Number.isFinite(n)) throw new Error(`${c.label} must be a number.`); return n; }
    if (c.type === 'select' && !(s in c.options)) throw new Error(`${c.label}: “${s}” is not allowed. Use one of: ${Object.keys(c.options).join(', ')}.`);
    if (c.maxlength && s.length > c.maxlength) throw new Error(`${c.label} is too long (max ${c.maxlength}).`);
    return c.upper ? s.toUpperCase() : s;
  }

  function readForm(form) {
    const p = {};
    for (const c of writable) {
      const el = form.elements[c.key];
      p[c.key] = coerce(c, c.type === 'bool' ? el.checked : el.value);
      if (c.required && p[c.key] === null) throw new Error(`${c.label} is required.`);
    }
    return p;
  }

  function openForm(row = null, preset = {}) {
    const vals = row || preset;
    const m = openModal({
      title: row ? `Edit ${cfg.singular} #${row.id}` : `Add ${cfg.singular}`,
      wide: writable.length > 6,
      html: `<form novalidate>${writable.map((c) => fieldHTML(c, vals[c.key])).join('')}<div class="form-error" role="alert" hidden></div>
        <div class="modal-actions"><button type="button" class="btn-wf btn-ghost" data-close>Cancel</button><button type="submit" class="btn-wf btn-primary-wf">${row ? 'Save changes' : 'Add'}</button></div></form>`,
    });
    const form = m.el.querySelector('form'), err = form.querySelector('.form-error');
    form.querySelectorAll('[data-gen]').forEach((b) => b.addEventListener('click', () => { form.elements[b.dataset.gen].value = genCode(); }));
    cfg.onFormMount?.(form, st);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.hidden = true;
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const btn = form.querySelector('[type=submit]');
      try {
        const payload = readForm(form);
        cfg.validate?.(payload, st);
        setBusy(btn, true, 'Saving…');
        const q = row ? db().from(cfg.table).update(payload).eq('id', row.id).select('id') : db().from(cfg.table).insert(payload).select('id');
        const { data, error } = await q;
        if (error) throw error;
        if (!data?.length) throw new Error('Nothing was saved. Check that you are still logged in as an administrator.');
        m.close();
        toast(row ? 'Changes saved.' : 'Record added.', 'success');
        await load();
      } catch (ex) { err.textContent = friendlyError(ex); err.hidden = false; setBusy(btn, false); }
    });
  }

  async function remove(row) {
    const ok = await confirmDialog({ title: `Delete ${cfg.singular}?`, message: `Record #${row.id} will be permanently deleted. ${cfg.deleteWarning || ''}`.trim(), confirmText: 'Delete', danger: true });
    if (!ok) return;
    await guarded(async () => {
      const { data, error } = await db().from(cfg.table).delete().eq('id', row.id).select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('Nothing was deleted.');
      toast('Record deleted.', 'success');
      await load();
    });
  }

  async function importCsv(file) {
    const rows = parseCSV(await file.text());
    if (!rows.length) { toast('The CSV file has no data rows.', 'error'); return; }
    const missing = writable.filter((c) => c.required && !(c.key in rows[0])).map((c) => c.key);
    if (missing.length) { toast(`Missing required column(s): ${missing.join(', ')}. Download the template for the correct headers.`, 'error'); return; }
    const payloads = [], errors = [];
    rows.forEach((r, i) => {
      try {
        const p = {};
        for (const c of writable) {
          if (!(c.key in r)) { if (c.default !== undefined) p[c.key] = c.default; continue; }
          p[c.key] = coerce(c, r[c.key]);
          if (c.required && p[c.key] === null) throw new Error(`${c.label} is required`);
        }
        cfg.validate?.(p, st);
        payloads.push(p);
      } catch (e) { errors.push(`Row ${i + 2}: ${e.message}`); }
    });
    if (errors.length) {
      openModal({ title: 'CSV not imported', html: `<p>Fix these rows and import again. Nothing was saved.</p><ul class="small error-list">${errors.slice(0, 50).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${errors.length > 50 ? `<p class="small">…and ${errors.length - 50} more.</p>` : ''}<div class="modal-actions"><button type="button" class="btn-wf btn-primary-wf" data-close>OK</button></div>` });
      return;
    }
    const ok = await confirmDialog({ title: 'Import CSV', message: `Add ${payloads.length} new record(s) to ${cfg.title}? All rows are saved together, or none if one fails.`, confirmText: 'Import' });
    if (!ok) return;
    const { error } = await db().from(cfg.table).insert(payloads);
    if (error) throw error;
    toast(`${payloads.length} record(s) imported.`, 'success');
    await load();
  }

  /* ---------- route graph editor (route nodes / route connections pages) ---------- */
  function setupGraph() {
    const panel = $('.graph-panel', host);
    st.map = new FloorMap($('[data-map]', panel));
    $('[data-a="floor"]', panel).addEventListener('change', (e) => { st.floor = Number(e.target.value); renderGraph(); });
    const pm = $('[data-a="pickmode"]', panel);
    pm?.addEventListener('click', () => {
      st.picking = !st.picking;
      pm.setAttribute('aria-pressed', String(st.picking));
      pm.classList.toggle('btn-accent-wf', st.picking);
      st.map.onMapClick(st.picking ? (p) => openForm(null, { floor_id: st.floor, x: Math.round(p.x), y: Math.round(p.y), node_type: 'corridor', is_active: true }) : null);
    });
  }

  async function loadGraphData() {
    if (cfg.graph === 'nodes') {
      st.gNodes = st.rows;
      st.gEdges = await fetchAll(() => db().from('route_edges').select('id, from_node_id, to_node_id, edge_type, is_active').order('id'));
    } else { st.gNodes = st.fk.route_nodes.rows; st.gEdges = st.rows; }
  }

  function renderGraph() {
    const panel = $('.graph-panel', host), sel = $('[data-a="floor"]', panel), hint = $('[data-hint]', panel);
    const floors = st.fk.floors?.rows || [];
    if (!floors.length) { hint.textContent = 'Add floors first (Admin → Floors).'; return; }
    sel.innerHTML = floors.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
    if (!floors.some((f) => f.id === st.floor)) st.floor = floors[0].id;
    sel.value = String(st.floor);
    const f = floors.find((x) => x.id === st.floor);
    st.map.setPlan(assetUrl(f.plan_svg), f.name);
    const nodes = st.gNodes.filter((n) => n.floor_id === st.floor).map((n) => ({ ...n, x: Number(n.x), y: Number(n.y) }));
    const ids = new Set(nodes.map((n) => Number(n.id)));
    const edges = st.gEdges.filter((e) => ids.has(Number(e.from_node_id)) && ids.has(Number(e.to_node_id)));
    const cross = new Set();
    st.gEdges.forEach((e) => { if (e.edge_type !== 'walkway') { cross.add(Number(e.from_node_id)); cross.add(Number(e.to_node_id)); } });
    st.map.drawGraph(nodes, edges, { selected: st.pick, cross, onNodeClick: onGraphNode });
    if (cfg.graph === 'nodes') hint.textContent = `${nodes.length} node(s) on ${f.name}. Light blue = corridor/junction, white = room entrance, yellow = stairs/lift (thick outline = connected to another floor). Click a node to edit it.`;
    else if (st.pick.length) hint.textContent = `First node: ${fkLabel('route_nodes', st.pick[0])}. Now click the second node (switch floor first for stairs/lifts), or click the same node again to cancel.`;
    else hint.textContent = 'Click a node, then a second node, to create a connection. For stairs or lifts, switch floor between the two clicks.';
  }

  function onGraphNode(n) {
    const id = Number(n.id);
    if (cfg.graph === 'nodes') { const r = st.rows.find((x) => x.id === id); if (r) openForm(r); return; }
    if (st.pick[0] === id) { st.pick = []; renderGraph(); return; }
    st.pick.push(id);
    if (st.pick.length < 2) { renderGraph(); return; }
    const [a, b] = st.pick.map((i) => st.fk.route_nodes.map.get(i));
    st.pick = [];
    renderGraph();
    const same = a.floor_id === b.floor_id;
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    openForm(null, {
      from_node_id: a.id, to_node_id: b.id,
      edge_type: same ? 'walkway' : (a.node_type === 'lift' || b.node_type === 'lift' ? 'lift' : 'stairs'),
      distance: same && MAP_UNITS_PER_METRE ? +(d / MAP_UNITS_PER_METRE).toFixed(1) : null, // never pretend map units are metres
      is_active: true,
    });
  }
}