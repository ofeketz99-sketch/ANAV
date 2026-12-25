// Excel export without a library: an .xlsx file is a ZIP of small XML parts. Written here as a STORE ZIP
// (no compression), the same layout as the old app's export. Text goes in as inline strings.

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = i => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

// One worksheet: rows is an array of arrays. A cell is a string, a number, or a typed cell as in the old export:
// {d:'yyyy-mm-dd'} a real date, {n} a number with two decimals, {p} a fraction shown as a percent.
// A sheet with table: true (the investments export) has a bold first row, frozen under it, and even column widths.
const serial = d => (Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5;
function cellXml(v, ref, head) {
  if (v === null || v === undefined || v === '') return '';
  if (head) return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  if (typeof v === 'number') return Number.isFinite(v) ? `<c r="${ref}"><v>${v}</v></c>` : '';
  if (typeof v === 'object') {
    if ('d' in v) return /^\d{4}-\d{2}-\d{2}/.test(v.d || '') ? `<c r="${ref}" s="2"><v>${serial(v.d)}</v></c>` : '';
    if ('n' in v) return Number.isFinite(v.n) ? `<c r="${ref}" s="3"><v>${v.n}</v></c>` : '';
    if ('p' in v) return Number.isFinite(v.p) ? `<c r="${ref}" s="4"><v>${v.p}</v></c>` : '';
  }
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}
export function sheetXml(rows, opts = {}) {
  const table = !!opts.table;
  const body = rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cellXml(v, colName(c) + (r + 1), table && r === 0)).join('')}</row>`).join('');
  const view = table
    ? '<sheetViews><sheetView workbookViewId="0" rightToLeft="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="20" width="15" customWidth="1"/></cols>'
    : '<sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="4" width="20" customWidth="1"/></cols>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${view}<sheetData>${body}</sheetData></worksheet>`;
}

// The whole workbook as the list of [path, text] parts.
export function workbookParts(sheets) {
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const wb = `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((sh, i) => `<sheet name="${esc(sh.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  const links = `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`;
  const types = `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  // Styles, as in the old investments export: 0 plain, 1 bold header on a light fill, 2 date, 3 number with two decimals, 4 percent.
  const styles = `${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCEBE8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;
  const parts = [
    ['[Content_Types].xml', types],
    ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', wb],
    ['xl/_rels/workbook.xml.rels', links],
    ['xl/styles.xml', styles],
  ];
  sheets.forEach((sh, i) => parts.push([`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sh.rows, { table: sh.table })]));
  return parts;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = bytes => { let crc = 0xffffffff; for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 255] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; };

// The ZIP bytes of the parts (STORE method, UTF-8 names).
export function zipBytes(parts) {
  const enc = new TextEncoder();
  const chunks = [], central = [];
  let offset = 0;
  for (const [filename, content] of parts) {
    const name = enc.encode(filename), bytes = enc.encode(content), crc = crc32(bytes);
    const h = new Uint8Array(30 + name.length), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x800, true);
    v.setUint32(14, crc, true); v.setUint32(18, bytes.length, true); v.setUint32(22, bytes.length, true);
    v.setUint16(26, name.length, true); h.set(name, 30);
    chunks.push(h, bytes);
    const cd = new Uint8Array(46 + name.length), d = new DataView(cd.buffer);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true);
    d.setUint32(16, crc, true); d.setUint32(20, bytes.length, true); d.setUint32(24, bytes.length, true);
    d.setUint16(28, name.length, true); d.setUint32(42, offset, true); cd.set(name, 46);
    central.push(cd);
    offset += h.length + bytes.length;
  }
  const cdLength = central.reduce((s, a) => s + a.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true);
  ev.setUint32(12, cdLength, true); ev.setUint32(16, offset, true);
  return new Uint8Array(concatBytes([...chunks, ...central, end]));
}
function concatBytes(arrs) {
  const total = arrs.reduce((s, a) => s + a.length, 0), out = new Uint8Array(total);
  let p = 0; for (const a of arrs) { out.set(a, p); p += a.length; }
  return out;
}

// The download: one sheet per calculator (inputs, results, table), and the notebook.
export function calculatorSheets(store, CALCS, values, compute, { curOf = () => 'ILS', unitIn = (c, v, f) => c.unitOf?.(v, f[6]) ?? f[6] } = {}) {
  const sheets = [];
  for (const [key, c] of Object.entries(CALCS)) {
    const v = values[key] || {};
    const rows = [[c.title], ['נתון', 'ערך', 'יחידה']];
    for (const f of c.fields) if (!c.shows || c.shows(v, f[0], curOf(key))) rows.push([f[1], v[f[0]], unitIn(c, v, f, curOf(key))]);
    rows.push([], ['תוצאה', 'ערך']);
    const res = compute(key, v);
    if (res) {
      for (const [label, val] of res.kpis) rows.push([label, val]);
      if (res.table?.length) {
        rows.push([], res.tableHead ? [res.tableHead[0], res.tableHead[1]] : ['שנה', 'יתרה / ערך בסוף השנה', 'פירוט', 'סכום', ...(res.deposits ? ['הופקד בשנה'] : [])]);
        for (const [y, end, label, val, ...paid] of res.table) rows.push(res.tableHead ? [label, val] : [y, end, label, val, ...paid]);
      }
    }
    sheets.push({ name: c.title.replace('מחשבון ', ''), rows });
  }
  sheets.push({ name: 'פנקס', rows: [['הערות משותפות'], [store.notes || '']] });
  return sheets;
}
export const xlsxOf = sheets => new Blob([zipBytes(workbookParts(sheets))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
