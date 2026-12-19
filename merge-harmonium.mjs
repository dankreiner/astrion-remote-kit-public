// Adds the kit's screens to a saved copy of your Harmonium settings. Touches nothing on Home Assistant.
//   node merge-harmonium.mjs current.json merged.json [out/harmonium-additions.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const [current, merged, additions = join(dirname(fileURLToPath(import.meta.url)), 'out', 'harmonium-additions.json')] = process.argv.slice(2);
if (!current || !merged || resolve(current) === resolve(merged)) { console.error('Usage: node merge-harmonium.mjs current.json merged.json   (two different files)'); process.exit(1); }
const cfg = JSON.parse(readFileSync(current, 'utf8')), add = JSON.parse(readFileSync(additions, 'utf8'));
const home = cfg.screens?.[cfg.home_screen];
if (cfg.version !== 2 || !home) { console.error('This does not look like Harmonium version 2 settings. Nothing written.'); process.exit(1); }
for (const id of Object.keys(cfg.screens)) if (/^astrion_tv(s$|_)/.test(id) && !add.screens[id]) { delete cfg.screens[id]; console.log('Removed old kit screen', id); }
for (const [id, screen] of Object.entries(add.screens)) { console.log(cfg.screens[id] ? 'Updated' : 'Added', id); cfg.screens[id] = screen; }
cfg.remotes ??= {};
if (!cfg.remotes.astrion) {
  cfg.remotes.astrion = { fully: false, capabilities: ['touch', 'pointer'], keymap: structuredClone(cfg.remotes.default?.keymap || {}) };
  console.log('Added the Astrion remote');
}
if (cfg.remotes.astrion.skin) console.log('Replaced the Astrion picture that was', cfg.remotes.astrion.skin.image);
cfg.remotes.astrion.skin = add.skin;
home.sections ??= [];
if (!JSON.stringify(home.sections).includes('"target":"astrion_tvs"')) {
  home.sections.push({ role: 'devices', hero_label: 'Devices', tiles: [{ id: 'astrion_tvs', type: 'nav', style: 'plain', label: 'TV Remotes', target: 'astrion_tvs', icon: 'material:settings_remote' }] });
  console.log('Added a TV Remotes button to the Harmonium home screen');
}
writeFileSync(merged, JSON.stringify(cfg));
console.log('Wrote', merged);
