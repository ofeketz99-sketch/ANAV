// Open risk tests, ported from ANAV-OLD tests/open-risk.test.cjs (the wiring checks against the old files are left out).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import { OpenRisk as R } from '../js/open-risk.js';
const plain=v=>JSON.parse(JSON.stringify(v));

// A made-up portfolio: one US position with a stop, one Tel Aviv position with a stop, one without, one with no price.
function calc(quotes,extra=[]){
  const tx=[{id:'d',type:'deposit',date:'2026-01-02',amount:200000,currency:'ILS'},{id:'f',type:'fx',date:'2026-01-03',from:'ILS',amount:37000,rate:3.7},
    {id:'b1',type:'buy',date:'2026-02-01',symbol:'AAA',qty:20,price:180,fee:7.5,fxRate:3.7,tradePlan:{stop:160,target:230}},
    {id:'b2',type:'buy',date:'2026-02-02',symbol:'TTT',qty:100,price:50,fee:7,tradePlan:{stop:45}},
    {id:'b3',type:'buy',date:'2026-02-03',symbol:'NNN',qty:10,price:300,fee:7},...extra];
  const pf=E.normalize({...E.defaults(),instruments:{AAA:{market:'US'},TTT:{market:'TASE'},NNN:{market:'TASE'},QQQ:{market:'US'}},transactions:tx});
  return {pf,c:E.compute(pf,{quotes,fx:{USDILS:{rate:3.5}}},{today:'2026-12-16'})};
}
const fees={US:7.5,TASE:7,CRYPTO:0};

test('the loss at each stop, from the current price, with the fee of the sale, in ₪; the sum and its share of the portfolio',()=>{
  const {c}=calc({AAA:{price:200,asOf:'2026-12-16'},TTT:{price:60,asOf:'2026-12-16'},NNN:{price:310,asOf:'2026-12-16'}});
  const r=R.compute(c,fees);
  const aaa=r.rows.find(x=>x.symbol==='AAA'),ttt=r.rows.find(x=>x.symbol==='TTT');
  assert.ok(Math.abs(aaa.lossIls-(20*(200-160)+7.5)*3.5)<1e-9);   // ₪2,826.25
  assert.ok(Math.abs(ttt.lossIls-(100*(60-45)+7))<1e-9);          // ₪1,507
  assert.equal(aaa.basis,'price');
  assert.ok(Math.abs(r.totalIls-(aaa.lossIls+ttt.lossIls))<1e-9);
  assert.ok(Math.abs(r.pct-100*r.totalIls/(c.totalIls/100))<1e-9);
  assert.deepEqual(plain(r.rows.map(x=>x.symbol)),['AAA','TTT']);  // largest first
});
test('a position without a stop is listed apart and not counted as zero',()=>{
  const {c}=calc({AAA:{price:200},TTT:{price:60},NNN:{price:310}});
  const r=R.compute(c,fees);
  assert.deepEqual(plain(r.noStop.map(x=>x.symbol)),['NNN']);
  assert.equal(r.count,2);
  assert.ok(!r.rows.some(x=>x.symbol==='NNN'));
  assert.equal(r.noStop[0].valueIls,3100);
});
test('no current price: from the average cost, and it says so; under the stop adds nothing more',()=>{
  const {c}=calc({TTT:{price:40},NNN:{price:310}});
  const r=R.compute(c,fees),aaa=r.rows.find(x=>x.symbol==='AAA'),ttt=r.rows.find(x=>x.symbol==='TTT');
  assert.equal(aaa.basis,'cost');
  assert.ok(Math.abs(aaa.ref-(20*180+7.5)/20)<1e-9);
  assert.equal(ttt.below,true);assert.equal(ttt.lossIls,0);
  assert.equal(r.accountIls,null);assert.equal(r.pct,null);    // no value for the portfolio without every price
});
test('no dollar rate: a US position with a stop is not guessed',()=>{
  const {pf}=calc({});
  const c=E.compute(pf,{quotes:{AAA:{price:200},TTT:{price:60},NNN:{price:310}},fx:{}},{today:'2026-12-16'});
  const r=R.compute(c,fees);
  assert.deepEqual(plain(r.unknown.map(x=>[x.symbol,x.why])),[['AAA','fx']]);
  assert.equal(r.count,1);
});
test('the calculator: before and after the new trade, as a share of its account',()=>{
  const w=R.withTrade({totalIls:2000,noStop:[{}],unknown:[]},1000,100000);
  assert.deepEqual(plain(w),{before:2000,after:3000,add:1000,beforePct:2,afterPct:3,noStop:1,unknown:0});
  assert.equal(R.withTrade(null,0,0).afterPct,null);
  assert.equal(R.withTrade({totalIls:500,noStop:[]},-5,1000).after,500);
  const empty=R.compute({holdings:[],trades:[]},fees);
  assert.equal(empty.totalIls,0);assert.equal(empty.count,0);
});
