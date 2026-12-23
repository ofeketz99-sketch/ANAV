// Ported from ANAV-OLD tests/home.test.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PortfolioEngine as E } from '../js/portfolio-engine.js';
import { DailyPerformance as D } from '../js/daily-performance.js';
import { BudgetEngine as B } from '../js/budget-engine.js';
import { PeriodFilter as P } from '../js/period.js';
import { HomeData as H } from '../js/home-data.js';
// Home page figures. Every symbol, shop, date and amount is made up.
const plain=x=>JSON.parse(JSON.stringify(x)),TODAY='2026-10-24';
let id=0;
const buy=(date,symbol,qty,price,o={})=>({id:'t'+(++id),type:'buy',date,symbol,qty,price,fee:0,...o}),sell=(date,symbol,qty,price)=>({...buy(date,symbol,qty,price),type:'sell'}),dep=(date,amount)=>({id:'t'+(++id),type:'deposit',date,amount,currency:'ILS'});
const pfOf=(transactions,snapshots=[])=>E.normalize({...E.defaults(),instruments:{AAA:{market:'TASE',currency:'ILS'},BBB:{market:'TASE',currency:'ILS'},USA:{market:'US',currency:'USD'}},transactions,snapshots});
const mkOf=(q,rate)=>({quotes:Object.fromEntries(Object.entries(q).map(([s,price])=>[s,{price,asOf:TODAY,source:'manual'}])),fx:rate?{USDILS:{rate,asOf:TODAY,source:'manual'}}:{}});
const run=(pf,mk)=>E.compute(pf,mk,{today:TODAY});

// ---- investments ----
const snaps=[['2025-12-30',1000],['2026-03-01',1250],['2026-10-20',1500]].map(([date,value],i)=>({id:'s'+i,date,value}));
test('broker records: the same return and profit as the performance screen, per period',()=>{
  const pf=pfOf([dep('2025-06-01',900),dep('2026-02-01',100)],snaps),calc=run(pf,mkOf({})),get=key=>H.invest({calc,daily:{rows:[]},source:'broker',key,today:TODAY});
  const all=get('all');assert.equal(all.twr,calc.performance.twr);assert.equal(all.value,150000);assert.equal(all.deposits,100000);assert.equal(all.profit,50000);assert.equal(all.series.length,3);
  const y=get('year');assert.equal(y.from,'2025-12-30','measured from the last record before the year');assert.equal(y.profit,40000);assert.ok(Math.abs(y.twr-((1150/1000)*(1500/1250)-1)*100)<1e-9);assert.equal(y.series.length,3);
  const m=get('month');assert.equal(m.series.length,2);assert.equal(m.profit,25000);
  const none=H.invest({calc:run(pfOf([dep('2026-01-01',5)],[]),mkOf({})),daily:{rows:[]},source:'broker',key:'year',today:TODAY});
  assert.deepEqual([none.twr,none.value,none.profit,none.series.length],[null,null,null,0],'nothing known is null, not 0');
});
test('computed days: deposits are not profit, and a day with an unknown flow leaves deposits unknown',()=>{
  const pf=pfOf([dep('2026-01-01',1000),buy('2026-01-02','AAA',10,100),dep('2026-10-02',500)]);
  const bars=[['2026-01-02',0,0,0,100],['2026-09-30',0,0,0,120],['2026-10-05',0,0,0,132]],hist={AAA:{bars}};
  const daily=D.compute(pf,hist,{today:TODAY}),calc=run(pf,mkOf({AAA:132})),y=H.invest({calc,daily,source:'computed',key:'month',today:TODAY});
  assert.equal(y.value,182000);assert.equal(y.deposits,150000);assert.equal(y.from,'2026-09-30');assert.equal(y.profit,12000);assert.ok(Math.abs(y.twr-10)<1e-9);
  const broken={rows:daily.rows.map((r,i)=>i===1?{...r,flow:null}:r)},b=H.invest({calc,daily:broken,source:'computed',key:'all',today:TODAY});
  assert.equal(b.deposits,null);assert.equal(b.profit,null);assert.equal(b.value,182000);
});
test('movers: worth now − worth before − bought + sold; a missing price is named, not counted as zero',()=>{
  const pf=pfOf([buy('2025-05-01','AAA',10,100),buy('2026-02-01','AAA',5,120,{fee:10}),sell('2026-03-01','AAA',3,150),buy('2026-01-05','BBB',10,50),sell('2026-04-01','BBB',10,40),buy('2026-01-06','USA',2,100)]);
  const calc=run(pf,mkOf({AAA:140,USA:130},3.5)),before=E.compute(P.upTo(pf,'2025-12-31'),mkOf({AAA:110}),{today:'2025-12-31'});
  const y=H.movers({calc,before,state:pf,key:'year',today:TODAY,E}),by=Object.fromEntries(y.list.map(x=>[x.symbol,x.ils]));
  assert.equal(by.AAA,(12*140-10*110-(5*120+10)+3*150)*100);assert.equal(by.BBB,-10000);assert.equal(by.USA,Math.round(6000*3.5));
  const all=H.movers({calc,before:null,state:pf,key:'all',today:TODAY,E});assert.equal(all.list.find(x=>x.symbol==='AAA').ils,(12*140-1000-610+450)*100);
  const gap=H.movers({calc:run(pf,mkOf({USA:130})),before:null,state:pf,key:'all',today:TODAY,E});
  assert.deepEqual(plain(gap.unknown).sort(),['AAA','USA']);assert.equal(gap.list.some(x=>x.symbol==='USA'),false,'no dollar rate');
  const many=pfOf([...'ABCDEFGH'].map((c,i)=>buy('2026-01-05',c+'X',1,100))),mk=mkOf(Object.fromEntries([...'ABCDEFGH'].map((c,i)=>[c+'X',i<5?110+i:90-i])),3.5);
  for(const c of 'ABCDEFGH')many.instruments[c+'X']={...many.instruments[c+'X'],market:'TASE',currency:'ILS'};
  const l=H.movers({calc:run(E.normalize(many),mk),before:null,state:E.normalize(many),key:'all',today:TODAY,E}).list;assert.equal(l.length,5);assert.equal(l.filter(x=>x.ils<0).length,2);
});
test('benchmark: in shekels only when the dollar rate of both days is known',()=>{
  const bars=[['2026-01-02',0,0,0,100],['2026-10-20',0,0,0,110]],fx=[['2026-01-02',0,0,0,4],['2026-10-20',0,0,0,3.6]];
  assert.deepEqual(plain(H.benchmark(bars,null,'2026-01-03','2026-10-22')),{pct:(1.1-1)*100,cur:'USD'});
  const i=H.benchmark(bars,fx,'2026-01-03','2026-10-22');assert.equal(i.cur,'ILS');assert.ok(Math.abs(i.pct+1)<1e-9);
  assert.equal(H.benchmark(bars,fx,'2025-01-03','2026-10-22'),null);assert.equal(H.benchmark([],fx,'2026-01-03','2026-10-22'),null);assert.equal(H.benchmark(bars,fx,'2026-10-20','2026-10-21'),null);
});

// ---- budget ----
const row=(name,ils,date,o={})=>({date,name,cents:Math.round(ils*100),orig:ils,origCur:'₪',voucher:'',inst:null,credit:false,standing:false,abroad:false,online:false,discount:'',chargedOn:null,...o});
function month(st,period,rows,o={}){
  const next=B.addStatement(st,{period,card:o.card||'0000',issuer:'x',final:o.final!==false,asOf:o.asOf||'',chargeDate:o.charge||'',sections:{pending:[],immediate:o.immediate||[],regular:rows}},{}).state;
  return next;
}
const FOOD='סופר לדוגמה',EAT='פיצה לדוגמה';
const base=()=>{let s=B.normalize(null);for(const [k,f,e] of [['2026-07',1000,600],['2026-08',1200,800],['2026-09',1100,700]])s=month(s,k,[row(FOOD,f,k+'-05'),row(EAT,e,k+'-20')],{charge:B.shift(k,1)+'-10',asOf:B.shift(k,1)+'-11'});return s;};
test('a whole month is compared with whole months; the change by category adds up to the change of the total',()=>{
  const b=H.budget(month(base(),'2026-10',[row(FOOD,900,'2026-10-05'),row(EAT,400,'2026-10-20')],{asOf:'2026-11-11'}),'2026-11-15');
  assert.equal(b.whole,true);assert.equal(b.n,3);assert.equal(b.base,180000);assert.equal(b.diff,-50000);assert.equal(b.forecast,null);assert.equal(Math.round(b.change),-28);
  assert.equal(b.changes.reduce((a,c)=>a+c.diff,0),b.diff);assert.deepEqual(plain(b.changes.map(c=>[c.name,c.diff])),[['אוכל בחוץ',-30000],[B.FOOD,-20000]]);
  assert.match(H.sentence(b,c=>'₪'+c/100),/₪500 פחות מול חודש רגיל, בעיקר ב"אוכל בחוץ" וב/);
  assert.equal(b.left,400000-130000);assert.equal(b.perDay,null);assert.equal(b.streak,4);
});
test('a month in progress is compared with the same day of earlier months, and forecast from them',()=>{
  const b=H.budget(month(base(),'2026-10',[row(FOOD,550,'2026-10-04')],{final:false,asOf:'2026-10-10'}),'2026-10-10');
  assert.equal(b.whole,false);assert.equal(b.base,110000,'only what was bought by the 10th');assert.equal(Math.round(b.change),-50);
  assert.equal(b.forecast,90000);assert.equal(b.days,22);assert.equal(b.perDay,(400000-55000)/22);assert.equal(b.streak,3,'a month in progress is not counted yet');
  assert.equal(H.back('2026-03-31',1),'2026-02-28');assert.equal(H.back('2026-01-15',2),'2025-11-15');
});
test('months that are not whole do not enter the average; a missing month ends the row of good months',()=>{
  let s=base();s=month(s,'2026-06',[row(FOOD,90,'2026-06-02')],{final:false,asOf:'2026-06-03'});
  const b=H.budget(month(s,'2026-10',[row(FOOD,900,'2026-10-05')],{asOf:'2026-11-11'}),'2026-11-15');assert.equal(b.n,3);assert.equal(b.months.find(m=>m.key==='2026-06').whole,false);
  let g=base();delete g.months['2026-08'];assert.equal(H.budget(g,'2026-10-15').streak,1);
  const over=month(base(),'2026-10',[row(FOOD,5000,'2026-10-05')],{asOf:'2026-11-11'});const o=H.budget(over,'2026-11-15');assert.equal(o.streak,0);assert.ok(o.left<0);
  assert.equal(H.budget(B.normalize(null),TODAY),null);
  const first=H.budget(month(B.normalize(null),'2026-10',[row(FOOD,10,'2026-10-05')],{asOf:'2026-11-11'}),'2026-11-15');assert.deepEqual([first.base,first.change,first.n,first.changes.length],[null,null,0,0]);assert.equal(H.sentence(first,String),'');
});
test('the next charge is what the bank takes: regular charges of the card, whatever my share is',()=>{
  let s=month(base(),'2026-10',[row(FOOD,300,'2026-10-05'),row(EAT,200,'2026-10-06')],{final:false,asOf:'2026-10-24',charge:'2026-11-10',immediate:[row('קיוסק דמיון',50,'2026-10-07')]});
  s.months['2026-10'].rows[0].share=.5;
  assert.deepEqual(plain(H.nextCharge(s,TODAY)),{date:'2026-11-10',sum:50000,final:false});
  const two=month(s,'2026-10',[row(FOOD,70,'2026-10-05')],{card:'1111',charge:'2026-11-10'});assert.equal(H.nextCharge(two,TODAY).sum,57000);
  assert.equal(H.nextCharge(s,'2026-11-11'),null);
});
test('instalments to come, by month; past months and excluded charges are left out',()=>{
  const s=month(base(),'2026-10',[row('רהיט דמיון',100,'2026-08-01',{inst:{n:2,of:5}}),row('מכשיר דמיון',40,'2026-09-01',{inst:{n:1,of:2}}),row('לא שלי',70,'2026-09-01',{inst:{n:1,of:9}})],{asOf:'2026-11-11'});
  s.months['2026-10'].rows.find(r=>r.name==='לא שלי').share=0;
  const d=H.commitments(s,'2026-10',TODAY);assert.deepEqual(plain(d.months),[{key:'2026-11',sum:14000},{key:'2026-12',sum:10000},{key:'2027-01',sum:10000}]);assert.equal(d.total,34000);
  assert.equal(H.commitments(s,'2026-10','2026-12-03').total,20000);
});
test('what needs attention, and where each item leads',()=>{
  const pf=pfOf([buy('2026-01-05','AAA',1,10)]),calc=run(pf,mkOf({})),mk=mkOf({});
  let s=month(base(),'2026-10',[row('חנות לא מוכרת',50,'2026-10-03'),row('NETFLIX',60,'2026-10-04',{standing:true})],{final:false,asOf:'2026-10-24',charge:'2026-11-10'});
  s=month(s,'2026-09',[row(FOOD,1100,'2026-09-05'),row('NETFLIX',50,'2026-09-04',{standing:true})],{asOf:'2026-10-11'});delete s.months['2026-08'];
  const t=H.todo({budget:s,calc,mk,file:{state:'missing'},today:'2026-12-01',now:Date.parse('2026-12-01')}),text=t.map(x=>x.text).join('|');
  assert.match(t[0].text,/תיקייה/);assert.equal(t[0].bad,true);
  assert.match(text,/חיוב אחד ממתין לסיווג/);assert.equal(t.find(x=>/ממתין/.test(x.text)).go.filter,'review');assert.equal(t.find(x=>/ממתין/.test(x.text)).go.month,'2026-10');
  assert.match(text,/חסר קובץ: אוגוסט 26(?!,)/,'November is not out before 10/12');assert.match(text,/אוקטובר 26 הורד לפני/);assert.match(text,/"NETFLIX" התייקר/);assert.match(text,/חסר מחיר לנייר אחד/);
  assert.match(H.todo({budget:s,calc:null,mk,file:null,today:'2026-12-10',now:0}).map(x=>x.text).join('|'),/נובמבר 26/);
  assert.match(H.todo({budget:B.normalize(null),calc:null,mk,file:null,today:TODAY,now:0})[0].text,/עדיין לא יובא/);
  assert.equal(H.todo({budget:base(),calc:null,mk,file:{state:'ok'},today:'2026-10-05',now:0}).length,0);
});
test('badges: one count for the tabs and the home table, each item counted once in its area',()=>{
  const pf=pfOf([buy('2026-01-05','AAA',1,10)]),calc=run(pf,mkOf({})),mk=mkOf({});
  let s=month(base(),'2026-10',[row('חנות לא מוכרת',50,'2026-10-03'),row('NETFLIX',60,'2026-10-04',{standing:true})],{final:false,asOf:'2026-10-24',charge:'2026-11-10'});
  s=month(s,'2026-09',[row(FOOD,1100,'2026-09-05'),row('NETFLIX',50,'2026-09-04',{standing:true})],{asOf:'2026-10-11'});delete s.months['2026-08'];
  const o={budget:s,calc,mk,file:{state:'missing'},today:'2026-12-01',now:Date.parse('2026-12-01')},a=H.attention(o);
  assert.deepEqual(plain(a.items),plain(H.todo(o)).map((x,i)=>({...x,tab:a.items[i].tab})),'the home table is the same list');
  const waiting=Object.values(s.months).flatMap(m=>m.rows).filter(r=>r.share!==0&&!r.ok).length;
  assert.equal(a.tabs.budget.charges,waiting);assert.equal(a.tabs.budget.month,s.months['2026-10'].rows.filter(r=>r.share!==0&&!r.ok).length);
  assert.equal(a.tabs.budget.fixed,1,'NETFLIX went up');assert.ok(a.tabs.budget.months>=2,'a gap and a month taken before it was final');
  assert.equal(a.fileBad,true);assert.equal(a.area.budget.bad,true);
  assert.equal(a.area.budget.n,a.tabs.budget.charges+a.tabs.budget.fixed+a.tabs.budget.months+a.tabs.budget.cards+1,'the month tab is not counted twice');
  assert.equal(a.tabs.invest.holdings,1);assert.equal(a.area.invest.n,a.tabs.invest.log+a.tabs.invest.holdings);
  const ex=JSON.parse(JSON.stringify(s));for(const m of Object.values(ex.months))for(const r of m.rows)if(!r.ok)r.share=0;
  assert.equal(H.attention({...o,budget:ex,file:{state:'ok'}}).tabs.budget.charges,0,'charges that are not included wait for nothing');
  assert.equal(H.attention({budget:base(),calc:null,mk,file:{state:'ok'},today:'2026-10-05',now:0}).area.budget.n,0);
});
test('forecast by category: today plus what usually still comes after this day',()=>{
  let s=B.normalize(null);
  for(const k of ['2026-08','2026-09'])s=month(s,k,[row('קפה דמיון',100,k+'-05'),row('קפה דמיון',300,k+'-25')],{charge:B.shift(k,1)+'-10',asOf:B.shift(k,1)+'-11'});
  s=month(s,'2026-10',[row('קפה דמיון',150,'2026-10-04')],{final:false,asOf:'2026-10-10',charge:'2026-11-10'});
  const b=H.budget(s,'2026-10-10'),id=s.months['2026-10'].rows[0].cat;
  assert.equal(b.catForecast[id],(150+300)*100,'150 so far, and 300 usually comes after the 10th');
  assert.deepEqual(plain(H.budget(month(s,'2026-10',[],{asOf:'2026-11-11'}),'2026-11-20').catForecast),{},'nothing for a whole month');
});

test('the cards of the home: a saved order is cleaned, and no hole is left beside a half card',async()=>{
  const {CARDS,layoutOf,placed,moved}=await import('../js/home-layout.js'),ids=CARDS.map(c=>c[0]);
  assert.deepEqual(layoutOf(undefined),{order:ids,off:[]});
  assert.deepEqual(layoutOf({order:['chart','x','chart','invest'],off:['todo','y']}).off,['todo']);
  const l=layoutOf({order:['chart','x','chart','invest']});assert.equal(l.order.length,ids.length);assert.equal(l.order[0],'chart');
  const show=(order,off=[])=>placed({order,off}).map(c=>c.id+(c.wide?'!':'')).join(' ');
  assert.equal(show(ids),'invest budget todo! chart! movers changes');
  assert.equal(show(ids,['budget']),'invest! todo! chart! movers changes');
  assert.equal(show(moved(ids,'changes','todo')),'invest budget changes! todo! chart! movers!');
  assert.equal(show(ids,ids),'');
  assert.deepEqual(moved(ids,'invest','changes').at(-1),'invest');
});

test('the home takes the broker\'s records while they keep up, and the computed days once the records stopped',()=>{
  const day=d=>({date:d,value:1});
  assert.equal(H.sourceOf([],[day('2026-05-01')]),'computed');
  assert.equal(H.sourceOf([day('2026-05-01')],[]),'broker');
  assert.equal(H.sourceOf([day('2026-04-20')],[day('2026-05-01')]),'broker');
  assert.equal(H.sourceOf([day('2026-02-01')],[day('2026-05-01'),{date:'2026-05-02',value:null}]),'computed');
});
