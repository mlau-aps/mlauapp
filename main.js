const { app, BrowserWindow, WebContentsView, ipcMain, shell, session, Menu, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const GROUPS = require('./sites');
const updater = require('./updater');
const updates = require('./updates');
const { capture } = require('./capture');

const SIDEBAR = 248;      // bredde på menuen, når den er foldet ud
const RAIL = 84;          // bredde på menuen, når den er foldet ind til ikoner
const GAP = 12;           // luft omkring indholdet, så det svæver som et kort på den lyse baggrund
const RADIUS = 20;
const ELLA_W = 420;       // Ella-panelet fra højre
const ELLA_URL = 'https://drift.mlau.dk/ella.php';
const PARTITION = 'persist:mlau'; // fælles session => ét login på login.mlau.dk gælder alle sites

const SITES = GROUPS.flatMap(g => g.items.map(s => ({ ...s, group: g.group })));
// Punkter med kun: skjules, til login.mlau.dk har bekræftet, at personen har adgangen (huskes til næste start)
let adgang = [];
const synlig = (s) => !s.kun || adgang.includes(s.kun);
const synligeGrupper = () => GROUPS.map(g => ({ ...g, items: g.items.filter(synlig) }));
function setAdgang(apps) {
  const ny = [...new Set(GROUPS.flatMap(g => g.items).map(s => s.kun).filter(k => k && apps.includes(k)))];
  if (ny.join() === adgang.join()) return;
  adgang = ny; state.adgang = ny;
  recent = recent.filter(r => synlig(SITES.find(s => s.id === r.id) || {})); state.recent = recent; saveState(state);
  buildMenu(); if (!win || win.isDestroyed()) return;
  win.webContents.send('sites', synligeGrupper()); pushRecent();
  const a = SITES.find(s => s.id === activeId); if (a && !synlig(a)) showSite('portal');
}
const IN_APP_HOSTS = [/(^|\.)mlau\.dk$/, /(^|\.)mlauliving\.dk$/, /(^|\.)mlauhousing\.dk$/, /(^|\.)nomadhousing\.dk$/];
const isInApp = (u) => { try { const h = new URL(u).hostname; return IN_APP_HOSTS.some(r => r.test(h)); } catch { return false; } };

const statePath = () => path.join(app.getPath('userData'), 'state.json');
const loadState = () => { try { return JSON.parse(fs.readFileSync(statePath(), 'utf8')); } catch { return {}; } };
const saveState = (s) => { try { fs.writeFileSync(statePath(), JSON.stringify(s)); } catch {} };

let win, sidebarCollapsed = false, activeId = null;
const views = new Map(); // id -> WebContentsView
let state = loadState();
adgang = Array.isArray(state.adgang) ? state.adgang : [];

function contentBounds(side) {
  const [w, h] = win.getContentSize();
  const x = (side ?? curSide) + GAP;
  const y = GAP;
  return { x, y, width: Math.max(0, w - x - GAP), height: Math.max(0, h - y - GAP) };
}

/** Ella (Drifts assistent) som panel fra højre, ved siden af det site man arbejder i. ⌘J åbner og lukker. */
let ellaOpen = false, ellaView = null, ellaRect = null;
/** Ella svæver over sitet: flyt ved at trække i toppen, ændr størrelse i hjørnet. Placeringen huskes og holdes inden for vinduet. */
function ellaBounds() {
  const [w, h] = win.getContentSize();
  const r = ellaRect || state.ellaRect || { width: ELLA_W, height: 620, right: 28, bottom: 28 };
  const width = Math.min(Math.max(320, r.width), w - 2 * GAP), height = Math.min(Math.max(360, r.height), h - 2 * GAP);
  let x = r.x ?? (w - width - (r.right ?? 28)), y = r.y ?? (h - height - (r.bottom ?? 28));
  x = Math.min(Math.max(GAP, x), w - width - GAP); y = Math.min(Math.max(GAP, y), h - height - GAP);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}
function setEllaRect(b) { ellaRect = b; ellaView?.setBounds(ellaBounds()); }
const ELLA_CSS = `.cp{border:1px solid #e3dfd6!important;border-radius:20px!important}
.cp-head{-webkit-app-region:no-drag;cursor:grab;user-select:none}.cp-head:active{cursor:grabbing}
.cp [data-close]{display:inline-flex!important}
#desk-grip{position:fixed;right:2px;bottom:2px;width:18px;height:18px;cursor:nwse-resize;z-index:99;background:linear-gradient(135deg,transparent 50%,#c9c3b6 50%,#c9c3b6 58%,transparent 58%,transparent 70%,#c9c3b6 70%,#c9c3b6 78%,transparent 78%)}`;
const ELLA_JS = `(() => {
  if (window.__deskElla) return; window.__deskElla = 1;
  const head = document.querySelector('.cp-head');
  const drag = (el, fn) => el && el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button')) return;
    e.preventDefault(); let x = e.screenX, y = e.screenY; el.setPointerCapture(e.pointerId);
    const mv = (ev) => { const dx = ev.screenX - x, dy = ev.screenY - y; x = ev.screenX; y = ev.screenY; if (dx || dy) fn(dx, dy); };
    const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); deskElla.done(); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
  });
  drag(head, (dx, dy) => deskElla.move(dx, dy));
  const g = document.createElement('div'); g.id = 'desk-grip'; g.title = 'Træk for at ændre størrelse'; document.body.appendChild(g);
  drag(g, (dx, dy) => deskElla.resize(dx, dy));
  const c = document.querySelector('.cp [data-close]'); if (c) c.addEventListener('click', (e) => { e.stopImmediatePropagation(); deskElla.close(); }, true);
})()`;
function toggleElla(force) {
  ellaOpen = typeof force === 'boolean' ? force : !ellaOpen;
  if (ellaOpen) {
    if (!ellaView) {
      ellaView = new WebContentsView({ webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, spellcheck: true, preload: path.join(__dirname, 'ella-preload.js') } });
      ellaView.webContents.on('dom-ready', () => { ellaView.webContents.insertCSS(ELLA_CSS).catch(() => {}); ellaView.webContents.executeJavaScript(ELLA_JS).catch(() => {}); });
      ellaView.setBackgroundColor('#ffffff');
      if (typeof ellaView.setBorderRadius === 'function') ellaView.setBorderRadius(RADIUS);
      ellaView.webContents.setWindowOpenHandler(({ url }) => openLink(url, null));
      ellaView.webContents.on('before-input-event', (e, input) => handleKeys(e, input));
      ellaView.webContents.loadURL(ELLA_URL);
    }
    win.contentView.addChildView(ellaView);
    ellaView.setBounds(ellaBounds());
    ellaView.webContents.focus();
  } else if (ellaView) {
    win.contentView.removeChildView(ellaView);
    views.get(activeId)?.webContents.focus();
  }
  win.webContents.send('ella', ellaOpen);
}

/** Kortet glider blødt på plads, når man skifter site (ca. 180 ms). */
let flyTimer = null;
function flyIn(v) {
  clearInterval(flyTimer);
  const b = contentBounds(), steps = 9; let i = 0;
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  flyTimer = setInterval(() => {
    i++; const off = Math.round(14 * (1 - ease(i / steps)));
    if (v.webContents.isDestroyed()) return clearInterval(flyTimer);
    v.setBounds({ ...b, y: b.y + off });
    if (i >= steps) clearInterval(flyTimer);
  }, 20);
}

function navState(id) {
  const v = views.get(id); if (!v) return null;
  const wc = v.webContents;
  return { id, url: wc.getURL(), title: wc.getTitle(), loading: wc.isLoading(),
    canBack: wc.navigationHistory.canGoBack(), canForward: wc.navigationHistory.canGoForward() };
}
const pushNav = (id) => { if (id === activeId && win) win.webContents.send('nav', navState(id)); };

// Senest brugte sider (Mark 22.12.2026): de 5 sidste sider som små ikoner under frem/tilbage. Samme side kun én gang, nyeste først.
const RECENT_MAX = 5;
const recentKey = (u) => { try { const x = new URL(u); return x.origin + x.pathname + x.search; } catch { return String(u); } };
let recent = (Array.isArray(state.recent) ? state.recent : []).filter(r => r && SITES.some(s => s.id === r.id) && isInApp(r.url)).slice(0, RECENT_MAX);
const pushRecent = () => { if (win) win.webContents.send('recent', recent); };
const cleanTitle = (t, site) => { const x = String(t || '').split(/\s+[-–|·]\s+/)[0].trim(); return x && x !== site?.name ? x.slice(0, 60) : ''; };
let recentT = null;
function noteRecent(id) {
  clearTimeout(recentT);
  recentT = setTimeout(() => {
    if (id !== activeId) return;
    const wc = views.get(id)?.webContents; if (!wc || wc.isLoading()) return;
    const url = wc.getURL(); if (!isInApp(url) || /\/(login|logout|auth)\b/i.test(new URL(url).pathname)) return;
    const site = SITES.find(s => s.id === id), key = recentKey(url), title = cleanTitle(wc.getTitle(), site);
    const old = recent.find(r => recentKey(r.url) === key);
    if (recent[0] && recentKey(recent[0].url) === key && recent[0].id === id) {
      if (!title || recent[0].title === title) return;
      recent[0].title = title;
    } else recent = [{ id, url, title: title || old?.title || '' }, ...recent.filter(r => recentKey(r.url) !== key)].slice(0, RECENT_MAX);
    state.recent = recent; saveState(state); pushRecent();
  }, 400);
}

function siteForUrl(u) {
  // find det site hvis URL bedst matcher (længste præfiks)
  let best = null;
  for (const s of SITES) if (u.startsWith(s.url) && (!best || s.url.length > best.url.length)) best = s;
  return best;
}

/** Links der åbner i ny fane bliver i Desk: et andet M-Lau-site → skift dertil på den side; samme site → åbnes i samme visning
 *  (tilbage-knappen / Cmd+[ fører tilbage). Kun eksterne links går til browseren. */
function openLink(url, fromId) {
  if (!url || url === 'about:blank') return { action: 'deny' };
  if (!isInApp(url)) { if (!capture(url)) shell.openExternal(url); return { action: 'deny' }; }   // "Åbn annonce og hent fotos" fra Offer
  const target = siteForUrl(url);
  const id = target ? target.id : (fromId || activeId);
  if (id) setImmediate(() => showSite(id, url, true));
  return { action: 'deny' };
}
app.on('web-contents-created', (_e, wc) => {
  if (wc.getType() === 'window' && wc !== win?.webContents) wc.setWindowOpenHandler(({ url }) => openLink(url, null));
});


/** Sites bygget på Filament (Living, Housing admin) har en topmenu. I Desk flyttes den ind i venstremenuen:
 *  punkterne læses fra sitet, topmenuen skjules, og Desk viser dem under sitet i sidebaren. */
const SUBNAV_JS = `(() => {
  const bar = document.querySelector('.fi-topbar');
  const nav = bar ? (bar.querySelector('.fi-topbar-nav-groups') || bar.querySelector('nav')) : document.querySelector('[data-desk-nav]'); if (!nav) return null;
  const txt = (el) => (el && el.textContent || '').replace(/\\s+/g, ' ').trim();
  const groups = []; const byLabel = {};
  const put = (label, item) => { if (!byLabel[label]) { byLabel[label] = { label, items: [] }; groups.push(byLabel[label]); } if (!byLabel[label].items.some(i => i.url === item.url)) byLabel[label].items.push(item); };
  const here = location.href.split('#')[0].split('?')[0];
  nav.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href'); if (!href || href === '#' || href.startsWith('javascript')) return;
    let url; try { url = new URL(href, location.href).href; } catch (e) { return; }
    const badgeEl = a.querySelector('.fi-badge, .nav-badge, .count');
    const label = txt(a.querySelector('.fi-dropdown-list-item-label, .fi-topbar-item-label, :scope > b')) || txt(a).replace(txt(badgeEl), '').trim(); if (!label) return;
    const dd = a.closest('.fi-dropdown');
    const group = dd ? txt(dd.querySelector('.fi-dropdown-trigger')) : (a.closest('[data-desk-group]') ? a.closest('[data-desk-group]').getAttribute('data-desk-group') : '');
    const active = a.getAttribute('aria-current') === 'page' || a.classList.contains('fi-active') || a.classList.contains('on') || (!dd && !!a.closest('.fi-active')) || url.split('?')[0] === here;
    put(group, { label, url, active, badge: txt(badgeEl) });
  });
  if (nav.hasAttribute('data-desk-nav')) nav.querySelectorAll('button[data-k]').forEach((b) => {
    const badgeEl = b.querySelector('.count, .nav-badge'); const k = b.getAttribute('data-k');
    const label = txt(b).replace(txt(badgeEl), '').trim(); if (!label || !k) return;
    put('', { label, url: location.href.split('#')[0] + '#' + k, active: b.classList.contains('on'), badge: txt(badgeEl), click: '[data-desk-nav] button[data-k="' + k + '"]' });
  });
  if (!groups.length) return null;
  nav.style.display = 'none';
  return groups;
})()`;
function readSubnav(id, wc) {
  if (wc.isDestroyed()) return;
  wc.executeJavaScript(SUBNAV_JS, true).then((groups) => {
    if (win && !win.isDestroyed()) win.webContents.send('subnav', { id, groups: Array.isArray(groups) ? groups : null });
  }).catch(() => {});
}

function createView(site) {
  const v = new WebContentsView({ webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, spellcheck: true } });
  v.setBackgroundColor('#ffffff');
  if (typeof v.setBorderRadius === 'function') v.setBorderRadius(RADIUS);
  const wc = v.webContents;
  wc.setWindowOpenHandler(({ url }) => openLink(url, site.id));
  ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated']
    .forEach(ev => wc.on(ev, () => pushNav(site.id)));
  ['did-stop-loading', 'did-navigate-in-page', 'page-title-updated'].forEach(ev => wc.on(ev, () => noteRecent(site.id)));
  wc.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (isMain && code !== -3) win.webContents.send('error', { id: site.id, desc, url });
  });
  wc.on('before-input-event', (e, input) => handleKeys(e, input));
  // App-skifteren (login.mlau.dk/switcher.js) er overflødig her – appen har sin egen sidebar
  wc.on('dom-ready', () => { wc.insertCSS('mlau-apps{display:none!important}.fi-topbar-ctn,.fi-topbar,[data-desk-nav]{display:none!important}').catch(() => {}); wc.executeJavaScript("document.documentElement.classList.add('in-desk')").catch(() => {}); readSubnav(site.id, wc); setTimeout(() => readSubnav(site.id, wc), 1500); });
  wc.on('did-navigate-in-page', () => setTimeout(() => readSubnav(site.id, wc), 400));
  // En husket side, der ikke findes mere (fx en slettet bolig), sender til sitets forside i stedet for en fejlside
  let restoring = !!state.urls?.[site.id];
  wc.on('did-navigate', (_e, url, code) => {
    if (restoring && code >= 400 && url !== site.url) { restoring = false; wc.loadURL(site.url); return; }
    restoring = false;
  });
  wc.loadURL(state.urls?.[site.id] || site.url);
  views.set(site.id, v);
  return v;
}

function showSite(id, url, force = false) {
  const site = SITES.find(s => s.id === id); if (!site || !synlig(site)) return;
  let v = views.get(id);
  if (!v) { v = createView(site); if (force && url) v.webContents.loadURL(url); }
  else if (url) v.webContents.loadURL(url);
  else {   // et site, der er havnet på et andet sites side (eller klik på det aktive site igen) → tilbage til sitets egen forside
    const cur = v.webContents.getURL();
    let own = true; try { own = new URL(cur).host === new URL(site.url).host; } catch {}
    if (!own || activeId === id) v.webContents.loadURL(site.url);
  }
  if (activeId && activeId !== id) { const old = views.get(activeId); if (old) win.contentView.removeChildView(old); }
  const switching = activeId !== id;
  win.contentView.addChildView(v);
  v.setBounds(contentBounds());
  if (ellaOpen && ellaView) win.contentView.addChildView(ellaView);   // Ella svæver altid øverst
  if (switching) flyIn(v);
  activeId = id;
  updates.markSeen(id);
  state.last = id; saveState(state);
  win.webContents.send('active', id);
  pushNav(id);
  noteRecent(id);
  v.webContents.focus();
}

function handleKeys(e, input) {
  if (input.type !== 'keyDown' || !input.meta) return;
  const k = input.key.toLowerCase();
  if (/^[1-9]$/.test(k) && !input.shift) { const s = SITES[+k - 1]; if (s) { showSite(s.id); e.preventDefault(); } }
  else if (k === 'k') { win.webContents.focus(); win.webContents.send('focus-search'); e.preventDefault(); }
  else if (k === '\\') { toggleSidebar(); e.preventDefault(); }
  else if (k === 'j') { toggleElla(); e.preventDefault(); }
  else if (k === '[') { views.get(activeId)?.webContents.navigationHistory.goBack(); e.preventDefault(); }
  else if (k === ']') { views.get(activeId)?.webContents.navigationHistory.goForward(); e.preventDefault(); }
}

/** Menuen er dynamisk:
 *  - smalt vindue (< NARROW px) → foldet ind til ikoner automatisk; bredt igen → foldet ud
 *  - mus over den foldede menu → den glider ud, og ind igen når musen går
 *  - knappen / ⌘\ låser den åben eller lukket (gemmes) */
const NARROW = 1100;
let userCollapsed = false, narrow = false, narrowOverride = false, hoverOpen = false, curSide = SIDEBAR, slideTimer = null;
const isCollapsed = () => (userCollapsed || (narrow && !narrowOverride)) && !hoverOpen;
function applyLayout(animate = true) {
  sidebarCollapsed = isCollapsed();
  win.webContents.send('collapsed', sidebarCollapsed);
  clearInterval(slideTimer); clearInterval(flyTimer);
  const from = curSide, to = sidebarCollapsed ? RAIL : SIDEBAR;
  if (!animate || from === to) { curSide = to; views.get(activeId)?.setBounds(contentBounds(to)); return; }
  const steps = 12; let i = 0; const ease = (t) => 1 - Math.pow(1 - t, 3);
  slideTimer = setInterval(() => {
    i++; curSide = Math.round(from + (to - from) * ease(i / steps));
    const v = views.get(activeId);
    if (v && !v.webContents.isDestroyed()) v.setBounds(contentBounds(curSide));
    if (i >= steps) clearInterval(slideTimer);
  }, 20);
}
function toggleSidebar() {
  hoverOpen = false;
  if (isCollapsed()) { userCollapsed = false; if (narrow) narrowOverride = true; }
  else { userCollapsed = true; narrowOverride = false; }
  state.collapsed = userCollapsed; saveState(state);
  applyLayout();
}
function setHover(on) {
  if (on && !isCollapsed()) return;           // allerede åben
  if (!on && !hoverOpen) return;
  hoverOpen = !!on; applyLayout();
}
function checkNarrow() {
  const n = win.getContentSize()[0] < NARROW;
  if (n !== narrow) { narrow = n; narrowOverride = false; applyLayout(); }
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
      { label: 'Spørg Ella', accelerator: 'CmdOrCtrl+J', click: () => toggleElla() },
      { label: 'Søg i sites', accelerator: 'CmdOrCtrl+K', click: () => { win.webContents.focus(); win.webContents.send('focus-search'); } },
      { type: 'separator' },
      { label: 'Zoom ind', accelerator: 'CmdOrCtrl+Plus', click: () => cur() && cur().setZoomLevel(cur().getZoomLevel() + 0.5) },
      { label: 'Zoom ud', accelerator: 'CmdOrCtrl+-', click: () => cur() && cur().setZoomLevel(cur().getZoomLevel() - 0.5) },
      { label: 'Normal størrelse', accelerator: 'CmdOrCtrl+0', click: () => cur()?.setZoomLevel(0) },
      { type: 'separator' }, { role: 'togglefullscreen', label: 'Fuld skærm' },
      { label: 'Udviklerværktøjer', accelerator: 'Alt+CmdOrCtrl+I', click: () => cur()?.toggleDevTools() },
    ]},
    { label: 'Sites', submenu: SITES.filter(synlig).map((s, i) => ({ label: s.name, accelerator: i < 9 ? `CmdOrCtrl+${i + 1}` : undefined, click: () => showSite(s.id) })) },
    { role: 'windowMenu', label: 'Vindue' },
  ]));
}

function createWindow() {
  const b = state.bounds || { width: 1440, height: 900 };
  win = new BrowserWindow({
    ...b, minWidth: 900, minHeight: 560, title: 'M-Lau Desk',
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 },
    backgroundColor: '#efede8',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false },
  });
  win.loadFile('shell.html');
  win.webContents.on('before-input-event', (e, input) => handleKeys(e, input));
  win.on('resize', () => { checkNarrow(); views.get(activeId)?.setBounds(contentBounds()); if (ellaOpen && ellaView) ellaView.setBounds(ellaBounds()); });
  win.on('focus', () => activeId && updates.markSeen(activeId));
  win.on('close', () => {
    state.bounds = win.getBounds();
    state.urls = {}; views.forEach((v, id) => { const u = v.webContents.getURL(); if (isInApp(u)) state.urls[id] = u; });
    saveState(state);
  });
  userCollapsed = !!state.collapsed; narrow = win.getContentSize()[0] < NARROW; sidebarCollapsed = isCollapsed(); curSide = sidebarCollapsed ? RAIL : SIDEBAR;
  win.webContents.once('did-finish-load', () => { win.webContents.send('collapsed', sidebarCollapsed); pushRecent(); showSite(SITES.some(s => s.id === state.last && synlig(s)) ? state.last : 'portal'); });
}

ipcMain.handle('sites', () => synligeGrupper());
ipcMain.on('show', (_e, id) => showSite(id));
ipcMain.on('open-update', (_e, id, url) => { if (typeof url === 'string' && isInApp(url)) showSite(id, url); else showSite(id); });
ipcMain.on('back', () => views.get(activeId)?.webContents.navigationHistory.goBack());
ipcMain.on('forward', () => views.get(activeId)?.webContents.navigationHistory.goForward());
ipcMain.on('reload', () => views.get(activeId)?.webContents.reload());
ipcMain.on('home', () => { const s = SITES.find(x => x.id === activeId); s && views.get(activeId)?.webContents.loadURL(s.url); });
ipcMain.on('external', () => { const wc = views.get(activeId)?.webContents; wc && shell.openExternal(wc.getURL()); });
ipcMain.on('toggle-sidebar', toggleSidebar);
ipcMain.on('toggle-ella', () => toggleElla());
// Undermenu-punkt i et site uden links (fx Planings faner): klik på knappen inde i sitet og læs menuen igen
ipcMain.on('sub-click', (_e, id, sel) => {
  if (id !== activeId) showSite(id);
  const v = views.get(id); if (!v) return;
  v.webContents.executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(String(sel))}); if (b) b.click(); })()`).catch(() => {});
  setTimeout(() => readSubnav(id, v.webContents), 350);
});
ipcMain.on('ella-move', (_e, dx, dy) => { const b = ellaBounds(); setEllaRect({ x: b.x + dx, y: b.y + dy, width: b.width, height: b.height }); });
ipcMain.on('ella-resize', (_e, dw, dh) => { const b = ellaBounds(); setEllaRect({ x: b.x, y: b.y, width: b.width + dw, height: b.height + dh }); });
ipcMain.on('ella-done', () => { const b = ellaBounds(); const [w, h] = win.getContentSize(); state.ellaRect = { width: b.width, height: b.height, right: w - b.x - b.width, bottom: h - b.y - b.height }; ellaRect = null; saveState(state); });
ipcMain.on('sidebar-hover', (_e, on) => setHover(on));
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
    onAccess: setAdgang,
    onChange: (c) => win && !win.isDestroyed() && win.webContents.send('badges', c),
    onOpen: (key, url) => { if (!win || win.isDestroyed()) createWindow(); win.show(); showSite(key, url); },
    isActive: (key) => key === activeId && !!win && !win.isDestroyed() && win.isFocused(),
  });
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); else win.show(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
