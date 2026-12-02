// Public client configuration. The Publishable (or legacy anon) key is designed to be public;
// Row Level Security protects the data. NEVER put the service_role / secret key in this project.
export const SUPABASE_URL = 'https://pglkmeqxxbjgstglgizn.supabase.co';        // e.g. https://abcdxyz.supabase.co
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_S22_PfCpkpVE27JPd7NX8A_60pgsJJm'; // sb_publishable_... or legacy anon key

// Coordinate grid of the floor-plan images (official FTMK PnP pages, A4 landscape ratio).
export const MAP_VIEWBOX = { width: 1308, height: 925 };

// Optional: plan-grid units per metre, measured on site. Leave null until measured.
export const MAP_UNITS_PER_METRE = null;