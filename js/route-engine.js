// Stored edges are undirected (one row per connection) -> add both directions.
export function buildGraph(edges) {
  const g = new Map();
  const add = (a, b, e) => { if (!g.has(a)) g.set(a, []); g.get(a).push({ to: b, w: Number(e.distance), type: e.edge_type }); };
  for (const e of edges) { if (e.is_active === false) continue; add(e.from_node_id, e.to_node_id, e); add(e.to_node_id, e.from_node_id, e); }
  return g;
}
// Dijkstra with distance as weight. Returns {total, nodes, steps} or null when no route exists.
export function dijkstra(g, src, dst) {
  if (src === dst) return { total: 0, nodes: [src], steps: [] };
  const dist = new Map([[src, 0]]), prev = new Map(), done = new Set();
  while (true) {
    let u = null, best = Infinity;
    for (const [n, d] of dist) if (!done.has(n) && d < best) { best = d; u = n; }
    if (u === null) return null;
    if (u === dst) break;
    done.add(u);
    for (const { to, w, type } of g.get(u) || []) {
      const nd = best + w;
      if (nd < (dist.get(to) ?? Infinity)) { dist.set(to, nd); prev.set(to, { from: u, w, type }); }
    }
  }
  const nodes = [dst], steps = [];
  for (let n = dst; n !== src;) { const p = prev.get(n); steps.unshift({ from: p.from, to: n, w: p.w, type: p.type }); n = p.from; nodes.unshift(n); }
  return { total: dist.get(dst), nodes, steps };
}
