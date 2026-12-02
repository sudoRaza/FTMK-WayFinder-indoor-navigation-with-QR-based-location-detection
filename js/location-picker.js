import { searchAll } from './map-data.js';
import { esc, debounce, locationLabel, LOCATION_TYPES } from './utils.js';

export const locationMeta = (l, floorName) => [`Block ${l.block}`, floorName(l.floor_id), LOCATION_TYPES[l.location_type] || l.location_type].join(' · ');

let seq = 0;
export function mountSearch({ input, list, getData, onPick, floorName }) {
  let results = [], active = -1, lastQ = null;
  const base = `opt${++seq}`;
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-controls', list.id);
  list.setAttribute('role', 'listbox');
  const hide = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const render = () => {
    if (!input.value.trim()) { hide(); return; }
    list.innerHTML = results.length
      ? results.map((r, i) => `<li role="option" id="${base}-${i}" data-i="${i}" aria-selected="${i === active}"><span class="ri-title">${esc(locationLabel(r.loc))}</span><span class="ri-sub">${r.staff ? `Office of ${esc(r.staff.full_name)} · ` : ''}${esc(locationMeta(r.loc, floorName))}</span></li>`).join('')
      : '<li class="no-result" role="option" aria-disabled="true">No matching FTMK location. Try a room name, “lab”, “lecture room” or a block letter.</li>';
    list.hidden = false; input.setAttribute('aria-expanded', 'true');
    if (active >= 0) input.setAttribute('aria-activedescendant', `${base}-${active}`); else input.removeAttribute('aria-activedescendant');
  };
  const run = () => { const { locs, staff } = getData(); lastQ = input.value; results = searchAll(locs, staff, input.value); active = -1; render(); };
  const pick = (i) => { const r = results[i]; if (!r) return; const q = input.value.trim(); input.value = locationLabel(r.loc); hide(); onPick(r, q); };
  input.addEventListener('input', debounce(run, 120));
  input.addEventListener('focus', () => { if (input.value.trim() && results.length && lastQ === input.value) render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && results.length) { e.preventDefault(); active = (active + 1) % results.length; render(); }
    else if (e.key === 'ArrowUp' && results.length) { e.preventDefault(); active = (active - 1 + results.length) % results.length; render(); }
    else if (e.key === 'Enter') { if (lastQ !== input.value) run(); if (results.length) { e.preventDefault(); pick(active >= 0 ? active : 0); } }
    else if (e.key === 'Escape') hide();
  });
  list.addEventListener('mousedown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => { const li = e.target.closest('[data-i]'); if (li) pick(Number(li.dataset.i)); });
  document.addEventListener('click', (e) => { if (e.target !== input && !list.contains(e.target)) hide(); });
  return {
    get results() { return results; },
    run(q) { if (q !== undefined) input.value = q; run(); },
    pickFirst() { if (lastQ !== input.value) run(); if (results.length) pick(0); return results.length > 0; },
  };
}

export function fillStartSelect(select, locs, floors, currentNodeId = null) {
  const linked = locs.filter((l) => l.node_id);
  if (!linked.length) { select.innerHTML = '<option value="">No locations are linked to the route network yet</option>'; select.disabled = true; return 0; }
  select.disabled = false;
  const groups = floors.map((f) => {
    const items = linked.filter((l) => l.floor_id === f.id).sort((a, b) => a.block.localeCompare(b.block) || a.name_en.localeCompare(b.name_en));
    return items.length ? `<optgroup label="${esc(f.name)}">${items.map((l) => `<option value="${l.id}" ${l.node_id === currentNodeId ? 'selected' : ''}>${esc(locationLabel(l))} — Block ${esc(l.block)}</option>`).join('')}</optgroup>` : '';
  }).join('');
  select.innerHTML = `<option value="">Choose where you are…</option>${groups}`;
  return linked.length;
}