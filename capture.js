// "Åbn annonce og hent fotos": Offer giver et link til annoncen med #mlau-capture=<upload-adresse>.
// Appen åbner annoncen i et almindeligt vindue, så medarbejderen ser den, og når siden er vist,
// samles billederne (største version) og sidens indhold og sendes til boligen i Offer.
// Ingen hentning i baggrunden: kun den annonce, en person har trykket på, og kun mens den vises.
const { BrowserWindow, Notification, shell } = require('electron');

const MAX_IMAGES = 40;
const MAX_BYTES = 20 * 1024 * 1024;

/** Upload-adressen fra linket, hvis det er en capture-link til offer.mlau.dk. */
function parseCapture(url) {
  const m = /#mlau-capture=([A-Za-z0-9_-]+)$/.exec(url);
  if (!m) return null;
  let post;
  try { post = Buffer.from(m[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch { return null; }
  let u; try { u = new URL(post); } catch { return null; }
  if (u.protocol !== 'https:' || !/(^|\.)mlau\.dk$/.test(u.hostname) || u.pathname !== '/annonce_import.php') return null;   // kun til vores egen Offer
  return { listing: url.slice(0, m.index), post };
}

// Køres inde i annoncens side: billed-adresser (største variant i srcset, og galleriet fra sidens JSON) og sidens HTML.
const COLLECT = `(() => {
  const s = new Set();
  const add = (u) => { try { u = new URL(u, location.href).href; if (/^https?:/.test(u) && !/(logo|icon|sprite|avatar|favicon|brand|\\.svg|\\.gif)/i.test(u) && !/[?&]fit=crop/i.test(u) && !/^data:/.test(u)) s.add(u); } catch (e) {} };
  document.querySelectorAll('meta[property="og:image"]').forEach(m => add(m.content));
  document.querySelectorAll('img,source').forEach(i => {
    const ss = i.srcset || i.dataset.srcset;
    if (ss) { const p = ss.split(',').map(x => x.trim().split(/\\s+/)); p.sort((a, b) => parseInt(b[1] || 0) - parseInt(a[1] || 0)); add(p[0][0]); }
    if (i.tagName === 'IMG' && !(i.naturalWidth && i.naturalWidth < 400)) add(i.currentSrc || i.src || i.dataset.src);   // også billeder i galleriet, der endnu ikke er vist
  });
  document.querySelectorAll('script').forEach(sc => {
    const t = sc.textContent.replace(/\\\\u002F/gi, '/').replace(/\\\\\\//g, '/');
    (t.match(/https?:\\/\\/[^"'\\s<>()\\\\]+?\\.(?:jpe?g|png|webp)(?:\\?[^"'\\s<>()\\\\]*)?/gi) || []).forEach(add);
  });
  return { url: location.href, html: document.documentElement.outerHTML.slice(0, 4000000), images: [...s].slice(0, 200) };
})()`;

// Samme billede i flere størrelser → én nøgle (som i Offer).
const imgKey = (u) => u.toLowerCase().replace(/\?.*$/, '')
  .replace(/\/(?:w|h|s|c|fit|resize|thumb|thumbnail|small|medium|large|original|full)[_=-]?\d{0,4}(?:x\d{1,4})?(?=\/)/g, '')
  .replace(/[/_-]\d{2,4}x\d{2,4}(?=[/._-])/g, '');
const imgSize = (u) => { let b = 0; for (const m of u.matchAll(/(\d{2,4})x(\d{2,4})/g)) b = Math.max(b, m[1] * m[2]); for (const m of u.matchAll(/[?&/_-](?:w|width|h|height|s)[=_-]?(\d{2,4})\b/gi)) b = Math.max(b, m[1] * m[1]); return b; };

function banner(wc, text, ok) {
  const css = `position:fixed;z-index:2147483647;left:50%;top:14px;transform:translateX(-50%);padding:12px 18px;border-radius:12px;font:600 14px -apple-system,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.25);background:${ok === false ? '#B3261E' : ok ? '#1F4D36' : '#17212B'};color:#fff;max-width:80vw`;
  return wc.executeJavaScript(`(() => { let b = document.getElementById('mlau-cap'); if (!b) { b = document.createElement('div'); b.id = 'mlau-cap'; document.documentElement.appendChild(b); } b.style.cssText = ${JSON.stringify(css)}; b.textContent = ${JSON.stringify(text)}; })()`).catch(() => {});
}

// Hent ét billede: først som siden selv gør (samme fane), ellers via vinduets session.
async function getImage(wc, u) {
  try {
    const r = await wc.executeJavaScript(`fetch(${JSON.stringify(u)}, { credentials: 'omit' }).then(async r => r.ok ? { type: (r.headers.get('content-type') || '').split(';')[0], b64: await new Promise(ok => { r.blob().then(b => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1] || ''); f.readAsDataURL(b); }); }) } : null).catch(() => null)`);
    if (r && /^image\//.test(r.type) && r.b64) return { type: r.type, buf: Buffer.from(r.b64, 'base64') };
  } catch {}
  try {
    const r = await wc.session.fetch(u);
    const type = (r.headers.get('content-type') || '').split(';')[0];
    if (r.ok && /^image\//.test(type)) return { type, buf: Buffer.from(await r.arrayBuffer()) };
  } catch {}
  return null;
}

async function run(win, cap) {
  const wc = win.webContents;
  // vent til annoncen selv er vist (portalen kan vise et kort sikkerhedstjek først)
  for (let i = 0; i < 30; i++) {
    const n = await wc.executeJavaScript(`[...document.images].filter(i => i.naturalWidth >= 400).length`).catch(() => 0);
    if (n >= 1) break;
    await new Promise(r => setTimeout(r, 1000));
  }
  await banner(wc, 'M-Lau: henter billeder fra annoncen …');
  // rul gennem siden, så billeder, der først indlæses ved visning, kommer med
  await wc.executeJavaScript(`new Promise(r => { let y = 0; const t = setInterval(() => { y += innerHeight; scrollTo(0, y); if (y >= document.body.scrollHeight) { clearInterval(t); scrollTo(0, 0); setTimeout(r, 800); } }, 250); })`).catch(() => {});
  const page = await wc.executeJavaScript(COLLECT);
  const idOf = (u) => (/-id-(\d+)/.exec(u) || [])[1];
  if (idOf(cap.listing) && idOf(page.url) !== idOf(cap.listing)) throw new Error('Annoncen er udlejet eller fjernet — portalen viser en anden side');
  // største version af hvert billede
  const best = new Map();
  for (const u of page.images) { const k = imgKey(u); if (!best.has(k) || imgSize(u) > imgSize(best.get(k))) best.set(k, u); }
  // galleriet: hvis mange billeder deler samme slags adresse (fx ?h=800), tages kun dem — ikke andre annoncer og reklamer på siden
  const kind = (u) => { try { const x = new URL(u); return x.host + '|' + [...x.searchParams.keys()].sort().join(','); } catch { return ''; } };
  const groups = new Map();
  for (const u of best.values()) groups.set(kind(u), (groups.get(kind(u)) || 0) + 1);
  const [topKind, topN] = [...groups].sort((a, b) => b[1] - a[1])[0] || ['', 0];
  const urls = [...best.values()].filter(u => topN < 3 || kind(u) === topKind);
  const files = [];
  for (const u of urls) {
    if (files.length >= MAX_IMAGES) break;
    try {
      const got = await getImage(wc, u);
      if (!got) continue;
      const { buf, type } = got;
      if (buf.length < 15000 || buf.length > MAX_BYTES) continue;   // miniaturer og ikoner springes over
      files.push({ buf, type });
      await banner(wc, `M-Lau: henter billeder fra annoncen … ${files.length}`);
    } catch {}
  }
  if (!files.length) throw new Error(`Kunne ikke hente billederne (${urls.length} af ${page.images.length} adresser prøvet) — send et skærmbillede til Claude`);
  // få billeder ad gangen, så serverens grænse for én forsendelse ikke rammes
  const send = async (batch, withPage) => {
    const form = new FormData();
    form.append('url', page.url);
    if (withPage) form.append('html', page.html);
    batch.forEach((f, k) => form.append('img[]', new Blob([f.buf], { type: f.type }), `billede${k + 1}.${f.type.includes('png') ? 'png' : f.type.includes('webp') ? 'webp' : 'jpg'}`));
    const res = await fetch(cap.post, { method: 'POST', body: form });
    const j = await res.json().catch(() => ({ ok: false, fejl: `Offer svarede ${res.status}` }));
    if (!j.ok) throw new Error(j.fejl || 'Offer tog ikke imod billederne');
    return j;
  };
  let j = { billeder: 0, fakta: [] }, got = 0;
  for (let k = 0; k < files.length; k += 4) {
    await banner(wc, `M-Lau: sender billeder til Offer … ${Math.min(k + 4, files.length)}/${files.length}`);
    const r = await send(files.slice(k, k + 4), k === 0);
    got += r.billeder; if (k === 0) j = r;
  }
  j.billeder = got;
  const txt = `✓ ${j.billeder} billeder lagt på boligen i Offer${j.fakta?.length ? ' · ' + j.fakta.join(', ') : ''}`;
  await banner(wc, txt + ' — du kan lukke vinduet', true);
  if (Notification.isSupported()) new Notification({ title: 'M-Lau Offer', body: txt }).show();
}

/** Åbn annoncen og hent fotos. Returnerer true, hvis linket var et capture-link. */
function capture(url) {
  const cap = parseCapture(url);
  if (!cap) return false;
  const win = new BrowserWindow({ width: 1200, height: 880, title: 'Annonce – henter fotos til Offer', backgroundColor: '#ffffff', autoHideMenuBar: true,
    webPreferences: { partition: 'persist:mlau-annoncer', contextIsolation: true, sandbox: true } });   // egen session: ingen M-Lau-login på fremmede sider
  win.webContents.setWindowOpenHandler(({ url: u }) => { shell.openExternal(u); return { action: 'deny' }; });
  let done = false;
  win.webContents.on('did-finish-load', () => {
    if (done) return; done = true;
    setTimeout(() => run(win, cap).catch(e => banner(win.webContents, 'M-Lau: ' + e.message, false)), 1500);
  });
  win.loadURL(cap.listing);
  return true;
}

module.exports = { capture, parseCapture };
