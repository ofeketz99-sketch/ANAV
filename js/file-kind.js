// What a chosen file is: a card's statement or something for the investments. Both readers look at it, and the one that
// understands it takes it. When both do, or neither, the answer is '' and the user is asked (import-files.js). No DOM.
import { BudgetEngine } from './budget-engine.js';
import { BudgetImport } from './budget-import.js';
import { PortfolioEngine as E } from './portfolio-engine.js';
import { planTrades } from './trade-import.js';
import { findTables } from './columns.js';

const READ = new Set(['new', 'dup', 'conflict', 'need']);
const attempt = f => { try { return f(); } catch (_) { return false; } };

/** file: { name, sheets } as readFile gives it. Returns 'charges', 'trades' or ''. */
export function kindOfFile(file, store = {}, market = {}) {
  const sheets = BudgetImport.tables(file.sheets), maps = store.importMaps || {};
  if (attempt(() => BudgetImport.statement(sheets))) return 'charges';
  // A quantity and a price are trades, also when the rows have something in them that has to be corrected.
  if (file.sheets.some(s => findTables(s, 'activity', maps).some(t => !t.unsure && t.col.qty !== undefined && t.col.price !== undefined))) return 'trades';
  const charges = attempt(() => { const p = BudgetImport.plan([{ name: file.name, sheets }], BudgetEngine.normalize(store.budget || null), maps); return p.statements.length > 0 || !!p.history; });
  const trades = attempt(() => planTrades(E.normalize(store.portfolio || null), [file], market, { maps }).sheets.some(s => s.kind && s.rows.some(r => READ.has(r.status))));
  return charges === trades ? '' : charges ? 'charges' : 'trades';
}
