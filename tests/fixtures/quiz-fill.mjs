// Fills the questionnaire as a person does: one question after the other, only what is asked. pick(question) gives the answer.
import { ALL } from '../../js/quiz-data.js';
import { look } from '../../js/quiz-score.js';
const end = way => q => { const o = q.opts.filter(x => x[2] !== null).sort((a, b) => way * (a[2] - b[2]))[0]; return o && (q.multi ? [o[0]] : o[0]); };
export const best = end(-1), worst = end(1);
export function fill(pick, start = {}) {
  const a = { ...start };
  for (const q of ALL) { if (q.id in a || !look(a).asked.includes(q)) continue; const v = q.weight ? pick(q) : undefined; if (v !== undefined) a[q.id] = v; }
  return a;
}
/** With the questions without a weight that a limit depends on, so there is a score. */
export const full = (pick, start = {}) => fill(pick, { q3: '0', q4: '0', q8: 'no', q71: ['none'], ...start });
