// Credit-card charges from any company's file, found by the words of the header (columns.js). The Isracard statement keeps its
// own exact reader (budget-import.js); this one is for every other form, and gives statements in the same shape.
// What a file does not say (the month, the card) is asked in the preview and never guessed silently. No DOM.
import { BudgetEngine as B } from './budget-engine.js';
import { clean, numberOf, dateOf, dateReader, currencyOf, findTables } from './columns.js';

const ISSUERS = [['ישראכרט', /ישראכרט|isracard/i], ['אמריקן אקספרס', /אמריקן אקספרס|american express|amex/i], ['מקס', /(^|[^א-ת])מקס([^א-ת]|$)|לאומי קארד|\bmax\b/i], ['כאל', /(^|[^א-ת])כאל([^א-ת]|$)|ויזה כאל|cal-online|\bcal\b/i], ['דיינרס', /דיינרס|diners/i]];
const TOTAL = /סה["״']{0,2}כ|סך הכו?ל|^total/i;

/** The billing month told in the text around the table or in the file's name, as yyyy-mm; '' when it is not told. */
function billingMonth(text, last) {
  const near = (m, y) => (m < 1 || m > 12 ? '' : (y ? (y < 100 ? 2000 + y : y) : +last.slice(0, 4) + (m < +last.slice(5, 7) ? 1 : 0)) + '-' + String(m).padStart(2, '0'));
  let m = text.match(/(?:לחיוב|חיוב|מועד|תאריך ה?חיוב)[^\d\n]{0,12}(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2}))?(?!\d)/);
  if (m) return near(+m[2], +m[3] || 0);
  m = text.match(new RegExp('(?:^|[^א-ת])(' + B.MONTHS.join('|') + ')\\s+(\\d{4})'));
  return m ? near(B.MONTHS.indexOf(m[1]) + 1, +m[2]) : '';
}
function monthOfName(file) {
  const near = (m, y) => (m < 1 || m > 12 ? '' : y + '-' + String(m).padStart(2, '0'));
  let m = file.match(/(?:^|\D)(\d{1,2})[_.-](20\d{2})(?!\d)/);
  if (m) return near(+m[1], +m[2]);
  m = file.match(/(?:^|\D)(20\d{2})[_.-](\d{1,2})(?!\d)/);
  return m ? near(+m[2], +m[1]) : '';
}
const most = list => { const n = new Map(); for (const x of list) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
const cardIn = (text, file) => (text.match(/(?:כרטיס|מסתיי?ם|ספרות|ויזה|מסטרקארד|visa|mastercard|card)[^\d\n]{0,25}(?:[\dxX*]{4}[- ]?){0,3}(\d{4})(?!\d)/i) || text.match(/[-*xX]\s?(\d{4})(?![\d/.])/) || file.match(/^(\d{4})[_ -](?=\d{1,2}[_ .-])/) || [])[1] || '';

// The title nearest to the table says which charges it holds; a line that is not a title is passed over.
function sectionOf(lines) {
  for (const l of lines.toReversed()) {
    if (/טרם נקלט|בתהליך|ממתינ|pending/i.test(l)) return 'pending';
    if (/מחוץ למועד|מיידי/.test(l)) return 'immediate';
    if (/עסקאות|חיובים|transactions/i.test(l)) return 'regular';
  }
  return 'regular';
}
function readTable(t, sheet) {
  const c = t.col, at = (r, k) => (c[k] === undefined ? null : r.v[c[k]] ?? null), problems = [], rows = [];
  const day = dateReader(t.body.map(r => at(r, 'date'))), billed = dateReader(t.body.map(r => at(r, 'chargedOn')));
  const head = k => (c[k] === undefined ? '' : t.titles[c[k]] || '');
  const inShekels = /₪|ש["״']{0,2}ח|שקל/.test(head('charge'));
  let declared = null, sec = sectionOf(t.before.slice(-3));
  for (const r of t.body) {
    const where = 'שורה ' + r.n, date = day(at(r, 'date')), name = clean(at(r, 'name'));
    if (!date) {
      if (r.v.some(v => typeof v === 'string' && TOTAL.test(clean(v)))) declared = numberOf(at(r, 'charge') ?? at(r, 'orig')) ?? r.v.map(numberOf).filter(v => v !== null).at(-1) ?? null;
      else if (clean(at(r, 'date')) && name) problems.push(where + ': תאריך לא מזוהה');
      else { const one = r.v.map(clean).filter(Boolean).join(' '); if (/טרם נקלט|בתהליך|ממתינ/.test(one)) sec = 'pending'; else if (/מחוץ למועד|חיוב מיידי/.test(one)) sec = 'immediate'; }
      continue;
    }
    if (!name) continue;
    const own = numberOf(at(r, 'charge')), orig = numberOf(at(r, 'orig')), amount = own ?? orig;
    if (amount === null) { problems.push(where + ': סכום לא מזוהה'); continue; }
    const origCur = clean(at(r, 'origCur')) || '₪', from = own === null ? 'orig' : 'charge';
    const cur = currencyOf(at(r, from + 'Cur')) || (from === 'charge' && inShekels ? 'ILS' : currencyOf(String(at(r, from) ?? '').replace(/[\d.,\s\-()]/g, ''))) || (from === 'orig' ? currencyOf(origCur) : 'ILS');
    if (cur !== 'ILS') { problems.push(where + ': חיוב ב־' + cur + ' לא נכלל'); continue; }
    const text = [at(r, 'details'), at(r, 'sort')].map(v => String(v ?? '').split(/[\r\n]+/).map(clean).filter(Boolean).join(' · ')).filter(Boolean).join(' · '), inst = text.match(/(?:תשלום )?(\d+) (?:מתוך|מ-?) ?(\d+)/);
    rows.push({ sec: sec === 'regular' && /חיוב מיידי/.test(text) ? 'immediate' : sec, cardNo: (clean(at(r, 'card')).match(/(\d{4})$/) || [])[1] || '', billed: billed(at(r, 'chargedOn')), date, name, cents: B.cents(amount), orig, origCur: currencyOf(origCur) === 'ILS' ? '₪' : origCur, voucher: clean(at(r, 'voucher')),
      inst: inst ? { n: +inst[1], of: +inst[2] } : null, credit: /קרדיט/.test(text), standing: /הוראת קבע/.test(text), abroad: /בחו["״']?ל/.test(text) || currencyOf(origCur) !== 'ILS', online: /אתר חו/.test(text), discount: (text.match(/הנחה ₪?\s*([\d.,]+)/) || [])[1] || '' });
  }
  // Some files write a purchase as money going out.
  const flipped = rows.length > 1 && rows.filter(r => r.cents < 0).length > rows.length * .8;
  if (flipped) for (const r of rows) r.cents = -r.cents;
  return { rows, problems, sheet, declared: declared === null ? null : B.cents(flipped ? -declared : declared), sum: rows.reduce((a, r) => a + r.cents, 0) };
}

/**
 * sheets: [{ name, rows, nums }] as BudgetImport.open gives them; kept: columns chosen by hand, by form.
 * Returns { list: statements (one for each month and card), maps: tables whose columns the user has to choose }.
 */
export function cardStatements(sheets, file = '', kept = {}) {
  const maps = [], parts = [];
  let told = file.replace(/\.[^.]+$/, '');
  for (const sh of sheets) {
    const sheet = { name: sh.name, rows: sh.rows.map((r, i) => ({ n: sh.nums?.[i] ?? i + 1, cells: r.map(v => ({ v })) })) }, tables = findTables(sheet, 'card', kept);
    // A broker's movements also have dates, names and sums.
    if (findTables(sheet, 'activity').some(t => !t.unsure && t.col.qty !== undefined && t.col.price !== undefined)) throw Error('נראה כמו קובץ של ברוקר. מייבאים אותו בהשקעות');
    told += '\n' + sh.name + '\n' + (tables[0]?.before.slice(-15).join('\n') || '');
    for (const t of tables) {
      if (t.missing.length || t.unsure) { if (!maps.some(m => m.t.form === t.form)) maps.push({ file, sheet: sh.name, t }); }
      else parts.push(readTable(t, sh.name));
    }
  }
  const all = parts.flatMap(p => p.rows);
  if (!all.length) return { list: [], maps };
  const last = all.map(r => r.date).sort().at(-1), text = told, stated = billingMonth(text, last), month = stated || monthOfName(file), card = cardIn(text, file);
  const issuer = ISSUERS.find(([, re]) => re.test(text))?.[0] || 'כרטיס אשראי';
  // Charges of the card's billing day belong to the month before it; a charge taken on another day, to the month it was made.
  const dayOf = most(all.filter(r => r.billed).map(r => r.billed.slice(8)));
  const usual = most(all.map(r => r.date.slice(0, 7))), groups = new Map();
  for (const { cardNo, billed, sec, ...r } of all) {
    const period = stated ? B.shift(stated, -1) : billed ? (billed.slice(8) === dayOf ? B.shift(billed.slice(0, 7), -1) : r.date.slice(0, 7)) : month ? B.shift(month, -1) : usual;
    const no = cardNo || card, key = period + '|' + no;
    if (!groups.has(key)) groups.set(key, { issuer, card: no || 'ללא מספר', month: B.shift(period, 1), period, chargeDate: '', final: true, asOf: '', declared: null, sections: { pending: [], regular: [], immediate: [] }, totals: {}, matches: null, problems: [], generic: true, ask: { month: !billed && !month, card: !no } });
    const g = groups.get(key);
    if (billed && billed.slice(8) === dayOf) g.chargeDate = billed;
    g.sections[sec].push({ ...r, chargedOn: billed });
  }
  const list = [...groups.values()], sums = parts.filter(p => p.declared !== null && !p.rows.some(r => r.sec === 'pending'));
  for (const g of list) for (const k of Object.keys(g.sections)) g.totals[k] = g.sections[k].reduce((a, r) => a + r.cents, 0);
  list[0].problems = parts.flatMap(p => p.problems);
  // The printed total belongs to a table, which may hold several months: every statement of the file carries the answer.
  if (sums.length) { const ok = sums.every(p => p.declared === p.sum); for (const g of list) { g.matches = ok; if (list.length === 1) g.declared = sums.reduce((a, p) => a + p.declared, 0) / 100; } }
  return { list, maps };
}
