// Writes netlify/sec-numbers.mjs: the SEC's number of every company in the American market, for the report days (/api/market?reports=).
// The SEC does not give the list to the cloud the site runs in, so it is taken here. Run it when a new company is missing: node tools/sec-numbers.mjs
import { writeFileSync } from 'node:fs';
import { readNumbers } from '../netlify/functions/market.mjs';

const r = await fetch('https://www.sec.gov/files/company_tickers.json', { headers: { 'user-agent': 'market-training-app/1.0' } });
if (!r.ok) throw new Error('HTTP ' + r.status);
const list = [...readNumbers(await r.text())].sort(([a], [b]) => (a < b ? -1 : 1));
if (list.length < 5000) throw new Error('only ' + list.length);
writeFileSync(new URL('../netlify/sec-numbers.mjs', import.meta.url), `// Written by tools/sec-numbers.mjs. A symbol and its number at the SEC, a pair on a line.\nexport default \`${list.map(p => p.join(' ')).join('\n')}\`;\n`);
console.log(list.length + ' companies');
