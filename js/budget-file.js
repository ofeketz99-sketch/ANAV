// The file of the budget alone, in the format of ANAV-OLD (scripts/src/97-budget-file.js): downloaded and restored by hand.
// What keeps itself up to date in a folder is the file of the whole site (site-file.js).
import { FileError } from './folder-file.js';

const FORMAT = 'anav-budget-backup';
export const BudgetFile = {
  FORMAT, FileError,
  parse(text) {
    let d = null; try { d = JSON.parse(text); } catch (_) { throw new FileError('bad'); }
    if (!d || d.format !== FORMAT || !d.budget || typeof d.budget !== 'object' || Array.isArray(d.budget)) throw new FileError('bad');
    if (d.version > 1 || d.budget.schema > 1) throw new FileError('newer');
    return d.budget;
  },
  text: (budget, now) => JSON.stringify({ format: FORMAT, version: 1, exportedAt: now.toISOString(), budget }, null, 1),
};
