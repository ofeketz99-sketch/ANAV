// Open risk: what every open position would lose if its stop were hit now. Ported unchanged from ANAV-OLD scripts/src/97-open-risk.js.
export const OpenRisk=(()=>{
// A position's stop is the trade plan's (kept on the trade's first buy). The loss runs from the current price (from the
// average cost when there is no price, and then it says so) down to the stop, plus the fee of the sale, in ₪.
// A position without a stop is listed apart and never counted as zero. A price already under its stop adds nothing more.
  function compute(calc,fees){
    const rows=[],noStop=[],unknown=[];
    const trades=new Map((calc?.trades||[]).map(t=>[t.id,t]));
    const usdIls=Number(calc?.usdIls)>0?Number(calc.usdIls):null;
    for(const h of calc?.holdings||[]){
      const trade=trades.get(h.tradeId)||null,stop=Number(trade?.plan?.stop);
      const valueIls=Number.isFinite(h.valueIls)?h.valueIls/100:null;
      const base={symbol:h.symbol,market:h.market,currency:h.currency,qty:h.qty,tradeId:h.tradeId||null,valueIls};
      if(!(stop>0)){noStop.push(base);continue;}
      const hasPrice=Number.isFinite(h.price)&&h.price>0,ref=hasPrice?h.price:Number(h.avgCost);
      const fx=h.currency==='USD'?usdIls:1;
      if(!(ref>0)||!(fx>0)){unknown.push({...base,stop,why:!(ref>0)?'price':'fx'});continue;}
      const fee=Math.max(0,Number(fees?.[h.market])||0);
      const below=ref<=stop;
      const lossIls=below?0:(h.qty*(ref-stop)+fee)*fx;
      rows.push({...base,stop,ref,basis:hasPrice?'price':'cost',fee,fx,below,lossIls,stopPct:100*(1-stop/ref)});
    }
    rows.sort((a,b)=>b.lossIls-a.lossIls||a.symbol.localeCompare(b.symbol));
    noStop.sort((a,b)=>(b.valueIls??-1)-(a.valueIls??-1)||a.symbol.localeCompare(b.symbol));
    const totalIls=rows.reduce((s,r)=>s+r.lossIls,0);
    const accountIls=Number(calc?.totalIls)>0?calc.totalIls/100:null;
    return {rows,noStop,unknown,totalIls,accountIls,pct:accountIls?100*totalIls/accountIls:null,count:rows.length};
  }
  // The calculator: the open risk before the new trade and with it, as a share of the account it sizes from.
  function withTrade(risk,loss,account){
    const before=risk?.totalIls||0,add=Number(loss)>0?Number(loss):0,after=before+add;
    const pc=v=>Number(account)>0?100*v/account:null;
    return {before,after,add,beforePct:pc(before),afterPct:pc(after),noStop:risk?.noStop?.length||0,unknown:risk?.unknown?.length||0};
  }
  return {compute,withTrade};
})();
