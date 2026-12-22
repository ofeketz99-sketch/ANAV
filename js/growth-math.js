// Ported unchanged from ANAV-OLD scripts/src/97-growth-math.js (ES module; logic not changed).
  // v149 · The growth of a trading account (GrowthMath): how many trades from a starting account to a goal (doubling, say),
  // and how the size of the position, the stop, the win rate, the costs, the tax and the money that comes and goes change
  // the way there. No DOM; 98-growth.js draws it and tests/growth.test.cjs checks it.
  // The model of one trade is its expected value: with a win rate w, a winning trade earns `gain`% of the position and a
  // losing one loses `stop`% of it, so a trade adds position × (w·gain − (1−w)·stop)%. With w = 100% (the default) every
  // trade wins, which is the plain question "how many trades of 5% make a double". The Monte Carlo draws real wins and losses.
  // Two ways to size a position: 'compound' (a share of the account as it is now) and 'fixed' (the same share of the
  // starting account, always). Costs per side: a fixed amount in dollars or a % of the position, and a slippage %.
  // Tax: 'off', 'trade' (on each trade's gain, losses carried forward against later gains, as Israeli capital gains tax
  // allows) or 'end' (once, on the whole gain, at the end). Money in or out every month, after `perMonth` trades.
  const GrowthMath=(()=>{
    const VERSION=1,CAP=5000,MC_CAP=1000;
    // [key, min, max, default]; every stored or shared number passes through clean()
    const NUM=[
      ['start',100,1e9,10000],['target',100,1e10,20000],['trades',1,CAP,50],
      ['gain',0.1,500,5],['size',0.1,100,25],['risk',0.01,100,0.5],['stop',0.1,100,2],['win',1,100,100],
      ['fee',0,1e6,0],['slip',0,10,0],['taxRate',0,60,25],
      ['monthly',-1e8,1e8,0],['perMonth',1,500,10],['passive',-20,50,8],
      ['runs',100,500,300],['seed',1,2147483646,1]
    ];
    const PICK={mode:['solve','fixed'],sizeBy:['size','risk'],feeType:['usd','pct'],taxMode:['off','trade','end'],
      axis:['trades','time'],compare:['method','gain','size','profile','none']};
    const DEF=Object.assign(Object.fromEntries(NUM.map(n=>[n[0],n[3]])),
      {mode:'solve',sizeBy:'size',feeType:'usd',taxMode:'off',axis:'trades',compare:'method',showPassive:true,
       gains:[3,5,8],sizes:[10,25,50]});
    // the two profiles of the comparison: [label, size %, stop %]; the middle one is the user's own numbers
    const PROFILES=[['שמרני',10,1.5],['אגרסיבי',50,6]];
    const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
    const num=(v,lo,hi,d)=>{const x=typeof v==='string'&&v.trim()!==''?Number(v):v;return typeof x==='number'&&Number.isFinite(x)?clamp(x,lo,hi):d;};
    const list=(v,d,lo,hi)=>Array.isArray(v)&&v.length===3?v.map((x,i)=>num(x,lo,hi,d[i])):d.slice();
    function clean(p){
      const o={},x=p&&typeof p==='object'?p:{};
      for(const [k,lo,hi,d] of NUM)o[k]=num(x[k],lo,hi,d);
      for(const [k,opts] of Object.entries(PICK))o[k]=opts.includes(x[k])?x[k]:DEF[k];
      o.showPassive=typeof x.showPassive==='boolean'?x.showPassive:DEF.showPassive;
      o.trades=Math.round(o.trades);o.perMonth=Math.round(o.perMonth);o.runs=Math.round(o.runs);o.seed=Math.round(o.seed);
      o.gains=list(x.gains,DEF.gains,0.1,500);o.sizes=list(x.sizes,DEF.sizes,0.1,100);
      return o;
    }
    // The size of the position, in % of the account, and the risk at the stop. One of them is set; the other follows.
    function sizing(p){
      if(p.sizeBy==='risk'){
        const want=p.risk/p.stop*100,size=Math.min(100,want);
        return {size,risk:size*p.stop/100,capped:want>100};
      }
      return {size:p.size,risk:p.size*p.stop/100,capped:false};
    }
    const rr=p=>p.gain/p.stop;
    // the expectancy of a trade: in % of the position, in R, and the win rate that breaks even (before costs)
    function quality(p){
      const w=p.win/100,R=rr(p),s=sizing(p);
      const perPos=w*p.gain-(1-w)*p.stop;
      return {rr:R,expR:w*R-(1-w),perPos,perAccount:perPos*s.size/100,breakeven:p.stop/(p.gain+p.stop)*100,size:s.size,risk:s.risk,capped:s.capped};
    }
    const costOf=(p,pos)=>(p.feeType==='usd'?2*p.fee:pos*2*p.fee/100)+pos*2*p.slip/100;
    // the account after the tax that is still owed (end mode): what would be left if everything were sold now
    const afterEndTax=(p,bal,paidIn)=>p.taxMode==='end'?bal-Math.max(0,bal-paidIn)*p.taxRate/100:bal;

    // One path of expected values. method: 'compound' | 'fixed'. opts.horizon: trades to run (fixed mode);
    // without it, runs until the goal is reached, the account is gone or CAP trades.
    function run(p,method='compound',opts={}){
      const s=sizing(p),w=p.win/100,horizon=opts.horizon||null,limit=horizon||CAP;
      const target=opts.target??p.target,from=opts.from??p.start;
      let bal=from,paidIn=from,carry=0,costs=0,taxes=0,deposits=0;
      const rows=[];
      const net0=afterEndTax(p,bal,paidIn);
      let reached=net0>=target?0:null;
      if(!horizon&&reached===0)return {rows,reached:0,final:bal,net:net0,costs,taxes,deposits,paidIn,ruined:false,size:s.size};
      // a path that cannot move toward the goal stops early: no gain per trade and no money coming in
      let i=0,ruined=false,stuck=false;
      while(i<limit){
        i++;
        const open=bal,base=method==='fixed'?Math.min(from*s.size/100,open):open*s.size/100,pos=Math.max(0,base);
        const gross=pos*(w*p.gain-(1-w)*p.stop)/100,cost=costOf(p,pos),net=gross-cost;
        let tax=0;
        if(p.taxMode==='trade'){
          const t=net+carry;
          if(t>0){tax=t*p.taxRate/100;carry=0;}else carry=t;
        }
        let dep=0;
        if(p.monthly&&i%p.perMonth===0){dep=p.monthly<0?Math.max(p.monthly,-(open+net-tax)):p.monthly;}
        bal=open+net-tax+dep;costs+=cost;taxes+=tax;deposits+=dep;paidIn+=dep;
        if(bal<=0.005){bal=0;ruined=true;}
        rows.push({i,open,pos,gross,cost,tax,dep,close:bal,cum:paidIn>0?(bal-paidIn)/paidIn*100:0});
        if(reached===null&&afterEndTax(p,bal,paidIn)>=target-1e-6){reached=i;if(!horizon)break;}
        if(ruined)break;
        if(!horizon&&i>=200&&net-tax<=1e-9&&p.monthly<=0){stuck=true;break;}
      }
      const endTax=p.taxMode==='end'?Math.max(0,bal-paidIn)*p.taxRate/100:0;
      return {rows,reached,final:bal,net:bal-endTax,endTax,costs,taxes:taxes+endTax,deposits,paidIn,ruined,stuck,size:s.size};
    }
    // trades from one balance to another, compounding; null when it never gets there
    function tradesTo(p,from,to,method='compound'){
      if(from>=to)return 0;
      const r=run({...p,taxMode:p.taxMode==='end'?'off':p.taxMode,monthly:0},method,{from,target:to});
      return r.reached;
    }
    // The series a chart compares: each is {id, label, p, method}.
    function series(p){
      const s=sizing(p);
      if(p.compare==='method'||p.compare==='none'){
        const out=[{id:'compound',label:'ריבית דריבית',p,method:'compound'}];
        if(p.compare==='method')out.push({id:'fixed',label:'פוזיציה קבועה',p,method:'fixed'});
        return out;
      }
      if(p.compare==='gain')return p.gains.map((g,i)=>({id:'g'+i,label:fmtPct(g)+' לעסקה',p:{...p,gain:g},method:'compound'}));
      if(p.compare==='size')return p.sizes.map((z,i)=>({id:'z'+i,label:'פוזיציה '+fmtPct(z),p:{...p,sizeBy:'size',size:z},method:'compound'}));
      return [
        {id:'p0',label:PROFILES[0][0],p:{...p,sizeBy:'size',size:PROFILES[0][1],stop:PROFILES[0][2]},method:'compound'},
        {id:'p1',label:'שלך',p:{...p,sizeBy:'size',size:s.size},method:'compound'},
        {id:'p2',label:PROFILES[1][0],p:{...p,sizeBy:'size',size:PROFILES[1][1],stop:PROFILES[1][2]},method:'compound'}
      ];
    }
    function fmtPct(v){return (Math.round(v*10)/10).toLocaleString('he-IL',{maximumFractionDigits:1})+'%';}
    // The lines share one axis: the trades of fixed mode, or the slowest series that gets there (at most `drawCap` trades on the chart; the counts themselves are exact up to CAP).
    function plan(p,drawCap=600){
      const list=series(p).map(x=>({...x,solo:run(x.p,x.method)}));
      let H;
      if(p.mode==='fixed')H=p.trades;
      else{const hits=list.map(x=>x.solo.reached).filter(v=>v!==null);H=hits.length?Math.max(1,...hits):Math.min(CAP,200);}
      H=Math.min(H,p.mode==='fixed'?CAP:drawCap);
      // to the goal, each series stops where it gets there; the chart then compares how far along each one is
      for(const x of list)x.path=run(x.p,x.method,{horizon:p.mode==='solve'&&x.solo.reached>0?Math.min(H,x.solo.reached):H});
      return {H,list};
    }
    // a passive line beside the account: the same start and the same money in, at `passive`% a year
    function passive(p,H){
      const m=Math.pow(1+p.passive/100,1/12)-1,step=Math.pow(1+m,1/p.perMonth)-1,out=[p.start];
      let b=p.start;
      for(let i=1;i<=H;i++){b*=1+step;if(p.monthly&&i%p.perMonth===0)b=Math.max(0,b+p.monthly);out.push(b);}
      return out;
    }
    // what a fall needs to come back: −20% needs +25%, −50% needs +100%
    const recovery=d=>d>=100?Infinity:d/(100-d)*100;
    // a run of losses before the wins start: the account after k losses in a row, and the trades back to the start
    function streak(p,k,method='compound'){
      const s=sizing(p);let bal=p.start;
      for(let i=0;i<k;i++){const pos=method==='fixed'?Math.min(p.start*s.size/100,bal):bal*s.size/100;bal=Math.max(0,bal-pos*p.stop/100-costOf(p,pos));}
      return {k,balance:bal,drop:(1-bal/p.start)*100,back:bal>0?tradesTo(p,bal,p.start,method):null};
    }
    // Monte Carlo: `runs` paths of H real trades (a win at w, a loss otherwise), drawn from a seeded generator so that the
    // same seed (and a shared link) draws the same paths. Gives the 10th, 50th and 90th percentile at each trade.
    function rng(seed){let a=seed>>>0;return ()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
    function monteCarlo(p,method='compound',H){
      H=Math.max(1,Math.min(MC_CAP,Math.round(H||1)));
      const n=p.runs,R=rng(p.seed),s=sizing(p),w=p.win/100,cols=H+1;
      const all=new Float64Array(n*cols),hit=[];let ruin=0,dds=[];
      for(let r=0;r<n;r++){
        let bal=p.start,paidIn=p.start,carry=0,peak=bal,dd=0,reached=null;
        all[r*cols]=bal;
        for(let i=1;i<=H;i++){
          if(bal>0){
            const pos=method==='fixed'?Math.min(p.start*s.size/100,bal):bal*s.size/100;
            const pnl=(R()<w?pos*p.gain:-pos*p.stop)/100-costOf(p,pos);
            let tax=0;
            if(p.taxMode==='trade'){const t=pnl+carry;if(t>0){tax=t*p.taxRate/100;carry=0;}else carry=t;}
            bal=bal+pnl-tax;
            if(p.monthly&&i%p.perMonth===0){const d=p.monthly<0?Math.max(p.monthly,-bal):p.monthly;bal+=d;paidIn+=d;}
            if(bal<=0.005)bal=0;
          }
          all[r*cols+i]=bal;
          if(bal>peak)peak=bal;else if(peak>0)dd=Math.max(dd,(peak-bal)/peak);
          if(reached===null&&afterEndTax(p,bal,paidIn)>=p.target-1e-6)reached=i;
        }
        if(reached!==null)hit.push(reached);
        if(bal<=0)ruin++;
        dds.push(dd*100);
      }
      const q=(arr,f)=>{if(!arr.length)return null;const i=(arr.length-1)*f,lo=Math.floor(i),hi=Math.ceil(i);return arr[lo]+(arr[hi]-arr[lo])*(i-lo);};
      const p10=[],p50=[],p90=[],col=new Float64Array(n);
      for(let i=0;i<cols;i++){for(let r=0;r<n;r++)col[r]=all[r*cols+i];col.sort();p10.push(q(col,.1));p50.push(q(col,.5));p90.push(q(col,.9));}
      hit.sort((a,b)=>a-b);dds.sort((a,b)=>a-b);
      return {H,runs:n,p10,p50,p90,reach:hit.length/n*100,medianTrades:q(hit,.5),ruin:ruin/n*100,medianDD:q(dds,.5),worstDD:q(dds,.9)};
    }
    // Share links: short keys in the query string. Only what differs from the defaults is written.
    const SHORT={start:'s',target:'t',trades:'n',gain:'g',size:'z',risk:'r',stop:'sl',win:'w',fee:'f',slip:'sp',taxRate:'tx',
      monthly:'m',perMonth:'pm',passive:'pv',runs:'mc',seed:'sd',mode:'md',sizeBy:'sb',feeType:'ft',taxMode:'tm',axis:'ax',compare:'cp',showPassive:'sp2',gains:'gs',sizes:'zs'};
    function encode(p){
      const c=clean(p),u=new URLSearchParams();u.set('tool','growth');
      for(const [k,s] of Object.entries(SHORT)){
        const v=c[k],d=DEF[k];
        if(Array.isArray(v)){if(v.join()!==d.join())u.set(s,v.join('_'));}
        else if(v!==d)u.set(s,typeof v==='boolean'?(v?'1':'0'):String(v));
      }
      return u.toString();
    }
    function decode(str){
      const u=new URLSearchParams(str||''),o={};
      if(u.get('tool')!=='growth')return null;
      for(const [k,s] of Object.entries(SHORT)){
        if(!u.has(s))continue;const v=u.get(s);
        if(Array.isArray(DEF[k]))o[k]=v.split('_').map(Number);
        else if(typeof DEF[k]==='boolean')o[k]=v==='1';
        else if(typeof DEF[k]==='number')o[k]=Number(v);
        else o[k]=v;
      }
      return clean(o);
    }
    // the table as CSV (with a BOM, so Excel reads the Hebrew)
    function csv(path,p){
      const head=['עסקה','חודש','יתרת פתיחה','גודל פוזיציה','רווח צפוי','עמלות','מס','הפקדה / משיכה','יתרת סגירה','תשואה מצטברת %'];
      const f=v=>(Math.round(v*100)/100).toFixed(2);
      const lines=[head.join(',')];
      for(const r of path.rows)lines.push([r.i,Math.ceil(r.i/p.perMonth),f(r.open),f(r.pos),f(r.gross),f(r.cost),f(r.tax),f(r.dep),f(r.close),f(r.cum)].join(','));
      return '\ufeff'+lines.join('\r\n');
    }
    return {VERSION,CAP,MC_CAP,DEF,PROFILES,clean,sizing,quality,run,tradesTo,series,plan,passive,recovery,streak,monteCarlo,rng,encode,decode,csv};
  })();
export { GrowthMath };
