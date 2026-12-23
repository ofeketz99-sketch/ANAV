// Ported unchanged from ANAV-OLD scripts/src/97-position-quote.js (ES module; logic not changed).
  // v136: the symbol of the position calculator. Pure (no DOM), tested in Node: which symbols to suggest, the market of a
  // symbol, whether a number the site filled may be replaced, how a quote is described next to its field, and whether the
  // portfolio has a value fresh enough to size from. The DOM part is 98-position-symbol.js.
  export const PositionQuote=(()=>{
    const CRYPTO=/^(BTC|ETH|SOL|XRP|ADA|DOGE|LTC|AVAX|LINK|DOT)(USD|USDT)?$/;
    const clean=s=>String(s||'').trim().toUpperCase().replace(/\s+/g,'');
    // Same characters the server accepts (netlify/functions/market.mjs), without the :TASE suffix.
    const valid=s=>/^[A-Z0-9.\-]{1,12}$/.test(s);
    // Held first (largest value first), then the rest of the log by last activity. A term matches the start of a symbol
    // first, then anywhere in the symbol or the name. An exact single match is still returned (the list shows it is known).
    function suggest(term,data,limit=8){
      const holdings=data?.holdings||[],instruments=data?.instruments||{},transactions=data?.transactions||[];
      const info=new Map();
      const row=s=>info.get(s)||{symbol:s,market:instruments[s]?.market||null,name:instruments[s]?.name||'',held:0,valueIls:-1,last:''};
      for(const h of holdings){const x=row(h.symbol);x.market=h.market||x.market;x.name=h.name||x.name;x.held=Number(h.qty)||0;x.valueIls=Number.isFinite(h.valueIls)?h.valueIls:0;info.set(h.symbol,x);}
      for(const t of transactions){if(!t?.symbol)continue;const x=row(t.symbol);if(String(t.date||'')>x.last)x.last=String(t.date);info.set(t.symbol,x);}
      for(const s of Object.keys(instruments))if(!info.has(s))info.set(s,row(s));
      let list=[...info.values()].sort((a,b)=>(b.held>0)-(a.held>0)||b.valueIls-a.valueIls||(a.last<b.last?1:a.last>b.last?-1:0)||a.symbol.localeCompare(b.symbol));
      const t=clean(term),low=String(term||'').trim().toLowerCase();
      if(t){
        const starts=list.filter(x=>x.symbol.startsWith(t)),has=list.filter(x=>!x.symbol.startsWith(t)&&(x.symbol.includes(t)||(low&&x.name.toLowerCase().includes(low))));
        list=[...starts,...has];
      }
      return list.slice(0,limit);
    }
    // The market a symbol trades in: the log knows it; crypto is recognised by name; otherwise the market on show stays.
    function marketOf(symbol,instruments,current){
      const s=clean(symbol);
      if(instruments?.[s]?.market)return instruments[s].market;
      if(CRYPTO.test(s))return 'CRYPTO';
      return current||'US';
    }
    // A number the site filled may be replaced only while it is still the number the site put there.
    function mayReplace(current,auto){
      if(!Number.isFinite(auto)||!Number.isFinite(current))return false;
      return Math.abs(current-auto)<=1e-9*Math.max(1,Math.abs(auto));
    }
    // Account size: filled from the investments while untouched (equal to the last filled value), or, before it was ever
    // filled, while it still is the calculator's starting value. A number the user typed stays.
    function mayFillAccount(account,auto,start){
      return Number.isFinite(auto)?mayReplace(account,auto):account===start;
    }
    const two=n=>String(n).padStart(2,'0');
    // "16:02" today, "15/12 16:02" another day, "15/12" for a rate that has only a date.
    function when(asOf,now){
      if(!asOf)return '';
      if(/^\d{4}-\d{2}-\d{2}$/.test(asOf))return asOf.slice(8,10)+'/'+asOf.slice(5,7);
      const d=new Date(asOf);if(Number.isNaN(d.getTime()))return '';
      const n=new Date(now),hm=two(d.getHours())+':'+two(d.getMinutes());
      return d.toDateString()===n.toDateString()?hm:two(d.getDate())+'/'+two(d.getMonth()+1)+' '+hm;
    }
    // {text, stale, title} for a quote: its source and time; an old price says so, it is never hidden.
    function describe(q,kind,now,sources,isStale){
      if(!q)return null;
      const src=sources?.[q.source]?.label||(q.source==='yahoo'?'Yahoo':q.source||'');
      const t=when(q.asOf,now),stale=typeof isStale==='function'?!!isStale(q,kind,now):false;
      return {text:[src,t].filter(Boolean).join(' · ')+(stale?' · ישן':''),stale,
        title:'מקור: '+src+(q.asOf?' · מחיר מ־'+q.asOf:'')+(q.fetchedAt?' · נבדק '+when(q.fetchedAt,now):'')+(stale?' · המחיר ישן, כדאי לבדוק לפני כניסה':'')};
    }
    // What a refresh of one symbol ended in: 'ok', 'offline' (no network), 'noprovider' (the site has no stock prices)
    // or 'none' (the provider has no price for it).
    function outcome(report,symbol,stockProvider,online){
      if(report?.updated?.includes(symbol)||report?.fresh?.includes(symbol))return 'ok';
      if(online===false)return 'offline';
      if(report?.unsupported?.includes(symbol))return stockProvider?.error==='unreachable'?'offline':'noprovider';
      return 'none';
    }
    const MESSAGES={
      loading:s=>'מחפש מחיר ל־'+s+'…',
      none:s=>'אין מחיר ל־'+s+' · להקליד ידנית',
      offline:()=>'אין חיבור · להקליד ידנית',
      noprovider:()=>'אין ספק מחירים · להקליד ידנית',
      invalid:()=>'סימול לא תקין · אותיות באנגלית ומספרים'
    };
    // The portfolio's value, in agorot, when every holding has a price that is not old; otherwise why not.
    function portfolioValue(calc,now,isStale,kindOf){
      if(!calc||!(calc.totalIls>0))return {ils:null,fresh:false,why:calc?.missingPrices?.length?'missing':'empty'};
      const old=(calc.holdings||[]).filter(h=>typeof isStale==='function'&&isStale({asOf:h.priceAsOf,source:h.priceSource},kindOf?kindOf(h.symbol,h.market):'stock',now)).map(h=>h.symbol);
      return {ils:calc.totalIls,fresh:!old.length,why:old.length?'stale':null,stale:old};
    }
    return {clean,valid,suggest,marketOf,mayReplace,mayFillAccount,when,describe,outcome,MESSAGES,portfolioValue,CRYPTO};
  })();
