import { MAP_VIEWBOX } from './config.js';
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Official PnP floor-plan image + SVG overlay sharing one coordinate grid (MAP_VIEWBOX).
export class FloorMap {
  constructor(host, { controls = true } = {}) {
    this.W = MAP_VIEWBOX.width; this.H = MAP_VIEWBOX.height;
    this.vb = { x: 0, y: 0, w: this.W, h: this.H };
    this.clickCb = null; this.dragged = false;
    host.classList.add('floor-map'); host.replaceChildren();
    const svg = (this.svg = el('svg', { viewBox: `0 0 ${this.W} ${this.H}`, class: 'floor-map-svg', role: 'img', 'aria-label': 'Floor plan', preserveAspectRatio: 'xMidYMid meet' }, host));
    el('rect', { width: this.W, height: this.H, class: 'map-bg' }, svg);
    this.img = el('image', { x: 0, y: 0, width: this.W, height: this.H, preserveAspectRatio: 'xMidYMid meet' }, svg);
    this.msg = el('text', { x: this.W / 2, y: this.H / 2, 'text-anchor': 'middle', class: 'map-msg' }, svg);
    this.gGraph = el('g', {}, svg); this.gRoute = el('g', {}, svg); this.gMarkers = el('g', {}, svg);
    this.img.addEventListener('error', () => { this.msg.textContent = 'The floor-plan image could not be loaded.'; });
    this.img.addEventListener('load', () => { this.msg.textContent = ''; });
    if (controls) {
      const c = document.createElement('div');
      c.className = 'map-controls';
      c.innerHTML = '<button type="button" data-z="in" aria-label="Zoom in">+</button><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" data-z="reset" aria-label="Reset map view">⤢</button>';
      c.addEventListener('click', (e) => { const z = e.target.closest('[data-z]')?.dataset.z; if (z === 'in') this.zoom(1 / 1.4); else if (z === 'out') this.zoom(1.4); else if (z === 'reset') this.reset(); });
      host.appendChild(c);
    }
    this.bind();
  }

  setPlan(url, name = 'this floor') {
    this.svg.setAttribute('aria-label', `Floor plan of ${name}`);
    if (!url) { this.img.removeAttribute('href'); this.msg.textContent = `No floor-plan file has been set for ${name}.`; return; }
    this.msg.textContent = 'Loading floor plan…';
    this.img.setAttribute('href', url);
  }

  drawRoutes(list) {
    this.gRoute.replaceChildren();
    for (const points of list) {
      if (points.length < 2) continue;
      const d = points.map((p) => `${p.x},${p.y}`).join(' ');
      el('polyline', { points: d, class: 'route-casing' }, this.gRoute);
      el('polyline', { points: d, class: 'route-line' }, this.gRoute);
      el('polyline', { points: d, class: 'route-flow' }, this.gRoute);
    }
  }

  setMarkers(list) {
    this.gMarkers.replaceChildren();
    for (const m of list) {
      const g = el('g', { class: `marker marker-${m.kind}`, transform: `translate(${m.x} ${m.y})` }, this.gMarkers);
      el('circle', { r: m.kind === 'transition' ? 9 : 12 }, g);
      if (m.text) el('text', { y: -20, 'text-anchor': 'middle', class: 'marker-label' }, g).textContent = m.text;
      el('title', {}, g).textContent = m.title || m.text || '';
    }
  }

  drawGraph(nodes, edges, { onNodeClick, selected = [], cross = new Set() } = {}) {
    this.gGraph.replaceChildren();
    const byId = new Map(nodes.map((n) => [Number(n.id), n]));
    for (const e of edges) {
      const a = byId.get(Number(e.from_node_id)), b = byId.get(Number(e.to_node_id));
      if (a && b) el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: `g-edge ${e.is_active ? '' : 'inactive'}` }, this.gGraph);
    }
    for (const n of nodes) {
      const id = Number(n.id);
      const g = el('g', { class: `g-node t-${n.node_type} ${n.is_active ? '' : 'inactive'} ${cross.has(id) ? 'cross' : ''} ${selected.includes(id) ? 'selected' : ''}`, transform: `translate(${n.x} ${n.y})`, tabindex: 0, role: 'button', 'aria-label': `Node ${id} ${n.label || n.node_type}` }, this.gGraph);
      el('circle', { r: 8 }, g);
      el('title', {}, g).textContent = `#${id} ${n.label || ''} (${n.node_type})`;
      if (onNodeClick) {
        g.addEventListener('click', (ev) => { if (this.dragged) return; ev.stopPropagation(); onNodeClick(n); });
        g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); onNodeClick(n); } });
      }
    }
  }

  onMapClick(cb) { this.clickCb = cb; this.svg.classList.toggle('picking', !!cb); }
  toSvg(cx, cy) { const p = this.svg.createSVGPoint(); p.x = cx; p.y = cy; return p.matrixTransform(this.svg.getScreenCTM().inverse()); }
  apply() {
    const v = this.vb;
    v.w = clamp(v.w, this.W / 8, this.W); v.h = (v.w * this.H) / this.W;
    v.x = clamp(v.x, -v.w * 0.25, this.W - v.w * 0.75); v.y = clamp(v.y, -v.h * 0.25, this.H - v.h * 0.75);
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
  }
  zoom(f, cx = this.vb.x + this.vb.w / 2, cy = this.vb.y + this.vb.h / 2) {
    const v = this.vb, nw = clamp(v.w * f, this.W / 8, this.W), k = nw / v.w;
    v.x = cx - (cx - v.x) * k; v.y = cy - (cy - v.y) * k; v.w = nw; this.apply();
  }
  reset() { this.vb = { x: 0, y: 0, w: this.W, h: this.H }; this.apply(); }
  fit(points, pad = 90) {
    if (!points.length) return this.reset();
    const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
    const minX = Math.min(...xs) - pad, maxX = Math.max(...xs) + pad, minY = Math.min(...ys) - pad, maxY = Math.max(...ys) + pad;
    const w = Math.max(maxX - minX, ((maxY - minY) * this.W) / this.H, this.W / 3);
    this.vb = { x: (minX + maxX) / 2 - w / 2, y: (minY + maxY) / 2 - (w * this.H) / this.W / 2, w, h: 0 };
    this.apply();
  }

  bind() {
    const svg = this.svg, pts = new Map();
    let start = null, pinch = null;
    const onMove = (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const scale = this.vb.w / svg.getBoundingClientRect().width;
      if (pts.size === 1) {
        if (Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 6) this.dragged = true;
        if (this.dragged) { this.vb.x -= (e.clientX - prev.x) * scale; this.vb.y -= (e.clientY - prev.y) * scale; this.apply(); }
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) { const mid = this.toSvg((a.x + b.x) / 2, (a.y + b.y) / 2); this.zoom(pinch / d, mid.x, mid.y); }
        pinch = d; this.dragged = true;
      }
    };
    const onUp = (e) => {
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (!pts.size) { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); svg.classList.remove('dragging'); }
    };
    svg.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (!pts.size) { this.dragged = false; start = { x: e.clientX, y: e.clientY }; window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp); svg.classList.add('dragging'); }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    svg.addEventListener('click', (e) => {
      if (this.dragged) { this.dragged = false; return; }
      if (this.clickCb) { const p = this.toSvg(e.clientX, e.clientY); if (p.x >= 0 && p.y >= 0 && p.x <= this.W && p.y <= this.H) this.clickCb(p); }
    });
    svg.addEventListener('wheel', (e) => { e.preventDefault(); const p = this.toSvg(e.clientX, e.clientY); this.zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, p.x, p.y); }, { passive: false });
  }
}