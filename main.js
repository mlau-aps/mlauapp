const { app, BrowserWindow, WebContentsView, ipcMain, shell, session, Menu, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const GROUPS = require('./sites');
const updater = require('./updater');
const updates = require('./updates');
const { capture } = require('./capture');

const SIDEBAR = 232;      // bredde på sidebar
const STRIP = 28;         // smal mørk stribe til trafiklys, kun når sidebaren er skjult
const PARTITION = 'persist:mlau'; // fælles session => ét login på login.mlau.dk gælder alle sites

const SITES = GROUPS.flatMap(g => g.items.map(s => ({ ...s, group: g.group })));
const IN_APP_HOSTS = [/(^|\.)mlau\.dk$/, /(^|\.)mlauliving\.dk$/, /(^|\.)mlauhousing\.dk$/, /(^|\.)nomadhousing\.dk$/];
const isInApp = (u) => { try { const h = new URL(u).hostname; return IN_APP_HOSTS.some(r => r.test(h)); } catch { return false; } };

const statePath = () => path.join(app.getPath('userData'), 'state.json');
const loadState = () => { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch { return {}; } };
const saveState = (s) => { try { fs.writeFileSync(statePath(), JSON.stringify(s)); } catch {} };

let win, sidebarCollapsed = false, activeId = null;
const views = new Map(); // id -> WebContentsView
let state = loadState();

function contentBounds() {
  const [w, h] = win.getContentSize();
  const x = sidebarCollapsed ? 0 : SIDEBAR;
  const y = sidebarCollapsed ? STRIP : 0;
  return { x, y, width: Math.max(0, w - x), height: Math.max(0, h - y) };
}

function navState(id) {
  const v = views.get(id); if (!v) return null;
  const wc = v.webContents;
  return { id, url: wc.getURL(), title: wc.getTitle(), loading: wc.isLoading(),
    canBack: wc.navigationHistory.canGoBack(), canForward: wc.navigationHistory.canGoForward() };
}
const pushNav = (id) => { if (id === activeId && win) win.webContents.send('nav', navState(id)); };

function siteForUrl(u) {
  // find det site hvis URL bedst matcher (længste præfiks)
  let best = null;
  for (const s of SITES) if (u.startsWith(s.url) && (!best || s.url.length > best.url.length)) best = s;
  return best;
}

/** Links der åbner i ny fane: et andet M-Lau-site → skift dertil; samme site (fx kundevisning) → eget vindue; ellers browseren. */
function openLink(url, fromId) {
  if (!isInApp(url)) { if (!capture(url)) shell.openExternal(url); return { action: 'deny' }; }   // "Åbn annonce og hent fotos" fra Offer
  const target = siteForUrl(url);
  if (target && target.id !== fromId && url.replace(/\/$/, '') === target.url.replace(/\/$/, '')) { showSite(target.id, url); return { action: 'deny' }; }
  return { action: 'allow', overrideBrowserWindowOptions: {
    width: 1280, height: 860, minWidth: 600, minHeight: 400, title: 'M-Lau Desk', backgroundColor: '#ffffff', autoHideMenuBar: true,
    webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true },
  } };
}
app.on('web-contents-created', (_e, wc) => {
  // Vinduer åbnet fra en side (fx kundevisning) får samme regler: nye faner → eget vindue, eksterne links → browseren
  if (wc.getType() === 'window') wc.setWindowOpenHandler(({ url }) => openLink(url, null));
});

function createView(site) {
  const v = new WebContentsView({ webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, spellcheck: true } });
  v.setBackgroundColor('#ffffff');
  const wc = v.webContents;
  wc.setWindowOpenHandler(({ url }) => openLink(url, site.id));
  ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated']
    .forEach(ev => wc.on(ev, () => pushNav(site.id)));
  wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (isMain && code !== -3) win.webContents.send('error', { id: site.id, desc, url });
  });
  wc.on('before-input-event', (e, input) => handleKeys(e, input));
  // App-skifteren (login.mlau.dk/switcher.js) er overflødig her – appen har sin egen sidebar
  wc.on('dom-ready', () => wc.insertCSS('mlau-apps{display:none!important}').catch(() => {}));
  wc.loadURL(state.urls?.[site.id] || site.url);
  views.set(site.id, v);
  return v;
}

function showSite(id, url) {
  const site = SITES.find(s => s.id === id); if (!site) return;
  let v = views.get(id);
  if (!v) v = createView(site);
  else if (url) v.webContents.loadURL(url);
  if (activeId && activeId !== id) { const old = views.get(activeId); if (old) win.contentView.removeChildView(old); }
  win.contentView.addChildView(v);
  v.setBounds(contentBounds());
  activeId = id;
  updates.markSeen(id);
  state.last = id; saveState(state);
  win.webContents.send('active', id);
  pushNav(id);
  v.webContents.focus();
}

function handleKeys(e, input) {
  if (input.type !== 'keyDown' || !input.meta) return;
  const k = input.key.toLowerCase();
  if (/^[1-9]$/.test(k) && !input.shift) { const s = SITES[+k - 1]; if (s) { showSite(s.id); e.preventDefault(); } }
  else if (k === 'k') { win.webContents.focus(); win.webContents.send('focus-search'); e.preventDefault(); }
  else if (k === '\\') { toggleSidebar(); e.preventDefault(); }
  else if (k === '[') { views.get(activeId)?.webContents.navigationHistory.goBack(); e.preventDefault(); }
  else if (k === ']') { views.get(activeId)?.webContents.navigationHistory.goForward(); e.preventDefault(); }
}

function toggleSidebar() {
  sidebarCollapsed = !sidebarCollapsed;
  win.webContents.send('collapsed', sidebarCollapsed);
  views.get(activeId)?.setBounds(contentBounds());
}

function buildMenu() {
  const cur = () => views.get(activeId)?.webContents;
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'M-Lau Desk', submenu: [{ role: 'about', label: 'Om M-Lau Desk' }, { label: 'Søg efter opdateringer', click: () => updater.check(true) }, { type: 'separator' },
      { label: 'Log ud af alle sites', click: async () => { await session.fromPartition(PARTITION).clearStorageData(); views.forEach(v => v.webContents.reload()); } },
      { type: 'separator' }, { role: 'hide', label: 'Skjul M-Lau Desk' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit', label: 'Afslut M-Lau Desk' }] },
    { label: 'Rediger', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'Vis', submenu: [
      { label: 'Genindlæs', accelerator: 'CmdOrCtrl+R', click: () => cur()?.reload() },
      { label: 'Hård genindlæsning', accelerator: 'CmdOrCtrl+Shift+R', click: () => cur()?.reloadIgnoringCache() },
      { label: 'Til forsiden af sitet', accelerator: 'CmdOrCtrl+Shift+H', click: () => { const s = SITES.find(x => x.id === activeId); s && cur()?.loadURL(s.url); } },
      { label: 'Åbn i browser', accelerator: 'CmdOrCtrl+Shift+O', click: () => cur() && shell.openExternal(cur().getURL()) },
      { label: 'Kopiér link', accelerator: 'CmdOrCtrl+Shift+C', click: () => cur() && require('electron').clipboard.writeText(cur().getURL()) },
      { type: 'separator' },
      { label: 'Skjul/vis sidebar', accelerator: 'CmdOrCtrl+\\', click: toggleSidebar },
      { label: 'Søg i sites', accelerator: 'CmdOrCtrl+K', click: () => { win.webContents.focus(); win.webContents.send('focus-search'); } },
      { type: 'separator' },
      { label: 'Zoom ind', accelerator: 'CmdOrCtrl+Plus', click: () => cur() && cur().setZoomLevel(cur().getZoomLevel() + 0.5) },
      { label: 'Zoom ud', accelerator: 'CmdOrCtrl+-', click: () => cur() && cur().setZoomLevel(cur().getZoomLevel() - 0.5) },
      { label: 'Normal størrelse', accelerator: 'CmdOrCtrl+0', click: () => cur()?.setZoomLevel(0) },
      { type: 'separator' }, { role: 'togglefullscreen', label: 'Fuld skærm' },
      { label: 'Udviklerværktøjer', accelerator: 'Alt+CmdOrCtrl+I', click: () => cur()?.toggleDevTools() },
    ]},
    { label: 'Sites', submenu: SITES.map((s, i) => ({ label: s.name, accelerator: i < 9 ? `CmdOrCtrl+${i + 1}` : undefined, click: () => showSite(s.id) })) },
    { role: 'windowMenu', label: 'Vindue' },
  ]));
}

function createWindow() {
  const b = state.bounds || { width: 1440, height: 900 };
  win = new BrowserWindow({
    ...b, minWidth: 900, minHeight: 560, title: 'M-Lau Desk',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y: 15 },
    backgroundColor: '#1F3A4D',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false },
  });
  win.loadFile('shell.html');
  win.webContents.on('before-input-event', (e, input) => handleKeys(e, input));
  win.on('resize', () => views.get(activeId)?.setBounds(contentBounds()));
  win.on('focus', () => activeId && updates.markSeen(activeId));
  win.on('close', () => {
    state.bounds = win.getBounds();
    state.urls = {}; views.forEach((v, id) => { const u = v.webContents.getURL(); if (isInApp(u)) state.urls[id] = u; });
    saveState(state);
  });
  win.webContents.once('did-finish-load', () => showSite(SITES.some(s => s.id === state.last) ? state.last : 'portal'));
}

ipcMain.handle('sites', () => GROUPS);
ipcMain.on('show', (_e, id) => showSite(id));
ipcMain.on('open-update', (_e, id, url) => { if (typeof url === 'string' && isInApp(url)) showSite(id, url); else showSite(id); });
ipcMain.on('back', () => views.get(activeId)?.webContents.navigationHistory.goBack());
ipcMain.on('forward', () => views.get(activeId)?.webContents.navigationHistory.goForward());
ipcMain.on('reload', () => views.get(activeId)?.webContents.reload());
ipcMain.on('home', () => { const s = SITES.find(x => x.id === activeId); s && views.get(activeId)?.webContents.loadURL(s.url); });
ipcMain.on('external', () => { const wc = views.get(activeId)?.webContents; wc && shell.openExternal(wc.getURL()); });
ipcMain.on('toggle-sidebar', toggleSidebar);
ipcMain.on('update-install', () => updater.restartAndInstall());

app.setName('M-Lau'); // bevidst uændret: navnet styrer mappen med login og cookies, så alle forbliver logget ind efter skiftet til M-Lau Desk
app.whenReady().then(() => {
  const ses = session.fromPartition(PARTITION);
  // Sitene genkender Desk og lader Desk-login være det primære (et "Log ud" inde i et site blokerer ikke SSO)
  ses.setUserAgent(ses.getUserAgent() + ' MLauDesk/' + app.getVersion());
  // Kamera/mikrofon (Moveout-video, tale i Planing), notifikationer, placering og udklipsholder – kun for M-Lau-domæner
  const allowed = new Set(['media', 'notifications', 'geolocation', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'mediaKeySystem']);
  ses.setPermissionRequestHandler((wc, perm, cb) => cb(allowed.has(perm) && isInApp(wc.getURL())));
  ses.setPermissionCheckHandler((wc, perm, origin) => allowed.has(perm) && isInApp(origin || wc?.getURL() || ''));
  // Hold login: sessionscookies fra M-Lau-sites gøres varige (90 dage), så du forbliver logget ind efter genstart
  const KEEP = 90 * 24 * 3600;
  ses.cookies.on('changed', (_e, c, cause, removed) => {
    if (removed || c.session === false || c.expirationDate) return;
    const host = c.domain.replace(/^\./, '');
    if (!isInApp('https://' + host)) return;
    const url = (c.secure ? 'https://' : 'http://') + host + (c.path || '/');
    ses.cookies.set({ url, name: c.name, value: c.value, domain: c.hostOnly ? undefined : c.domain, path: c.path,
      secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite, expirationDate: Math.floor(Date.now() / 1000) + KEEP }).catch(() => {});
  });
  app.on('before-quit', () => ses.cookies.flushStore());
  nativeTheme.themeSource = 'light';
  buildMenu();
  createWindow();
  updater.start((st) => win && !win.isDestroyed() && win.webContents.send('update', st));
  updates.start(ses, {
    onChange: (c) => win && !win.isDestroyed() && win.webContents.send('badges', c),
    onOpen: (key, url) => { if (!win || win.isDestroyed()) createWindow(); win.show(); showSite(key, url); },
    isActive: (key) => key === activeId && !!win && !win.isDestroyed() && win.isFocused(),
  });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); else win.show(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
