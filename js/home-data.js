// HomeData: from ANAV-OLD 97-home-data.js, the logic unchanged.
import { PeriodFilter } from './period.js';
import { DailyPerformance } from './daily-performance.js';
import { BudgetEngine } from './budget-engine.js';
import { MarketData } from './market-data.js';


// Home page figures. Pure, no DOM. Nothing is computed twice: investments come from PortfolioEngine, PeriodFilter and
// DailyPerformance, the budget from BudgetEngine; this file only picks, compares and lists. What is not known is null, never 0.
export const HomeData=(()=>{
  const dayBefore=d=>new Date(Date.parse(d+'T00:00:00Z')-864e5).toISOString().slice(0,10);
  const chain=rows=>{let t=null;for(const r of rows)if(r.daily!==null)t=((t===null?1:1+t/100)*(1+r.daily/100)-1)*100;return t;};
  const PERIODS={month:'החודש',year:'השנה',all:'מההתחלה'};
  function period(key,today){
    const k=key==='month'?'d'+today.slice(0,8)+'01:'+today:key==='year'?'y'+today.slice(0,4):'all';
    return PeriodFilter.parse(k,today);
  }

  // ---------- investments ----------
  // source: the same one the performance screen shows (broker records, or days computed from prices).
  // Where the value comes from: the broker's records, as long as they keep up with the days computed from the log. Records that
  // stopped more than a month before them would freeze the page at an old day.
  function sourceOf(broker,days){
    const last=broker[broker.length-1],full=days.filter(r=>r.value!==null).pop();
    return last&&(!full||Date.parse(full.date)-Date.parse(last.date)<=31*864e5)?'broker':'computed';
  }
  function invest({calc,daily,source,key,today}){
    const p=period(key,today),out={source,period:p,value:null,asOf:'',deposits:null,twr:null,profit:null,from:'',series:[]};
    if(source==='broker'){
      const B=PeriodFilter.broker(calc.performance.rows,p),all=calc.performance.rows,last=all[all.length-1];
      if(last)Object.assign(out,{value:last.value,asOf:last.date,deposits:last.netDeposits});
      if(B.last)Object.assign(out,{twr:p.all?calc.performance.twr:B.twr,profit:B.profit,from:(B.base||B.rows[0]).date});
      out.series=(B.base?[B.base,...B.rows]:B.rows).map(r=>({date:r.date,value:r.value,dep:r.netDeposits}));
      return out;
    }
    // Deposits add up as long as every day's flow is known.
    let dep=0,known=true;const rows=daily.rows.map(r=>{if(r.flow===null)known=false;else dep+=r.flow;return {...r,dep:known?dep:null};});
    const full=rows.filter(r=>r.value!==null),last=full[full.length-1];
    if(!last)return out;
    Object.assign(out,{value:last.value,asOf:last.date,deposits:last.dep});
    const inside=rows.filter(r=>PeriodFilter.has(p,r.date)),fullIn=inside.filter(r=>r.value!==null),base=p.all?null:full.filter(r=>r.date<p.from).pop()||null;
    if(!fullIn.length)return out;
    const end=fullIn[fullIn.length-1];
    out.twr=chain(p.all?inside.slice(1):inside);out.from=(base||fullIn[0]).date;
    out.profit=end.dep===null||(base&&base.dep===null)?null:end.value-end.dep-(base?base.value-base.dep:0);
    out.series=(base?[base,...fullIn]:fullIn).map(r=>({date:r.date,value:r.value,dep:r.dep,cash:r.cash??null}));
    return out;
  }
  // What each symbol added or took in the period: worth at the end − worth at the start − bought + sold, at today's dollar rate.
  // before: the ledger as it stood the day before the period, or null for "from the beginning".
  function movers({calc,before,state,key,today,E}){
    const p=period(key,today),g={},unknown=new Set(),at=s=>g[s]=g[s]||{symbol:s,cur:E.instrumentOf(state,s).currency,v:0};
    for(const h of calc.holdings)if(h.value===null)unknown.add(h.symbol);else at(h.symbol).v+=h.value;
    for(const h of before?.holdings||[])if(h.value===null)unknown.add(h.symbol);else at(h.symbol).v-=h.value;
    for(const t of state.transactions){
      if((t.type!=='buy'&&t.type!=='sell')||!PeriodFilter.has(p,t.date)||t.date>today||calc.txInfo[t.id]?.ignored)continue;
      const gross=E.cents(t.qty*t.price),fee=E.cents(t.fee||0);at(t.symbol).v+=t.type==='buy'?-(gross+fee):gross-fee;
    }
    const list=[];
    for(const x of Object.values(g)){
      if(unknown.has(x.symbol))continue;
      if(x.cur==='USD'&&!Number.isFinite(calc.usdIls)){unknown.add(x.symbol);continue;}
      const ils=Math.round(x.v*(x.cur==='USD'?calc.usdIls:1));if(ils)list.push({symbol:x.symbol,ils});
    }
    list.sort((a,b)=>b.ils-a.ils);
    const up=list.filter(x=>x.ils>0),down=list.filter(x=>x.ils<0),n=Math.min(down.length,up.length>=3?2:5-up.length);
    return {list:[...up.slice(0,5-n),...(n?down.slice(-n):[])],total:list.length,unknown:[...unknown]};
  }
  // Change of an index between two dates; in shekels when the dollar rate of both days is known.
  function benchmark(bars,fx,from,to){
    const at=(b,d)=>DailyPerformance.lastOnOrBefore(b||[],d,DailyPerformance.CARRY_DAYS+2),a=at(bars,from),b=at(bars,to);
    if(!a||!b||!a[4]||a[0]===b[0])return null;
    const fa=at(fx,from),fb=at(fx,to),r=b[4]/a[4];
    return fa&&fb?{pct:(r*fb[4]/fa[4]-1)*100,cur:'ILS'}:{pct:(r-1)*100,cur:'USD'};
  }

  // ---------- budget ----------
  const monthEnd=k=>new Date(Date.UTC(+k.slice(0,4),+k.slice(5),0)).toISOString().slice(0,10);
  const asOf=m=>Object.values(m.cards).reduce((a,c)=>c.asOf&&(!a||c.asOf<a)?c.asOf:a,'');
  // A month counts as whole when its file is final, or was taken after its last day.
  const whole=(k,m)=>Object.values(m.cards).every(c=>c.final||(c.asOf&&c.asOf>=monthEnd(k)));
  const back=(d,n)=>{const [y,m,day]=d.split('-').map(Number),last=new Date(Date.UTC(y,m-n,0)).getUTCDate();return new Date(Date.UTC(y,m-1-n,Math.min(day,last))).toISOString().slice(0,10);};
  const diffMonths=(a,b)=>(+a.slice(0,4)-+b.slice(0,4))*12+(+a.slice(5)-+b.slice(5));
  function budget(state,today){
    const B=BudgetEngine,keys=Object.keys(state.months).sort();if(!keys.length)return null;
    const key=keys[keys.length-1],M=state.months[key],set=state.settings,C=B.catalog(state),full=whole(key,M),cut=full?'':asOf(M);
    const sum=rows=>{const t={total:0,cat:{}};for(const r of rows){if(r.share===0)continue;const v=B.mine(r);t.total+=v;t.cat[r.cat]=(t.cat[r.cat]||0)+v;}return t;};
    const now=sum(M.rows),prior=keys.slice(0,-1).filter(k=>whole(k,state.months[k])).slice(-6);
    // Against the same day of earlier months while this one is not whole.
    const parts=prior.map(k=>sum(cut?state.months[k].rows.filter(r=>r.date<=back(cut,diffMonths(key,k))):state.months[k].rows)),wholes=prior.map(k=>sum(state.months[k].rows));
    const avg=list=>list.length?list.reduce((a,x)=>a+x.total,0)/list.length:null;
    const base=avg(parts),fullAvg=avg(wholes),n=prior.length;
    const ids=new Set([...Object.keys(now.cat),...parts.flatMap(p=>Object.keys(p.cat))]),changes=[];
    if(n)for(const id of ids){
      const was=parts.reduce((a,p)=>a+(p.cat[id]||0),0)/n,v=Math.round((now.cat[id]||0)-was);
      if(Math.abs(v)>=100)changes.push({id,name:id?C.name(id)||'ללא קטגוריה':'ללא קטגוריה',diff:v,pct:was>0?v/was*100:null,now:now.cat[id]||0,was:Math.round(was)});
    }
    changes.sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff));
    // v099: per category, what usually still comes after this day: today's sum plus the average rest of the month
    // (the whole-month average less the average up to the same day). Only while the month is not whole, with two months to go by.
    const catForecast={};
    if(!full&&n>=2)for(const id of new Set([...ids,...wholes.flatMap(w=>Object.keys(w.cat))])){
      const part=parts.reduce((a,p)=>a+(p.cat[id]||0),0)/n,all=wholes.reduce((a,w)=>a+(w.cat[id]||0),0)/n;
      catForecast[id]=Math.round((now.cat[id]||0)+Math.max(0,all-part));
    }
    const top=changes.slice(0,5).sort((a,b)=>a.diff-b.diff),s=B.summary(M.rows,set),high=set.high*100;
    const months=keys.slice(-6).map(k=>{const x=B.summary(state.months[k].rows,set);return {key:k,total:x.total,need:x.need['צורך']||0,lux:x.need['מותרות']||0,other:x.total-(x.need['צורך']||0)-(x.need['מותרות']||0),whole:whole(k,state.months[k])};});
    // Months in a row under the ceiling, up to the last whole one. A missing month ends the row.
    let streak=0,prev=null;
    for(const k of keys.filter(x=>whole(x,state.months[x])).reverse()){if((prev&&diffMonths(prev,k)!==1)||B.summary(state.months[k].rows,set).total>=high)break;streak++;prev=k;}
    const left=high-now.total,inMonth=today.slice(0,7)===key,days=inMonth?Math.round((Date.parse(monthEnd(key))-Date.parse(today))/864e5)+1:0;
    return {key,whole:full,asOf:cut,total:now.total,count:s.n,level:s.level,luxPct:s.total>0?(s.need['מותרות']||0)/s.total*100:null,base,n,
      change:base>0?(now.total/base-1)*100:null,diff:base===null?null:Math.round(now.total-base),
      forecast:!full&&n>=2&&base>0?Math.round(now.total*fullAvg/base):null,
      changes:top,catForecast,months,high,capped:B.ceiling(set)>0,left,perDay:days&&left>0?left/days:null,days,streak,next:nextCharge(state,today),due:commitments(state,key,today)};
  }
  // The nearest charge to come that is written in a file: what the bank will take, so shares do not count here.
  function nextCharge(state,today){
    let best=null;
    for(const m of Object.values(state.months))for(const [card,c] of Object.entries(m.cards))if(c.chargeDate&&c.chargeDate>=today){
      const sum=m.rows.filter(r=>r.card===card&&r.sec==='regular').reduce((a,r)=>a+r.cents,0);
      if(!best||c.chargeDate<best.date)best={date:c.chargeDate,sum,final:c.final};else if(c.chargeDate===best.date){best.sum+=sum;best.final=best.final&&c.final;}
    }
    return best;
  }
  // Instalments that are still to come, by month, from the latest month's file.
  function commitments(state,key,today){
    const B=BudgetEngine,out={},first=today.slice(0,7);let total=0;
    for(const x of B.installments(state.months[key].rows)){
      if(x.row.share===0)continue;const v=B.mine(x.row);
      for(let i=1;i<=x.left;i++){const k=B.shift(key,i);if(k<first)continue;out[k]=(out[k]||0)+v;total+=v;}
    }
    const keys=Object.keys(out).sort();
    return {total,months:keys.slice(0,6).map(k=>({key:k,sum:out[k]})),more:keys.length>6};
  }
  // One sentence about the change, from the figures only.
  function sentence(b,money){
    if(!b||b.diff===null||!b.n)return '';
    const down=b.changes.filter(c=>c.diff<0),up=b.changes.filter(c=>c.diff>0).reverse(),names=l=>l.slice(0,2).map(c=>'"'+c.name+'"').join(' וב');
    const when=b.whole?'מול חודש רגיל':'מול אותו יום בחודשים קודמים';
    if(Math.abs(b.diff)<100)return 'כמעט כמו חודש רגיל.';
    if(b.diff<0)return 'הוצאת '+money(-b.diff)+' פחות '+when+(down.length?', בעיקר ב'+names(down):'')+'.'+(up.length?' "'+up[0].name+'" עלה ב־'+money(up[0].diff)+'.':'');
    return 'הוצאת '+money(b.diff)+' יותר '+when+(up.length?', בעיקר ב'+names(up):'')+'.'+(down.length?' ב"'+down[0].name+'" ירדת ב־'+money(-down[0].diff)+'.':'');
  }

  // ---------- what needs attention ----------
  // items: {text, action, go}. go says which screen answers it; the screen itself does the rest.
  // v089: one count of what needs handling. The badges on the tabs and the home table "דורש טיפול" both read it, so they agree.
  // tabs: how many items each tab holds. bad: a problem (drawn in red). month: the month shown in "החודש" (the latest when not given).
  // stores: {budget,invest} true when the saved data of that area is damaged.
  function attention({budget:state,calc,mk,file,today,now,month,stores,coming}){
    const B=BudgetEngine,out=[],keys=state?Object.keys(state.months).sort():[],nm=k=>B.monthName(k);
    const tabs={budget:{month:0,charges:0,fixed:0,months:0,cards:0},invest:{log:0,holdings:0}};
    // label: the topic in a word or two, for a table; n: how many (null when it is not a count).
    const add=(text,action,go,bad,tab,n,label)=>{out.push({text,action,go,bad:!!bad,tab:tab||'',label:label||text,n:n??null});if(tab){const [a,t]=tab.split('.');tabs[a][t]+=n||1;}};
    const fileBad=!!file&&['bad','error','missing','ask','newer'].includes(file.state);
    if(fileBad)add({bad:'קובץ הנתונים בתיקייה פגום',error:'קובץ הנתונים לא נשמר בתיקייה',missing:'התיקייה של קובץ הנתונים לא נמצאה',ask:'קובץ הנתונים מחכה לאישור גישה',newer:'קובץ הנתונים מגרסה חדשה יותר'}[file.state],file.state==='ask'?'אישור':'ניסיון נוסף',{area:'budget',view:'month',act:'file'},file.state!=='ask');
    if(keys.length){
      // Waiting: no category yet, or a suggestion not approved. "Not included" charges wait for nothing.
      const waits=r=>r.share!==0&&!r.ok;
      const wait=keys.map(k=>[k,state.months[k].rows.filter(waits).length]).filter(x=>x[1]),n=wait.reduce((a,x)=>a+x[1],0);
      if(n)add(n===1?'חיוב אחד ממתין לסיווג':n+' חיובים ממתינים לסיווג','לסיווג',{area:'budget',view:'month',month:wait[wait.length-1][0],filter:'review',act:'quick'},false,'budget.charges',n,'חיובים לסיווג');
      const shown=state.months[month]?month:keys[keys.length-1];
      tabs.budget.month=state.months[shown].rows.filter(waits).length;
      const gap=B.gaps(state.months),last=keys[keys.length-1],cur=today.slice(0,7);
      // The file of a month is out once its charge day passed, the 10th of the next month.
      for(let k=B.shift(last,1);k<cur&&(B.shift(k,1)<cur||today.slice(8)>='10');k=B.shift(k,1))gap.push(k);
      if(gap.length)add((gap.length===1?'חסר קובץ: ':'חסרים '+gap.length+' חודשים: ')+gap.slice(0,3).map(nm).join(', ')+(gap.length>3?'…':''),'ייבוא',{area:'budget',view:'month',act:'import'},false,'budget.months',gap.length,'חסר קובץ: '+gap.slice(0,2).map(nm).join(', ')+(gap.length>2?'…':''));
      const soft=keys.filter(k=>Object.values(state.months[k].cards).some(c=>!c.final&&c.chargeDate&&c.chargeDate<today));
      if(soft.length)add((soft.length===1?nm(soft[0])+' הורד לפני שהחיוב היה סופי':soft.length+' חודשים הורדו לפני שהחיוב היה סופי'),'ייבוא',{area:'budget',view:'month',act:'import'},false,'budget.months',soft.length,'הורד לפני שהחיוב היה סופי');
      const rec=B.recurring(state.months,last,B.catalog(state));
      const rise=rec.filter(x=>x.change>0&&x.last.month===last&&x.change>=x.last.cents*.01);
      if(rise.length)add(rise.length===1?'"'+rise[0].name+'" התייקר':rise.length+' חיובים קבועים התייקרו','לפרטים',{area:'budget',view:'fixed'},false,'budget.fixed',rise.length,'חיוב קבוע שהתייקר');
      // A standing charge that did not come in the latest month, once that month is whole (before that it may still come).
      const miss=whole(last,state.months[last])?rec.filter(x=>x.missing&&x.prev!==null&&x.last.month===B.shift(last,-1)):[];
      if(miss.length)add(miss.length===1?'"'+miss[0].name+'" לא חויב ב'+nm(last):miss.length+' חיובים קבועים לא חויבו ב'+nm(last),'לפרטים',{area:'budget',view:'fixed'},false,'budget.fixed',miss.length,'חיוב קבוע שלא חויב ב'+nm(last));
      // A card that had a file the month before the latest, and has none in the latest one.
      if(keys.length>1){
        const prevKey=keys[keys.length-2],had=Object.keys(state.months[prevKey].cards||{}),inLast=state.months[last].cards||{};
        const gone=B.shift(last,-1)===prevKey?had.filter(c=>!inLast[c]):[];
        if(gone.length&&Object.keys(inLast).length)add((gone.length===1?'אין קובץ של כרטיס '+gone[0]:'אין קבצים של '+gone.length+' כרטיסים')+' ב'+nm(last),'ייבוא',{area:'budget',view:'cards',act:'import'},false,'budget.cards',gone.length,'כרטיס בלי קובץ ב'+nm(last));
      }
    }else add('עדיין לא יובא קובץ חיובים','ייבוא',{area:'budget',view:'month',act:'import'});
    if(calc&&calc.holdings.length){
      // While the first answer is on its way, one line of the same height keeps the place.
      if(calc.missingPrices.length)add(coming?'המחירים נטענים…':calc.missingPrices.length===1?'חסר מחיר לנייר אחד':'חסר מחיר ל־'+calc.missingPrices.length+' ניירות','לתיק',{area:'invest',view:'holdings'},false,'invest.holdings',calc.missingPrices.length,'ניירות בלי מחיר');
      const old=calc.holdings.filter(h=>h.price!==null&&MarketData.isStale(mk.quotes[h.symbol],MarketData.kindOf(h.symbol,h.market),now));
      if(old.length)add(old.length===1?'מחיר ישן לנייר אחד':'מחירים ישנים ל־'+old.length+' ניירות','לתיק',{area:'invest',view:'holdings'},false,'invest.holdings',old.length,'מחיר ישן');
      if(calc.issues.length)add(calc.issues.length===1?'פעולה אחת ביומן דורשת בדיקה':calc.issues.length+' פעולות ביומן דורשות בדיקה','ליומן',{area:'invest',view:'log'},false,'invest.log',calc.issues.length,'פעולות לבדיקה ביומן');
    }
    const T=tabs.budget,I=tabs.invest,bBad=fileBad||!!stores?.budget,iBad=!!stores?.invest;
    // The area counts different items once: the waiting charges of "החודש" are among those of "כל החיובים".
    return {items:out,tabs,fileBad,area:{budget:{n:T.charges+T.fixed+T.months+T.cards+(fileBad?1:0),bad:bBad},invest:{n:I.log+I.holdings,bad:iBad}}};
  }
  const todo=o=>attention(o).items;
  return {PERIODS,period,sourceOf,invest,movers,benchmark,budget,nextCharge,commitments,sentence,todo,attention,whole,monthEnd,back,dayBefore};
})();
