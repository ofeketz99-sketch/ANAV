// Ported unchanged from ANAV-OLD scripts/src/31-position-sizing.js, with its markets and modes from 05-config.js (ES module; logic not changed).
  const positionMarkets={US:{label:'ארה״ב',cur:'USD',sign:'$',frac:false},TASE:{label:'ת״א',cur:'ILS',sign:'₪',frac:false},CRYPTO:{label:'קריפטו',cur:'USD',sign:'$',frac:true}};
  const positionModes={
    risk:{key:'riskBy',label:'סיכון לעסקה',modes:[['pct','risk','%','אחוז מהתיק'],['amt','riskAmt','₪','סכום בשקלים']]},
    stop:{key:'stopBy',label:'סטופ',modes:[['pct','stop','%','מרחק באחוזים מהכניסה'],['price','stopPrice','מחיר','מחיר הסטופ (SL)'],['atr','stopAtr','ATR','לפי התנודתיות, במספר ATR']]},
    target:{key:'target',label:'יעד',modes:[['rr','rr','R','יחס רווח לסיכון'],['pct','tpPct','%','תשואה באחוזים'],['price','tpPrice','מחיר','מחיר יעד (TP)']]},
    cap:{key:'capBy',label:'תקרת פוזיציה',modes:[['pct','maxPos','%','אחוז מהתיק'],['amt','maxPosAmt','₪','סכום בשקלים']]}
  };
  // v104: position entry. How many units to buy so that a stop-out costs a chosen share of the account.
  // Pure (no DOM). The account and every result in ₪; prices and the fee in the instrument's currency,
  // converted with the dollar rate (1 for shekel markets). positionMarkets is in 05-config (storage reads it first).
  // An entry in parts is kept as text, "price*weight" for each part, so that it goes wherever the other values go: "*1,132*1,*2". The first
  // part is the entry itself. A part with no price of its own stands evenly between the entry and the stop, and follows them.
  const PARTS_MAX=5;
  function readParts(text){
    const list=String(text||'').split(',').slice(0,PARTS_MAX).map(x=>/^(\d*\.?\d*)\*(\d+\.?\d*)$/.exec(x)).filter(Boolean)
      .map(([,at,w],i)=>({at:i&&Number(at)>0?Number(at):0,w:Math.min(20,Math.max(.1,Number(w)))}));
    return list.length>1?list:[];
  }
  const writeParts=list=>list.length>1?list.slice(0,PARTS_MAX).map(({at,w},i)=>`${i&&at>0?Number(at.toPrecision(10)):''}*${Number(w.toFixed(2))}`).join(','):'';
  // One more part or one less; those that were moved by hand stay where they are.
  function countParts(text,n){
    const now=readParts(text),list=now.length?now:[{at:0,w:1}];
    return writeParts(Array.from({length:Math.min(PARTS_MAX,Math.max(1,n))},(_,i)=>list[i]||{at:0,w:1}));
  }
  function positionPlan(s){
    const market=Object.hasOwn(positionMarkets,s?.market)?s.market:'US',m=positionMarkets[market];
    const n=(v,lo,hi)=>Math.min(hi,Math.max(lo,Number.isFinite(Number(v))?Number(v):0));
    const fx=m.cur==='USD'?(Number(s.fx)>0?Number(s.fx):1):1;
    const account=n(s.account,0,1e12),entry=n(s.entry,0,1e12),fee=n(s.fee,0,1e9);
    // v127: the risk and the cap can be set in ₪, the stop as a price (SL); each becomes the % it stands for, the rest is as before.
    const ofAccount=v=>account>0?n(100*n(v,0,1e12)/account,0,100):0;
    const riskPct=s?.riskBy==='amt'?ofAccount(s.riskAmt):n(s.risk,0,100);
    // New here, not in the old site: the stop as a number of ATR (the paper's usual daily range, s.atr), so a wild paper gets a smaller position.
    const stopPct=s?.stopBy==='atr'?(entry>0?n(100*n(s.stopAtr,0,1e3)*n(s.atr,0,1e12)/entry,0,99.99):0)
      :s?.stopBy==='price'?(entry>0?n(100*(1-n(s.stopPrice,0,1e12)/entry),0,99.99):0):n(s.stop,0,99.99);
    const capPct=s?.capBy==='amt'?ofAccount(s.maxPosAmt):n(s.maxPos,0,100);
    // v121: the target can be set as R (as before), as a gain in % or as a price (TP); R is found from it, the rest is as before.
    const rr=n(s.target==='pct'?(stopPct>0?n(s.tpPct,0,1e6)/stopPct:0)
      :s.target==='price'?(stopPct>0&&entry>0?(n(s.tpPrice,0,1e12)/entry-1)*100/stopPct:0):s.rr,0,1000);
    const stop=entry*(1-stopPct/100),perUnit=entry-stop;
    const budget=account*riskPct/100;   // ₪ the user agrees to lose at the stop
    // The parts of the entry. One that is not between the stop and the target is not bought, and takes no share of the size.
    const goal=entry+rr*perUnit,asked=readParts(s?.parts);
    const parts=(asked.length?asked:[{at:0,w:1}]).map((x,i,l)=>{const at=x.at||entry-perUnit*i/l.length;return {at,w:x.w,own:x.at>0,out:!i?'':at<=stop?'stop':at>=goal?'target':''};});
    const bought=parts.filter(x=>!x.out),whole=bought.reduce((a,x)=>a+x.w,0),mean=f=>parts.length>1?bought.reduce((a,x)=>a+x.w*f(x),0)/whole:f(parts[0]);
    const dist=mean(x=>x.at-stop),middle=mean(x=>x.at);
    const fees=(bought.length+1)*fee*fx; // each buy, and one sell, ₪
    const capValue=account*capPct/100;
    const byRisk=perUnit>0?Math.max(0,(budget-fees)/(dist*fx)):0;
    const byCap=entry>0?capValue/(middle*fx):0;
    const raw=Math.min(byRisk,byCap);
    // Rounded down, so the loss at the stop never passes the chosen risk. Crypto keeps six decimals;
    // v105: stocks keep four when the broker sells fractional shares (the user ticks it), else whole units.
    const fractional=s?.fractional===true,dec=m.frac?6:fractional?4:0;
    for(const x of parts)x.qty=x.out?0:positionFloor(parts.length>1?raw*x.w/whole:raw,dec);
    // Whole shares: what the rounding left over buys one more here and there, the part that lost the most first, while the limits hold.
    if(dec===0&&parts.length>1)for(const x of [...bought].sort((a,b)=>(raw*b.w/whole-b.qty)-(raw*a.w/whole-a.qty))){
      const after=f=>bought.reduce((a,o)=>a+(o.qty+(o===x?1:0))*f(o),0)*fx;
      if(raw*x.w/whole-x.qty>1e-6&&after(o=>o.at-stop)+fees<=budget+1e-9&&after(o=>o.at)<=capValue+1e-9)x.qty++;
    }
    const qty=positionFloor(parts.reduce((a,x)=>a+x.qty,0),dec);
    const limit=entry<=0||perUnit<=0?'input':budget<=fees?'fees':byCap<byRisk?'cap':'risk';
    const value=parts.length>1?parts.reduce((a,x)=>a+x.qty*x.at,0):qty*entry,valueIls=value*fx,avg=parts.length>1&&qty>0?value/qty:middle;
    const loss=qty>0?qty*(parts.length>1?avg-stop:perUnit)*fx+fees:0;
    const target=entry+rr*perUnit;
    const gain=qty>0?qty*(parts.length>1?target-avg:rr*perUnit)*fx-fees:0;
    // What each part comes to, and what is held once it and those before it were bought.
    let held=0,paid=0,buys=0;
    for(const x of parts){
      if(x.qty>0){held+=x.qty;paid+=x.qty*x.at;buys++;}
      const cost=(buys+1)*fee*fx;
      Object.assign(x,{valueIls:x.qty*x.at*fx,share:value>0?100*x.qty*x.at/value:0,rr:x.out?0:(goal-x.at)/(x.at-stop),avg:held>0?paid/held:0,loss:held>0?(paid-held*stop)*fx+cost:0});
    }
    return {market,cur:m.cur,sign:m.sign,frac:dec>0,dec,fractional,fx,account,riskPct,entry,stopPct,stop,perUnit,rr,capPct,capValue,fee,fees,budget,
      byRisk,byCap,qty,limit,parts,avg,dist,value,valueIls,loss,gain,target,
      targetPct:entry>0?100*(target-entry)/entry:0,
      lossPct:account>0?100*loss/account:0,
      share:account>0?100*valueIls/account:0,
      ratio:loss>0?gain/loss:0,
      breakeven:qty>0?avg+fees/(qty*fx):entry,
      unused:Math.max(0,budget-loss)};
  }
  // v125: the hero dial of the position calculator. The ring is magnified: half a circle on each side of 12 o'clock
  // is `half` percent of the account, red counter-clockwise for the loss at the stop, green clockwise for the gain at
  // the target. Inside, at true scale (the whole circle = the account), the wedge of the position: its value now
  // (share), the part the stop takes off its end (lossShare) and what the target adds after it (gainShare).
  function positionDial(p){
    const lossPct=Math.max(0,p.lossPct||0),gainPct=p.account>0?100*Math.max(0,p.gain||0)/p.account:0;
    const need=Math.max(lossPct,gainPct)*1.15;
    const half=[1,2,3,5,7.5,10,15,20,30,50,100].find(n=>n>=need)||100;
    const share=Math.min(100,Math.max(0,p.share||0));
    const lossShare=Math.min(share,lossPct),gainShare=Math.min(100-share,gainPct);
    return {lossPct,gainPct,half,share,lossShare,gainShare};
  }
  // v106: rules of thumb, [from, to, tone, label]. Drawn under the sliders (40-input-controls) and used by the
  // metrics view of the results. Common guidance for trading a single position, not advice.
  const sliderBands={position:{
    risk:[[0,1,'good','שמרני'],[1,2,'ok','מקובל'],[2,Infinity,'warn','אגרסיבי']],
    rr:[[0,1.5,'warn','חלש'],[1.5,2,'ok','סביר'],[2,Infinity,'good','טוב']],
    maxPos:[[0,20,'good','מפוזר'],[20,35,'ok','מרוכז'],[35,Infinity,'warn','ריכוז גבוה']]
  }};
  const positionRules={
    streak:[[0,10,'good','נסבל'],[10,20,'ok','כואב'],[20,Infinity,'warn','כבד']]
  };
  function bandOf(bands,v){
    if(!Array.isArray(bands)||!Number.isFinite(v))return null;
    return bands.find(([from,to])=>v>=from&&v<to)||bands[bands.length-1];
  }
  // v106: the plan measured against those rules. Pure numbers and tones; the text is written in 65-calculator-results.
  function positionGuides(p){
    const has=p.qty>0,B=sliderBands.position,tone=(bands,v)=>bandOf(bands,v)?.[2]||'ok';
    const risk=has?p.lossPct:p.riskPct;
    const winNeeded=has&&p.ratio>0?100/(1+p.ratio):null;    // the share of trades that must win to break even
    const streak=100*(1-Math.pow(1-Math.min(100,risk)/100,10)); // the account after ten stop-outs in a row
    return {
      risk:{value:risk,tone:tone(B.risk,risk),band:bandOf(B.risk,risk)},
      ratio:{value:has?p.ratio:null,tone:has?tone(B.rr,p.ratio):'ok',band:has?bandOf(B.rr,p.ratio):null},
      winNeeded:{value:winNeeded,tone:winNeeded===null?'ok':winNeeded<=100/3+1e-9?'good':winNeeded<=40+1e-9?'ok':'warn'},
      streak:{value:streak,tone:tone(positionRules.streak,streak),band:bandOf(positionRules.streak,streak)},
      share:{value:has?p.share:0,tone:tone(B.maxPos,has?p.share:0),band:bandOf(B.maxPos,has?p.share:0)}
    };
  }
  // v127: the way each group of the position is set (positionModes in 05-config); an unknown value is the first way.
  function positionModeOf(s,group){
    const g=positionModes[group],v=s?.[g.key];
    return g.modes.some(m=>m[0]===v)?v:g.modes[0][0];
  }
  // Every field that belongs to a group → whether it is the one on show.
  function positionModeFields(s){
    const out={};
    for(const [group,g] of Object.entries(positionModes)){const mode=positionModeOf(s,group);for(const [k,id] of g.modes)out[id]=k===mode;}
    return out;
  }
  // The value a field of a group has in the plan as it is, rounded to what its box shows; a new way starts from it.
  function positionModeValue(p,id){
    const r=(v,d)=>Math.round(v*10**d)/10**d,price=v=>v>=1?r(v,2):Number(v.toPrecision(4));
    return {risk:r(p.riskPct,2),riskAmt:Math.round(p.budget),stop:r(p.stopPct,2),stopPrice:price(p.stop),stopAtr:p.atr>0?r(p.perUnit/p.atr,2):0,
      rr:r(p.rr,2),tpPct:r(p.targetPct,1),tpPrice:price(p.target),maxPos:Math.round(p.capPct),maxPosAmt:Math.round(p.capValue)}[id];
  }
  // Down to a number of decimals (0: whole units); a hair of tolerance so 57.0000000001 floating errors stay 57.
  function positionFloor(v,dec){const k=10**(dec||0);return v>0?Math.floor(v*k+1e-6)/k:0;}
  // A price with as many decimals as it needs: 2 from 1 up, 4 under 1, 8 under 0.01.
  function positionPrice(v,sign){
    const x=Number.isFinite(v)?v:0,a=Math.abs(x),d=a>=1||a===0?2:a>=.01?4:8;
    return (x<0?'−':'')+(sign||'')+a.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:d});
  }
  // Units: whole numbers, or up to six decimals for crypto.
  function positionUnits(v,suffix=' יח׳'){
    const x=Number.isFinite(v)?v:0;
    return (x<0?'−':'')+Math.abs(x).toLocaleString('en-US',{maximumFractionDigits:6})+suffix;
  }
  // Percent with up to two decimals: 0.25% stays 0.25%.
  function positionPct(v){return (Number.isFinite(v)?Number(v.toFixed(2)):0).toLocaleString('en-US',{maximumFractionDigits:2})+'%';}
  function positionR(v){return (Number.isFinite(v)?Number(v.toFixed(2)):0)+'R';}

export { bandOf, sliderBands, positionMarkets, positionModes, positionPlan, readParts, writeParts, countParts, PARTS_MAX, positionGuides, positionModeOf, positionModeFields, positionModeValue, positionPrice, positionUnits, positionPct, positionR };
