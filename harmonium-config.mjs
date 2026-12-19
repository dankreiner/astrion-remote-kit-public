// Saves a copy of your Harmonium settings, or sends a merged copy back.
// Set HA_URL and HA_TOKEN in the environment first. The token is never printed or saved.
//   node harmonium-config.mjs get current.json
//   node harmonium-config.mjs put merged.json current.json     (current.json is the copy "get" saved; keep it as the backup)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const { HA_URL, HA_TOKEN } = process.env;
const [what, file, backup] = process.argv.slice(2);
const stop = text => { console.error(text); process.exit(1); };
if (!HA_URL || !HA_TOKEN) stop('Set HA_URL and HA_TOKEN first.');
if (!['get', 'put'].includes(what) || !file || (what === 'put' && !backup)) stop('Usage: get current.json   or   put merged.json current.json');
const address = HA_URL.replace(/\/$/, '') + '/api/harmonium/config', headers = { Authorization: 'Bearer ' + HA_TOKEN };
async function read() {
  const res = await fetch(address, { headers });
  if (!res.ok) stop('Home Assistant answered ' + res.status + '. Is Harmonium installed and set up?');
  return res.json();
}
// Harmonium may return the same settings in a different order.
const sorted = v => Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v;
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
if (what === 'get') {
  if (existsSync(file)) stop(file + ' already exists. Pick a new name so a backup is never overwritten.');
  writeFileSync(file, JSON.stringify(await read()));
  console.log('Saved', file);
} else {
  const next = JSON.parse(readFileSync(file, 'utf8'));
  if (!same(await read(), JSON.parse(readFileSync(backup, 'utf8')))) stop('Your Harmonium settings changed since ' + backup + ' was saved. Nothing was sent. Run "get" and the merge again.');
  const res = await fetch(address, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(next) });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok || answer.ok === false) stop('Harmonium refused the settings: ' + JSON.stringify(answer.problems || answer.message || res.status));
  console.log(same(await read(), next) ? 'Saved, and read back the same.' : 'Saved, but it reads back differently. Compare before going on.');
}
