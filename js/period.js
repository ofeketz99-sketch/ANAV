// PeriodFilter: from ANAV-OLD 97-period.js, the logic unchanged.
import { DailyPerformance } from './daily-performance.js';
import { TradeAnalysis } from './trade-analysis.js';


// Reference periods for the investment screens: all, one year, a range of years, or two dates. Pure, no DOM.
// Keys (also what is stored): 'all', 'y2026', 'y2024-2026', 'd2025-03-01:2025-09-30', and (v102) the last days up to today:
// 'r30', 'r91', 'r182', 'r365' (a month, 3 months, half a year, a year).
const REL={r30:'חודש',r91:'3 חודשים',r182:'חצי שנה',r365:'שנה'};
// Which records belong to a period:
//   closed trade → the period in which it closed (that is when its result became final);
//   open trade   → every period that overlaps the time it has been held;
//   leg (sale), action, deposit, broker record, day → its own date;
//   holdings and cash → their state at the end of the period.
export const PeriodFilter=(()=>{
  const okDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&!Number.isNaN(Date.parse(s+'T00:00:00Z'));
  const dmy=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(2,4);
  const yy=y=>String(y).slice(2);
  function parse(key,today){
    const all={key:'all',all:true,from:'',to:'9999-12-31',label:'הכול',current:true};
    let m=/^y(\d{4})(?:-(\d{4}))?$/.exec(key||''),from,to,label;
    if(REL[key]&&okDate(today)){const d=new Date(Date.parse(today+'T00:00:00Z')-(+key.slice(1))*864e5).toISOString().slice(0,10);return {key,all:false,from:d,to:today,label:REL[key],current:true,custom:false,rel:true};}
    if(m){const a=+m[1],b=+(m[2]||m[1]);if(b<a)return all;from=a+'-01-01';to=b+'-12-31';label=a===b?String(a):yy(a)+'–'+yy(b);}
    else if((m=/^d([\d-]{10}):([\d-]{10})$/.exec(key||''))&&okDate(m[1])&&okDate(m[2])){from=m[1]<m[2]?m[1]:m[2];to=m[1]<m[2]?m[2]:m[1];label=dmy(from)+'–'+dmy(to);}
    else return all;
    return {key,all:false,from,to,label,current:to>=today,custom:key[0]==='d'};
  }
  const has=(p,d)=>p.all||(!!d&&d>=p.from&&d<=p.to);
  // Years offered: from the first record, and at least the last three; newest first.
  function years(state,today){
    const now=+today.slice(0,4),first=[...state.transactions,...state.snapshots].reduce((y,x)=>Math.min(y,+x.date.slice(0,4)),now);
    const out=[];for(let y=now;y>=Math.min(first,now-2);y--)out.push(y);
    return out;
  }
  // Ranges of neighbouring years that end at the current year, then the older pairs.
  function ranges(list){
    const now=list[0],out=[];
    for(let i=1;i<list.length&&out.length<3;i++)out.push('y'+list[i]+'-'+now);
    return out;
  }
  const tradeIn=(p,t)=>p.all||(t.status==='closed'?has(p,t.endDate):t.startDate<=p.to);
  // The log figures of a period, in the same shape as PortfolioEngine.compute().summary.
  function slice(calc,state,p,E){
    if(p.all)return {trades:calc.trades,legs:calc.trades.flatMap(t=>t.legs),transactions:state.transactions,summary:calc.summary};
    const trades=calc.trades.filter(t=>tradeIn(p,t)),closed=trades.filter(t=>t.status==='closed');
    const legs=calc.trades.flatMap(t=>t.legs).filter(l=>has(p,l.endDate));
    const transactions=state.transactions.filter(t=>has(p,t.date));
    const fees={USD:0,ILS:0},buys={USD:0,ILS:0},sells={USD:0,ILS:0};
    for(const t of transactions)if((t.type==='buy'||t.type==='sell')&&!calc.txInfo[t.id]?.ignored){
      const cur=E.instrumentOf(state,t.symbol).currency,fee=E.cents(t.fee),gross=E.cents(t.qty*t.price);
      fees[cur]+=fee;if(t.type==='buy')buys[cur]+=gross+fee;else sells[cur]+=gross-fee;
    }
    const byCur=cur=>{const c=closed.filter(t=>t.currency===cur);
      return {closed:c.length,wins:c.filter(t=>t.net>0).length,net:c.reduce((s,t)=>s+t.net,0),fees:fees[cur],buyVolume:buys[cur],sellVolume:sells[cur]};};
    const wins=legs.filter(l=>l.gain>0).length;
    return {trades,legs,transactions,summary:{
      trades:trades.length,open:trades.length-closed.length,closed:closed.length,
      legs:legs.length,legWins:wins,legLosses:legs.filter(l=>l.gain<0).length,legWinRate:legs.length?wins/legs.length*100:null,
      multiLegTrades:trades.filter(t=>t.legs.length>1).length,symbols:new Set(trades.map(t=>t.symbol)).size,
      winRate:closed.length?closed.filter(t=>t.net>0).length/closed.length*100:null,
      avgDaysClosed:closed.length?closed.reduce((s,t)=>s+t.days,0)/closed.length:null,
      byCurrency:{USD:byCur('USD'),ILS:byCur('ILS')}}};
  }
  // Broker records of a period. The result of the period is measured from the last record before it.
  function broker(rows,p){
    if(p.all){const last=rows[rows.length-1];return {rows,base:null,last,profit:last?last.profit:null,netDeposits:last?last.netDeposits:null};}
    const inside=rows.filter(r=>has(p,r.date)),before=rows.filter(r=>r.date<p.from),base=before[before.length-1]||null,last=inside[inside.length-1]||null;
    let twr=null;for(const r of inside)if(r.daily!==null)twr=((twr===null?1:1+twr/100)*(1+r.daily/100)-1)*100;
    return {rows:inside,base,last,twr,profit:last?last.profit-(base?base.profit:0):null,netDeposits:last?last.netDeposits-(base?base.netDeposits:0):null};
  }
  // Closing prices and dollar rate on a past date, for the state of the portfolio at the end of a period.
  function marketAt(state,hist,date,E){
    const out={quotes:{},fx:{}},at=(bars,days)=>DailyPerformance.lastOnOrBefore(bars||[],date,days);
    const fx=at(hist.USDILS?.bars,DailyPerformance.FX_CARRY_DAYS);
    if(fx)out.fx.USDILS={rate:fx[4],asOf:fx[0],source:hist.USDILS.source||'ecb'};
    const open={};
    for(const t of E.ordered(state.transactions)){
      if(t.date>date||(t.type!=='buy'&&t.type!=='sell'))continue;
      const o=open[t.symbol]||(open[t.symbol]={qty:0,txs:[]});
      o.txs.push(t);o.qty+=t.type==='buy'?t.qty:-t.qty;if(o.qty<=1e-9)delete open[t.symbol];
    }
    for(const [s,o] of Object.entries(open)){
      const bar=at(hist[s]?.bars,DailyPerformance.CARRY_DAYS);if(!bar)continue;
      // The whole holding decides the split factor, as in the daily value.
      const txs=[...o.txs];let q=o.qty;
      for(const t of E.ordered(state.transactions)){if(t.symbol!==s||t.date<=date||(t.type!=='buy'&&t.type!=='sell')||q<=1e-9)continue;txs.push(t);q+=t.type==='buy'?t.qty:-t.qty;}
      out.quotes[s]={price:bar[4]*TradeAnalysis.scaleFor(txs,hist[s].bars).factor,asOf:bar[0],source:hist[s].source||'history'};
    }
    return out;
  }
  const upTo=(state,date)=>({...state,transactions:state.transactions.filter(t=>t.date<=date),snapshots:state.snapshots.filter(s=>s.date<=date)});
  return {parse,has,years,ranges,tradeIn,slice,broker,marketAt,upTo,REL};
})();
