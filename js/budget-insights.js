// Ported unchanged from ANAV-OLD scripts/src/97-budget-insights.js (ES module; logic not changed).
import { BudgetEngine } from './budget-engine.js';

  // Budget insights (v077): averages, trends and patterns over the months that were imported. No DOM; tests run it in Node.
  // Amounts are whole agorot and always "my part" (BudgetEngine.mine). A charge left out of the summary (share 0) is left out here too.
  // filter: {from,to: month keys or '', card, cat ('' = all, NOCAT = without a category), need, type, wholeOnly,
  //   tag: 'dimId|valueId' or 'dimId|'+NOCAT (one of the user's own classifications, v080), by: '' or a dimId to group by it}
export const BudgetInsights=(()=>{
    const B=BudgetEngine,NOCAT='__none';
    const monthEnd=k=>new Date(Date.UTC(+k.slice(0,4),+k.slice(5),0)).toISOString().slice(0,10);
    // Same rule as the home page: a month is whole when every card's file is final, or was taken after the month's last day.
    const whole=m=>{const k=m.key,c=Object.values(m.cards||{});return c.length>0&&c.every(x=>x.final||(x.asOf&&x.asOf>=monthEnd(k)));};
    const index=k=>+k.slice(0,4)*12+(+k.slice(5)-1);
    const sum=list=>list.reduce((a,b)=>a+b,0);
    const mean=list=>list.length?sum(list)/list.length:null;
    function median(list){if(!list.length)return null;const v=[...list].sort((a,b)=>a-b),i=v.length>>1;return v.length%2?v[i]:(v[i-1]+v[i])/2;}
    // Least squares over calendar months (a missing month keeps its place on the x axis).
    function fit(points){
      if(points.length<3)return null;
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y),mx=mean(xs),my=mean(ys);
      let sxy=0,sxx=0,syy=0;for(let i=0;i<xs.length;i++){sxy+=(xs[i]-mx)*(ys[i]-my);sxx+=(xs[i]-mx)**2;syy+=(ys[i]-my)**2;}
      if(!sxx)return null;
      const slope=sxy/sxx;
      return {slope,at:x=>my+slope*(x-mx),r2:syy?sxy*sxy/(sxx*syy):1,pct:my>0?slope/my*100:null};
    }
    // Months in the chosen range, oldest first.
    function range(state,f){
      return Object.keys(state.months).sort().filter(k=>(!f.from||k>=f.from)&&(!f.to||k<=f.to));
    }
    function keep(f){
      const [td,tv]=f.tag?f.tag.split('|'):['',''];
      return r=>r.share!==0&&(!td||(tv===NOCAT?!r.tags?.[td]:r.tags?.[td]===tv))&&(!f.card||r.card===f.card)&&(!f.cat||(f.cat===NOCAT?!r.cat:r.cat===f.cat))&&(!f.need||(f.need==='ללא'?!r.need:r.need===f.need))&&(!f.type||r.type===f.type);
    }
    // A month whose rows are all filtered out still counts as a month with 0 (a category not bought this month is a real 0),
    // except with a card filter: a month without that card's file has no data for it.
    function analyze(state,filter,opts){
      const f={from:'',to:'',card:'',cat:'',need:'',type:'',wholeOnly:true,tag:'',by:'',...filter},ok=keep(f),C=B.catalog(state);
      const by=f.by?(state.dims||[]).find(d=>d.id===f.by)||null:null;
      const series=[];
      for(const k of range(state,f)){
        const m=state.months[k];
        if(f.card&&!m.cards?.[f.card]&&!m.rows.some(r=>r.card===f.card))continue;
        const rows=m.rows.filter(ok),cards=f.card?{[f.card]:m.cards?.[f.card]||{final:true}}:m.cards;
        const t={key:k,total:0,n:0,cat:{},sub:{},dim:{},need:{},type:{},whole:whole({key:k,cards}),rows};
        for(const r of rows){
          const v=B.mine(r);t.total+=v;t.n++;
          const c=r.cat||NOCAT;t.cat[c]=(t.cat[c]||0)+v;
          if(r.cat)t.sub[r.sub||NOCAT]=(t.sub[r.sub||NOCAT]||0)+v;
          if(by){const d=r.tags?.[by.id]||NOCAT;t.dim[d]=(t.dim[d]||0)+v;}
          t.need[r.need||'ללא']=(t.need[r.need||'ללא']||0)+v;t.type[r.type||'ללא']=(t.type[r.type||'ללא']||0)+v;
        }
        series.push(t);
      }
      const used=f.wholeOnly?series.filter(s=>s.whole):series;
      const totals=used.map(s=>s.total);
      const out={filter:f,series,used:used.map(s=>s.key),months:series.length,
        total:sum(series.map(s=>s.total)),n:sum(series.map(s=>s.n)),partial:series.filter(s=>!s.whole).length,avg:mean(totals),median:median(totals),
        min:used.length?used.reduce((a,s)=>s.total<a.total?s:a):null,max:used.length?used.reduce((a,s)=>s.total>a.total?s:a):null,
        perCharge:null,charges:sum(used.map(s=>s.n)),trend:null,recent:null,gaps:[]};
      out.perCharge=out.charges?sum(totals)/out.charges:null;
      const keys=series.map(s=>s.key);
      for(let i=1;i<keys.length;i++)for(let x=index(keys[i-1])+1;x<index(keys[i]);x++)out.gaps.push(String(Math.floor(x/12))+'-'+String(x%12+1).padStart(2,'0'));
      const t=fit(used.map(s=>({x:index(s.key),y:s.total})));
      if(t)out.trend={slope:t.slope,pct:t.pct,r2:t.r2,line:series.map(s=>({key:s.key,value:t.at(index(s.key))})),
        // A line is "clear" when it explains at least a third of the ups and downs; otherwise it is called noise.
        clear:t.r2>=1/3&&used.length>=4};
      // The last three whole months against the three before them.
      if(used.length>=6){const a=mean(totals.slice(-3)),b=mean(totals.slice(-6,-3));out.recent={now:a,before:b,diff:a-b,pct:b>0?(a/b-1)*100:null};}
      else if(used.length>=2){const a=totals[totals.length-1],b=mean(totals.slice(0,-1));out.recent={now:a,before:b,diff:a-b,pct:b>0?(a/b-1)*100:null,last:true};}
      // ---- by category (or by sub-category when one category is chosen) ----
      // By one of the user's own classifications when asked; otherwise by category (or sub-category inside one).
      const groupOf=by?'dim':f.cat&&f.cat!==NOCAT?'sub':'cat';
      // Every group with money in the period, also one seen only in a month that is not whole (it has a period total, avg 0).
      const ids=new Set(series.flatMap(s=>Object.keys(s[groupOf])));
      const nameOf=id=>groupOf==='dim'?(id===NOCAT?'בלי '+by.name:by.values.find(v=>v.id===id)?.name||'בלי '+by.name):groupOf==='cat'?(id===NOCAT?'ללא קטגוריה':C.name(id)||'ללא קטגוריה'):(id===NOCAT?'בלי תת קטגוריה':C.subName(f.cat,id)||'בלי תת קטגוריה');
      out.group=groupOf;out.by=by;
      out.groups=[...ids].map(id=>{
        const vals=used.map(s=>s[groupOf][id]||0),tot=sum(vals),g=fit(used.map((s,i)=>({x:index(s.key),y:vals[i]})));
        const r=vals.length>=6?{now:mean(vals.slice(-3)),before:mean(vals.slice(-6,-3))}:vals.length>=2?{now:vals[vals.length-1],before:mean(vals.slice(0,-1))}:null;
        // all: every month in the period, whole or not (the money really spent); total, avg and share: the months used.
        return {id,name:nameOf(id),all:sum(series.map(s=>s[groupOf][id]||0)),total:tot,avg:mean(vals),share:sum(totals)>0?tot/sum(totals)*100:null,months:vals.filter(v=>v!==0).length,values:vals,
          trendPct:g?g.pct:null,clear:!!g&&g.r2>=1/3&&vals.length>=4,diff:r?r.now-r.before:null,pct:r&&r.before>0?(r.now/r.before-1)*100:null};
      }).sort((a,b)=>b.total-a.total||b.all-a.all);
      // ---- splits per month: need and type ----
      const split=key=>{const names=[...new Set(series.flatMap(s=>Object.keys(s[key])))];return names.map(n=>({name:n,values:series.map(s=>s[key][n]||0),total:sum(used.map(s=>s[key][n]||0))}));};
      out.need=split('need');out.type=split('type');
      // ---- shops, weekdays and sizes: charges, not refunds ----
      const charges=used.flatMap(s=>s.rows.filter(r=>B.mine(r)>0));
      const shops=new Map();
      for(const r of charges){
        const k=B.shop(r.name)||r.name,x=shops.get(k)||{name:r.name,total:0,n:0,months:new Set(),cat:r.cat};
        x.total+=B.mine(r);x.n++;x.months.add(r.date.slice(0,7));shops.set(k,x);
      }
      out.shops=[...shops.values()].map(x=>({name:x.name,total:x.total,n:x.n,months:x.months.size,avg:x.total/x.n,cat:x.cat})).sort((a,b)=>b.total-a.total);
      out.weekdays=Array.from({length:7},(_,d)=>({day:d,total:0,n:0}));
      for(const r of charges){const d=new Date(r.date+'T12:00:00Z').getUTCDay();out.weekdays[d].total+=B.mine(r);out.weekdays[d].n++;}
      const SIZES=[[0,5000,'עד ₪50'],[5000,20000,'₪50–200'],[20000,50000,'₪200–500'],[50000,100000,'₪500–1,000'],[100000,Infinity,'מעל ₪1,000']];
      out.sizes=SIZES.map(([lo,hi,label])=>{const list=charges.filter(r=>B.mine(r)>lo-1&&B.mine(r)<hi);return {label,lo,hi,n:list.length,total:sum(list.map(B.mine))};});
      out.standing=sum(charges.filter(r=>r.standing).map(B.mine));out.abroad=sum(charges.filter(r=>r.abroad).map(B.mine));
      out.chargesTotal=sum(charges.map(B.mine));
      return out;
    }
    // Plain findings, strongest first. The screen writes them in words; here they are only facts with numbers.
    function findings(a){
      const out=[];
      if(!a.used.length)return out;
      if(a.trend&&a.trend.clear&&a.trend.pct!==null&&Math.abs(a.trend.pct)>=1)out.push({kind:'trend',up:a.trend.slope>0,slope:a.trend.slope,pct:a.trend.pct});
      else if(a.trend)out.push({kind:'flat',pct:a.trend.pct});
      if(a.recent&&a.recent.pct!==null&&Math.abs(a.recent.pct)>=5)out.push({kind:'recent',...a.recent});
      const moving=a.groups.filter(g=>g.diff!==null&&Math.abs(g.diff)>=10000&&g.pct!==null&&Math.abs(g.pct)>=15).sort((x,y)=>Math.abs(y.diff)-Math.abs(x.diff));
      const up=moving.find(g=>g.diff>0),down=moving.find(g=>g.diff<0);
      if(up)out.push({kind:'group-up',group:up});
      if(down)out.push({kind:'group-down',group:down});
      if(a.groups.length>=2){const top=a.groups[0];if(top.share>=25)out.push({kind:'biggest',group:top});}
      const lux=a.need.find(x=>x.name==='מותרות'),all=sum(a.need.map(x=>x.total));
      if(lux&&all>0)out.push({kind:'lux',pct:lux.total/all*100});
      const small=a.sizes[0];if(a.charges>=20&&small.n/a.charges>=.4)out.push({kind:'small',share:small.n/a.charges*100,total:small.total,n:small.n});
      if(a.chargesTotal>0&&a.standing/a.chargesTotal>=.2)out.push({kind:'standing',pct:a.standing/a.chargesTotal*100,avg:a.standing/a.used.length});
      const loyal=a.shops.filter(s=>s.months===a.used.length&&a.used.length>=3).slice(0,3);
      if(loyal.length)out.push({kind:'every-month',shops:loyal});
      if(a.max&&a.avg>0&&a.max.total>a.avg*1.3)out.push({kind:'peak',month:a.max});
      return out;
    }
    // v097: month by month (a category, when one is filtered): the change from the whole month before it and the average of the
    // last three whole months. A month that is not whole gets neither, and does not enter the average.
    function steps(series){
      const out=[],win=[];let prev=null;
      for(const s of series){
        const diff=s.whole&&prev?s.total-prev.total:null;
        if(s.whole){win.push(s.total);if(win.length>3)win.shift();}
        out.push({key:s.key,total:s.total,n:s.n,whole:s.whole,diff,pct:diff!==null&&prev.total>0?diff/prev.total*100:null,ma3:s.whole&&win.length===3?mean(win):null});
        if(s.whole)prev=s;
      }
      return out;
    }
    // v097: two months side by side, category by category: each month, the difference (a − b) and the change in percent of b.
    // "Not included" charges are left out and a half counts as half, as everywhere. card: one card only, when given.
    function compare(state,a,b,o={}){
      const of=k=>{const t={total:0,n:0,cat:{}},m=state.months[k];if(!m)return t;
        for(const r of m.rows){if(r.share===0||(o.card&&r.card!==o.card))continue;const v=B.mine(r),c=r.cat||NOCAT;t.total+=v;t.n++;t.cat[c]=(t.cat[c]||0)+v;}return t;};
      const A=of(a),Z=of(b),pct=(x,y)=>y>0?(x-y)/y*100:null;
      const rows=[...new Set([...Object.keys(A.cat),...Object.keys(Z.cat)])].map(id=>{const x=A.cat[id]||0,y=Z.cat[id]||0;return {id,a:x,b:y,diff:x-y,pct:pct(x,y)};})
        .sort((p,q)=>Math.abs(q.diff)-Math.abs(p.diff)||q.a-p.a);
      return {a,b,rows,total:{a:A.total,b:Z.total,diff:A.total-Z.total,pct:pct(A.total,Z.total)},n:{a:A.n,b:Z.n}};
    }
    // v101: what stands out in one month. Thresholds, kept here in one place:
    //   charges: a charge at least ×3 the usual one at the same shop (the median of at least 3 charges there in the months before)
    //            and ₪100 above it;
    //   cats:    a category ₪200 or more above its average in the whole months before (at least 4), and above it by two standard
    //            deviations;
    //   dups:    the same shop, card, day and amount more than once.
    // "Not included" charges and refunds are left out. card: one card only, when given.
    const ODD={times:3,shopOver:10000,shopMin:3,catOver:20000,catSd:2,catMin:4};
    function anomalies(state,month,o={}){
      const M=state.months[month],out={charges:[],cats:[],dups:[]};if(!M)return out;
      const keys=Object.keys(state.months).sort(),before=keys.filter(k=>k<month),ok=r=>r.share!==0&&r.cents>0&&(!o.card||r.card===o.card);
      const hist={};for(const k of before)for(const r of state.months[k].rows)if(ok(r))(hist[B.shop(r.name)]=hist[B.shop(r.name)]||[]).push(r.cents);
      for(const r of M.rows){
        if(!ok(r))continue;const h=hist[B.shop(r.name)];if(!h||h.length<ODD.shopMin)continue;
        const usual=median(h);if(r.cents>=usual*ODD.times&&r.cents-usual>=ODD.shopOver)out.charges.push({row:r,usual,times:r.cents/usual});
      }
      out.charges.sort((a,b)=>b.times-a.times);
      const wb=before.filter(k=>whole({key:k,cards:state.months[k].cards})).slice(-12);
      if(wb.length>=ODD.catMin){
        const per=k=>{const t={};for(const r of state.months[k].rows)if(r.share!==0&&(!o.card||r.card===o.card)){const c=r.cat||NOCAT;t[c]=(t[c]||0)+B.mine(r);}return t;};
        const past=wb.map(per),now=per(month);
        for(const [id,v] of Object.entries(now)){
          if(id===NOCAT)continue;   // charges still to classify are a gap in the classification, not spending
          const vals=past.map(t=>t[id]||0),avg=mean(vals),sd=Math.sqrt(mean(vals.map(x=>(x-avg)**2)));
          if(v-avg>=ODD.catOver&&v>avg+ODD.catSd*sd)out.cats.push({id,now:v,avg,sd});
        }
        out.cats.sort((a,b)=>(b.now-b.avg)-(a.now-a.avg));
      }
      const seen={};for(const r of M.rows)if(ok(r)){const k=B.shop(r.name)+'|'+r.card+'|'+r.date+'|'+r.cents;(seen[k]=seen[k]||[]).push(r);}
      out.dups=Object.values(seen).filter(l=>l.length>1).map(l=>({row:l[0],n:l.length}));
      return out;
    }
    return {analyze,findings,steps,compare,anomalies,ODD,median,fit,whole,NOCAT};
  })();
