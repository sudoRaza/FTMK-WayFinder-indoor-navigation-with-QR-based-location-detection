// Dijkstra shortest path over the route graph stored in Supabase.
// route_edges stores each connection ONCE (unique pair index), so both directions are added here.

export function buildGraph(nodes, edges) {
  const byId = new Map(nodes.map((n) => [Number(n.id), { ...n, id: Number(n.id), floor_id: Number(n.floor_id), x: Number(n.x), y: Number(n.y) }]));
  const adj = new Map([...byId.keys()].map((id) => [id, []]));
  for (const e of edges) {
    if (e.is_active === false) continue;
    const a = Number(e.from_node_id), b = Number(e.to_node_id), w = Number(e.distance);
    if (!byId.has(a) || !byId.has(b) || !(w > 0)) continue; // skips edges touching inactive/hidden nodes
    adj.get(a).push({ to: b, w, type: e.edge_type, id: e.id });
    adj.get(b).push({ to: a, w, type: e.edge_type, id: e.id });
  }
  return { byId, adj };
}

class MinHeap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(n) { const a = this.a; a.push(n); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top;
  }
}

export function shortestPath(graph, startId, goalId) {
  startId = Number(startId); goalId = Number(goalId);
  if (!graph.byId.has(startId)) return { error: 'START_UNAVAILABLE' };
  if (!graph.byId.has(goalId)) return { error: 'DESTINATION_UNAVAILABLE' };
  if (startId === goalId) return { path: [startId], edges: [], distance: 0 };
  const dist = new Map([[startId, 0]]), prev = new Map(), heap = new MinHeap();
  heap.push([0, startId]);
  while (heap.size) {
    const [d, u] = heap.pop();
    if (d > (dist.get(u) ?? Infinity)) continue;
    if (u === goalId) break;
    for (const e of graph.adj.get(u)) {
      const nd = d + e.w;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { from: u, edge: e }); heap.push([nd, e.to]); }
    }
  }
  if (!dist.has(goalId)) return { error: 'NO_ROUTE' };
  const path = [goalId], edges = [];
  for (let cur = goalId; cur !== startId;) { const p = prev.get(cur); edges.unshift(p.edge); path.unshift(p.from); cur = p.from; }
  return { path, edges, distance: dist.get(goalId) };
}

export function splitByFloor(graph, res) {
  const segs = []; let cur = null;
  for (const id of res.path) {
    const n = graph.byId.get(id);
    if (!cur || cur.floor_id !== n.floor_id) { cur = { floor_id: n.floor_id, points: [], nodeIds: [] }; segs.push(cur); }
    cur.points.push({ x: n.x, y: n.y }); cur.nodeIds.push(id);
  }
  return segs;
}

const fmt = (d) => `${Math.round(d)} m`;
function turn(a, b, c) {
  const v1x = b.x - a.x, v1y = b.y - a.y, v2x = c.x - b.x, v2y = c.y - b.y;
  if ((!v1x && !v1y) || (!v2x && !v2y)) return null;
  // SVG y axis points down, so a positive angle is a clockwise (right-hand) turn.
  const ang = (Math.atan2(v1x * v2y - v1y * v2x, v1x * v2x + v1y * v2y) * 180) / Math.PI;
  const m = Math.abs(ang);
  if (m < 35) return null;
  if (m > 145) return 'turn back';
  const side = ang > 0 ? 'right' : 'left';
  return m < 65 ? `bear ${side}` : `turn ${side}`;
}

export function buildDirections(graph, res, { floorName, levelOf, nodeName, startLabel, destLabel }) {
  const N = res.path.map((id) => graph.byId.get(id));
  const steps = [{ kind: 'start', floor_id: N[0].floor_id, text: `Start at ${startLabel} (${floorName(N[0].floor_id)}).` }];
  if (N.length === 1) { steps.push({ kind: 'arrive', floor_id: N[0].floor_id, text: `You are already at ${destLabel}.` }); return steps; }
  let walk = 0;
  for (let i = 0; i < res.edges.length; i++) {
    const e = res.edges[i], a = N[i], b = N[i + 1];
    if (e.type === 'stairs' || e.type === 'lift') {
      if (walk > 0) { steps.push({ kind: 'walk', floor_id: a.floor_id, text: `Walk about ${fmt(walk)} to ${nodeName(a)}.` }); walk = 0; }
      let j = i; while (j + 1 < res.edges.length && res.edges[j + 1].type === e.type) j++;
      const end = N[j + 1];
      const dir = levelOf(end.floor_id) > levelOf(a.floor_id) ? 'up' : 'down';
      steps.push({ kind: 'floor', floor_id: end.floor_id, text: `Take the ${e.type === 'lift' ? 'lift' : 'stairs'} ${dir} from ${floorName(a.floor_id)} to ${floorName(end.floor_id)}.` });
      i = j; continue;
    }
    walk += e.w;
    const next = res.edges[i + 1], c = N[i + 2];
    if (next && next.type === 'walkway' && c) {
      const t = turn(a, b, c);
      if (t) { steps.push({ kind: 'walk', floor_id: b.floor_id, text: `Walk about ${fmt(walk)} to ${nodeName(b)}, then ${t}.` }); walk = 0; }
    }
  }
  const last = N[N.length - 1];
  steps.push({ kind: 'arrive', floor_id: last.floor_id, text: walk > 0 ? `Walk about ${fmt(walk)} to arrive at ${destLabel}.` : `Arrive at ${destLabel}.` });
  return steps;
}