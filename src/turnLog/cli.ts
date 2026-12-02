/**
 * Print a game's turn log as a report (docs/TURN_LOG.md):
 *
 *   npm run turnlog -- ABCDE              # the report, to the terminal
 *   npm run turnlog -- ABCDE --json       # the raw entries, as JSON
 *
 * Reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from .env, like the app.
 */
import { getTurnLogAdapter } from './turnLogAdapter';
import { turnLogReport } from './turnLogReport';

const code = process.argv.slice(2).find((a) => !a.startsWith('--'))?.toUpperCase();
if (!code) {
  console.error('Usage: npm run turnlog -- <game code> [--json]');
  process.exit(2);
}
const adapter = getTurnLogAdapter();
if (!adapter) {
  console.error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.');
  process.exit(2);
}
const entries = await adapter.list(code);
console.log(process.argv.includes('--json') ? JSON.stringify(entries, null, 2) : turnLogReport(code, entries));
