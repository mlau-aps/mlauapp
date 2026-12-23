// "Nyt i sagerne": henter tal fra login.mlau.dk/api/updates hvert 2. minut med appens fælles login,
// viser dem i sidebaren og på Dock-ikonet, og giver en Mac-notifikation når der kommer noget nyt.
// Når et site åbnes (eller står åbent i forgrunden), meldes det set, og tallet nulstilles.
const { app, Notification } = require('electron');

const API = 'https://login.mlau.dk/api/';
const EVERY = 2 * 60 * 1000;
const OFFER_MSGS = 'https://offer.mlau.dk/beskeder.php';

let ses = null, csrf = '', counts = {}, items = {}, lastSeenLatest = {}, onChange = () => {}, onOpen = () => {}, isActive = () => false, onAccess = () => {};

async function call(path, body) {
  const opt = { method: body ? 'POST' : 'GET', headers: { Accept: 'application/json' } };
  if (body) { opt.headers['Content-Type'] = 'application/json'; opt.headers['X-CSRF'] = csrf; opt.body = JSON.stringify(body); }
  const r = await ses.fetch(API + path, opt);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

async function ensureCsrf() {
  if (csrf) return true;
  try { const me = await call('me'); csrf = me.csrf || ''; return me.stage === 'ok'; } catch { return false; }
}

async function markSeen(appKey) {
  if (!counts[appKey]) return;
  delete counts[appKey]; delete items[appKey];
  publish();
  if (!(await ensureCsrf())) return;
  try { await call('updates/seen', { app: appKey }); } catch { csrf = ''; }
}

function publish() {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (process.platform === 'darwin') app.dock?.setBadge(total ? String(total) : '');
  onChange({ counts: { ...counts }, items: { ...items } });
}

async function poll() {
  // Hvilke apps personen har adgang til lige nu (også når en anden logger ind). Uden net bliver menuen stående.
  try { const me = await call('me'); csrf = me.stage === 'ok' ? me.csrf || '' : ''; onAccess(me.stage === 'ok' ? (me.apps || []).map(a => a.key) : []); } catch {}
  if (!(await ensureCsrf())) { counts = {}; publish(); return; }
  let r;
  try { r = await call('updates'); } catch (e) { if (e.message === '401') csrf = ''; return; }
  const next = {}, nextItems = {};
  for (const [key, a] of Object.entries(r.apps || {})) {
    if (isActive(key)) { markSeen(key); continue; }   // står åbent: allerede set
    next[key] = a.n; nextItems[key] = a.items || [];
    // Notifikation når der er kommet noget nyt siden sidst
    if (a.latest && a.latest !== lastSeenLatest[key] && Notification.isSupported()) {
      const first = a.items?.[0]?.text || '';
      const n = new Notification({ title: `${NAMES[key] || key}: ${a.n} ny${a.n === 1 ? '' : 'e'}`, body: first, silent: false });
      const url = a.items?.[0]?.url;
      n.on('click', () => onOpen(key, url));
      n.show();
    }
    lastSeenLatest[key] = a.latest;
  }
  // Kundebeskeder i Offer hentes direkte fra Offer, så klikket lander på selve beskeden
  const ob = await offerMessages();
  if (ob && ob.n && !isActive('offer')) {
    next.offer = (next.offer || 0) + ob.n;
    nextItems.offer = [...ob.items, ...(nextItems.offer || [])].slice(0, 12);
    if (ob.latest && ob.latest !== lastSeenLatest.offerMsg && Notification.isSupported()) {
      const it = ob.items[0];
      const n = new Notification({ title: `Offer: ${ob.n} ${ob.n === 1 ? 'ny besked' : 'nye beskeder'} fra kunder`, body: it?.text || '', silent: false });
      n.on('click', () => onOpen('offer', it?.url));
      n.show();
    }
    lastSeenLatest.offerMsg = ob.latest;
  }
  counts = next; items = nextItems;
  publish();
}

async function offerMessages() {
  try {
    const r = await ses.fetch(OFFER_MSGS, { headers: { Accept: 'application/json' } });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

const NAMES = { offer: 'Offer', drift: 'Drift', onboarding: 'Onboarding', moveout: 'Moveout', planing: 'Planing', datarum: 'Datarum', sandkasse: 'Sandkasse' };

function start(session, opts) {
  ses = session; onChange = opts.onChange; onOpen = opts.onOpen; isActive = opts.isActive; onAccess = opts.onAccess || onAccess;
  setTimeout(poll, 8000);
  setInterval(poll, EVERY);
}

module.exports = { start, poll, markSeen };
