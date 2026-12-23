// Ported from ANAV-OLD tests/period.test.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PeriodFilter as P } from '../js/period.js';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
const plain=x=>JSON.parse(JSON.stringify(x));
const T='2026-06-15';
const tx=(id,type,date,symbol,qty,price,fee=1)=>({id,type,date,symbol,qty,price,fee});
const state=E.normalize({instruments:{AAA:{market:'US'},BBB:{market:'US'}},transactions:[
  tx('1','buy','2024-11-01','AAA',10,100),tx('2','sell','2025-02-01','AAA',10,120),
  tx('3','buy','2025-03-01','BBB',10,50),tx('4','sell','2025-12-20','BBB',4,60),tx('5','sell','2026-01-10','BBB',6,40),
  tx('6','buy','2025-05-01','AAA',5,100),
  {id:'7',type:'deposit',date:'2024-10-01',currency:'ILS',amount:1000},{id:'8',type:'deposit',date:'2025-06-01',currency:'ILS',amount:500}],
  snapshots:[{date:'2024-12-30',value:1100},{date:'2025-07-01',value:1700},{date:'2025-12-30',value:1800},{date:'2026-02-01',value:1750}]});
const calc=E.compute(state,{},{today:T});

test('period keys: year, range, dates, and anything else means all',()=>{
  assert.deepEqual(plain(P.parse('y2025',T)),{key:'y2025',all:false,from:'2025-01-01',to:'2025-12-31',label:'2025',current:false,custom:false});
  const r=P.parse('y2024-2026',T);assert.equal(r.label,'24–26');assert.equal(r.from,'2024-01-01');assert.equal(r.current,true);
  const d=P.parse('d2025-09-30:2025-03-01',T);assert.equal(d.from,'2025-03-01');assert.equal(d.to,'2025-09-30');assert.equal(d.custom,true);
  for(const k of ['all','',undefined,'y2026-2024','d2025-13-01:2025-01-01','<b>'])assert.equal(P.parse(k,T).all,true,String(k));
});
test('years offered: from the first record, at least three, newest first; ranges end at the current year',()=>{
  assert.deepEqual(plain(P.years(state,T)),[2026,2025,2024]);
  assert.deepEqual(plain(P.years({transactions:[],snapshots:[]},T)),[2026,2025,2024]);
  assert.deepEqual(plain(P.ranges([2026,2025,2024])),['y2025-2026','y2024-2026']);
});
test('a closed trade belongs to the year it closed; an open one to the years it was held',()=>{
  const ids=k=>P.slice(calc,state,P.parse(k,T),E).trades.map(t=>t.symbol+t.startDate.slice(0,4)+t.status[0]).sort();
  assert.deepEqual(plain(ids('y2024')),[]);
  assert.deepEqual(plain(ids('y2025')),['AAA2024c','AAA2025o']);
  assert.deepEqual(plain(ids('y2026')),['AAA2025o','BBB2025c']);
});
test('legs, fees and actions follow their own dates, and the years add up to everything',()=>{
  const S=k=>P.slice(calc,state,P.parse(k,T),E);
  assert.deepEqual([S('y2025').legs.length,S('y2026').legs.length,S('all').legs.length],[2,1,3]);
  const fees=['y2024','y2025','y2026'].reduce((a,k)=>a+S(k).summary.byCurrency.USD.fees,0);
  assert.equal(fees,calc.summary.byCurrency.USD.fees);
  const net=['y2024','y2025','y2026'].reduce((a,k)=>a+S(k).summary.byCurrency.USD.net,0);
  assert.equal(net,calc.summary.byCurrency.USD.net);
  assert.equal(S('y2024').summary.winRate,null);
  // A period that covers everything gives the same figures as no period at all.
  const full=S('y2024-2026').summary;
  for(const k of ['trades','open','closed','legs','legWins','legLosses','legWinRate','winRate','avgDaysClosed','symbols'])assert.equal(full[k],calc.summary[k],k);
  assert.deepEqual(plain(full.byCurrency),plain(calc.summary.byCurrency));
});
test('broker result of a period is measured from the last record before it',()=>{
  const b=P.broker(calc.performance.rows,P.parse('y2025',T));
  assert.equal(b.base.date,'2024-12-30');assert.equal(b.rows.length,2);
  assert.equal(b.netDeposits,50000);          // the 500 deposited in June
  assert.equal(b.profit,20000);               // 1800 − 1100 − 500
  const all=['y2024','y2025','y2026'].reduce((a,k)=>a+P.broker(calc.performance.rows,P.parse(k,T)).profit,0);
  assert.equal(all,calc.performance.rows.at(-1).profit);
  assert.equal(P.broker(calc.performance.rows,P.parse('y2023',T)).last,null);
});
test('end of a past period: quantities from the ledger, closing prices and dollar rate of that day',()=>{
  const hist={AAA:{source:'x',bars:[['2025-05-01',100,100,100,100],['2025-12-31',90,90,90,90]]},BBB:{source:'x',bars:[['2025-12-01',50,50,50,50]]},USDILS:{source:'ecb',bars:[['2025-12-31',3,3,3,3]]}};
  const m=P.marketAt(state,hist,'2025-12-31',E);
  assert.equal(m.quotes.AAA.price,90);assert.equal(m.fx.USDILS.rate,3);
  assert.equal(m.quotes.BBB,undefined,'a close from 30 days earlier is not used');
  const c=E.compute(P.upTo(state,'2025-12-31'),m,{today:'2025-12-31'});
  assert.deepEqual(plain(c.holdings.map(h=>[h.symbol,h.qty,h.value]).sort()),[['AAA',5,45000],['BBB',6,null]]);
  assert.equal(c.totalIls,null,'a missing price leaves the total empty, not partial');
});

test('the last days up to today: a month, 3 months, half a year, a year',()=>{
  const m=plain(P.parse('r30',T));assert.equal(m.to,T);assert.equal(m.current,true);assert.equal(m.label,'חודש');assert.equal(m.rel,true);
  assert.equal(m.from,new Date(Date.parse(T+'T00:00:00Z')-30*864e5).toISOString().slice(0,10));
  assert.equal(P.parse('r365',T).label,'שנה');assert.equal(P.parse('r7',T).all,true,'only the four known lengths');
});
