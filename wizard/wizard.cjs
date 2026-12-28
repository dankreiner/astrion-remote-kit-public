// Astrion setup wizard. Runs a small web page on this computer and installs the kit into Home Assistant.
//   node wizard/wizard.cjs            (or the Windows exe / Mac app, which run this file)
// The access token and any cookies stay in memory and go only to the Home Assistant address you type.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');

const KIT = path.resolve(__dirname, '..');
const kitVersion = (() => { try { return JSON.parse(fs.readFileSync(path.join(KIT, 'kit.config.example.json'), 'utf8')).kitVersion || ''; } catch { return ''; } })();
const hasPhoto = fs.existsSync(path.join(KIT, 'images', 'astrion-remote.webp'));
const DATA = process.platform === 'win32' ? path.join(process.env.APPDATA || os.homedir(), 'Astrion Setup')
  : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'Astrion Setup')
  : path.join(os.homedir(), '.astrion-setup');
fs.mkdirSync(DATA, { recursive: true });
const SETTINGS = path.join(DATA, 'settings.json');
const APK = path.join(KIT, 'wizard', 'watchnext.apk');
const SECRET_NAMES = { netflix: 'astrion_netflix_cookie', primevideo: 'astrion_prime_cookie', hulu: 'astrion_hulu_cookie' };

// ---------------------------------------------------------------- Home Assistant
class HA {
  constructor(url, token) { this.url = url.replace(/\/+$/, ''); this.token = token; this.id = 0; this.wait = {}; }
  async open() {
    const wsUrl = this.url.replace(/^http/, 'ws') + '/api/websocket';
    await new Promise((ok, no) => {
      const ws = this.ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => no(new Error('Home Assistant did not answer at ' + this.url + '.')), 15000);
      ws.addEventListener('error', () => { clearTimeout(timer); no(new Error('Could not reach Home Assistant at ' + this.url + '. Check the address.')); });
      ws.addEventListener('close', () => { for (const k in this.wait) this.wait[k].no(new Error('Home Assistant closed the connection.')); this.wait = {}; });
      ws.addEventListener('message', ({ data }) => {
        const m = JSON.parse(data);
        if (m.type === 'auth_required') ws.send(JSON.stringify({ type: 'auth', access_token: this.token }));
        else if (m.type === 'auth_ok') { clearTimeout(timer); this.version = m.ha_version; ok(); }
        else if (m.type === 'auth_invalid') { clearTimeout(timer); no(new Error('Home Assistant did not accept the access token.')); }
        else if (m.id && this.wait[m.id]) { const w = this.wait[m.id]; delete this.wait[m.id]; m.success === false ? w.no(new Error(m.error?.message || 'Home Assistant refused.')) : w.ok(m.result); }
      });
    });
  }
  close() { try { this.ws.close(); } catch {} }
  call(msg, ms = 60000) {
    return new Promise((ok, no) => {
      const id = ++this.id; this.wait[id] = { ok, no };
      setTimeout(() => { if (this.wait[id]) { delete this.wait[id]; no(new Error('Home Assistant took too long to answer.')); } }, ms);
      this.ws.send(JSON.stringify({ id, ...msg }));
    });
  }
  service(domain, service, data = {}, target) { return this.call({ type: 'call_service', domain, service, service_data: data, ...(target ? { target } : {}) }, 120000); }
  async rest(p, opts = {}) {
    const res = await fetch(this.url + p, { ...opts, headers: { Authorization: 'Bearer ' + this.token, ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...opts.headers } });
    return res;
  }
  supervisor(endpoint, method = 'get', data) { return this.call({ type: 'supervisor/api', endpoint, method, ...(data ? { data } : {}) }, 300000); }
}

// File editor add-on: reads and writes files in Home Assistant's config folder.
class Files {
  constructor(ha) { this.ha = ha; }
  async open() {
    const info = await this.ha.supervisor('/addons/core_configurator/info');
    if (info.state !== 'started') throw new Error('The File editor add-on is not running.');
    const { session } = await this.ha.supervisor('/ingress/session', 'post');
    this.base = this.ha.url + info.ingress_entry.replace(/\/$/, '');
    this.cookie = 'ingress_session=' + session;
    for (const root of ['/homeassistant', '/config']) {
      const t = await this.read(root + '/configuration.yaml', root);
      if (t !== null) { this.root = root; return; }
    }
    throw new Error('The File editor could not find configuration.yaml.');
  }
  full(rel) { return this.root + '/' + rel.replace(/^\/+/, ''); }
  async read(rel, root) {
    const p = root ? rel : this.full(rel);
    const r = await fetch(this.base + '/api/file?filename=' + encodeURIComponent(p), { headers: { Cookie: this.cookie } });
    const t = await r.text();
    if (!r.ok) return null;
    if (/^\{\s*"error"\s*:\s*true/.test(t)) return null;
    return t;
  }
  async post(api, fields) {
    const r = await fetch(this.base + api, { method: 'POST', headers: { Cookie: this.cookie, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok && !j.error, message: j.message || String(r.status) };
  }
  async save(rel, text) {
    await this.folders(path.posix.dirname(rel));
    const r = await this.post('/api/save', { filename: this.full(rel), text });
    if (!r.ok) throw new Error('Could not save ' + rel + ': ' + r.message);
  }
  async folders(relDir) {
    this.made ??= new Set();
    let cur = '';
    for (const part of relDir.split('/').filter(Boolean)) {
      const parent = cur; cur = cur ? cur + '/' + part : part;
      if (this.made.has(cur)) continue;
      await this.post('/api/newfolder', { path: parent ? this.full(parent) : this.root, name: part }); // "already exists" is fine
      this.made.add(cur);
    }
  }
  async upload(rel, bytes) {
    const dir = path.posix.dirname(rel);
    await this.folders(dir);
    await this.post('/api/delete', { path: this.full(rel) }); // replace, never append
    const fd = new FormData();
    fd.append('path', this.full(dir));
    fd.append('file', new Blob([bytes]), path.posix.basename(rel));
    const r = await fetch(this.base + '/api/upload', { method: 'POST', headers: { Cookie: this.cookie }, body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error('Could not upload ' + rel + ': ' + (j.message || r.status));
  }
}

// ---------------------------------------------------------------- discovery
const slug = s => (s || 'tv').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'tv_$1').slice(0, 24) || 'tv';
async function discover(ha) {
  const [ents, devList, states] = await Promise.all([ha.call({ type: 'config/entity_registry/list' }), ha.call({ type: 'config/device_registry/list' }), ha.call({ type: 'get_states' })]);
  const devs = Object.fromEntries(devList.map(d => [d.id, d]));
  const live = Object.fromEntries(states.map(s => [s.entity_id, s]));
  const name = id => live[id]?.attributes?.friendly_name || id;
  const usable = e => !e.disabled_by && live[e.entity_id];
  const byDevice = {};
  for (const e of ents) if (usable(e) && ['androidtv_remote', 'apple_tv'].includes(e.platform) && /^(remote|media_player)\./.test(e.entity_id)) {
    const d = byDevice[e.device_id] ??= { device: devs[e.device_id] || {}, platform: e.platform };
    d[e.entity_id.split('.')[0]] = e.entity_id;
  }
  const adbs = ents.filter(e => usable(e) && e.platform === 'androidtv' && e.entity_id.startsWith('media_player.')).map(e => ({ id: e.entity_id, name: name(e.entity_id), model: ((devs[e.device_id]?.manufacturer || '') + ' ' + (devs[e.device_id]?.model || '')).replace(/\s*\(Android TV\)\s*$/i, '').trim().toLowerCase() }));
  const plex = ents.filter(e => usable(e) && e.platform === 'plex' && e.entity_id.startsWith('media_player.')).map(e => ({ id: e.entity_id, name: name(e.entity_id) }));
  // mute: it can't show how loud it is, so the remote's volume bar would stay empty.
  const mute = s => !['unavailable', 'unknown'].includes(s.state) && typeof s.attributes?.volume_level !== 'number' && (['playing', 'paused', 'buffering', 'on'].includes(s.state) || !((s.attributes?.supported_features || 0) & 4));
  const players = states.filter(s => s.entity_id.startsWith('media_player.')).map(s => ({ id: s.entity_id, name: name(s.entity_id), ...(mute(s) ? { noLevel: true } : {}) })).sort((a, b) => a.name.localeCompare(b.name));
  const used = new Set(), keys = new Set();
  const tvs = Object.values(byDevice).filter(d => d.remote && d.media_player).map(d => {
    const nm = d.device.name_by_user || d.device.name || name(d.media_player);
    const model = ((d.device.manufacturer || '') + ' ' + (d.device.model || '')).trim().toLowerCase();
    const type = d.platform === 'apple_tv' ? 'apple_tv' : 'android_tv';
    let adb = '';
    if (type === 'android_tv') { const m = adbs.find(a => !used.has(a.id) && a.model && a.model === model); if (m) { adb = m.id; used.add(m.id); } }
    let key = slug(nm); while (keys.has(key)) key += '_2'; keys.add(key);
    return { key, name: nm, type, remote: d.remote, player: d.media_player, adb, model: (d.device.manufacturer || '') + ' ' + (d.device.model || '') };
  });
  return { tvs, adbs: adbs.map(({ id, name }) => ({ id, name })), plex, players, sounds: states.filter(s => /^sensor\..+_audio_input_format$/.test(s.entity_id)).map(s => ({ id: s.entity_id, name: name(s.entity_id) })), scripts: states.filter(s => /^(script|scene)\./.test(s.entity_id)).map(s => ({ id: s.entity_id, name: name(s.entity_id) })) };
}

async function checks(ha) {
  const out = { version: ha.version };
  try { out.supervisor = !!(await ha.supervisor('/info')); } catch { out.supervisor = false; }
  if (out.supervisor) {
    try { const i = await ha.supervisor('/addons/core_configurator/info'); out.fileEditor = i.state === 'started' ? 'running' : i.version ? 'stopped' : 'missing'; }
    catch { out.fileEditor = 'missing'; }
  }
  const h = await ha.rest('/api/harmonium/config').catch(() => null);
  out.harmonium = !!(h && h.ok);
  const entries = await ha.call({ type: 'config_entries/get' }).catch(() => []);
  const domains = new Set(entries.map(e => e.domain));
  for (const d of ['androidtv_remote', 'androidtv', 'apple_tv', 'harmonium', 'hacs']) out[d] = domains.has(d);
  return out;
}

// ---------------------------------------------------------------- running kit scripts
function runScript(script, args, cwd) {
  const isSea = (() => { try { return require('node:sea').isSea(); } catch { return false; } })();
  const argv = isSea ? ['--kit-script', script, ...args] : [script, ...args];
  return new Promise((ok, no) => {
    const child = spawn(process.execPath, argv, { cwd, env: { ...process.env, ASTRION_KIT_DIR: KIT } });
    let out = '', err = '';
    child.stdout.on('data', d => out += d); child.stderr.on('data', d => err += d);
    child.on('close', code => code === 0 ? ok(out) : no(new Error((err || out).trim() || script + ' failed')));
  });
}
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => f.isDirectory() ? walk(path.join(dir, f.name)) : [path.join(dir, f.name)]);

// ---------------------------------------------------------------- install
const jobs = {};
function newJob() { const id = crypto.randomBytes(6).toString('hex'); return jobs[id] = { id, log: [], done: false, ok: false }; }

async function install(job, a, cookies, state) {
  const say = (text, kind = 'info') => { job.log.push({ text, kind }); };
  const ha = state.ha;
  if (!ha) throw new Error('Connect to Home Assistant first.');
  const files = new Files(ha);
  say('Opening the File editor connection…');
  await files.open();

  // 1. settings for the build
  const tvs = a.tvs.filter(t => t.include);
  if (!tvs.length) throw new Error('Pick at least one TV.');
  // A TV renamed in Home Assistant since this page opened would leave the remote pointing at nothing.
  for (const t of tvs) for (const id of [t.remote, t.player, t.type === 'android_tv' ? t.adb : '', t.audioFormat].filter(Boolean)) {
    if ((await ha.rest('/api/states/' + id)).status === 404) throw new Error(`${t.name}: Home Assistant no longer has ${id}. It may have been renamed. Nothing was changed. Close the wizard, open it again and pick the TV's new name.`);
  }
  const secrets0 = (await files.read('secrets.yaml')) ?? '';
  const have = Object.fromEntries(Object.entries(SECRET_NAMES).map(([s, n]) => [s, new RegExp('^' + n + ':', 'm').test(secrets0)]));
  const services = {};
  for (const s of Object.keys(SECRET_NAMES)) services[s] = !!(a.services?.[s] && (cookies?.[s] || have[s]));
  const cfg = {
    tvs: tvs.map(t => Object.fromEntries(Object.entries({ key: t.key, name: t.name, type: t.type, remote: t.remote, player: t.player,
      adb: t.type === 'android_tv' ? t.adb : '', volume: t.volume, audioFormat: t.audioFormat, appleTvApp: t.type === 'android_tv' ? (t.appleTvApp || (/sony/i.test(t.model || '') ? 'com.apple.atve.sony.appletv' : 'com.apple.atve.androidtv.appletv')) : '',
      plex: t.type === 'android_tv' && t.adb ? t.plex : '', vidhub: t.type === 'android_tv' && t.adb ? t.vidhub : '' }).filter(([, v]) => v))),
    start: tvs.some(t => t.key === a.start) ? a.start : tvs[0].key,
    features: { nowPlaying: !!a.features?.nowPlaying, compress: true, liveGuide: !!a.features?.liveGuide, watchNext: false },
    services, colorKeys: a.colorKeys, picture: hasPhoto ? (a.picture || 'photo') : 'plain',
    tabs: a.tabs || [], shortcuts: { light: '', cover: '', music: '', climate: '', ...a.shortcuts }, appKeys: a.appKeys || {}, kitVersion,
  };

  // 2. recently watched app, before the build so the row can be turned on
  const wantWatch = tvs.filter(t => t.type === 'android_tv' && t.adb && t.watchNext);
  const alreadyWatch = tvs.filter(t => t.type === 'android_tv' && t.adb && !t.watchNext && t.watchNextInstalled);
  if (wantWatch.length) {
    if (!fs.existsSync(APK)) throw new Error('The recently watched app is missing from this kit.');
    say('Putting the recently watched app on Home Assistant…');
    await files.upload('www/astrion-watchnext/watchnext.apk', fs.readFileSync(APK));
    const local = '/config/www/astrion-watchnext/watchnext.apk';
    for (const t of wantWatch) {
      say(`Installing the recently watched app on ${t.name}…`);
      try {
        await ha.service('androidtv', 'upload', { local_path: local, device_path: '/data/local/tmp/astrion-watchnext.apk' }, { entity_id: t.adb });
        await ha.service('androidtv', 'adb_command', { command: 'pm install -r /data/local/tmp/astrion-watchnext.apk; pm grant local.astrion.watchnext android.permission.READ_TV_LISTINGS; rm /data/local/tmp/astrion-watchnext.apk' }, { entity_id: t.adb });
        await ha.service('androidtv', 'adb_command', { command: 'content query --uri content://local.astrion.watchnext | head -c 200' }, { entity_id: t.adb });
        await new Promise(r => setTimeout(r, 1500));
        const st = await (await ha.rest('/api/states/' + t.adb)).json();
        const resp = String(st.attributes?.adb_response || '');
        if (/b64=|Row:/.test(resp)) { say(`${t.name}: recently watched app installed and working.`, 'ok'); t.watchNextInstalled = true; }
        else { say(`${t.name}: the app was sent, but the TV did not answer as expected (${resp.slice(0, 80) || 'no answer'}). Check the TV is on and its debugging prompt was accepted.`, 'warn'); }
      } catch (e) { say(`${t.name}: could not install the recently watched app: ${e.message}`, 'warn'); }
    }
  }
  if (tvs.some(t => t.watchNextInstalled)) cfg.features.watchNext = true;
  void alreadyWatch;

  // 3. build
  say('Building the remote for your TVs…');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'astrion-'));
  fs.writeFileSync(path.join(work, 'kit.config.json'), JSON.stringify(cfg, null, 2));
  const out = path.join(work, 'out');
  const built = await runScript(path.join(KIT, 'build.mjs'), [path.join(work, 'kit.config.json'), out], KIT);
  const address = fs.readFileSync(path.join(out, 'dashboard-address.txt'), 'utf8').trim();
  for (const line of built.split('\n')) if (/^Note:/.test(line)) say(line.replace(/^Note:\s*/, ''), 'note');

  // 4. secrets
  let secrets = secrets0;
  const changedSecrets = [];
  for (const [s, n] of Object.entries(SECRET_NAMES)) {
    const v = (cookies?.[s] || '').trim().replace(/^cookie:\s*/i, '');
    if (!v) continue;
    if (/[\r\n]/.test(v)) throw new Error('The ' + s + ' cookie has a line break in it. Copy it again as one line.');
    const line = n + ": '" + v.replace(/'/g, "''") + "'";
    secrets = new RegExp('^' + n + ':.*$', 'm').test(secrets) ? secrets.replace(new RegExp('^' + n + ':.*$', 'm'), () => line) : secrets.replace(/\n?$/, '\n') + line + '\n';
    changedSecrets.push(s);
  }

  // 5. configuration.yaml needs packages
  const conf0 = await files.read('configuration.yaml');
  let conf = conf0, packageDir = 'packages';
  const pk = conf.match(/^\s+packages:\s*(.*)$/m);
  if (pk) {
    const m = pk[1].match(/^!include_dir_(?:named|merge_named)\s+(\S+)/);
    if (!m) throw new Error('configuration.yaml already has a "packages:" line the wizard does not understand. Nothing was changed. Add packages/astrion_kit.yaml to your packages by hand, or ask for help.');
    packageDir = m[1].replace(/^\.?\/?/, '').replace(/\/$/, '');
  } else if (/^homeassistant:\s*(#.*)?$/m.test(conf)) {
    conf = conf.replace(/^homeassistant:\s*(#.*)?$/m, s => s + '\n  packages: !include_dir_named packages');
  } else if (/^homeassistant:/m.test(conf)) {
    throw new Error('configuration.yaml has a "homeassistant:" line the wizard does not understand. Nothing was changed.');
  } else {
    conf = conf.replace(/\n?$/, '\n') + '\nhomeassistant:\n  packages: !include_dir_named packages\n';
  }

  // 6. copy the files
  const root = path.join(out, 'homeassistant');
  const list = walk(root);
  say(`Copying ${list.length} files to Home Assistant…`);
  let n = 0;
  for (const f of list) {
    let rel = path.relative(root, f).split(path.sep).join('/');
    if (rel === 'packages/astrion_kit.yaml') rel = packageDir + '/astrion_kit.yaml';
    await files.upload(rel, fs.readFileSync(f));
    if (++n % 40 === 0) say(`…${n} of ${list.length}`);
  }
  if (conf !== conf0) {
    if ((await files.read('configuration.yaml.astrion-backup')) === null) await files.save('configuration.yaml.astrion-backup', conf0);
    await files.save('configuration.yaml', conf);
    say('Added the packages line to configuration.yaml (the old copy is configuration.yaml.astrion-backup).');
  }
  if (changedSecrets.length) { await files.save('secrets.yaml', secrets); say('Saved your ' + changedSecrets.join(', ') + ' sign-in in secrets.yaml.'); }

  // 7. check
  say('Checking the Home Assistant configuration…');
  const chk = await (await ha.rest('/api/config/core/check_config', { method: 'POST' })).json().catch(() => ({ result: 'invalid', errors: 'no answer' }));
  if (chk.result !== 'valid') {
    if (conf !== conf0) await files.save('configuration.yaml', conf0);
    if (changedSecrets.length) await files.save('secrets.yaml', secrets0);
    throw new Error('Home Assistant found a problem, so the configuration changes were undone and nothing was restarted: ' + String(chk.errors || '').slice(0, 600));
  }
  say('Configuration is valid.', 'ok');

  // 8. Harmonium screens
  say('Adding the remote screens to Harmonium…');
  const cur = await (await ha.rest('/api/harmonium/config')).json();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.writeFileSync(path.join(DATA, `harmonium-backup-${stamp}.json`), JSON.stringify(cur));
  fs.writeFileSync(path.join(work, 'current.json'), JSON.stringify(cur));
  await runScript(path.join(KIT, 'merge-harmonium.mjs'), [path.join(work, 'current.json'), path.join(work, 'merged.json'), path.join(out, 'harmonium-additions.json')], KIT);
  const merged = JSON.parse(fs.readFileSync(path.join(work, 'merged.json'), 'utf8'));
  const put = await ha.rest('/api/harmonium/config', { method: 'POST', body: JSON.stringify(merged) });
  const pj = await put.json().catch(() => ({}));
  if (!put.ok || pj.ok === false) throw new Error('Harmonium refused the screens: ' + JSON.stringify(pj.problems || pj.message || put.status));
  say('Harmonium has the new screens. A copy of the old settings is saved on this computer in ' + DATA + '.', 'ok');

  // 9. restart
  say('Restarting Home Assistant. This takes a minute or two…');
  await ha.service('homeassistant', 'restart').catch(() => {});
  ha.close();
  const t0 = Date.now();
  await new Promise(r => setTimeout(r, 8000));
  for (;;) {
    if (Date.now() - t0 > 6 * 60000) throw new Error('Home Assistant has not come back after 6 minutes. Check it, then run the wizard again.');
    const ok = await fetch(ha.url + '/api/', { headers: { Authorization: 'Bearer ' + ha.token } }).then(r => r.ok).catch(() => false);
    if (ok) break;
    await new Promise(r => setTimeout(r, 4000));
  }
  const ha2 = state.ha = new HA(ha.url, ha.token);
  for (let i = 0; ; i++) { try { await ha2.open(); break; } catch (e) { if (i > 20) throw e; await new Promise(r => setTimeout(r, 3000)); } }
  say('Home Assistant is back.', 'ok');

  // 10. dashboard
  const boards = await ha2.call({ type: 'lovelace/dashboards/list' });
  if (!boards.some(b => b.url_path === 'astrion-remote')) {
    await ha2.call({ type: 'lovelace/dashboards/create', url_path: 'astrion-remote', title: 'Astrion Remote', icon: 'mdi:remote-tv', mode: 'storage', show_in_sidebar: true, require_admin: false });
    say('Made the "Astrion Remote" dashboard.', 'ok');
  }
  await ha2.call({ type: 'lovelace/config/save', url_path: 'astrion-remote', config: { strategy: { type: 'iframe', url: address } } });
  const page = await fetch(ha2.url + address.split('?')[0]).then(r => r.ok).catch(() => false);
  if (!page) say('The remote page did not open at ' + address + '. Check the File editor copied the www folder.', 'warn');

  // 11. remember the answers (never the token or cookies)
  const keep = { ...a, url: ha2.url, kitVersion, tvs: a.tvs.map(t => ({ ...t })), installedAt: new Date().toISOString() };
  fs.writeFileSync(SETTINGS, JSON.stringify(keep, null, 2));
  fs.rmSync(work, { recursive: true, force: true });
  job.dashboard = ha2.url + '/astrion-remote';
  say('Done. Open the Astrion Remote dashboard in Home Assistant. On a phone, swipe down once to load it.', 'ok');
}

// ---------------------------------------------------------------- web page
const KEY = crypto.randomBytes(16).toString('hex');
const state = { ha: null, lastPing: Date.now() };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const body = req => new Promise((ok, no) => { let b = ''; req.on('data', d => { b += d; if (b.length > 5e6) no(new Error('too big')); }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(e); } }); });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'GET' && u.pathname === '/') {
    if (u.searchParams.get('k') !== KEY) { res.writeHead(403); return res.end('Open the wizard from the link it printed.'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'self' 'unsafe-inline'; connect-src 'self'" });
    return res.end(fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8').replace('@@KEY@@', KEY));
  }
  if (req.headers['x-key'] !== KEY || req.method !== 'POST') { res.writeHead(403); return res.end(); }
  state.lastPing = Date.now();
  try {
    const q = await body(req);
    if (u.pathname === '/api/start') {
      const saved = fs.existsSync(SETTINGS) ? JSON.parse(fs.readFileSync(SETTINGS, 'utf8')) : null;
      return json(res, 200, { kitVersion, hasPhoto, saved, hasApk: fs.existsSync(APK) });
    }
    if (u.pathname === '/api/connect') {
      let url = String(q.url || '').trim(); if (!/^https?:\/\//.test(url)) url = 'http://' + url;
      if (!/^https?:\/\/[^\s/]+(:\d+)?\/?$/.test(url)) return json(res, 400, { error: 'Type only the address, like http://homeassistant.local:8123' });
      state.ha?.close();
      const ha = new HA(url, String(q.token || '').trim());
      await ha.open();
      state.ha = ha;
      const [c, d] = await Promise.all([checks(ha), discover(ha)]);
      let filesOk = null, secretsHave = {};
      if (c.fileEditor === 'running') {
        try { const f = new Files(ha); await f.open(); const s = (await f.read('secrets.yaml')) ?? ''; filesOk = true;
          secretsHave = Object.fromEntries(Object.entries(SECRET_NAMES).map(([k, n]) => [k, new RegExp('^' + n + ':', 'm').test(s)])); }
        catch (e) { filesOk = e.message; }
      }
      return json(res, 200, { checks: c, ...d, filesOk, secretsHave, url: ha.url });
    }
    if (u.pathname === '/api/file-editor') {
      if (!state.ha) return json(res, 400, { error: 'Connect first.' });
      const info = await state.ha.supervisor('/addons/core_configurator/info').catch(() => ({}));
      if (!info.version) await state.ha.supervisor('/store/addons/core_configurator/install', 'post');
      await state.ha.supervisor('/addons/core_configurator/start', 'post');
      return json(res, 200, { ok: true });
    }
    if (u.pathname === '/api/install') {
      const job = newJob();
      install(job, q.answers, q.cookies, state).then(() => { job.ok = true; }, e => { job.log.push({ text: e.message, kind: 'error' }); }).finally(() => { job.done = true; });
      return json(res, 200, { job: job.id });
    }
    if (u.pathname === '/api/progress') { const j = jobs[q.job]; return j ? json(res, 200, { log: j.log.slice(q.from || 0), done: j.done, ok: j.ok, dashboard: j.dashboard }) : json(res, 404, {}); }
    if (u.pathname === '/api/ping') return json(res, 200, {});
    if (u.pathname === '/api/quit') { json(res, 200, {}); setTimeout(() => process.exit(0), 300); return; }
    json(res, 404, {});
  } catch (e) { json(res, 500, { error: e.message }); }
});

server.listen(Number(process.env.ASTRION_WIZARD_PORT || 0), '127.0.0.1', () => {
  const link = `http://127.0.0.1:${server.address().port}/?k=${KEY}`;
  console.log('Astrion setup is running. If your browser did not open, open this link:\n' + link + '\nKeep this window open until the wizard says Done.');
  if (!process.env.ASTRION_NO_BROWSER) {
    const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', link]] : process.platform === 'darwin' ? ['open', [link]] : ['xdg-open', [link]];
    execFile(cmd, args, () => {});
  }
});
// Close by itself once the page has been gone a while, unless an install is running.
setInterval(() => { if (Date.now() - state.lastPing > 10 * 60000 && !Object.values(jobs).some(j => !j.done)) process.exit(0); }, 30000);
