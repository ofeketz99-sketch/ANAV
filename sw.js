// The installed site, and the site without a connection. The rule: with a connection the page always comes from the network, so a
// push is seen at once, as before. A whole copy of the last version is kept beside it, and is used only when the network does not answer.
// The copy is made of one version: it is collected in full, from index.html on, and only then takes the place of the one before it.
// Nothing of the user's data passes here, and the market's prices (/api/) are never kept.
const COPY = 'anav-site-', FONTS = 'anav-fonts', SLOW = 5000;
const isFont = url => url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

// ── The files of the site, found by reading them: there is no list to keep up to date ──
function linksIn(path, text) {
  const all = re => [...text.matchAll(re)].map(m => m[1]);
  if (path.endsWith('.js')) return all(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g);
  if (path.endsWith('.css')) return all(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g);
  if (path.endsWith('.webmanifest')) return JSON.parse(text).icons.map(i => i.src);
  return all(/<(?:link|script|img)\b[^>]*?\b(?:href|src)="([^"]+)"/g);
}
/** read(url) → a Response. Returns [address, Response] of every file; throws when one is missing. */
async function collect(base, read) {
  const found = new Map(), origin = new URL(base).origin;
  async function take(url) {
    if (found.has(url)) return;
    found.set(url, null);
    const r = await read(url);
    if (!r.ok) throw new Error(r.status + ' ' + url);
    // Read to its end at once: an answer that is left waiting holds its connection, and a few of them would stop the rest.
    const body = await r.arrayBuffer(), headers = new Headers(r.headers);
    headers.delete('content-encoding'); headers.delete('content-length');
    found.set(url, new Response(body, { status: r.status, headers }));
    const path = new URL(url).pathname;
    if (!/(\/|\.html|\.js|\.css|\.webmanifest)$/.test(path)) return;
    const next = linksIn(path, new TextDecoder().decode(body)).filter(l => !/^(data:|#)/.test(l)).map(l => new URL(l, url)).filter(u => u.origin === origin);
    await Promise.all(next.map(u => take(u.href)));
  }
  await take(new URL('./', base).href);
  return [...found];
}

const copies = async () => (await caches.keys()).filter(k => k.startsWith(COPY)).sort();
const kept = async request => {
  const name = (await copies()).pop();
  return name ? (await caches.open(name)).match(request) : undefined;
};
let changed = false, building = null;
function rebuild() {
  return building ||= (async () => {
    const files = await collect(registration.scope, url => fetch(url)), old = await copies(), name = COPY + String(Date.now()).padStart(15, '0');
    const cache = await caches.open(name);
    try { await Promise.all(files.map(([url, r]) => cache.put(url, r))); } catch (e) { await caches.delete(name); throw e; }
    changed = false;
    await Promise.all(old.map(k => caches.delete(k)));
  })().finally(() => { building = null; });
}

self.addEventListener('install', e => { skipWaiting(); e.waitUntil(rebuild()); });
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
// The page says when it is up: if something in it was newer than the copy, a new copy is made.
self.addEventListener('message', e => {
  if (e.data === 'up') e.waitUntil((async () => { if (changed || !(await copies()).length) await rebuild(); })().catch(() => {}));
});

// Pages that were opened from the copy take all their files from it, so two versions are never mixed.
const fromCopy = new Set();
async function page(e) {
  let timer;
  try {
    const net = fetch(e.request), late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('slow')), SLOW); });
    net.catch(() => {});
    const r = await Promise.race([net, late]);
    if (r.status >= 500) throw new Error(String(r.status));
    await compare(new URL('./', registration.scope).href, r);
    return r;
  } catch (_) {
    const r = await kept(new URL('./', registration.scope).href);
    if (!r) return fetch(e.request);
    if (e.resultingClientId) fromCopy.add(e.resultingClientId);
    return r;
  } finally { clearTimeout(timer); }
}
async function compare(url, r) {
  if (changed || !r.ok) return;
  const was = await kept(url), tag = x => x.headers.get('etag')?.replace(/^W\/|-ssl|-df/g, '');
  if (!was || tag(was) !== tag(r)) changed = true;
}
async function asset(e) {
  if (fromCopy.has(e.clientId)) { const r = await kept(e.request); if (r) return r; }
  try { const r = await fetch(e.request); await compare(e.request.url, r); return r; } catch (err) { const r = await kept(e.request); if (r) return r; throw err; }
}
async function font(e) {
  const cache = await caches.open(FONTS), was = await cache.match(e.request.url);
  if (was) return was;
  // Asked for in a way that shows whether it succeeded, so a failure is never kept.
  const r = await fetch(e.request.url, { mode: 'cors', credentials: 'omit' });
  if (r.ok) await cache.put(e.request.url, r.clone());
  return r;
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url), scope = new URL(registration.scope);
  if (e.request.method !== 'GET') return;
  if (isFont(url)) e.respondWith(font(e));
  else if (url.origin !== scope.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/')) return;
  else if (e.request.mode === 'navigate') { if (['', 'index.html'].includes(url.pathname.slice(scope.pathname.length))) e.respondWith(page(e)); }
  else e.respondWith(asset(e));
});
