// Excel export without a library: an .xlsx file is a ZIP of small XML parts. Written here as a STORE ZIP
// (no compression), the same layout as the old app's export. Text goes in as inline strings.

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = i => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

// One worksheet: rows is an array of arrays (strings or numbers). Right-to-left view, as in the old export.
export function sheetXml(rows) {
  const body = rows.map((row, r) => {
    const cells = row.map((v, c) => {
      const ref = colName(c) + (r + 1);
      if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"><v>${v}</v></c>`;
      if (v === null || v === undefined || v === '') return '';
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    }).join('');
    return `<row r="${r + 1}">${cells}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols><col min="1" max="1" width="34" customWidth="1"/><col min="2" max="4" width="20" customWidth="1"/></cols><sheetData>${body}</sheetData></worksheet>`;
}

// The whole workbook as the list of [path, text] parts.
export function workbookParts(sheets) {
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const wb = `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${sheets.map((sh, i) => `<sheet name="${esc(sh.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  const links = `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`;
  const types = `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const styles = `${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>`;
  const parts = [
    ['[Content_Types].xml', types],
    ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', wb],
    ['xl/_rels/workbook.xml.rels', links],
    ['xl/styles.xml', styles],
  ];
  sheets.forEach((sh, i) => parts.push([`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sh.rows)]));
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
export function exportWorkbook(store, CALCS, values, compute) {
  const sheets = [];
  for (const [key, c] of Object.entries(CALCS)) {
    const v = values[key] || {};
    const rows = [[c.title], ['נתון', 'ערך', 'יחידה']];
    for (const [name, label, , , , , unit] of c.fields) rows.push([label, v[name], unit]);
    rows.push([], ['תוצאה', 'ערך']);
    const res = compute(key, v);
    if (res) {
      for (const [label, val] of res.kpis) rows.push([label, val]);
      if (res.table?.length) {
        rows.push([], res.tableHead ? [res.tableHead[0], res.tableHead[1]] : ['שנה', 'יתרה / ערך בסוף השנה', 'פירוט', 'סכום']);
        for (const [y, end, label, val] of res.table) rows.push(res.tableHead ? [label, val] : [y, end, label, val]);
      }
    }
    sheets.push({ name: c.title.replace('מחשבון ', ''), rows });
  }
  sheets.push({ name: 'פנקס', rows: [['הערות משותפות'], [store.notes || '']] });
  return zipBytes(workbookParts(sheets));
}
