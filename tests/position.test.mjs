// Position sizing, ported from ANAV-OLD tests/position.test.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/position.js';
const G = M;
const base={market:'US',account:100000,risk:1,entry:100,stop:5,rr:2,maxPos:100,fee:0,fx:3.5};

test('quantity: the loss at the stop equals the chosen risk, in shekels',()=>{
 const p=M.positionPlan(base);
 // ₪1,000 risk ÷ ($5 per unit × 3.5) = 57.14 → 57 units, rounded down
 assert.equal(p.budget,1000);
 assert.equal(p.stop,95);
 assert.equal(p.qty,57);
 assert.equal(p.limit,'risk');
 assert.ok(Math.abs(p.loss-57*5*3.5)<1e-9);
 assert.ok(p.loss<=p.budget);
 assert.ok(Math.abs(p.target-110)<1e-9);
 assert.ok(Math.abs(p.gain-57*10*3.5)<1e-9);
});
test('fees are paid twice and come out of the risk budget',()=>{
 const p=M.positionPlan({...base,fee:7.5});
 assert.ok(Math.abs(p.fees-2*7.5*3.5)<1e-9);
 assert.equal(p.qty,Math.floor((1000-52.5)/(5*3.5)));
 assert.ok(p.loss<=p.budget+1e-9);
 assert.ok(p.breakeven>100);
 assert.ok(p.ratio<2);
});
test('the position cap wins when the stop is very close',()=>{
 const p=M.positionPlan({...base,stop:0.5,maxPos:25,fx:1,market:'TASE'});
 assert.equal(p.fx,1);                 // shekel market ignores the dollar rate
 assert.equal(p.limit,'cap');
 assert.equal(p.qty,250);              // ₪25,000 ÷ ₪100
 assert.ok(p.lossPct<1);
 assert.ok(Math.abs(p.share-25)<1e-9);
});
test('crypto keeps six decimals; stocks never buy part of a unit',()=>{
 const c=M.positionPlan({...base,market:'CRYPTO',entry:60000,stop:4});
 assert.ok(c.qty>0&&c.qty<1);
 assert.equal(Number(c.qty.toFixed(6)),c.qty);
 assert.ok(c.loss<=c.budget);
 const s=M.positionPlan({...base,entry:60000,stop:4});
 assert.equal(s.qty,0);
 assert.equal(s.limit,'risk');
});
test('v105: fractional shares keep four decimals, only when ticked',()=>{
 const whole=M.positionPlan(base),part=M.positionPlan({...base,fractional:true});
 assert.equal(whole.qty,57);assert.equal(whole.dec,0);assert.equal(whole.frac,false);
 assert.equal(part.qty,57.1428);       // ₪1,000 ÷ ($5 × 3.5) = 57.142857…, down to four decimals
 assert.equal(part.dec,4);assert.equal(part.frac,true);
 assert.ok(part.loss<=part.budget+1e-9);
 const pricey=M.positionPlan({...base,entry:60000,stop:4,fractional:true});
 assert.ok(pricey.qty>0&&pricey.qty<1);   // a share that costs more than the risk can still be bought in part
 assert.equal(Number(pricey.qty.toFixed(4)),pricey.qty);
 assert.equal(M.positionPlan({...base,fractional:'yes'}).qty,57);   // only a real true turns it on
 assert.equal(M.positionPlan({...base,market:'CRYPTO',fractional:false}).dec,6); // crypto is always fractional
});
test('nothing to buy when the fees eat the risk, or the inputs are empty',()=>{
 const f=M.positionPlan({...base,account:1000,risk:.5,fee:7.5});
 assert.equal(f.limit,'fees');assert.equal(f.qty,0);assert.equal(f.loss,0);assert.equal(f.gain,0);
 const e=M.positionPlan({...base,entry:0});
 assert.equal(e.limit,'input');assert.equal(e.qty,0);
 const u=M.positionPlan({...base,market:'nope'});
 assert.equal(u.market,'US');
});
test('formatting: prices keep agorot or cents, small prices more decimals',()=>{
 assert.equal(M.positionPrice(95,'$'),'$95.00');
 assert.equal(M.positionPrice(1234.5,'₪'),'₪1,234.50');
 assert.equal(M.positionPrice(.1234,'$'),'$0.1234');
 assert.equal(M.positionUnits(57),'57 יח׳');
 assert.equal(M.positionUnits(0.012345,''),'0.012345');
 assert.equal(M.positionPct(.25),'0.25%');
 assert.equal(M.positionR(2.5),'2.5R');
});
test('v106: the metrics measure the plan against the rules of thumb',()=>{
 const p=G.positionPlan(base),g=G.positionGuides(p);
 assert.equal(g.risk.tone,'good');                       // 1% of the account, no fees
 assert.ok(Math.abs(g.streak.value-(100-100*Math.pow(1-g.risk.value/100,10)))<1e-9 && g.streak.value>9 && g.streak.value<9.6); // ten stop-outs at about 1%
 assert.equal(g.streak.tone,'good');
 assert.ok(Math.abs(g.winNeeded.value-100/3)<1e-9);       // 2R wins one in three to break even
 assert.equal(g.winNeeded.tone,'good');
 assert.equal(g.ratio.tone,'good');
 assert.equal(G.positionGuides(G.positionPlan({...base,risk:3})).risk.tone,'warn');
 assert.equal(G.positionGuides(G.positionPlan({...base,rr:1})).ratio.tone,'warn');
 const none=G.positionGuides(G.positionPlan({...base,entry:0}));
 assert.equal(none.ratio.value,null);assert.equal(none.winNeeded.value,null);
 assert.equal(G.bandOf(G.sliderBands.position.risk,1)[3],'מקובל');   // a band includes its start
 assert.equal(G.bandOf(G.sliderBands.position.maxPos,100)[2],'warn');
});
test('a dragged line sets the stop or the target in the way it is set now', async () => {
  const { lineValue } = await import('../js/position-view.js'), p = M.positionPlan(base);
  assert.deepEqual(lineValue({ ...base }, p, 'stop', 92), ['stop', 8]);
  assert.deepEqual(lineValue({ ...base, stopBy: 'price' }, p, 'stop', 92), ['stopPrice', 92]);
  assert.deepEqual(lineValue({ ...base }, p, 'target', 115), ['rr', 3]);
  assert.deepEqual(lineValue({ ...base, target: 'pct' }, p, 'target', 115), ['tpPct', 15]);
  assert.deepEqual(lineValue({ ...base, target: 'price' }, p, 'target', 115), ['tpPrice', 115]);
});
