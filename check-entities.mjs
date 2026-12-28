// Checks that every device in kit.config.json exists in Home Assistant. Reads only; changes nothing.
// Set HA_URL (for example http://homeassistant.local:8123) and HA_TOKEN in the environment first. The token is never printed or saved.
//   node check-entities.mjs [config]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const { HA_URL, HA_TOKEN } = process.env;
if (!HA_URL || !HA_TOKEN) { console.error('Set HA_URL and HA_TOKEN first.'); process.exit(1); }
const cfg = JSON.parse(readFileSync(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), 'kit.config.json'), 'utf8'));
const res = await fetch(HA_URL.replace(/\/$/, '') + '/api/states', { headers: { Authorization: 'Bearer ' + HA_TOKEN } });
if (!res.ok) { console.error('Home Assistant answered', res.status); process.exit(1); }
const states = new Map((await res.json()).map(s => [s.entity_id, s]));
let bad = 0;
for (const tv of cfg.tvs) for (const field of ['remote', 'player', 'adb', 'volume', 'audioFormat']) {
  if (!tv[field]) continue;
  const s = states.get(tv[field]);
  if (!s) bad++;
  console.log(s ? 'ok     ' : 'MISSING', tv.name, field, tv[field], s ? `(${s.state}) ${s.attributes.friendly_name || ''}` : '');
}
for (const tv of cfg.tvs) {
  const s = states.get(tv.volume || tv.player);
  if (s && !['unavailable', 'unknown'].includes(s.state) && typeof s.attributes.volume_level !== 'number' && (['playing', 'paused', 'buffering', 'on'].includes(s.state) || !((s.attributes.supported_features || 0) & 4)))
    console.log('NOTE   ', tv.name, `${s.entity_id} doesn't report how loud it is, so the volume bar would stay empty. Set "volume" to the soundbar, speaker or receiver.`);
}
process.exitCode = bad ? 1 : 0;
