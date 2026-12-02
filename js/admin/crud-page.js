import { initLayout } from '../layout.js';
import { requireRole } from '../guards.js';
import { TABLES } from './tables.js';
import { mountCrud } from './crud.js';

const key = document.body.dataset.table;
const cfg = TABLES[key];
await initLayout({ active: key.replace(/_/g, '-'), admin: true });
const me = await requireRole(['admin']);
if (me && cfg) await mountCrud(cfg, document.getElementById('page'));