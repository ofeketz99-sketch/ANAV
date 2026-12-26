// The installed site: the copy for use without a connection holds every file, and when the copy is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url), at = p => fileURLToPath(new URL(p, root)), BASE = 'https://site.test/';
// A site and a browser's cache: files by path; a worker started on them.
function worker() {
  const on = {}, stores = new Map(), net = { up: true, version: 1, status: 200, asked: [], extra: {} };
  const key = r => new URL(typeof r === 'string' ? r : r.url, BASE).href;
  const caches = { keys: async () => [...stores.keys()], delete: async k => stores.delete(k), open: async k => { if (!stores.has(k)) stores.set(k, new Map()); const m = stores.get(k); return { match: async r => m.get(key(r))?.clone(), put: async (r, v) => { m.set(key(r), v.clone()); } }; } };
  const fetch = async r => {
    const url = new URL(key(r)); net.asked.push(url.pathname);
    if (!net.up) throw new TypeError('offline');
    if (net.status !== 200) return new Response('', { status: net.status });
    const p = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (url.hostname !== 'site.test') return new Response('font', { headers: { etag: 'f' } });
    return existsSync(at(p)) ? new Response(readFileSync(at(p)), { headers: { etag: `"${net.version}"` } }) : new Response('', { status: 404 });
  };
  const ctx = { URL, Response, Headers, TextDecoder, Set, Map, Promise, setTimeout, clearTimeout, caches, fetch, skipWaiting() {}, clients: { claim: async () => {} }, registration: { scope: BASE }, addEventListener: (t, f) => { on[t] = f; } };
  ctx.self = ctx; vm.createContext(ctx);
  vm.runInContext(readFileSync(at('sw.js'), 'utf8') + ';this.collect = collect;', ctx);
  const send = async (type, more = {}) => { let w; on[type]({ waitUntil: p => { w = p; }, ...more }); await w; };
  const get = async (path, mode = 'cors', id = 'a') => { let r = null; on.fetch({ request: { url: new URL(path, BASE).href, method: 'GET', mode }, clientId: id, resultingClientId: id, respondWith: p => { r = p; } }); return r && await r; };
  return { ctx, net, stores, send, get };
}

test('the copy holds every file the site is made of', async () => {
  const w = worker(), files = (await w.ctx.collect(BASE, w.ctx.fetch)).map(([u]) => new URL(u).pathname.slice(1));
  for (const f of readdirSync(at('js'))) assert.ok(files.includes('js/' + f), f + ' is not reached from js/app.js');
  for (const f of ['', 'styles/app.css', 'styles/tokens.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png']) assert.ok(files.includes(f), f);
});

test('without a connection the page and its files come from the copy; prices never do', async () => {
  const w = worker(); await w.send('install'); w.net.up = false;
  assert.match(await (await w.get('/?x=1', 'navigate')).text(), /<title>ANAV/);
  assert.match(await (await w.get('/js/app.js')).text(), /App wiring/);
  assert.equal(await w.get('/api/market?q=1'), null);
});

test('with a connection the network is what is shown, and a new version makes one new copy', async () => {
  const w = worker(); await w.send('install');
  const first = [...w.stores.keys()];
  await w.get('/', 'navigate'); await w.get('/js/app.js'); await w.send('message', { data: 'up' });
  assert.deepEqual([...w.stores.keys()], first, 'nothing changed');
  w.net.version = 2; await new Promise(r => setTimeout(r, 5));
  assert.equal((await w.get('/js/app.js')).headers.get('etag'), '"2"');
  await w.send('message', { data: 'up' });
  assert.equal(w.stores.size, 1); assert.notDeepEqual([...w.stores.keys()], first);
  assert.ok([...[...w.stores.values()][0].values()].every(r => r.headers.get('etag') === '"2"'), 'one version');
});

test('a server that fails opens the copy, whole; a copy that cannot be finished leaves the one before it', async () => {
  const w = worker(); await w.send('install');
  w.net.status = 503;
  assert.equal((await w.get('/', 'navigate', 'b')).status, 200);
  w.net.status = 200; w.net.version = 2;
  assert.equal((await w.get('/js/app.js', 'cors', 'b')).headers.get('etag'), '"1"', 'the page opened from the copy stays on its version');
  await w.get('/js/app.js', 'cors', 'c'); w.net.status = 404;
  await w.send('message', { data: 'up' }); assert.equal(w.stores.size, 1);
  assert.equal([...[...w.stores.values()][0].values()][0].headers.get('etag'), '"1"');
});

test('the manifest is one a browser installs', () => {
  const m = JSON.parse(readFileSync(at('manifest.webmanifest'), 'utf8'));
  assert.equal(m.display, 'standalone'); assert.ok(m.icons.some(i => i.sizes === '192x192') && m.icons.some(i => i.sizes === '512x512'));
  // With a maskable icon beside them, Android drew the symbol cut, inside a white ring. Tali has none, and is drawn whole.
  assert.ok(m.icons.every(i => i.purpose === 'any'));
  for (const i of m.icons) assert.ok(existsSync(at(i.src.split('?')[0])), i.src);
});
