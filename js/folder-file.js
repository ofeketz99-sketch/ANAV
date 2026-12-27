// Keeps data in one file, in a folder the user chose once (for example in Google Drive on this computer). Ported from ANAV-OLD
// scripts/src/97-budget-file.js, where it kept the budget alone; what is kept, and how, is now given by the caller (site-file.js).
// The browser copy stays as it was; the file is written after every change and read when the site opens.
// Nothing is written over a file that was not read first, and two versions are merged. No DOM.
export class FileError extends Error { constructor(reason) { super(reason); this.reason = reason; } }

const sameText = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function folder(dir) {
  const guard = async f => { try { return await f(); } catch (e) { throw e instanceof FileError ? e : new FileError(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'ask' : e?.name === 'NotFoundError' ? 'missing' : 'error'); } };
  return {
    handle: dir, name: dir.name,
    async permission(ask) { try { const o = { mode: 'readwrite' }; let p = dir.queryPermission ? await dir.queryPermission(o) : 'granted'; if (p !== 'granted' && ask) p = await dir.requestPermission(o); return p === 'granted'; } catch (_) { return false; } },
    // Listing first tells a folder that is gone from a file that was not written yet.
    list: () => guard(async () => { const out = []; for await (const n of dir.keys()) out.push(n); return out; }),
    read: name => guard(async () => (await (await dir.getFileHandle(name)).getFile()).text()),
    // Changes whenever the file does, without reading what is in it.
    stamp: name => guard(async () => { const f = await (await dir.getFileHandle(name)).getFile(); return f.lastModified + '|' + f.size; }),
    write: (name, t) => guard(async () => {
      const f = await dir.getFileHandle(name, { create: true }), w = await f.createWritable();
      try { await w.write(t); await w.close(); } catch (e) { try { await w.abort(); } catch (_) { /* already closed */ } throw e; }
      if (await (await f.getFile()).text() !== t) throw new FileError('error');
    }),
  };
}

export function database(name) {
  let db = null;
  const open = () => db || (db = new Promise((ok, no) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; }));
  const run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
  return { get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)), del: k => run('readwrite', s => s.delete(k)) };
}

/**
 * The file is what counts: the first time it is read in a visit, a value that differs on both sides is taken from it, and later the
 * last one typed here stays.
 * name: of the file · damaged: how the name of a damaged file that is set aside begins · parse(text), text(data, now): the file's
 * format (parse throws a FileError 'bad' or 'newer') · B: normalize, merge(base, here, there), empty(), count · same: are two
 * states equal · get() the state on screen, use(state) replaces and stores it in the browser · status(s) is told of every change:
 * off, ok, ask, missing, bad, newer, error. inbox: { fresh(name), take(text, name) }: other files of the folder that are read into
 * the state once. kept(): did the browser keep its own copy.
 */
export function createFolderFile({ name, damaged, parse, text, db, B, get, use, same = sameText, status = () => {}, inbox = null, kept = () => true, exclusive = f => f(), now = () => new Date(), delay = 1200 }) {
  const clean = x => B.normalize(JSON.parse(JSON.stringify(x)));
  // base: what the file held the last time this browser saw it. null: not known, so nothing counts as deleted.
  let dir = null, base = null, last = null, seen = '', met = false, timer = null, busy = 0, queue = Promise.resolve();
  const st = { state: 'off', folder: '', savedAt: null, pending: false };
  const tell = p => { Object.assign(st, p); st.pending = busy > 0 || !!timer; status({ ...st }); };
  // A browser that did not keep its copy opens next time with an older one, which must not pass for changes: then the file decides.
  async function remember(b) { base = b; if (kept()) await db.set('base', b); else await db.del('base'); }
  function join(theirs) {
    const mine = clean(get());
    if (same(mine, theirs)) return;
    if (base === null) { use(clean(B.merge(B.empty(), theirs, mine))); return; }   // first meeting: both are kept, the file decides
    if (same(theirs, base)) return;
    use(same(mine, base) ? theirs : clean(met ? B.merge(base, mine, theirs) : B.merge(base, theirs, mine)));
  }
  const stamp = async () => { try { return dir.stamp ? await dir.stamp(name) : ''; } catch (_) { return ''; } };
  async function work() {
    if (!await dir.permission(false)) throw new FileError('ask');
    const names = await dir.list();
    if (names.includes(name)) {
      seen = await stamp();
      const t = await dir.read(name);
      if (t !== last) { const theirs = B.normalize(parse(t)); join(theirs); last = t; await remember(theirs); }
      met = true;
    } else last = null;
    if (inbox && last !== null) for (const n of names) if (inbox.fresh(n)) await inbox.take(await dir.read(n), n);
    const s = clean(get());
    if (last === null || !same(s, base)) { const t = text(s, now()); await dir.write(name, t); last = t; seen = await stamp(); await remember(s); }
    tell({ state: 'ok', savedAt: now().toISOString() });
  }
  function sync() {
    if (timer) { clearTimeout(timer); timer = null; }
    const run = () => exclusive(async () => {
      if (!dir) return;
      busy++; tell({});
      try { await work(); } catch (e) { if (dir) tell({ state: e instanceof FileError ? e.reason : 'error' }); }
      finally { busy--; tell({}); }
    });
    const p = queue.then(run, run); queue = p.catch(() => {}); return p;
  }
  // A look at the file while the site is open: it is read again only when something wrote to it since, or when the last try failed.
  async function check() {
    if (!dir || busy || timer) return;
    if (st.state === 'ok' && seen && await dir.permission(false) && await stamp() === seen && !(inbox && (await dir.list().catch(() => [])).some(n => inbox.fresh(n)))) return;
    await sync();
  }
  function save() { if (!dir) return; clearTimeout(timer); timer = setTimeout(() => { timer = null; sync(); }, delay); tell({}); }
  // whole: the browser copy was read in full. When it was not, or it lost its records, what is missing from it was not deleted.
  // The base is dropped for good then: by the next visit the browser holds a new copy, which would pass for a whole one.
  async function start(whole = true) {
    const h = await db.get('folder'); if (!h) return;
    dir = h.list ? h : folder(h); st.folder = dir.name;
    const b = await db.get('base'), known = b ? B.normalize(b) : null;
    base = known && whole && !(B.count(known) > 0 && !B.count(get())) ? known : null;
    if (b && !base) await db.del('base');
    await sync();
  }
  // whole: the file takes the place of what is here. Otherwise both are kept, and the file decides where they differ.
  async function choose(d, { whole = false } = {}) {
    if (whole) { const theirs = B.normalize(parse(await d.read(name))); use(theirs); }
    dir = d; base = null; last = null; met = false; st.folder = d.name; await db.set('folder', d.handle); await db.del('base'); await sync(); return st.state;
  }
  async function allow() { if (dir && await dir.permission(true)) await sync(); return st.state; }
  // A damaged file is set aside under another name and written again.
  async function rewrite() {
    try { await dir.write(damaged + now().toISOString().replace(/[:.]/g, '-') + '.txt', await dir.read(name)); const s = clean(get()), t = text(s, now()); await dir.write(name, t); last = t; await remember(s); }
    catch (e) { tell({ state: e.reason || 'error' }); return st.state; }
    await sync(); return st.state;
  }
  async function stop() { if (timer) { clearTimeout(timer); timer = null; } await queue; dir = null; base = last = null; await db.del('folder'); await db.del('base'); tell({ state: 'off', folder: '', savedAt: null }); }
  return { start, choose, allow, save, sync, check, rewrite, stop, status: () => ({ ...st }) };
}
