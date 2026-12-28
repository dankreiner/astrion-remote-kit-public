// Builds the Home Assistant files from kit.config.json.   node build.mjs [config] [output folder]
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, cpSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const configPath = resolve(process.argv[2] || join(here, 'kit.config.json'));
const out = resolve(process.argv[3] || join(here, 'out'));
if (!existsSync(configPath)) fail(['No ' + configPath + '. Copy kit.config.example.json to kit.config.json and fill it in.']);
let cfg;
try { cfg = JSON.parse(readFileSync(configPath, 'utf8')); } catch (e) { fail(['kit.config.json is not valid JSON: ' + e.message]); }

function fail(problems) {
  console.error('Not built:\n- ' + problems.join('\n- '));
  process.exit(1);
}

// ---- check the settings ----
const problems = [], notes = [];
const features = { nowPlaying: true, compress: true, liveGuide: false, watchNext: false, timing: false, ...cfg.features };
for (const name of Object.keys(cfg.features || {})) if (!['nowPlaying', 'compress', 'liveGuide', 'watchNext', 'timing'].includes(name)) problems.push(`Unknown feature "${name}".`);
const services = { netflix: false, primevideo: false, hulu: false, ...cfg.services };
for (const name of Object.keys(cfg.services || {})) if (!['netflix', 'primevideo', 'hulu'].includes(name)) problems.push(`Unknown service "${name}". Plex and VidHub are set on each TV instead.`);
const colorKeys = { red: 'last_app', green: 'next_episode', blue: 'subtitles', yellow: 'sleep', ...cfg.colorKeys };
const jobs = ['last_app', 'next_episode', 'subtitles', 'sleep', 'app_switcher', 'quick_settings', 'rewind', 'play_pause', 'forward'];
for (const [key, job] of Object.entries(colorKeys)) {
  if (!['red', 'green', 'blue', 'yellow'].includes(key)) problems.push(`colorKeys has "${key}". The keys are red, green, blue and yellow.`);
  else if (typeof job === 'string' ? job && !jobs.includes(job) : !job?.label || !/^(script|scene)\.[a-z0-9_]+$/.test(job.run || '')) problems.push(`colorKeys.${key} must be one of ${jobs.join(', ')}, or { "label": "Movie", "run": "script.movie_night" }.`);
}
const picture = cfg.picture || 'plain';
if (picture !== 'plain') problems.push('"picture" must be plain. This public kit has no photo picture.');
const tvs = Array.isArray(cfg.tvs) ? cfg.tvs : [];
if (!tvs.length) problems.push('"tvs" needs at least one TV.');
const keys = new Set(), remotes = new Set();
for (const tv of tvs) {
  const who = tv.name || tv.key || 'A TV';
  if (!/^[a-z][a-z0-9_]*$/.test(tv.key || '')) problems.push(`${who}: "key" must be lowercase letters, numbers or _.`);
  if (keys.has(tv.key)) problems.push(`${who}: the key "${tv.key}" is used twice.`);
  if (remotes.has(tv.remote)) problems.push(`${who}: ${tv.remote} is used by another TV.`);
  keys.add(tv.key); remotes.add(tv.remote);
  if (!tv.name || /["'<>&{}\\]/.test(tv.name)) problems.push(`${who}: "name" is missing or has quotes, braces or < > &.`);
  if (!['android_tv', 'apple_tv'].includes(tv.type)) problems.push(`${who}: "type" must be android_tv or apple_tv.`);
  const entity = (field, domain, required) => {
    const value = tv[field];
    if (!value) { if (required) problems.push(`${who}: "${field}" is missing.`); return; }
    if (!new RegExp('^' + domain + '\\.[a-z0-9_]+$').test(value)) problems.push(`${who}: "${field}" is ${value}, which is not a filled-in ${domain} entity.`);
  };
  entity('remote', 'remote', true);
  entity('player', 'media_player', true);
  entity('adb', 'media_player', false);
  entity('volume', 'media_player', false);
  entity('plex', 'media_player', false);
  entity('vidhub', 'media_player', false);
  entity('audioFormat', 'sensor', false);
  if ((tv.plex || tv.vidhub) && !(tv.type === 'android_tv' && tv.adb)) notes.push(`${tv.name}: "plex" and "vidhub" are only used on an android_tv with an "adb" entity.`);
  if (tv.appleTvApp && !/^[a-zA-Z0-9_.]+$/.test(tv.appleTvApp)) problems.push(`${who}: "appleTvApp" is not an app id.`);
  if (tv.type === 'android_tv' && !tv.adb) notes.push(`${tv.name} has no "adb" entity, so it gets a plain Now Playing tile without season, episode or looked-up pictures.`);
}
if (cfg.start && !keys.has(cfg.start)) problems.push(`"start" is "${cfg.start}", which is not one of your TV keys.`);
const shortcuts = { light: '', cover: '', music: '', climate: '', ...cfg.shortcuts };
for (const tab of cfg.tabs || []) if (!tab.label || !/^\/(?!\/)/.test(tab.path || '')) problems.push('Each tab needs a "label" and a "path" that starts with /.');
for (const [key, value] of Object.entries(cfg.appKeys || {})) {
  if (!/^app_[a-z0-9]+$/.test(key) || !Array.isArray(value) || value.length !== 2 || !/^[a-zA-Z0-9_.]+$/.test(value[1])) problems.push(`appKeys.${key} must look like ["Name", "app.package.id"].`);
}
const adbTvs = tvs.filter(tv => tv.type === 'android_tv' && tv.adb);
if (features.watchNext && !adbTvs.length) problems.push('"watchNext" needs an android_tv with an "adb" entity.');
const anyService = Object.values(services).some(Boolean);
if (anyService && !(features.nowPlaying && adbTvs.length)) problems.push('"services" needs "nowPlaying" on and an android_tv with an "adb" entity.');
if (problems.length) fail(problems);

// ---- templates ----
const src = name => readFileSync(join(here, 'src', name), 'utf8');
const fill = (name, tv) => {
  let text = src('ha/' + name);
  for (const [token, value] of Object.entries({ KEY: tv.key, NAME: tv.name, REMOTE: tv.remote, PLAYER: tv.player, ADB: tv.adb, AUDIO: tv.audioFormat,
    ATVAPP: tv.appleTvApp || 'com.apple.atve.androidtv.appletv' })) if (value) text = text.split('@@' + token + '@@').join(value);
  return JSON.parse(text);
};
const pkg = { automation: [], template: [], script: {}, rest_command: {}, input_boolean: {}, input_text: {}, timer: {} };
const appleTvs = tvs.filter(tv => tv.type === 'apple_tv');
const withPictures = features.nowPlaying && (adbTvs.length || appleTvs.length);
if (withPictures) pkg.rest_command = JSON.parse(src('ha/lookups.json'));
if (withPictures) pkg.script = { ...pkg.script, astrion_rt_scores: JSON.parse(src('ha/rt-scores.json')) };
for (const tv of adbTvs) {
  if (features.nowPlaying) {
    const main = fill('now-playing.json', tv), blocks = [];
    for (const name of ['netflix', 'primevideo', 'hulu']) if (services[name]) {
      const service = fill(`service-${name}.json`, tv);
      blocks.push(service.block); pkg.automation.push(service.automation); Object.assign(pkg.rest_command, service.lookups);
    }
    if (services.netflix) {
      pkg.input_text[`astrion_${tv.key}_netflix_last_seen`] = { name: `Astrion ${tv.name} Netflix last seen`, max: 255 };
      Object.assign(pkg.script, fill('netflix-picker.json', tv));
    }
    for (const [field, id, label] of [['plex', 'com.plexapp.android', 'Plex'], ['vidhub', 'com.oumi.utility.media.hub', 'VidHub']]) if (tv[field]) {
      blocks.push(JSON.parse(JSON.stringify(fill('service-plex.json', tv)).split('@@PKG@@').join(id).split('@@APPNAME@@').join(label).split('@@PLEX@@').join(tv[field])));
    }
    main.actions.splice(2, 0, ...blocks);
    pkg.automation.push(main, fill('youtube-picture.json', tv));
    pkg.template.push(fill('now-playing-sensor.json', tv), fill('resolution-sensor.json', tv));
  }
  const scripts = fill('scripts.json', tv);
  if (!features.nowPlaying) delete scripts[`astrion_${tv.key}_tap`];
  Object.assign(pkg.script, scripts);
  if (features.watchNext) {
    pkg.automation.push(fill('recent.json', tv));
    pkg.template.push(fill('recent-sensor.json', tv));
    if (features.nowPlaying) pkg.automation.push(fill('episode-backstop.json', tv));
    Object.assign(pkg.script, fill('open-recent.json', tv));
  }
}
for (const tv of tvs) {
  const open = tv.type === 'apple_tv'
    ? { action: 'media_player.play_media', target: { entity_id: tv.player }, data: { media_content_type: 'app', media_content_id: '{{ target }}' } }
    : tv.adb ? { action: 'androidtv.adb_command', target: { entity_id: tv.adb }, data: { command: 'monkey -p {{ target }} -c android.intent.category.LEANBACK_LAUNCHER 1' } }
      : { action: 'remote.turn_on', target: { entity_id: tv.remote }, data: { activity: '{{ target }}' } };
  const scripts = fill('color-keys.json', tv), last = scripts[`astrion_${tv.key}_last_app`];
  last.sequence = last.sequence.map(step => step === '@@OPEN@@' ? open : step);
  Object.assign(pkg.script, scripts);
  pkg.template.push(fill('last-app-sensor.json', tv));
  pkg.timer[`astrion_${tv.key}_sleep`] = { name: `${tv.name} sleep timer`, duration: '0:30:00', restore: true };
  pkg.automation.push(fill('sleep.json', tv));
  if (tv.type === 'android_tv' && tv.adb) {
    pkg.input_boolean[`astrion_${tv.key}_subtitles`] = { name: `${tv.name} subtitles`, icon: 'mdi:subtitles' };
    pkg.automation.push(fill('subtitles.json', tv));
  }
}
if (features.nowPlaying && appleTvs.length) {
  pkg.automation.push(JSON.parse(src('ha/apple-tv.json')
    .split('"@@APPLE_PLAYERS@@"').join(JSON.stringify(appleTvs.map(tv => tv.player)))
    .split('"@@APPLE_LIST@@"').join(JSON.stringify(appleTvs.map(tv => ({ tv: tv.key, p: tv.player }))))));
  for (const tv of appleTvs) pkg.template.push(...fill('apple-tv-sensors.json', tv));
}
for (const tv of tvs) if (tv.audioFormat && features.nowPlaying && (tv.adb || tv.type === 'apple_tv')) {
  const auto = fill('audio-format.json', tv);
  if (tv.type === 'android_tv') auto.triggers.push({ trigger: 'state', entity_id: `sensor.astrion_${tv.key}_video_format` });
  pkg.automation.push(auto);
}
if (features.compress) {
  pkg.shell_command = { astrion_compress: 'python3 /config/astrion_compress.py' };
  pkg.automation.push({ id: 'astrion_compress', alias: 'Astrion - faster loading', description: 'Keeps compressed copies of the remote\'s files up to date.',
    triggers: [{ trigger: 'homeassistant', event: 'start' }, { trigger: 'time_pattern', minutes: '/15' }], conditions: [],
    actions: [{ action: 'shell_command.astrion_compress' }], mode: 'single' });
}
for (const part of Object.keys(pkg)) if (!Object.keys(pkg[part]).length) delete pkg[part];

// ---- Harmonium screens ----
const tile = (id, label, icon, action, extra) => ({ id, type: 'preset', label, icon: 'material:' + icon, action, ...extra });
function screenFor(tv) {
  const apple = tv.type === 'apple_tv', id = tv.key;
  const send = (command, more) => ({ service: 'remote.send_command', entity: tv.remote, data: { command, ...more } });
  const rich = features.nowPlaying && (apple || tv.adb);
  const volume = tv.volume || tv.player;
  const c = apple
    ? { up: 'up', down: 'down', left: 'left', right: 'right', select: 'select', back: 'menu', home: 'home', menu: 'top_menu', ch_up: 'channel_up', ch_down: 'channel_down' }
    : { up: 'DPAD_UP', down: 'DPAD_DOWN', left: 'DPAD_LEFT', right: 'DPAD_RIGHT', select: 'DPAD_CENTER', back: 'BACK', home: 'HOME', menu: 'MENU', ch_up: 'CHANNEL_UP', ch_down: 'CHANNEL_DOWN' };
  const scripted = !apple && tv.adb;
  const buttons = {
    ch_up_hold: send(c.up, { num_repeats: 4, delay_secs: 0.18 }), ch_down_hold: send(c.down, { num_repeats: 4, delay_secs: 0.18 }),
    rew: scripted ? { service: `script.astrion_${id}_scrub`, data: { direction: 'rewind' } } : send(c.left),
    ffw: scripted ? { service: `script.astrion_${id}_scrub`, data: { direction: 'forward' } } : send(c.right),
    playpause: scripted ? { service: `script.astrion_${id}_play_pause` } : send(apple ? 'play_pause' : 'MEDIA_PLAY_PAUSE'),
    menu: send(apple ? 'guide' : 'GUIDE'),
    ch_up: send(c.ch_up), ch_down: send(c.ch_down),
  };
  if (apple) Object.assign(buttons, { left_hold: send('left', { hold_secs: 1 }), right_hold: send('right', { hold_secs: 1 }) });
  else buttons.info = send('INFO');
  const top = [{ id: 'now_playing', type: 'media', entity: rich ? `sensor.astrion_${id}_now_playing` : tv.player, icon: 'material:smart_display', label: 'Now Playing', span: 2, np_default: 'art' },
    { id: 'room_volume', type: 'volume', entity: volume, level_entity: volume, icon: 'material:volume_up', label: 'Volume', span: 2 }];
  if (scripted && features.watchNext) top.push({ id: 'recent_top', type: 'presets_from', entity: `sensor.astrion_${id}_recently_watched`, attribute: 'items', limit: 40,
    item: { label: '$item.label', image: '$item.image', icon: 'material:history' }, action: { service: `script.astrion_${id}_open_recent`, data: { key: '$item.key' } } });
  // The remote's play, rewind and fast-forward keys look for these three tiles by name.
  const playback = [tile('rewind', 'Rewind', 'fast_rewind', buttons.rew), tile('fast_forward', 'Fast-forward', 'fast_forward', buttons.ffw),
    tile('play_pause', 'Play / pause', 'play_pause', buttons.playpause, { span: 2 })];
  const more = apple
    ? [tile('control_center', 'Control Center', 'tune', send('control_center')), tile('app_switcher', 'App switcher', 'apps', send('home', { num_repeats: 2, delay_secs: 0.05 })),
      tile('wake', 'Wake', 'power_settings_new', send('wakeup')), tile('sleep', 'Sleep', 'bedtime', send('suspend'))]
    : [tile('previous', 'Previous', 'skip_previous', send('MEDIA_PREVIOUS')), tile('next', 'Next', 'skip_next', send('MEDIA_NEXT')),
      tile('quick_settings', 'Quick settings', 'tune', send('HOME', { hold_secs: 1 })), tile('info', 'Info', 'info', send('INFO'))];
  if (scripted && features.nowPlaying) more.push({ id: 'video_resolution', type: 'device', entity: `sensor.astrion_${id}_video_resolution`, tap: 'none', label: 'Resolution', icon: 'material:high_quality', span: 2 });
  if (scripted && features.nowPlaying) more.push({ id: 'video_format', type: 'device', entity: `sensor.astrion_${id}_video_format`, tap: 'none', label: 'Video format', icon: 'material:hdr_on', span: 2 });
  if (rich && tv.audioFormat) more.push({ id: 'audio_format', type: 'device', entity: tv.audioFormat, tap: 'none', label: 'Audio format', icon: 'material:surround_sound', span: 2 });
  return { type: 'controller', class: 'activity', view_kind: 'controller', parent: 'astrion_tvs', grid: { columns: 2, max_width: 680 }, name: tv.name,
    context: { media_player: rich ? `sensor.astrion_${id}_now_playing` : tv.player, dpad: tv.remote, power: tv.player, volume, volume_level: volume, dpad_commands: c },
    dpad_passthrough: tv.remote,
    control_target: { label: tv.name, navigation: tv.remote, power: tv.player, volume, pass_through: ['up', 'down', 'left', 'right', 'select', 'back', 'home', 'power'] },
    buttons,
    sections: [{ role: 'custom', title: 'Remote', columns: 2, tiles: top }, { role: 'custom', title: 'Playback', columns: 2, tiles: playback }, { role: 'custom', title: 'More', columns: 2, tiles: more }] };
}
const screens = { astrion_tvs: { name: 'TV Remotes', type: 'hub', class: 'group', view_kind: 'hub', parent: 'home', grid: { columns: 2, max_width: 660 },
  sections: [{ role: 'custom', title: 'Choose a TV', columns: 2, tiles: tvs.map(tv => ({ id: tv.key, type: 'nav', style: 'plain', label: tv.name, target: 'astrion_tv_' + tv.key, icon: 'material:settings_remote' })) }] } };
for (const tv of tvs) screens['astrion_tv_' + tv.key] = screenFor(tv);
// Harmonium puts the workspace's room name ("New Room") before a title unless the screen's own room has the same name.
for (const screen of Object.values(screens)) screen.room_name = screen.name;

// ---- a plain remote picture, drawn here so the kit carries nobody else's artwork ----
const layout = JSON.parse(src('page/layout.json'));
const appNames = { hbomax: 'HBO Max', youtubetv: 'YT TV', netflix: 'Netflix', vidhub: 'VidHub', paramountplus: 'Paramt+', youtube: 'YouTube', plex: 'Plex', dazn: 'DAZN',
  appletv: 'Apple TV', spotify: 'Spotify', peacock: 'Peacock', instagram: 'Insta', hulu: 'Hulu', disneyplus: 'Disney+', primevideo: 'Prime', espn: 'ESPN' };
const faces = { back: '↩', rew: '◀◀', home: 'HOME', playpause: '▶ ❙❙', info: 'i', ffw: '▶▶', vol_up: 'VOL +', vol_down: 'VOL −', ch_up: 'CH +', ch_down: 'CH −', up: '▲', down: '▼', left: '◀', right: '▶',
  select: 'OK', mute: 'MUTE', voice: 'MIC', menu: 'GUIDE', light: 'LIGHT', cover: 'COVER', music: 'MUSIC', climate: 'CLIMATE', red: '', green: '', blue: '', yellow: '', power: '⏻' };
const xml = s => s.replace(/[<>&"]/g, c => '&#' + c.charCodeAt(0) + ';');
const W = 400, H = 1560, px = (n, of) => (n * of / 100).toFixed(1);
const art = layout.buttons.map(({ btn, x, y, w, h }) => {
  const app = btn.startsWith('app_') && btn.slice(4);
  const text = app ? (cfg.appKeys?.[btn]?.[0] || appNames[app] || app) : faces[btn] ?? btn;
  const bw = w * W / 100, size = Math.min(app ? 15 : 17, (bw - 12) / Math.max(1, text.length) * 1.65).toFixed(1);
  const color = { red: '#8d2f35', green: '#2f7a4a', blue: '#2f5590', yellow: '#8a7426', select: '#3c434e', power: '#8d2f35' }[btn] || (app ? '#2b3038' : '#23272e');
  return `<rect x="${(x * W / 100 + 2).toFixed(1)}" y="${(y * H / 100 + 2).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${(h * H / 100 - 4).toFixed(1)}" rx="10" fill="${color}" stroke="#454c57"/>` +
    `<text x="${px(x + w / 2, W)}" y="${px(y + h / 2, H)}" font-size="${size}" text-anchor="middle" dominant-baseline="central" fill="#eef1f5">${xml(text)}</text>`;
}).join('\n');
const s = layout.screen;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 2}" height="${H * 2}" preserveAspectRatio="none" font-family="system-ui, Segoe UI, Arial, sans-serif" font-weight="600">
<rect width="${W}" height="${H}" rx="34" fill="#14171b"/><rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="31" fill="none" stroke="#3a4049" stroke-width="2"/>
<rect x="${px(s.x, W)}" y="${px(s.y, H)}" width="${px(s.w, W)}" height="${px(s.h, H)}" rx="8" fill="#000"/>
${art}
</svg>
`;

// ---- write it all ----
rmSync(join(out, 'homeassistant'), { recursive: true, force: true });
const write = (name, text) => {
  const left = text.match(/@@[A-Z_]+@@|CHANGE_ME/);
  if (left) fail([`${name} still has the blank ${left[0]}. This is a bug in the kit.`]);
  const path = join(out, name); mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text);
};
const devices = { tvs: tvs.map(({ key, name, type, remote, player, adb, appleTvApp }) => ({ key, name, type, remote, player, adb: adb || '', appleTvApp: appleTvApp || '', netflixPick: features.nowPlaying && services.netflix && type === 'android_tv' && !!adb,
  ...(type === 'android_tv' && adb ? { scrub: `script.astrion_${key}_scrub`, ...(features.nowPlaying ? { tap: `script.astrion_${key}_tap` } : {}) } : {}) })),
  start: 'astrion_tv_' + (cfg.start || tvs[0].key), liveGuide: features.liveGuide, timing: features.timing, tabs: cfg.tabs || [], shortcuts, appKeys: cfg.appKeys || {},
  colorKeys, picture,
  appLogos: { ...cfg.appLogos }, channelLogos: { ...cfg.channelLogos } };
const deviceJs = '// Written by build.mjs. Change kit.config.json and build again instead of editing this.\nwindow.ASTRION_KIT = ' + JSON.stringify(devices, null, 2).replace(/</g, '\\u003c') + ';\n';
const page = src('page/astrion.html');
const build = createHash('sha256').update(page + deviceJs + svg).digest('hex').slice(0, 10);
write('homeassistant/www/harmonium/astrion.html', page.split('@@BUILD@@').join(build));
write('homeassistant/www/harmonium/astrion-devices.js', deviceJs);
write('homeassistant/www/harmonium/skins/user/astrion_kit.svg', svg);
write('homeassistant/packages/astrion_kit.yaml', '# Written by build.mjs. JSON is valid YAML. Change kit.config.json and build again instead of editing this.\n' + JSON.stringify(pkg, null, 2).replace(/"!secret (\w+)"/g, '!secret $1') + '\n');
if (features.nowPlaying) write('homeassistant/custom_templates/astrion_episode.jinja', src('ha/astrion_episode.jinja'));
if (features.compress) write('homeassistant/astrion_compress.py', src('ha/astrion_compress.py'));
const skin = { gen: 2, image: `/local/harmonium/skins/user/astrion_kit.${picture === 'plain' ? 'svg' : 'webp'}?v=` + build, viewport: layout.viewport, screen: layout.screen, buttons: layout.buttons };
write('harmonium-additions.json', JSON.stringify({ skin, screens }, null, 2) + '\n');
write('dashboard-address.txt', '/local/harmonium/astrion.html?v=' + build + '\n');

console.log(`Built for ${tvs.length} TV${tvs.length > 1 ? 's' : ''} in ${out}`);
console.log(`Package: ${(pkg.automation || []).length} automations, ${Object.keys(pkg.script || {}).length} scripts, ${(pkg.template || []).length} sensor groups, ${Object.keys(pkg.rest_command || {}).length} lookups.`);
console.log('Dashboard address: /local/harmonium/astrion.html?v=' + build);
const secrets = [services.netflix && 'astrion_netflix_cookie', services.primevideo && 'astrion_prime_cookie', services.hulu && 'astrion_hulu_cookie'].filter(Boolean);
if (secrets.length) console.log('Needed in secrets.yaml before you restart: ' + secrets.join(', ') + ' (see NOW-PLAYING.md)');
for (const note of notes) console.log('Note: ' + note);
