// Selvopdatering: tjekker GitHub-releases for mlau-aps/mlauapp, henter ny version i baggrunden
// og skifter appen ud, når du genstarter (eller ved næste afslutning).
const { app, net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');

const REPO = 'mlau-aps/mlauapp';
const ASSET = 'M-Lau-mac.zip';
const EVERY = 3 * 3600 * 1000; // tjek hver 3. time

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

async function check() {
  if (busy || ready || !app.isPackaged) return;
  busy = true;
  try {
    const rel = await json(`https://api.github.com/repos/${REPO}/releases/latest`);
    const version = String(rel.tag_name || '').replace(/^v/, '');
    if (!version || !newer(version, app.getVersion())) return;
    const asset = (rel.assets || []).find(a => a.name === ASSET);
    if (!asset) return;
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
    notify({ state: 'ready', version });
  } catch (e) {
    console.error('Opdatering fejlede:', e.message);
  } finally { busy = false; }
}

function currentBundle() { // .../M-Lau.app
  return path.resolve(process.execPath, '..', '..', '..');
}

// Skift den gamle app ud med den nye, når denne proces er lukket – og start igen hvis relaunch
function install(relaunch) {
  if (!ready) return false;
  const target = currentBundle();
  if (!target.endsWith('.app')) return false;
  const sh = `
    while kill -0 ${process.pid} 2>/dev/null; do sleep 0.3; done
    rm -rf "${target}.old" && mv "${target}" "${target}.old" && /usr/bin/ditto "${ready.appPath}" "${target}" && rm -rf "${target}.old" || { [ -d "${target}.old" ] && [ ! -d "${target}" ] && mv "${target}.old" "${target}"; }
    ${relaunch ? `open "${target}"` : ''}`;
  spawn('/bin/sh', ['-c', sh], { detached: true, stdio: 'ignore' }).unref();
  ready = null;
  return true;
}

function start(onStatus) {
  notify = onStatus;
  setTimeout(check, 15 * 1000);
  setInterval(check, EVERY);
  app.on('will-quit', () => { if (ready) install(false); });
}

module.exports = { start, check, restartAndInstall: () => { if (install(true)) app.exit(0); } };
