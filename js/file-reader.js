// Opens a downloaded table file whatever its format, by its bytes and not by its name (sites often send an HTML page or a CSV
// named .xls). Everything happens in the browser: nothing is sent anywhere. The result always has the shape of
// ExcelImport.readWorkbook: { sheets: [{ name, rows: [{ n, cells: [{ v }] }] }] }. No DOM, no libraries.
import { ExcelImport } from './excel-import.js';

export const ACCEPT = '.xlsx,.xlsm,.xls,.csv,.tsv,.txt,.htm,.html,.xml';
const MAX_BYTES = 30e6, MAX_COLS = 400;
const sheetOf = (name, table) => ({ name, rows: table.map((r, i) => ({ n: i + 1, cells: r.slice(0, MAX_COLS).map(v => ({ v })) })) });

export async function readFile(buffer, name = '') {
  const u = new Uint8Array(buffer);
  if (!u.length) throw Error('הקובץ ריק');
  if (u.length > MAX_BYTES) throw Error('הקובץ גדול מדי');
  if (u[0] === 0x50 && u[1] === 0x4b) return ExcelImport.readWorkbook(await ExcelImport.unzip(buffer));
  if (u[0] === 0xd0 && u[1] === 0xcf && u[2] === 0x11 && u[3] === 0xe0) return readXls(u);
  const head = String.fromCharCode(...u.subarray(0, 8));
  if (head.startsWith('%PDF')) throw Error('קובץ PDF לא נתמך. אפשר להוריד מהאתר את אותו דוח כאקסל או CSV');
  if (/^(\x89PNG|\xff\xd8\xff|GIF8)/.test(head)) throw Error('זו תמונה. צריך קובץ אקסל או CSV');
  const text = decodeText(u), title = name.replace(/\.[^.]+$/, '') || 'קובץ';
  if (/<(?:\w+:)?Workbook[\s>]/.test(text.slice(0, 4000))) return { sheets: readXmlWorkbook(text) };
  if (/<table[\s>]/i.test(text)) return { sheets: readHtml(text, title) };
  if (/^[\s\ufeff]*[{[<]/.test(text)) throw Error('לא נמצאה טבלה בקובץ');
  return { sheets: [sheetOf(title, readCsv(text))] };
}

// ---------- text ----------
// UTF-8 when the bytes are valid UTF-8, otherwise the Hebrew Windows page that Israeli sites and old Excel write.
export function decodeText(u) {
  if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u);
  if (u[0] === 0xfe && u[1] === 0xff) return new TextDecoder('utf-16be').decode(u);
  const part = u.subarray(0, 400);
  if (part.length > 20 && part.filter((b, i) => i % 2 && b === 0).length > part.length / 5) return new TextDecoder('utf-16le').decode(u);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch (_) { return new TextDecoder('windows-1255').decode(u); }
}
export function readCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const told = text.match(/^sep=(.)\r?\n/i);
  if (told) text = text.slice(told[0].length);
  if (text.includes('\0')) throw Error('סוג הקובץ לא מוכר');
  const sep = told?.[1] || separator(text), out = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && !cell.trim()) { quoted = true; cell = ''; }   // elsewhere it is part of a word, as in ש"ח
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); out.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out.map(r => r.map(v => v.trim() || null));
}
// The separator that splits the most lines into the same number of columns. Counted outside quotation marks.
function separator(text) {
  const lines = text.slice(0, 40000).split(/\r?\n/).filter(l => l.trim()).slice(0, 60).map(l => l.replace(/"[^"]*"/g, ''));
  let best = ',', top = 0;
  for (const s of ['\t', ';', ',', '|']) {
    const seen = {};
    for (const l of lines) { const n = l.split(s).length - 1; if (n) seen[n] = (seen[n] || 0) + 1; }
    const score = Math.max(0, ...Object.entries(seen).map(([n, times]) => times * Math.min(+n, 6)));
    if (score > top) { top = score; best = s; }
  }
  return best;
}

// ---------- HTML and XML tables ----------
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rlm: '', lrm: '', shy: '', euro: '€' };
const plainText = s => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => { const c = h ? parseInt(h, 16) : +d; return n ? NAMED[n.toLowerCase()] ?? m : c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ''; }).trim();
function readHtml(text, title) {
  const clean = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '');
  const rows = [], held = [];
  // All tables one under the other: a page often keeps the headers in one table and the rows in the next.
  for (const m of clean.matchAll(/<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/tr>|<\/table>|$)/gi)) {
    const row = [];
    const fill = () => { while (held[row.length]?.left > 0) { held[row.length].left--; row.push(null); } };
    for (const c of m[1].matchAll(/<t[dh]\b([^>]*)>([\s\S]*?)(?=<t[dh]\b|<\/t[dh]>|$)/gi)) {
      fill();
      const span = k => Math.min(MAX_COLS, Math.max(1, +(c[1].match(new RegExp(k + '\\s*=\\s*["\']?(\\d+)', 'i')) || [])[1] || 1));
      const down = span('rowspan'), wide = span('colspan');
      for (let i = 0; i < wide && row.length < MAX_COLS; i++) { if (down > 1) held[row.length] = { left: down - 1 }; row.push(i ? null : plainText(c[2]) || null); }
    }
    if (row.length) rows.push(row);
  }
  if (!rows.length) throw Error('לא נמצאה טבלה בקובץ');
  return [sheetOf(title, rows)];
}
function readXmlWorkbook(text) {
  const xml = text.replace(/<(\/?)\w+:(?=Workbook|Worksheet|Table|Row|Cell|Data)/g, '<$1');
  return [...xml.matchAll(/<Worksheet\b([^>]*)>([\s\S]*?)<\/Worksheet>/g)].map((s, k) => {
    const rows = [];
    for (const r of s[2].matchAll(/<Row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Row>)/g)) {
      const at = +(r[1].match(/Index="(\d+)"/) || [])[1], cells = [];
      for (const c of (r[2] || '').matchAll(/<Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Cell>)/g)) {
        const col = +(c[1].match(/Index="(\d+)"/) || [])[1], d = (c[2] || '').match(/<Data\b([^>]*)>([\s\S]*?)<\/Data>/);
        if (col > cells.length && col <= MAX_COLS) while (cells.length < col - 1) cells.push({ v: null });
        const v = d ? plainText(d[2]) : null;
        cells.push({ v: d && /Type="Number"/.test(d[1]) ? Number(v) : v });
        for (let k = Math.min(MAX_COLS, +(c[1].match(/MergeAcross="(\d+)"/) || [])[1] || 0); k > 0; k--) cells.push({ v: null });
      }
      rows.push({ n: at || (rows.at(-1)?.n || 0) + 1, cells });
    }
    return { name: plainText((s[1].match(/Name="([^"]*)"/) || [])[1] || '') || 'גיליון ' + (k + 1), rows };
  });
}

// ---------- the old binary Excel (.xls, 97 to 2003) ----------
// The file is a small disk of its own (sectors, an allocation table and a directory) holding one stream of records.
function workbookStream(u) {
  const dv = new DataView(u.buffer, u.byteOffset, u.byteLength), size = 1 << dv.getUint16(30, true), mini = 1 << dv.getUint16(32, true), per = size / 4;
  const END = 0xfffffffa, broken = () => Error('קובץ ה־xls פגום');
  if (size !== 512 && size !== 4096) throw broken();
  const sector = i => { const at = (i + 1) * size; if (at >= u.length) throw broken(); return u.subarray(at, at + size); };
  const ints = part => { const v = new DataView(part.buffer, part.byteOffset, part.byteLength); return Array.from({ length: part.byteLength >> 2 }, (_, i) => v.getUint32(i * 4, true)); };
  const difat = Array.from({ length: 109 }, (_, i) => dv.getUint32(76 + i * 4, true));
  for (let s = dv.getUint32(68, true), n = 0; s < END && n < 1e4; n++) { const list = ints(sector(s)); difat.push(...list.slice(0, per - 1)); s = list[per - 1]; }
  const fat = difat.filter(s => s < END).flatMap(s => ints(sector(s)));
  const chain = (start, table, read) => {
    const parts = [];
    for (let s = start; s < END; s = table[s]) { if (s === undefined || parts.length > table.length) throw broken(); parts.push(read(s)); }
    const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  };
  const dir = chain(dv.getUint32(48, true), fat, sector), dd = new DataView(dir.buffer), entries = [];
  for (let p = 0; p + 128 <= dir.length; p += 128) {
    const len = dd.getUint16(p + 64, true);
    if (len >= 2 && len <= 64) entries.push({ name: new TextDecoder('utf-16le').decode(dir.subarray(p, p + len - 2)), type: dir[p + 66], start: dd.getUint32(p + 116, true), size: dd.getUint32(p + 120, true) });
  }
  if (entries.some(e => e.name === 'EncryptedPackage')) throw Error('הקובץ נעול בסיסמה. צריך לפתוח אותו באקסל ולשמור בלי סיסמה');
  const book = entries.find(e => e.name === 'Workbook') || entries.find(e => e.name === 'Book');
  if (!book) throw Error('לא נמצאו גיליונות בקובץ');
  if (book.size >= dv.getUint32(56, true)) return chain(book.start, fat, sector).subarray(0, book.size);
  const pool = chain(entries.find(e => e.type === 5).start, fat, sector), miniFat = ints(chain(dv.getUint32(60, true), fat, sector));
  return chain(book.start, miniFat, i => pool.subarray(i * mini, (i + 1) * mini)).subarray(0, book.size);
}
export function readXls(u) {
  const s = workbookStream(u), dv = new DataView(s.buffer, s.byteOffset, s.byteLength), recs = [], sheets = [];
  for (let p = 0; p + 4 <= s.length;) { const len = dv.getUint16(p + 2, true); recs.push({ at: p, id: dv.getUint16(p, true), p: p + 4, end: Math.min(s.length, p + 4 + len) }); p += 4 + len; }
  if (!recs.length || recs[0].id !== 0x809 || dv.getUint16(recs[0].p, true) !== 0x600) throw Error('גרסת אקסל ישנה מדי. צריך לפתוח את הקובץ באקסל ולשמור כ־xlsx');
  if (recs.some(r => r.id === 0x2f)) throw Error('הקובץ נעול בסיסמה. צריך לפתוח אותו באקסל ולשמור בלי סיסמה');
  const chars = (p, n, wide) => { let t = ''; for (let i = 0; i < n; i++) t += String.fromCharCode(wide ? dv.getUint16(p + i * 2, true) : s[p + i]); return t; };
  const string = p => chars(p + 3, dv.getUint16(p, true), s[p + 2] & 1);
  // RK: a number squeezed into 30 bits, sometimes in hundredths.
  const rk = p => {
    const raw = dv.getInt32(p, true);
    let v;
    if (raw & 2) v = raw >> 2;
    else { const b = new DataView(new ArrayBuffer(8)); b.setInt32(4, raw & ~3, true); v = b.getFloat64(0, true); }
    return raw & 1 ? v / 100 : v;
  };
  let shared = [], cells = null, waiting = null;
  const put = (r, c, v) => { if (cells && c < MAX_COLS) (cells.get(r) || cells.set(r, []).get(r))[c] = { v }; };
  const names = new Map();
  recs.forEach((r, i) => {
    const p = r.p, row = () => dv.getUint16(p, true), col = () => dv.getUint16(p + 2, true);
    switch (r.id) {
      case 0x85: names.set(dv.getUint32(p, true), { name: chars(p + 8, s[p + 6], s[p + 7] & 1), type: s[p + 5] }); break;
      case 0xfc: { const parts = [r]; for (let k = i + 1; recs[k]?.id === 0x3c; k++) parts.push(recs[k]); shared = sharedStrings(s, dv, parts); break; }
      case 0x809: { const at = names.get(r.at); cells = at && at.type === 0 ? new Map() : null; if (cells) sheets.push({ name: at.name, cells }); break; }
      case 0x0a: cells = null; break;
      case 0xfd: put(row(), col(), shared[dv.getUint32(p + 6, true)] ?? null); break;
      case 0x204: put(row(), col(), string(p + 6)); break;
      case 0x203: put(row(), col(), dv.getFloat64(p + 6, true)); break;
      case 0x27e: put(row(), col(), rk(p + 6)); break;
      case 0xbd: for (let k = p + 4, c = col(); k + 8 <= r.end; k += 6, c++) put(row(), c, rk(k + 2)); break;
      case 0x205: if (!s[p + 7]) put(row(), col(), s[p + 6] === 1); break;
      case 0x06:
        if (dv.getUint16(p + 12, true) !== 0xffff) put(row(), col(), dv.getFloat64(p + 6, true));
        else if (s[p + 6] === 0) waiting = [row(), col()];      // the text comes in the next STRING record
        break;
      case 0x207: if (waiting) put(...waiting, string(p)); waiting = null; break;
    }
  });
  return { sheets: sheets.map(x => ({ name: x.name, rows: [...x.cells].sort((a, b) => a[0] - b[0]).map(([r, c]) => ({ n: r + 1, cells: Array.from(c, v => v || { v: null }) })) })) };
}
// The table of texts may run over several records; a text cut in the middle says again, at the cut, how its letters are kept.
function sharedStrings(s, dv, parts) {
  let k = 0, p = parts[0].p + 8;
  const next = () => { k++; if (!parts[k]) throw Error('קובץ ה־xls פגום'); p = parts[k].p; };
  const room = () => { while (p >= parts[k].end) next(); };
  const skip = n => { while (n > 0) { room(); const step = Math.min(n, parts[k].end - p); p += step; n -= step; } };
  const count = dv.getUint32(parts[0].p + 4, true), out = [];
  for (let i = 0; i < count; i++) {
    room();
    const len = dv.getUint16(p, true), flags = s[p + 2];
    p += 3;
    let wide = flags & 1, runs = 0, ext = 0, text = '';
    if (flags & 8) { runs = dv.getUint16(p, true); p += 2; }
    if (flags & 4) { ext = dv.getUint32(p, true); p += 4; }
    while (text.length < len) {
      if (p >= parts[k].end) { next(); wide = s[p++] & 1; }
      if (wide) { text += String.fromCharCode(dv.getUint16(p, true)); p += 2; } else text += String.fromCharCode(s[p++]);
    }
    skip(runs * 4 + ext);
    out.push(text);
  }
  return out;
}
