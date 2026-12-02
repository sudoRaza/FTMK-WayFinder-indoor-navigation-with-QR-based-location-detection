// The user's starting point for this browser tab (from a QR scan or manual selection).
const KEY = 'wf_start';
export function getStart() { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } }
export function setStart({ nodeId, label, method, floorId }) {
  sessionStorage.setItem(KEY, JSON.stringify({ nodeId: Number(nodeId), label, method, floorId: Number(floorId), setAt: Date.now() }));
}
export function clearStart() { sessionStorage.removeItem(KEY); }