// Finds the table inside a downloaded sheet and what each column is, by the words of its header and by what is written under
// it. Made for files of any bank, broker or card company, not for one layout: a column that is not certain is left for the
// user to choose, and the choice is kept for the next file of the same form. Pure functions, no DOM.

const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
export const clean = v => String(v ?? '').replace(BIDI, '').replace(/[\s\u00a0]+/g, ' ').trim();
const norm = v => clean(v).replace(/["'״׳`”“’]/g, '').replace(/[\\_:*]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

// ---------- values ----------
/** A number however it is written: "₪ 5,957.41", "(12.5)", "12-", "1.234,56". null when it is not one. */
export function numberOf(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = clean(v).replace(/[₪$€£%\s]|ש["״']?ח|nis|ils|usd|eur/gi, '').replace(/[−–]/g, '-');
  if (!/\d/.test(s)) return null;
  const minus = /^\(.*\)$/.test(s) || /^-|-$/.test(s);
  s = s.replace(/[()+]/g, '').replace(/^-|-$/g, '');
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s) || /^\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^(\d{1,3}(,\d{3})+|\d+)(\.\d*)?$|^\.\d+$/.test(s)) s = s.replace(/,/g, '');
  else return null;
  return minus ? -Number(s) : Number(s);
}
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const iso = (y, m, d) => {
  if (y < 100) y += 2000;
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1990 && y < 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
/** A date as yyyy-mm-dd, or null. The day comes before the month unless `monthFirst`. */
export function dateOf(v, monthFirst = false) {
  if (typeof v === 'number') return v > 32874 && v < 73051 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10) : null;
  const s = clean(v).replace(/[,T ]+\d{1,2}:\d{2}.*$/, '');
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return iso(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/))) return monthFirst ? iso(+m[3], +m[1], +m[2]) : iso(+m[3], +m[2], +m[1]);
  if ((m = s.match(/^(\d{1,2})[- ]([a-z]{3})[a-z]*[- ,]+(\d{2}|\d{4})$/i)) && MONTHS[m[2].toLowerCase()]) return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  if ((m = s.match(/^([a-z]{3})[a-z]*[- ](\d{1,2})[- ,]+(\d{2}|\d{4})$/i)) && MONTHS[m[1].toLowerCase()]) return iso(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return null;
}
/** How a whole column writes its dates: month first only when some date can be read no other way, and none contradicts it. */
export function dateReader(values) {
  let day = false, month = false;
  for (const v of values) {
    const m = typeof v === 'string' && clean(v).match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ]\d{2,4}/);
    if (m) { if (+m[1] > 12) day = true; if (+m[2] > 12) month = true; }
  }
  return v => dateOf(v, month && !day);
}
/** A currency as USD, ILS, or the text itself in capitals; '' when nothing is written. */
export function currencyOf(v) {
  const s = clean(v);
  if (!s) return '';
  if (/₪|ש["״']{0,2}ח|שקל|^(nis|ils)$/i.test(s)) return 'ILS';
  if (/^(us)?\$$|דולר(?!.*(קנד|אוסטר))|^usd$/i.test(s)) return 'USD';
  return s.toUpperCase();
}

// ---------- what a column may be ----------
// is: the whole header; has: part of it. Of two roles that fit, the whole header wins.
const DATE = 'date', NUM = 'number', TEXT = 'text';
export const ROLES = {
  activity: {
    date: { label: 'תאריך', type: DATE, is: /^(תאריך( (ה?(פעולה|עסקה|ביצוע|תנועה)))?|יום( עסקים)?|(trade |transaction |activity |run )?date( ?\/ ?time)?)$/, has: /תאריך|trade date/, not: /ערך|סליקה|settle|value/ },
    action: { label: 'סוג פעולה', type: TEXT, is: /^((סוג |תיאור |מהות )?ה?(פעולה|תנועה)|סוג ה?(עסקה|הוראה)|קניה מכירה|קניה ?\/ ?מכירה|action|side|(transaction |activity |trade )?type|buy ?\/ ?sell)$/, has: /סוג.*(פעולה|תנועה|עסקה)|transaction type/ },
    name: { label: 'שם הנייר', type: TEXT, is: /^(שם( ה)?(נייר|ני?ע|מכשיר)( הערך)?|שם נייר ערך|שם|נייר( ערך)?|תיאור|פרטים|security( name)?|name|description|instrument)$/, has: /שם.*(נייר|ני?ע|מניה)|description/ },
    symbol: { label: 'סימול', type: TEXT, is: /^(סימול|סימבול|טיקר|symbol|ticker)$/, has: /סימול|סימבול|symbol|ticker/ },
    number: { label: 'מספר נייר', is: /^(מספר|מס) ?(ה)?(נייר|ני?ע)( ערך)?$|^isin$|^security (id|no)$/, has: /(מספר|מס).*(נייר|ני?ע)|isin/ },
    qty: { label: 'כמות', type: NUM, is: /^(כמות|יחידות|ע\.?נ\.?|ערך נקוב|quantity|qty|shares|units)$/, has: /כמות|ערך נקוב|quantity/, not: /יתר|נוכחי|balance/ },
    price: { label: 'מחיר', type: NUM, is: /^((שער|מחיר)( ה?(ביצוע|עסקה|פעולה|ממוצע))?|(t\. |trade |execution |avg )?price)$/, has: /שער|מחיר|price/, not: /דולר|המרה|חליפין|מטח|יציג|^c\.|close|סגירה/ },
    fee: { label: 'עמלה', type: NUM, is: /^(עמל(ה|ת|ות)( ה?(פעולה|ביצוע|קניה|מכירה))?|(comm|commission|fees?)( ?\/ ?fee| & fees)?( \(?usd\)?)?)$/, has: /עמל|commission|comm\/fee|fees?\b/, not: /מינימום|אחוז|%/ },
    ils: { label: 'סכום בשקלים', type: NUM, is: /^(תמורה|סכום|שווי)( ה?פעולה)?( נטו)? ?\(?(ב?שקלים|ב?שח|ב?₪)\)?$/, has: /(תמורה|סכום|זיכוי ?\/ ?חיוב).*(שקל|שח|₪)/, not: /יתרה/ },
    fx: { label: 'סכום במט״ח', type: NUM, is: /^(תמורה|סכום|שווי)( ה?פעולה)?( נטו)? ?\(?(ב?מט ?ח|ב?דולר(ים)?|ב?\$|ב?מטבע( ה?(עסקה|מקור))?)\)?$/, has: /(תמורה|סכום).*(מט ?ח|דולר|\$|מטבע)/, not: /יתרה/ },
    amount: { label: 'סכום', type: NUM, is: /^(תמורה|סכום( ה?(פעולה|עסקה|תנועה))?|תמורה נטו|נטו|(net )?(amount|proceeds|cash)( \(?usd\)?)?|total)$/, has: /תמורה|סכום|amount|proceeds/, not: /יתרה|מס\b|ברוטו/ },
    currency: { label: 'מטבע', type: TEXT, is: /^(מטבע( ה?(עסקה|מסחר|פעולה))?|סוג מטבע|currency|ccy)$/, has: /^מטבע|currency/ },
    balance: { label: 'יתרה בשקלים', type: NUM, is: /^יתרה (שקלית|ב?שקלים|בשח|ב?₪)$/, has: /יתרה.*(שקל|שח|₪)/ },
  },
  card: {
    date: { label: 'תאריך העסקה', type: DATE, is: /^(תאריך( ה?(רכישה|עסקה|קניה|פעולה))?|(transaction |purchase )?date)$/, has: /תאריך.*(רכיש|עסק|קני)|transaction date/, not: /חיוב|ערך/ },
    name: { label: 'בית עסק', type: TEXT, is: /^((שם )?ה?בית ה?עסק|שם ה?(עסק|ספק)|תיאור( ה?(עסקה|פעולה))?|merchant( name)?|description|business)$/, has: /בית.?ה?עסק|merchant|description|תיאור/ },
    charge: { label: 'סכום החיוב', type: NUM, is: /^(סכום ה?חיוב( ?\(?(ב?שח|ב?₪|ב?שקלים)\)?)?|סכום לחיוב|סכום בשקלים|סכום בשח|(charged? |billing )amount|amount)$/, has: /(סכום|חיוב).*(חיוב|שח|₪|שקל)|charge.*amount/, not: /מטבע|תאריך|מקור|^סכום ה?עסקה/ },
    orig: { label: 'סכום העסקה', type: NUM, is: /^(סכום( ה?(עסקה|קניה|רכישה|מקורי|מקור))?( מקורי)?|(original |transaction )amount)$/, has: /סכום.*(עסק|מקור|רכיש)|original amount/ },
    chargeCur: { label: 'מטבע החיוב', type: TEXT, is: /^(מטבע ה?חיוב|billing currency)$/, has: /מטבע.*חיוב/ },
    origCur: { label: 'מטבע העסקה', type: TEXT, is: /^(מטבע( ה?(עסקה|מקור|מקורי))?|(original |transaction )?currency)$/, has: /מטבע|currency/, not: /סכום|שער/ },
    chargedOn: { label: 'תאריך החיוב', type: DATE, is: /^((תאריך|מועד|יום) ה?חיוב|חיוב בחשבון הבנק|(posting|billing|charge) date)$/, has: /(תאריך|מועד).*חיוב|חיוב בחשבון|posting date/ },
    card: { label: 'כרטיס', is: /^((מספר |מס )?ה?כרטיס( אשראי)?|כרטיס|4 ספרות אחרונות( של ה?כרטיס.*)?|card( number| no)?)$/, has: /4 ספרות|(מספר|מס).*כרטיס|card n/ },
    voucher: { label: 'מספר שובר', is: /^((מספר|מס) ?(ה)?(שובר|אסמכתא)|אסמכתא|שובר|reference)$/, has: /שובר|אסמכתא/ },
    details: { label: 'פירוט נוסף', type: TEXT, is: /^(פירוט( נוסף)?|הערות|פרטים( נוספים)?|notes?)$/, has: /הערות|פירוט|פרטים/ },
    sort: { label: 'סוג עסקה', type: TEXT, is: /^(סוג ה?(עסקה|חיוב)|transaction type)$/, has: /סוג.*עסקה/ },
  },
};
/** The roles without which a table cannot be read; each entry is a list of roles, any one of which is enough. */
const NEED = {
  card: () => [['date'], ['name'], ['charge', 'orig']],
  activity: c => [['date'], ['name', 'symbol'], ...(c.qty !== undefined && c.price !== undefined ? [] : [['ils', 'fx', 'amount']]), ...(c.qty !== undefined ? [] : [['action', 'ils', 'fx', 'amount']])],
};
export const missingRoles = (kind, col) => NEED[kind](col).filter(any => any.every(r => col[r] === undefined));

const filled = v => v !== null && v !== undefined && clean(v) !== '';
const FITS = { [DATE]: v => dateOf(v) !== null || dateOf(v, true) !== null, [NUM]: v => numberOf(v) !== null, [TEXT]: v => typeof v !== 'number' };
function headerScore(role, head) {
  if (!head || (role.not?.test(head) && !role.is.test(head))) return 0;
  return role.is.test(head) ? 10 : role.has?.test(head) ? 6 : 0;
}
/** Which column holds each role: { role: column }. Best fits first, and no column twice. */
export function assign(kind, heads, body) {
  // Remarks under a table are one or two cells wide, and say nothing about its columns.
  const wide = body.filter(r => r.filter(filled).length >= 3), fits = [], rows = (wide.length ? wide : body).slice(0, 200);
  heads.forEach((h, i) => {
    const vals = rows.map(r => r[i]).filter(filled);
    for (const [name, role] of Object.entries(ROLES[kind])) {
      const score = headerScore(role, h);
      if (score && (!vals.length || !role.type || vals.filter(FITS[role.type]).length >= vals.length * .6)) fits.push({ i, name, score: vals.length ? score : score - 5 });
    }
  });
  const col = {}, used = new Set();
  for (const f of fits.sort((a, b) => b.score - a.score || a.i - b.i)) if (col[f.name] === undefined && !used.has(f.i)) { col[f.name] = f.i; used.add(f.i); }
  return col;
}

const valuesOf = sheet => sheet.rows.map(r => Array.from(r.cells, c => c?.v ?? null));
const isHead = (row, kind) => {
  const cells = row.filter(filled);
  if (cells.length < 3 || cells.some(v => typeof v === 'number' || numberOf(v) !== null || dateOf(v))) return false;
  const known = new Set();
  for (const h of row.map(norm)) for (const [name, role] of Object.entries(ROLES[kind])) if (headerScore(role, h)) known.add(name);
  return known.size >= 3 && known.has('date');
};
export const formOf = (kind, heads, width) => kind + '|' + (heads.some(Boolean) ? heads.join('|') : 'ללא כותרת ' + width);

/**
 * The tables of one sheet: [{ heads, titles, body: [{ n, v }], col, missing, form, before }]. `kept` holds what the user chose
 * for earlier files, by form. A sheet without a header that is understood gives its longest run of dated rows, to be matched by hand.
 */
export function findTables(sheet, kind, kept = {}) {
  const rows = valuesOf(sheet), at = rows.map((r, i) => (isHead(r, kind) ? i : -1)).filter(i => i >= 0), out = [];
  const make = (h, from, to, start) => {
    const body = rows.slice(from, to).map((v, i) => ({ n: sheet.rows[from + i].n, v })).filter(r => r.v.some(filled));
    const width = Math.max(0, ...body.map(r => r.v.length)), titles = h === null ? [] : rows[h].map(clean);
    const heads = Array.from({ length: Math.max(width, titles.length) }, (_, i) => norm(titles[i]));
    const form = formOf(kind, heads, width), mine = Object.hasOwn(kept, form) ? kept[form] : null;
    const col = mine ? Object.fromEntries(Object.entries(mine).filter(([r, i]) => ROLES[kind][r] && Number.isInteger(i) && i < heads.length)) : assign(kind, heads, body.map(r => r.v));
    return { heads, titles, body, col, form, missing: missingRoles(kind, col), before: rows.slice(start, h ?? from).map(r => r.filter(filled).map(clean).join(' ')).filter(Boolean) };
  };
  at.forEach((h, k) => {
    const t = make(h, h + 1, at[k + 1] ?? rows.length, k ? at[k - 1] + 1 : 0);
    if (t.body.length) out.push(t);
  });
  if (out.length) return out;
  // No header: the column that has the most dates marks the rows of the table, and the row above them may be its header.
  const width = Math.max(0, ...rows.map(r => r.length));
  let best = null;
  for (let c = 0; c < width; c++) { const hit = rows.map((r, i) => (FITS.date(r[c]) ? i : -1)).filter(i => i >= 0); if (hit.length > (best?.length || 1)) best = hit; }
  if (!best || rows[best[0]].filter(filled).length < 3) return [];
  const above = best[0] - 1, isTitle = above >= 0 && rows[above].filter(filled).length >= 3 && rows[above].every(v => typeof v !== 'number');
  const t = make(isTitle ? above : null, best[0], best.at(-1) + 1, 0);
  // With a header that is not understood, or none, nothing is taken for granted: the user looks before anything is read.
  if (Object.hasOwn(kept, t.form)) return [t];
  // Only a first suggestion: dates, then words, then sums.
  const offer = (roles, fits, cols) => {
    if (roles.some(r => t.col[r] !== undefined)) return;
    const c = cols.find(i => !Object.values(t.col).includes(i) && t.body.every(r => !filled(r.v[i]) || fits(r.v[i])) && t.body.some(r => filled(r.v[i])));
    if (c !== undefined) t.col[roles[0]] = c;
  };
  const cols = t.heads.map((_, i) => i);
  offer(['date'], FITS.date, cols);
  offer(['name'], v => FITS.text(v) && numberOf(v) === null && !FITS.date(v), cols);
  if (kind === 'card') offer(['charge', 'orig'], FITS.number, cols.toReversed());
  return [{ ...t, unsure: true, missing: missingRoles(kind, t.col) }];
}
