// Uses a tiny SYNTHETIC graph only to verify the algorithm. Not FTMK data and not stored in the database.
import assert from 'node:assert/strict';
import { buildGraph, dijkstra } from '../js/route-engine.js';
const E = [
  { from_node_id: 1, to_node_id: 2, distance: 5, edge_type: 'walkway' },
  { from_node_id: 2, to_node_id: 3, distance: 5, edge_type: 'walkway' },
  { from_node_id: 1, to_node_id: 3, distance: 20, edge_type: 'walkway' },
  { from_node_id: 3, to_node_id: 4, distance: 8, edge_type: 'stairs' },
  { from_node_id: 5, to_node_id: 6, distance: 1, edge_type: 'walkway' },
  { from_node_id: 2, to_node_id: 4, distance: 1, edge_type: 'lift', is_active: false },
];
const g = buildGraph(E);
let r = dijkstra(g, 1, 3); assert.deepEqual(r.nodes, [1, 2, 3]); assert.equal(r.total, 10);
r = dijkstra(g, 4, 1); assert.deepEqual(r.nodes, [4, 3, 2, 1]);
assert.equal(dijkstra(g, 1, 4).total, 18);
assert.equal(dijkstra(g, 1, 6), null);
assert.equal(dijkstra(g, 1, 1).total, 0);
console.log('route-engine: all tests passed');
