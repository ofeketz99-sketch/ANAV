// Ported unchanged from ANAV-OLD scripts/src/97-portfolio-store.js (ES module; logic not changed).
  // Portfolio storage. Two rules: a save never drops records another tab wrote, and unreadable data is never overwritten
  // before a copy of the exact text is kept. No DOM here; tests run it with a fake storage.
export const PortfolioStore=(()=>{
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    // Three-way merge of lists of records with ids. Deleting wins only over a record the other side left unchanged.
    function mergeList(base,mine,theirs){
      const by=list=>new Map(list.map(x=>[x.id,x])),B=by(base),M=by(mine),T=by(theirs),out=[];
      for(const m of mine){
        const b=B.get(m.id),t=T.get(m.id);
        if(!b){out.push(m);continue;}                              // new here
        if(!t){if(!same(m,b))out.push(m);continue;}                // deleted there; kept only if edited here
        out.push(same(m,b)?t:m);                                   // edited here wins, otherwise take theirs
      }
      for(const t of theirs){
        if(M.has(t.id))continue;
        const b=B.get(t.id);
        if(!b||!same(t,b))out.push(t);                             // new there, or deleted here but edited there
      }
      return out;
    }
    function mergeMap(base,mine,theirs){
      const out={};
      for(const k of new Set([...Object.keys(mine),...Object.keys(theirs)])){
        const b=base[k],m=mine[k],t=theirs[k];
        const pick=same(m,b)?t:same(t,b)?m:(m===undefined?t:m);
        if(pick!==undefined)out[k]=pick;
      }
      return out;
    }
    function merge(base,mine,theirs){
      const snaps=mergeList(base.snapshots,mine.snapshots,theirs.snapshots),byDate=new Map();
      for(const s of snaps)if(!byDate.has(s.date))byDate.set(s.date,s); // one account value per date; ours comes first
      return {...mine,settings:{...mine.settings,fees:mergeMap(base.settings.fees,mine.settings.fees,theirs.settings.fees)},
        instruments:mergeMap(base.instruments,mine.instruments,theirs.instruments),
        transactions:mergeList(base.transactions,mine.transactions,theirs.transactions),snapshots:[...byDate.values()]};
    }
    // What is stored: how to merge two versions, and how to tell that text was read in full. The portfolio is the default;
    // the budget passes its own.
    const size=x=>Array.isArray(x)?x.length:0;
    const PORTFOLIO={merge,
      valid:d=>[d.transactions,d.snapshots].every(v=>v===undefined||Array.isArray(v)),
      count:d=>size(d.transactions)+size(d.snapshots),
      missingIds:d=>[...(d.transactions||[]),...(d.snapshots||[])].some(x=>x&&!x.id)};
    function create({storage,key,normalize,kind=PORTFOLIO,now=()=>new Date().toISOString()}){
      const PREFIX=key+'.damaged.';
      let lastRaw=null,base=normalize(null),blocked=false;
      // Same shape and field order as a record read back from storage, so only real edits count as edits.
      const clean=x=>normalize(JSON.parse(JSON.stringify(x)));
      const get=k=>{try{return storage.getItem(k);}catch(_){return null;}};
      function copies(){
        const out=[];
        try{for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k&&k.startsWith(PREFIX))out.push(k);}}catch(_){}
        return out.sort();
      }
      // Keeps the exact text. The same text is kept once.
      function keep(raw){
        try{
          for(const k of copies())if(storage.getItem(k)===raw)return true;
          const at=PREFIX+now();let k=at,n=1;
          while(storage.getItem(k)!==null)k=at+'-'+(++n);
          storage.setItem(k,raw);return storage.getItem(k)===raw;
        }catch(_){return false;}
      }
      function parse(raw){
        if(raw===null)return {status:'empty',state:normalize(null),ids:false};
        let data=null;
        try{data=JSON.parse(raw);}catch(_){return {status:'damaged'};}
        if(!data||typeof data!=='object'||Array.isArray(data)||!kind.valid(data))return {status:'damaged'};
        let state;try{state=normalize(data);}catch(_){return {status:'damaged'};}
        const dropped=kind.count(data)-kind.count(state);
        const ids=kind.missingIds(data);
        return {status:dropped>0?'partial':'ok',state,dropped,ids};
      }
      function load(){
        const raw=get(key),p=parse(raw);
        lastRaw=raw;blocked=false;
        if(p.status==='damaged'||p.status==='partial')blocked=!keep(raw);
        const state=p.state||normalize(null);
        base=clean(state);
        if(p.ids&&!blocked)save(state); // records from very old data get their ids once, so tabs agree on them
        return {state,status:p.status,dropped:p.dropped||0,blocked};
      }
      function save(state){
        if(blocked)return {ok:false,reason:'blocked',state};
        const raw=get(key);
        let next=state,merged=false;
        if(raw!==lastRaw&&raw!==null){
          const p=parse(raw);
          if((p.status==='damaged'||p.status==='partial')&&!keep(raw)){blocked=true;return {ok:false,reason:'blocked',state};}
          if(p.state){next=kind.merge(base,clean(state),p.state);merged=true;}
        }
        const text=JSON.stringify(next);
        if(text!==raw){try{storage.setItem(key,text);}catch(_){return {ok:false,reason:'write',state};}}
        lastRaw=text;base=clean(next);
        return {ok:true,merged,state:next};
      }
      // Another tab wrote. Returns the state to show, or null when there is nothing new.
      function sync(state){
        const raw=get(key);
        if(raw===null||raw===lastRaw||blocked)return null;
        const p=parse(raw);
        if(!p.state)return null;                                   // the next save keeps a copy of it
        const next=kind.merge(base,clean(state),p.state);
        lastRaw=raw;base=clean(p.state);
        return next;
      }
      return {load,save,sync,copies,read:get,raw:()=>get(key),isBlocked:()=>blocked,unblock:()=>{blocked=false;}};
    }
    return {create,merge,mergeList,mergeMap};
  })();
