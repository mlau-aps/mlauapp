// Selvopdatering: tjekker GitHub-releases for mlau-aps/mlauapp, henter ny version i baggrunden
// og skifter appen ud, når du genstarter (eller ved næste afslutning).
const { app, net, Notification } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, execFileSync, spawn } = require('child_process');

const REPO = 'mlau-aps/mlauapp';
const ASSET = 'M-Lau-mac.zip';
const EVERY = 30 * 60 * 1000;    // tjek hver halve time
const ON_FOCUS = 10 * 60 * 1000; // og når appen kommer i forgrunden, højst hvert 10. minut
let lastCheck = 0;

let ready = null;     // { version, appPath } når en ny version ligger klar
let busy = false;
let notify = () => {};

const newer = (a, b) => { // er a nyere end b?
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
};
const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, (e, so, se) => e ? rej(new Error(se || e.message)) : res(so)));

async function json(url) {
  const r = await net.fetch(url, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'M-Lau-app' } });
  if (!r.ok) throw new Error('GitHub ' + r.status);
  return r.json();
}

function log(msg) {
  try { fs.appendFileSync(path.join(app.getPath('userData'), 'update.log'), `${new Date().toISOString()} ${msg}\n`); } catch {}
}

/** Mac-notifikation når en ny version ligger klar; klik genstarter med den nye version. */
function announce(version) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: `M-Lau Desk ${version} er klar`, body: 'Klik for at genstarte med den nye version.' });
  n.on('click', () => { if (install(true)) app.exit(0); });
  n.show();
  if (process.platform === 'darwin') app.dock?.bounce('informational');
}

/** manual = valgt i menuen: så meldes også "nyeste version" og fejl. */
async function check(manual = false) {
  if (!app.isPackaged) { if (manual) notify({ state: 'latest', version: app.getVersion() }); return; }
  if (ready) { notify({ state: 'ready', version: ready.version }); if (manual) announce(ready.version); return; }
  if (busy) return;
  busy = true; lastCheck = Date.now();
  if (manual) notify({ state: 'checking' });
  try {
    const rel = await json(`https://api.github.com/repos/${REPO}/releases/latest`);
    const version = String(rel.tag_name || '').replace(/^v/, '');
    const asset = (rel.assets || []).find(a => a.name === ASSET);
    if (!version || !newer(version, app.getVersion()) || !asset) {
      log(`ingen ny version (har ${app.getVersion()}, nyeste ${version || '?'})`);
      if (manual) notify({ state: 'latest', version: app.getVersion() });
      return;
    }
    notify({ state: 'downloading', version });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mlau-upd-'));
    const zip = path.join(dir, ASSET);
    const r = await net.fetch(asset.browser_download_url);
    if (!r.ok) throw new Error('Download ' + r.status);
    fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
    await run('/usr/bin/ditto', ['-x', '-k', zip, dir]);
    const appPath = path.join(dir, 'M-Lau.app');
    if (!fs.existsSync(appPath)) throw new Error('Mangler M-Lau.app i zip');
    await run('/usr/bin/codesign', ['--verify', '--deep', appPath]); // afvis beskadigede pakker
    await run('/usr/bin/xattr', ['-cr', appPath]).catch(() => {});
    ready = { version, appPath };
    log(`version ${version} klar`);
    notify({ state: 'ready', version });
    announce(version);
  } catch (e) {
    log('fejl: ' + e.message);
    notify({ state: 'error', manual });
  } finally { busy = false; }
}

function currentBundle() { // .../M-Lau.app
  return path.resolve(process.execPath, '..', '..', '..');
}

// Skift den gamle app ud med den nye, når denne proces er lukket – og start igen hvis relaunch
// Skift den gamle app ud med den nye. Den nye kopieres først helt på plads ved siden af (M-Lau.app.new),
// mens appen kører; lykkes det ikke, røres den gamle ikke. Efter lukning byttes de med to hurtige omdøbninger,
// og den gamle lægges altid tilbage, hvis noget går galt — så appen aldrig forsvinder.
function install(relaunch) {
  if (!ready) return false;
  const target = currentBundle();
  if (!target.endsWith('.app')) return false;
  const staged = target + '.new', old = target + '.old';
  try {
    fs.rmSync(staged, { recursive: true, force: true });
    execFileSync('/usr/bin/ditto', [ready.appPath, staged]);
    execFileSync('/usr/bin/codesign', ['--verify', '--deep', staged]);
  } catch (e) {
    log('kunne ikke lægge ny version klar: ' + e.message);
    fs.rmSync(staged, { recursive: true, force: true });
    notify({ state: 'error', manual: true });
    return false;
  }
  const q = (x) => "'" + x.replace(/'/g, "'\\''") + "'";
  const T = q(target), N = q(staged), O = q(old), L = q(path.join(app.getPath('userData'), 'update.log'));
  const sh = `
    while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done
    rm -rf ${O}
    if mv ${T} ${O}; then
      if mv ${N} ${T}; then rm -rf ${O}; echo "$(date -u +%FT%TZ) installeret ${ready.version}" >> ${L}
      else rm -rf ${T}; mv ${O} ${T}; echo "$(date -u +%FT%TZ) fejl: kunne ikke flytte ny version på plads" >> ${L}; fi
    else echo "$(date -u +%FT%TZ) fejl: kunne ikke flytte gammel version" >> ${L}; fi
    [ -d ${T} ] || { [ -d ${O} ] && mv ${O} ${T}; }
    rm -rf ${N}
    ${relaunch ? `open ${T}` : ''}`;
  spawn('/bin/sh', ['-c', sh], { detached: true, stdio: 'ignore' }).unref();
  ready = null;
  return true;
}

function start(onStatus) {
  notify = onStatus;
  setTimeout(() => check(), 15 * 1000);
  setInterval(() => check(), EVERY);
  app.on('browser-window-focus', () => { if (Date.now() - lastCheck > ON_FOCUS) check(); });
  app.on('will-quit', () => { if (ready) install(false); });
}

module.exports = { start, check, restartAndInstall: () => { if (install(true)) app.exit(0); } };
