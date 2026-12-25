// One way in for every file: a backup goes to the restore, and each other file to the import it belongs to. What could not be
// told for certain is asked first. Nothing is saved here: every import has its own preview, and they open one after the other.
import { readFile } from './file-reader.js';
import { openImport, fileName } from './import-window.js';
import { kindOfFile } from './file-kind.js';
import { tell } from './ask.js';

const KINDS = [['charges', 'דף חיוב'], ['trades', 'השקעות'], ['skip', 'לא לייבא']];
const isBackup = f => /\.(json|anav)$/i.test(f.name);

function askKinds(files) {
  return new Promise(done => {
    const win = openImport({ title: 'מה יש בקבצים?', sub: 'את הקבצים האלה לא היה אפשר לסווג בוודאות.', onConfirm: () => { win.done(); done(true); }, onCancel: () => done(false) });
    const draw = () => win.draw(`<ul class="file-rows">${files.map((f, i) => `<li><div>${fileName(f.name)}</div><div class="seg" role="group" aria-label="סוג הקובץ">${KINDS.map(([k, t]) => `<button type="button" data-file="${i}" data-kind="${k}" aria-pressed="${f.kind === k}">${t}</button>`).join('')}</div></li>`).join('')}</ul>`,
      { ready: files.every(f => f.kind), label: 'המשך' });
    win.body.addEventListener('click', e => { const b = e.target.closest('[data-kind]'); if (!b) return; const { file, kind } = b.dataset; files[file].kind = kind; draw(); win.body.querySelector(`[data-file="${file}"][data-kind="${kind}"]`).focus(); });
    draw();
  });
}

/** restore(file), charges(files), trades(files): each resolves when its window has closed. Returns run(list of files). */
export function createImporter({ getStore, market, restore, charges, trades }) {
  let busy = false;
  async function sort(list) {
    if (list.some(isBackup)) { if (list.length > 1) tell('קובץ גיבוי משחזרים לבד, בלי קבצים נוספים.'); else await restore(list[0]); return; }
    const files = await Promise.all(list.map(async f => {
      try { const { sheets } = await readFile(await f.arrayBuffer(), f.name); return { name: f.name, sheets, kind: '' }; }
      catch (err) { return { name: f.name, error: err.message || 'לא ניתן לקרוא' }; }
    }));
    const read = files.filter(f => !f.error), bad = files.filter(f => f.error);
    if (!read.length) { tell('לא ניתן לייבא: ' + bad.map(f => f.name + ': ' + f.error).join(' · ')); return; }
    for (const f of read) f.kind = kindOfFile(f, getStore(), market());
    const open = read.filter(f => !f.kind);
    if (open.length && !await askKinds(open)) return;
    // A file that could not be read is told of in the first preview.
    let told = bad;
    for (const [kind, take] of [['charges', charges], ['trades', trades]]) {
      const mine = read.filter(f => f.kind === kind);
      if (mine.length) { await take([...mine, ...told]); told = []; }
    }
  }
  return async list => { if (busy || !list.length) return; busy = true; try { await sort(list); } finally { busy = false; } };
}
