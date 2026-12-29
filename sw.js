/* Service worker dell'app dei pazienti: tiene sul telefono la pagina, il manifest e le icone, così l'app si apre anche
   senza rete. Non tocca i dati: le chiamate all'archivio (Supabase) e le pagine dei pagamenti passano sempre dalla rete.
   La pagina si aggiorna dalla rete quando c'è (rete prima, copia salvata se manca).
   Avvisi: dal server arriva solo un segnale vuoto; giorni, ore e testi li ha scritti l'app nella cache «avvisi-1» di questo telefono. */
const V = 'nlp-v4';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon.svg', 'fotocomp.js', 'fotobf.js'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('nlp-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const ROOT = new URL('./', self.registration.scope).pathname;
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== location.origin) return;
  const p = u.pathname; if (!p.startsWith(ROOT)) return;
  const rel = p.slice(ROOT.length);
  /* il lettore dei codici a barre resta sul telefono: al supermercato la rete spesso manca */
  if (/^vendor\/zx\/(reader\.js|zxing_reader\.wasm)$/.test(rel)) { e.respondWith(caches.open(V).then((c) => c.match(r, { ignoreSearch: true }).then((m) => m || fetch(r).then((res) => { if (res.ok) c.put(r, res.clone()); return res; })))); return; }
  if (/^(paga\.html|sitemap[^/]*\.xml|pro\/|vendor\/|risorse\/)/.test(rel)) return; // sempre dalla rete
  if (r.mode === 'navigate') {
    if (rel !== '' && rel !== 'index.html') return;
    e.respondWith(fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(V).then((x) => x.put('index.html', c)); } return res; })
      .catch(() => caches.match('index.html').then((m) => m || caches.match('./'))));
    return;
  }
  if (!CORE.some((c) => c !== './' && rel === c)) return;
  // stessa copia subito, aggiornata in sottofondo
  e.respondWith(caches.match(r).then((m) => { const f = fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(V).then((x) => x.put(r, c)); } return res; }).catch(() => m); return m || f; }));
});

/* ---- avvisi ---- */
const AV = 'avvisi-1', AVF = 45, AVI = { icon: 'icon-192.png', badge: 'icon-192.png', lang: 'it' };
const leggi = async (c, k) => { try { const r = await c.match(k); return r ? await r.json() : null; } catch (e) { return null; } };
/* che cosa doveva arrivare adesso: da cinque minuti prima a tre quarti d'ora dopo l'ora scelta, una volta sola */
function avScegli(D, visti, ora) {
  const t = ora.getTime(), out = [];
  for (const x of (D && Array.isArray(D.L) ? D.L : [])) {
    let q = null; const buono = (z) => { const m = (t - z) / 6e4; return m >= -5 && m <= AVF; };
    if (x.at) { const z = Date.parse(x.at); if (buono(z)) q = z; }
    else if (Array.isArray(x.d)) for (const k of [0, -1, 1]) { const g = new Date(ora); g.setHours(0, 0, 0, 0); g.setDate(g.getDate() + k); if (!x.d.includes((g.getDay() + 6) % 7)) continue; g.setHours(Math.floor(x.m / 60), x.m % 60, 0, 0); if (buono(g.getTime())) { q = g.getTime(); break; } }
    if (q != null && visti[x.id] !== q) out.push({ ...x, q });
  }
  return out;
}
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let D = null, V1 = {}, c = null; try { c = await caches.open(AV); D = await leggi(c, 'avvisi.json'); V1 = (await leggi(c, 'visti.json')) || {}; } catch (x) { /* niente memoria: avviso generico */ }
  const L = avScegli(D, V1, new Date());
  /* i browser chiedono di mostrare sempre qualcosa: se non c'è niente di preciso, un avviso generico */
  if (!L.length) return self.registration.showNotification('Il mio percorso', { ...AVI, body: 'C\'è un promemoria per te.', tag: 'generico', data: { go: 'oggi' } });
  for (const x of L) { V1[x.id] = x.q; await self.registration.showNotification(D.dis ? 'Il mio percorso' : String(x.ti || 'Il mio percorso'), { ...AVI, body: D.dis ? 'C\'è un promemoria per te.' : String(x.tx || ''), tag: 'av-' + x.id, data: { go: x.go || 'oggi' } }); }
  try { const ids = new Set(D.L.map((x) => x.id)); for (const k of Object.keys(V1)) if (!ids.has(k)) delete V1[k]; await c.put('visti.json', new Response(JSON.stringify(V1), { headers: { 'Content-Type': 'application/json' } })); } catch (x) { /* niente */ }
})()));
self.addEventListener('notificationclick', (e) => { e.notification.close(); const go = (e.notification.data && e.notification.data.go) || 'oggi';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((L) => { const w = L.find((x) => { const p = new URL(x.url).pathname; return p === ROOT || p === ROOT + 'index.html'; }); if (w) { w.postMessage({ nlpGo: go }); return w.focus(); } return self.clients.openWindow('./?v=' + go); })); });
