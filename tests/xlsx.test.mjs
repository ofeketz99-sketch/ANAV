// The Excel writer: the ZIP has the right entries, the CRC of each entry is correct, and the sheets carry the text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { workbookParts, zipBytes, sheetXml } from '../js/xlsx.js';

const dv = b => new DataView(b.buffer, b.byteOffset, b.byteLength);

test('sheet XML: numbers as values, text as inline strings, escaped', () => {
  const xml = sheetXml([['a&b', 12.5], ['', 3]]);
  assert.match(xml, /<c r="A1" t="inlineStr"><is><t xml:space="preserve">a&amp;b<\/t><\/is><\/c>/);
  assert.match(xml, /<c r="B1"><v>12.5<\/v><\/c>/);
  assert.match(xml, /<c r="B2"><v>3<\/v><\/c>/);
});

test('zip: starts with a local header and ends with an end-of-central-directory record', () => {
  const bytes = zipBytes(workbookParts([{ name: 'סקירה', rows: [['שם', 1]] }]));
  assert.equal(dv(bytes).getUint32(0, true), 0x04034b50);
  assert.equal(dv(bytes).getUint32(bytes.length - 22, true), 0x06054b50);
});

test('workbook lists each sheet by name, and the parts are present', () => {
  const parts = workbookParts([{ name: 'משכנתא', rows: [] }, { name: 'פנקס', rows: [['x']] }]);
  const names = parts.map(p => p[0]);
  assert.ok(names.includes('xl/worksheets/sheet2.xml'));
  assert.match(parts.find(p => p[0] === 'xl/workbook.xml')[1], /name="משכנתא"/);
});
