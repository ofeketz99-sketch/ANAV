// The cash-flow ribbon of the budget calculator: income on the right, where it goes on the left, the free rest at the end.
// Pure: it returns HTML and does no storage or events. Ported from ANAV-OLD scripts/src/64-budget-charts.js (layout unchanged).
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function budgetFlowChart(items, income, money) {
  const chosen = items
    .map(([title, value], i) => ({ title: String(title), value: Math.max(0, Number(value) || 0), i }))
    .filter(e => e.value > 0);
  const committed = chosen.reduce((sum, e) => sum + e.value, 0);
  const surplus = Math.max(0, income - committed);
  const shortfall = Math.max(0, committed - income);
  if (surplus > 0) chosen.push({ title: 'יתרה פנויה', value: surplus, i: chosen.length });
  const overall = Math.max(1, committed, income);
  const palette = ['#97836c', '#b29978', '#81927b', '#c0ab90', '#ab8176', '#72867f', '#c5ba9f', '#91a486'];
  let sourceY = 21;
  let destinationY = 21;
  const spacing = 5.5;
  const totalHeight = 154;
  const available = Math.max(60, totalHeight - spacing * Math.max(0, chosen.length - 1));
  const parts = chosen.map((item, i) => {
    const thick = Math.max(1.1, (item.value / overall) * available);
    const sy = sourceY;
    const dy = destinationY;
    sourceY += thick;
    destinationY += thick + spacing;
    const fill = palette[i % palette.length];
    const title = esc(item.title);
    const value = money(item.value);
    const path = 'M 507 ' + sy + ' C 380 ' + sy + ' 278 ' + dy + ' 157 ' + dy +
      ' L 157 ' + (dy + thick) + ' C 278 ' + (dy + thick) + ' 380 ' + (sy + thick) + ' 507 ' + (sy + thick) + ' Z';
    return '<g class="budget-flow-band" data-tip="' + title + ': ' + esc(value) + '">' +
      '<path d="' + path + '" fill="' + fill + '" opacity=".8"/>' +
      '<rect x="147" y="' + dy + '" width="10" height="' + thick + '" rx="1.5" fill="' + fill + '"/></g>';
  }).join('');
  const legend = chosen.map((item, i) =>
    '<div class="flow-legend-item"><i style="background:' + palette[i % palette.length] + '"></i><span>' +
    esc(item.title) + '</span><strong>' + money(item.value) + '</strong></div>'
  ).join('');
  return '<div class="budget-flow">' +
    '<div class="budget-flow-head"><strong>הכנסה: ' + money(income) + '</strong><span>' +
    (shortfall ? 'חריגה מההכנסה: ' + money(shortfall) : 'יתרה פנויה: ' + money(surplus)) + '</span></div>' +
    '<svg viewBox="0 0 620 195" class="budget-flow-svg" role="img" aria-label="זרימת הכנסה להוצאות, חיסכון ויתרה פנויה" preserveAspectRatio="xMidYMid meet">' +
    '<text x="550" y="17" text-anchor="middle" font-size="12" fill="var(--ink-3)">הכנסה</text>' +
    '<text x="120" y="17" text-anchor="middle" font-size="12" fill="var(--ink-3)">חלוקה</text>' +
    parts + '<rect x="507" y="21" width="16" height="' + Math.max(1, sourceY - 21) + '" rx="3" fill="var(--accent)"/>' +
    '</svg><div class="flow-legend">' + legend + '</div></div>';
}
