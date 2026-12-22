// The growth of a trading account, ported from ANAV-OLD tests/growth.test.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GrowthMath as G } from '../js/growth-math.js';
const base=G.clean({});

test('v149: doubling with 5% a trade on 25% of the account: 56 trades compounding, 80 with a fixed position',()=>{
 assert.equal(base.start,10000);assert.equal(base.target,20000);
 const c=G.run(base,'compound'),f=G.run(base,'fixed');
 assert.equal(c.reached,Math.ceil(Math.log(2)/Math.log(1.0125)));assert.equal(c.reached,56);
 assert.equal(f.reached,80);   // 10,000 / (10,000 × 25% × 5%) — exact, not 81 from a rounding error
 assert.ok(Math.abs(c.rows[0].close-10125)<1e-9);
});

test('v149: the target can be reached in a fixed number of trades instead',()=>{
 const p={...base,mode:'fixed',trades:30};
 const P=G.plan(p);assert.equal(P.H,30);
 assert.ok(Math.abs(P.list[0].path.final-10000*Math.pow(1.0125,30))<1e-6);
 assert.ok(Math.abs(P.list[1].path.final-(10000+30*125))<1e-6);
});

test('v149: the risk at the stop is size × stop; a maximum risk gives the size back, never above 100%',()=>{
 assert.equal(G.sizing(base).risk,0.5);
 const r=G.sizing({...base,sizeBy:'risk',risk:1,stop:2});assert.equal(r.size,50);assert.equal(r.capped,false);
 const big=G.sizing({...base,sizeBy:'risk',risk:5,stop:2});assert.equal(big.size,100);assert.equal(big.capped,true);
});

test('v149: the quality of a trade: risk-reward, expectancy and the win rate that breaks even',()=>{
 const q=G.quality({...base,win:55});
 assert.equal(q.rr,2.5);
 assert.ok(Math.abs(q.expR-(0.55*2.5-0.45))<1e-12);
 assert.ok(Math.abs(q.perPos-(0.55*5-0.45*2))<1e-12);
 assert.ok(Math.abs(q.breakeven-2/7*100)<1e-12);
});

test('v149: tax at each trade is slower than tax at the end; both slower than none',()=>{
 const none=G.run(base).reached,trade=G.run({...base,taxMode:'trade'}).reached,end=G.run({...base,taxMode:'end'}).reached;
 assert.equal(trade,Math.ceil(Math.log(2)/Math.log(1+0.0125*0.75)));   // 75
 // at the end, the goal is net of the tax still owed: B − 25%·(B − 10,000) ≥ 20,000
 assert.equal(end,Math.ceil(Math.log((20000-2500)/0.75/10000)/Math.log(1.0125)));    // 69: B ≥ 23,333
 assert.ok(none<end&&end<trade);
});

test('v149: tax at each trade carries a loss forward against the next gains',()=>{
 const p={...base,win:50,taxMode:'trade',gain:2,stop:4};   // every expected trade loses
 const r=G.run(p,'compound',{horizon:20});
 assert.equal(r.taxes,0);assert.ok(r.final<10000);
});

test('v149: costs per side: a fixed amount twice, or a % of the position twice, plus slippage',()=>{
 const usd=G.run({...base,fee:5},'compound',{horizon:1}).rows[0],pct=G.run({...base,feeType:'pct',fee:0.1,slip:0.05},'compound',{horizon:1}).rows[0];
 assert.equal(usd.cost,10);
 assert.ok(Math.abs(pct.cost-2500*(0.002+0.001))<1e-9);
});

test('v149: money in every month, after `perMonth` trades; a withdrawal never takes the account below zero',()=>{
 const r=G.run({...base,monthly:500,perMonth:10},'compound',{horizon:20});
 assert.equal(r.rows[9].dep,500);assert.equal(r.rows[8].dep,0);assert.equal(r.deposits,1000);
 const out=G.run({...base,start:1000,monthly:-5000,perMonth:1},'compound',{horizon:3});
 assert.equal(out.final,0);assert.equal(out.ruined,true);
});

test('v149: a plan that cannot get there says so and stops',()=>{
 const r=G.run({...base,win:20});
 assert.equal(r.reached,null);assert.ok(r.stuck);assert.ok(r.rows.length<=200);
});

test('v149: comparisons: method, return per trade, size and profile; each line stops at the goal',()=>{
 assert.equal(G.series({...base,compare:'method'}).map(s=>s.method).join(),'compound,fixed');
 assert.equal(G.series({...base,compare:'gain'}).length,3);
 assert.equal(G.series({...base,compare:'size',sizes:[10,25,50]}).map(s=>G.sizing(s.p).size).join(),'10,25,50');
 assert.equal(G.series({...base,compare:'profile'})[1].p.size,25);
 const P=G.plan({...base,compare:'method'});
 assert.equal(P.H,80);assert.equal(P.list[0].path.rows.length,56);assert.equal(P.list[1].path.rows.length,80);
});

test('v149: recovery after a fall, and a run of losses at the start',()=>{
 assert.equal(G.recovery(20),25);assert.equal(G.recovery(50),100);
 const s=G.streak(base,3);
 assert.ok(Math.abs(s.balance-10000*Math.pow(1-0.005,3))<1e-6);
 assert.ok(s.back>0);
});

test('v149: Monte Carlo: the same seed draws the same paths; percentiles in order',()=>{
 const p={...base,win:55,runs:200,seed:42};
 const a=G.monteCarlo(p,'compound',100),b=G.monteCarlo(p,'compound',100),c=G.monteCarlo({...p,seed:43},'compound',100);
 assert.deepEqual(a.p50,b.p50);assert.notDeepEqual(a.p50,c.p50);
 for(let i=0;i<=100;i++)assert.ok(a.p10[i]<=a.p50[i]&&a.p50[i]<=a.p90[i]);
 assert.equal(a.p10[0],10000);assert.ok(a.reach>=0&&a.reach<=100);
 const sure=G.monteCarlo({...base,runs:100},'compound',60);assert.equal(sure.reach,100);assert.equal(sure.medianTrades,56);
});

test('v149: stored and shared numbers are cleaned; a link writes only what differs and reads back the same',()=>{
 const c=G.clean({start:-5,gain:'7',win:150,mode:'nope',gains:[1,2],trades:12.6});
 assert.equal(c.start,100);assert.equal(c.gain,7);assert.equal(c.win,100);assert.equal(c.mode,'solve');assert.deepEqual([...c.gains],[3,5,8]);assert.equal(c.trades,13);
 assert.equal(G.encode(base),'tool=growth');
 const p={...base,gain:4,compare:'gain',gains:[2,4,6],showPassive:false,taxMode:'end'};
 const s=G.encode(p);assert.match(s,/^tool=growth&/);
 assert.equal(JSON.stringify(G.decode(s)),JSON.stringify(G.clean(p)));
 assert.equal(G.decode('a=1'),null);
});

test('v149: the table as CSV, with a BOM for Excel and one line a trade',()=>{
 const r=G.run(base),csv=G.csv(r,base);
 assert.ok(csv.startsWith('\ufeffעסקה,'));assert.equal(csv.split('\r\n').length,57);
});

