// Ported unchanged from ANAV-OLD scripts/src/97-budget-engine.js (ES module; logic not changed).
import { PortfolioStore } from './portfolio-store.js';

  // Budget engine: card charges by month, label suggestions and the month summary. No DOM, no storage, no network.
  // Amounts are whole agorot. A month is named after its purchases: the charge of 10/11 is October.
  // Only public words are used as rules; everything personal is learned from the user's own labels and stays in the browser.
export const BudgetEngine=(()=>{
    const MONTHS=['ינואר','פברואר','מרץ','אפריל','מאי','יוני','יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר'];
    const isMonth=k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(k));
    const isDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(String(d))&&!Number.isNaN(Date.parse(d+'T00:00:00Z'));
    const monthName=k=>MONTHS[+k.slice(5)-1]+' '+k.slice(2,4);
    const shift=(k,n)=>new Date(Date.UTC(+k.slice(0,4),+k.slice(5)-1+n,1)).toISOString().slice(0,7);
    const cents=v=>Math.round(v*100);
    const clean=s=>String(s??'').replace(/[‎‏‪-‮⁦-⁩]/g,'').replace(/[ \t ]+/g,' ').trim();
    // One shop, several spellings: random suffixes, trailing spaces and dashes, upper and lower case.
    const shop=s=>clean(s).toUpperCase().replace(/\*P[0-9A-Z]{5,}$/,'').replace(/ADOBE\.COM/,'ADOBE').replace(/["'`׳״.]/g,'').replace(/[\s\-–?]+$/,'').replace(/\s+/g,' ').trim();

    // ---------- labels, as in the user's Excel template ----------
    const TYPES=['שוטף','חדפ'],NEEDS=['צורך','מותרות','אחר'];
    const FOOD='סופר/בית מרקחת',GROCERY='קניות סופר\\בית מרקחת';
    const TREE={
      [FOOD]:{need:'צורך',subs:[GROCERY,'קניות לבית','השלמות','מוצרי עבודה']},
      'רכב':{need:'צורך',subs:['דלק','טיפולים','אחר']},
      'שירותים':{need:'צורך',subs:['מינויים','תשלומים לגופים']},
      'כלב':{need:'צורך',subs:['טיפולים','מוצרים לכלב']},
      'אוכל בחוץ':{need:'מותרות',subs:[]},'אלכוהול':{need:'מותרות',subs:[]},'הפלגה':{need:'מותרות',subs:[]},
      'ביגוד':{need:'מותרות',subs:[]},'קניות מותרות':{need:'מותרות',subs:[]},
      'קיזוז':{need:'אחר',subs:[]},'טיול - מקוזז':{need:'מותרות',subs:[]},'טיול - לא מקוזז':{need:'מותרות',subs:[]}
    };
    // The list the user edits starts from TREE. A category and a sub-category keep their id for good (the first ones use their
    // original name), so a rename touches no charge. once: it describes one charge (a trip, an offset), not the shop, so it is
    // never remembered for the shop. A removed id points to where its charges went ('' = nowhere).
    const freshTree=()=>Object.entries(TREE).map(([id,c])=>({id,name:id,need:c.need,once:/^(טיול|קיזוז)/.test(id),subs:c.subs.map(s=>({id:s,name:s})),gone:{}}));
    const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)?o[k]:undefined;
    function catalog(state){
      const list=state?.tree||freshTree(),gone=state?.gone||{},by=new Map(list.map(c=>[c.id,c]));
      const get=id=>{for(let k=id,i=0;k&&i<99;i++){if(by.has(k))return by.get(k);k=own(gone,k);}return null;};
      const sub=(c,id)=>{for(let k=id,i=0;c&&k&&i<99;i++){const s=c.subs.find(x=>x.id===k);if(s)return s;k=own(c.gone,k);}return null;};
      return {list,get,sub,
        name:id=>get(id)?.name||'',subName:(c,id)=>(sub(get(c),id)?.name||'').replace('\\','/'),once:id=>!!get(id)?.once,
        // By what is written in a sheet: the present name first, then the original one.
        match:n=>list.find(c=>c.name===n)||get(n),matchSub:(c,n)=>c?.subs.find(s=>s.name===n)||sub(c,n),
        fit:v=>{const c=get(v.cat);if(!c)return null;const s=sub(c,v.sub)?.id||'';return c.id===v.cat&&s===v.sub?v:{...v,cat:c.id,sub:s};}};
    }
    const FIRST=catalog(null);
    const RULES=[
      [/דמי כרטיס/,'קיזוז','','שוטף'],
      [/העברה ?בBIT|PAYBOX|פייבוקס/i,'קיזוז','','שוטף'],
      [/וטרינר|חיות מחמד|PET ?SHOP/i,'כלב','מוצרים לכלב','שוטף'],
      [/ADOBE|SPOTIFY|YOUTUBE|NETFLIX|OPENAI|CHATGPT|ANTHROPIC|MICROSOFT|GOOGLE|ICLOUD|APPLE COM|DISNEY|פנגו|סלופארק|רב-פס/i,'שירותים','מינויים','שוטף'],
      [/ביטוח|הפניקס|הראל|מגדל |כלל חברה|חברת החשמל|פרטנר|סלקום|פלאפון|הוט מובייל|בזק|מכבי|כללית|מאוחדת|לאומית|מס הכנסה|עירית|עיריית|ארנונה|תאגיד המים/,'שירותים','תשלומים לגופים','שוטף'],
      [/מוסך|צמיג|^טסט |מרכז שירות/,'רכב','טיפולים','חדפ'],
      [/משקאות|^יין |DRINK|הבירה|WINE/i,'אלכוהול','','שוטף'],
      [/WOLT|תן ביס|10BIS|מקדונלד|MC ?DONALD|בורגר|פיצה|חומוס|פלאפל|שווארמה|קפה|ארומה|מסעד|ביסטרו|גלידה|גלידריה|דומינוס/i,'אוכל בחוץ','','שוטף'],
      [/שופרסל|רמי לוי|ויקטורי|יוחננוף|טיב טעם|סטופ ?מרקט|קרפור|AM:?PM|מרקט|צרכני|סופר ?פארם|גוד פארם|סופר|קצבי|מאפה|מכולת/i,FOOD,GROCERY,'שוטף'],
      [/H&M|ZARA|קסטרו|גולף|NIKE|ADIDAS|יד שני/i,'ביגוד','','חדפ'],
      [/STEAM|IKEA|איקאה|KSP|AMAZON|ALIEXPRESS|ALIPAY|EBAY|IHERB|סינמה/i,'קניות מותרות','','חדפ'],
      [/BOOKING|RENTALCARS|AIRBNB|EL ?AL|אל על|HOTEL|ישראייר|ארקיע|WIZZ|RYANAIR/i,'טיול - לא מקוזז','','חדפ']
    ];
    // how: excel = this very charge was labelled in the workbook; learned = same shop; word = a word the user chose; rule = a
    // public word; old = an older vocabulary; none. Only the first three are certain.
    function suggest(r,learned){
      const k=shop(r.name),L=learned?.shops?.[k],C=learned?.cats||FIRST;let d;
      // null when the category was removed without a replacement: the next rule gets its turn.
      const done=(cat,sub,type,how,need)=>{const c=C.get(cat);return c?{cat:c.id,sub:C.sub(c,sub)?.id||'',type,need:need||c.need||'',how}:null;};
      const x=learned?.exact?.[r.date+'|'+r.cents+'|'+k];
      if(x&&(d=done(x.cat,x.sub,x.type,'excel',x.need)))return d;
      if(r.cents<0&&(d=done('קיזוז','','חדפ','rule')))return d;
      if(L&&L.firm&&(d=done(L.cat,L.sub,L.type,'learned',L.need)))return d;
      // The longest of the user's words that is part of the name.
      if(r.cents>=0)for(const w of learned?.wordList||[])if(k.includes(w)){const v=learned.words[w];if((d=done(v.cat,v.sub,v.type,'word',v.need)))return d;}
      if(r.abroad&&(d=done('טיול - לא מקוזז','','חדפ','rule')))return d;
      const n=clean(r.name);
      // A petrol station is fuel only when the sum is a tank, otherwise it is its shop.
      if(/דלק|^פז |סונול|דור אלון|^אלון|^תחנת /.test(n)&&(d=r.cents>=8000?done('רכב','דלק','שוטף','rule'):done(FOOD,'השלמות','שוטף','rule')))return d;
      for(const [re,cat,sub,type] of RULES)if((re.test(n)||re.test(k))&&(d=done(cat,sub,r.inst&&cat!=='שירותים'?'חדפ':type,'rule')))return d;
      if(L&&(d=done(L.cat,L.sub,L.type,'old',L.need)))return d;
      return {cat:'',sub:'',type:r.standing?'שוטף':'חדפ',need:'',how:'none'};
    }
    // Ready without a look: certain labels, and rules that are not a trip or money passed between people.
    const ready=(r,s,C)=>['excel','learned','word'].includes(s.how)||(s.how==='rule'&&(r.cents<=0||!(C||FIRST).once(s.cat)));
    const label=(r,learned)=>{const s=suggest(r,learned);return {...r,...s,ok:ready(r,s,learned?.cats)};};

    // ---------- months ----------
    // Rows of one statement, each with an id that stays the same when a newer file of the month is read.
    function build(st,learned,opts){
      const seen={},rows=[];
      for(const sec of ['regular','immediate',...(opts?.pending?['pending']:[])])for(const r of st.sections[sec]){
        const base=st.card+'|'+(r.voucher?r.voucher+'|'+r.cents:[r.date,shop(r.name),r.cents].join('|'));seen[base]=(seen[base]||0)+1;
        rows.push(label({...r,sec,card:st.card,id:st.period+'|'+base+'#'+seen[base],share:1},learned));
      }
      return rows;
    }
    // A newer file of a month replaces the older one; labels, approvals and shares stay with their charge.
    // A charge that was pending has no voucher yet, so it is found by sum, date and the start of its name.
    function mergeRows(old,rows){
      const by=new Map((old||[]).map(r=>[r.id,r])),used=new Set(),a=s=>shop(s);let kept=0;
      const match=r=>{
        if(by.has(r.id))return by.get(r.id);
        return (old||[]).find(o=>o.sec==='pending'&&!used.has(o.id)&&o.cents===r.cents&&o.date===r.date&&(a(r.name).startsWith(a(o.name).slice(0,12))||a(o.name).startsWith(a(r.name).slice(0,12))));
      };
      const out=rows.map(r=>{
        const o=match(r);if(!o)return r;used.add(o.id);
        const tags=o.tags?{tags:o.tags}:{};
        if(o.how==='mine'){kept++;return {...r,cat:o.cat,sub:o.sub,need:o.need,type:o.type,how:'mine',ok:!!o.cat,share:o.share,...tags};}
        return {...r,share:o.share,ok:r.ok||(o.ok&&o.cat===r.cat),...tags};
      });
      return {rows:out,kept,added:rows.length-used.size,removed:(old||[]).filter(o=>!used.has(o.id)).length};
    }
    // Puts a statement into the state. Other cards of the same month are left alone.
    function addStatement(state,st,opts){
      const month=state.months[st.period]||{cards:{},rows:[]},mine=month.rows.filter(r=>r.card===st.card),rest=month.rows.filter(r=>r.card!==st.card);
      const m=mergeRows(mine,build(st,learnedOf(state),opts));m.rows=tagByShop(state,m.rows);
      const meta={issuer:st.issuer,final:st.final,asOf:st.asOf,chargeDate:st.chargeDate};
      return {...m,state:{...state,months:{...state.months,[st.period]:{cards:{...month.cards,[st.card]:meta},rows:[...rest,...m.rows]}}}};
    }
    // A statement that will not come: the sum the card was charged that month, typed by the user (0 too). It stands until a real
    // file of that month and card is read. cents null takes it away. A card that has a real file is left alone.
    function setManual(state,month,card,cents){
      const m=state.months[month]||{cards:{},rows:[]},meta=m.cards?.[card],was=m.rows.filter(r=>r.card===card);
      if(!isMonth(month)||!card||(meta?!meta.manual:was.length>0)||(cents!==null&&!Number.isInteger(cents)))return state;
      const {[card]:gone,...cards}=m.cards||{},rows=m.rows.filter(r=>r.card!==card),{[month]:old,...rest}=state.months;
      if(cents===null)return {...state,months:rows.length||Object.keys(cards).length?{...rest,[month]:{...m,cards,rows}}:rest};
      const issuer=cardList(state).find(x=>x.card===card)?.issuer||'',L=learnedOf(state);
      const row=cents?[{...label({date:month+'-01',name:'סכום שהוזן ידנית',cents,orig:null,origCur:'',voucher:'',inst:null,credit:cents<0,standing:false,abroad:false,online:false,discount:'',chargedOn:null,sec:'regular',card,id:month+'|'+card+'|manual',share:1},L)}]:[];
      const kept=was.find(r=>r.id===month+'|'+card+'|manual');
      if(row.length&&kept)row[0]={...kept,cents,credit:cents<0};
      return {...state,months:{...rest,[month]:{...m,cards:{...cards,[card]:{issuer,final:true,asOf:'',chargeDate:'',manual:true}},rows:[...rows,...row]}}};
    }
    const learnedOf=state=>({exact:state.history?.exact||{},shops:{...(state.history?.shops||{}),...state.shops},words:state.words||{},
      wordList:Object.keys(state.words||{}).sort((a,b)=>b.length-a.length||(a<b?-1:1)),cats:catalog(state)});
    // New knowledge (a workbook was read, a shop was forgotten): every row the user did not label gets a fresh suggestion.
    function relabel(state){
      const L=learnedOf(state),months={};
      for(const [k,m] of Object.entries(state.months))months[k]={...m,rows:m.rows.map(r=>{if(r.how==='mine')return r;const n=label(r,L);return {...n,ok:n.ok||(r.ok&&r.cat===n.cat)};})};
      return {...state,months};
    }
    // The user labels a charge; unless it is one-time (or asked for this charge only) the shop is remembered everywhere.
    function setLabel(state,id,patch,only){
      let row=null;
      for(const m of Object.values(state.months))row=row||m.rows.find(r=>r.id===id);
      if(!row)return {state,row:null,changed:0};
      const r={...row,...patch},C=catalog(state),c=C.get(r.cat);
      if('cat' in patch){r.need=c?.need||'';r.sub=C.sub(c,r.sub)?.id||'';}
      r.how='mine';r.ok=!!r.cat;
      const k=shop(r.name),spread=!only&&r.cat&&!C.once(r.cat);let changed=0;
      const same={cat:r.cat,sub:r.sub,type:r.type,need:r.need};
      const months={};
      for(const [key,m] of Object.entries(state.months))months[key]={...m,rows:m.rows.map(o=>{
        if(o.id===id)return r;
        if(!spread||o.how==='mine'||o.how==='excel'||o.cents<=0||shop(o.name)!==k)return o;
        changed++;return {...o,...same,how:'learned',ok:true};
      })};
      return {state:{...state,months,shops:spread?{...state.shops,[k]:{...same,firm:true}}:state.shops},row:r,changed,spread:!!spread};
    }

    // ---------- editing the list ----------
    // Every label there is: charges, remembered shops, words, and what the workbook taught. f returns the new label or null.
    function mapLabels(state,f){
      const obj=o=>{const out={};for(const [k,v] of Object.entries(o||{})){const n=f(v,false);if(n)out[k]=n;}return out;},months={};
      for(const [k,m] of Object.entries(state.months))months[k]={...m,rows:m.rows.map(r=>r.cat?f(r,true)||{...r,cat:'',sub:'',need:'',how:'none',ok:false}:r)};
      const quick=(state.quick||[]).map(e=>e.cat?f(e,true)||{...e,cat:'',sub:''}:e);
      return {...state,months,quick,shops:obj(state.shops),words:obj(state.words),history:state.history?{...state.history,exact:obj(state.history.exact),shops:obj(state.history.shops)}:null};
    }
    const newId=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
    const LIMIT={cats:60,subs:40,name:40};
    function nameError(list,name,self){
      if(!name)return 'צריך לכתוב שם';
      if(name.length>LIMIT.name)return 'השם ארוך מדי';
      if(/^ללא( קטגוריה)?$/.test(name))return 'השם הזה שמור';
      return list.some(x=>x.id!==self&&x.name.toUpperCase()===name.toUpperCase())?'השם כבר קיים':'';
    }
    const setCat=(state,id,f)=>({...state,tree:state.tree.map(c=>c.id===id?f(c):c)});
    function addCat(state,raw){
      const name=clean(raw),error=nameError(state.tree,name)||(state.tree.length>=LIMIT.cats?'יש יותר מדי קטגוריות':'');if(error)return {error};
      // A first category that was removed comes back as itself, so the general rules know it again.
      const back=own(TREE,name)&&!state.tree.some(c=>c.id===name)?freshTree().find(c=>c.id===name):null;
      const c=back||{id:newId('c-'),name,need:'צורך',once:false,subs:[],gone:{}},gone={...state.gone};delete gone[c.id];
      return {state:{...state,tree:[...state.tree,c],gone},id:c.id};
    }
    // A new need becomes the need of the labels that had the old one; a charge that was set otherwise keeps its own.
    function editCat(state,id,patch){
      const c=state.tree.find(x=>x.id===id);if(!c)return {error:'הקטגוריה לא נמצאה'};
      const p={...patch};let changed=0,s=state;
      if('name' in p){p.name=clean(p.name);const error=nameError(state.tree,p.name,id);if(error)return {error};}
      if('need' in p&&!NEEDS.includes(p.need))return {error:'ערך לא תקין'};
      if('need' in p&&p.need!==c.need)s=mapLabels(s,(v,row)=>{if(v.cat!==id||v.need!==c.need)return v;if(row)changed++;return {...v,need:p.need};});
      return {state:setCat(s,id,x=>({...x,...p})),changed};
    }
    function moveCat(state,id,by){
      const tree=[...state.tree],i=tree.findIndex(c=>c.id===id),j=i+by;
      if(i<0||j<0||j>=tree.length)return {state};
      [tree[i],tree[j]]=[tree[j],tree[i]];return {state:{...state,tree}};
    }
    // Its charges go to another category, where a sub-category of the same name is kept, or wait for a label.
    function removeCat(state,id,to){
      const c=state.tree.find(x=>x.id===id),t=to?state.tree.find(x=>x.id===to&&x.id!==id):null;
      if(!c||(to&&!t))return {error:'הקטגוריה לא נמצאה'};
      if(state.tree.length<2)return {error:'צריכה להישאר לפחות קטגוריה אחת'};
      let changed=0;
      const s=mapLabels(state,(v,row)=>{
        if(v.cat!==id)return v;if(row)changed++;if(!t)return null;
        const name=c.subs.find(x=>x.id===v.sub)?.name;return {...v,cat:t.id,sub:(name&&t.subs.find(x=>x.name===name)?.id)||''};
      });
      const targets={...s.targets};delete targets[id];
      return {state:{...s,tree:s.tree.filter(x=>x.id!==id),gone:{...s.gone,[id]:t?t.id:''},targets},changed};
    }
    function addSub(state,id,raw){
      const c=state.tree.find(x=>x.id===id),name=clean(raw);if(!c)return {error:'הקטגוריה לא נמצאה'};
      const error=nameError(c.subs,name)||(c.subs.length>=LIMIT.subs?'יש יותר מדי תת קטגוריות':'');if(error)return {error};
      const back=own(TREE,id)?.subs.includes(name)&&!c.subs.some(s=>s.id===name),s={id:back?name:newId('s-'),name},gone={...c.gone};delete gone[s.id];
      return {state:setCat(state,id,x=>({...x,subs:[...x.subs,s],gone})),id:s.id};
    }
    function renameSub(state,id,sub,raw){
      const c=state.tree.find(x=>x.id===id),name=clean(raw);if(!c)return {error:'הקטגוריה לא נמצאה'};
      const error=nameError(c.subs,name,sub);if(error)return {error};
      return {state:setCat(state,id,x=>({...x,subs:x.subs.map(s=>s.id===sub?{...s,name}:s)}))};
    }
    function removeSub(state,id,sub,to){
      const c=state.tree.find(x=>x.id===id);if(!c||(to&&!c.subs.some(s=>s.id===to&&to!==sub)))return {error:'תת הקטגוריה לא נמצאה'};
      let changed=0;
      const s=mapLabels(state,(v,row)=>{if(v.cat!==id||v.sub!==sub)return v;if(row)changed++;return {...v,sub:to||''};});
      return {state:setCat(s,id,x=>({...x,subs:x.subs.filter(y=>y.id!==sub),gone:{...x.gone,[sub]:to||''}})),changed};
    }
    function relabelled(C,old,patch){
      const v={cat:old?.cat||'',sub:old?.sub||'',type:old?.type||'שוטף',need:old?.need||'',...patch},c=C.get(v.cat);if(!c)return null;
      return {cat:c.id,sub:C.sub(c,v.sub)?.id||'',type:TYPES.includes(v.type)?v.type:'שוטף',need:'cat' in patch||!NEEDS.includes(v.need)?c.need:v.need};
    }
    // The remembered label of a shop. Charges that follow it change with it; a charge labelled otherwise by hand stays.
    function setShop(state,k,patch){
      const old=learnedOf(state).shops[k];if(!old)return {error:'בית העסק לא נמצא'};
      const v=relabelled(catalog(state),old,patch);if(!v)return {error:'ערך לא תקין'};
      let changed=0;const months={},alike=r=>['cat','sub','type','need'].every(f=>r[f]===old[f]);
      for(const [key,m] of Object.entries(state.months))months[key]={...m,rows:m.rows.map(r=>{
        if(shop(r.name)!==k||r.how==='excel'||r.cents<=0||(r.how==='mine'&&!alike(r)))return r;
        changed++;return {...r,...v,how:r.how==='mine'?'mine':'learned',ok:true};
      })};
      return {state:{...state,months,shops:{...state.shops,[k]:{...v,firm:true}}},changed};
    }
    // Words: any shop whose name contains the word. A remembered shop and the workbook come first.
    function setWord(state,raw,patch){
      const w=shop(raw);if(w.length<2)return {error:'צריך לפחות שתי אותיות'};
      const v=relabelled(catalog(state),own(state.words,w),patch);if(!v)return {error:'צריך לבחור קטגוריה'};
      return {state:relabel({...state,words:{...state.words,[w]:v}}),word:w};
    }
    function dropWord(state,w){const words={...state.words};delete words[w];return {state:relabel({...state,words})};}
    const wordHits=(state,w)=>Object.values(state.months).reduce((n,m)=>n+m.rows.filter(r=>r.how==='word'&&shop(r.name).includes(w)).length,0);
    // How much each category and sub-category is used.
    function usage(state){
      const out={},at=id=>out[id]=out[id]||{rows:0,shops:0,subs:{}};
      for(const m of Object.values(state.months))for(const r of m.rows)if(r.cat){const u=at(r.cat);u.rows++;if(r.sub)u.subs[r.sub]=(u.subs[r.sub]||0)+1;}
      for(const e of state.quick||[])if(e.cat)at(e.cat).rows++;
      const L=learnedOf(state);
      for(const v of [...Object.values(L.shops),...Object.values(L.words)]){const u=at(v.cat);u.shops++;if(v.sub)u.subs[v.sub]=(u.subs[v.sub]||0)+1;}
      return out;
    }

    // ---------- summaries ----------
    const mine=r=>Math.round(r.cents*(r.share??1));
    function summary(rows,set){
      const t={total:0,n:0,need:{},type:{},cat:{},sub:{},small:0,smallN:0,spend:0,spendN:0,review:0};
      const add=(o,k,v)=>{o[k]=(o[k]||0)+v;};
      for(const r of rows){
        if(!r.ok)t.review++;
        if(r.share===0)continue;
        const v=mine(r);t.n++;t.total+=v;
        add(t.need,r.need||'ללא',v);add(t.type,r.type||'ללא',v);add(t.cat,r.cat||'ללא',v);if(r.sub)add(t.sub,r.sub,v);
        if(v>0){t.spend+=v;t.spendN++;if(v<set.small*100){t.small+=v;t.smallN++;}}
      }
      t.smallPct=t.spendN?t.smallN/t.spendN*100:null;
      t.level=t.total>set.high*100?'high':t.total>=set.low*100?'mid':'low';
      // The largest charges that together stay within the first X% of the month (the Excel highlight).
      const top=new Set();let acc=0;
      for(const r of [...rows].sort((a,b)=>mine(b)-mine(a))){const v=mine(r);if(v<=0||acc+v>t.total*set.top/100)break;acc+=v;top.add(r.id);}
      t.top=top;t.topSum=acc;
      return t;
    }
    // Charges that come back every month. The card company also marks single online purchases as standing orders,
    // so one month is enough only for a known service in the shown month.
    function recurring(months,now,cats){
      const service=(cats||FIRST).get('שירותים')?.id;
      const keys=Object.keys(months).sort(),g={};
      for(const k of keys)for(const r of months[k].rows)if(r.share!==0&&r.cents>0&&!r.inst&&r.sec!=='pending')(g[shop(r.name)]=g[shop(r.name)]||[]).push({...r,month:k});
      const out=[];
      for(const list of Object.values(g)){
        const at=new Set(list.map(r=>r.month));
        if(!list.some(r=>r.standing)||!(at.size>1||(list[0].month===now&&list[0].cat===service)))continue;
        list.sort((a,b)=>a.month<b.month?-1:a.month>b.month?1:a.date<b.date?-1:1);
        const last=list[list.length-1],prev=[...list].reverse().find(r=>r.month<last.month)||null;
        out.push({name:last.name,last,prev,months:at.size,change:prev?last.cents-prev.cents:0,missing:!at.has(now)&&last.month<now});
      }
      return out.sort((a,b)=>b.last.cents-a.last.cents);
    }
    // v100: charges that come back every month without a standing order in the file (a subscription paid by card, a gym...):
    // the same shop in at least 3 of the last 6 months up to now, once in each of those months, each amount within 25% of
    // their median. Shops with a standing order are left to recurring(). missing: not (yet) in the month now.
    function repeats(months,now){
      const keys=Object.keys(months).sort().filter(k=>k<=now).slice(-6),g={},standing=new Set();
      for(const k of keys)for(const r of months[k].rows){
        const s=shop(r.name);if(r.standing){standing.add(s);continue;}
        if(r.share===0||r.cents<=0||r.inst||r.sec==='pending')continue;
        (g[s]=g[s]||[]).push({...r,month:k});
      }
      const out=[];
      for(const [s,list] of Object.entries(g)){
        if(standing.has(s))continue;
        const per={};for(const r of list)per[r.month]=(per[r.month]||0)+1;
        const ms=Object.keys(per);
        if(ms.length<3||ms.some(m=>per[m]>1))continue;
        const amts=list.map(r=>r.cents).sort((a,b)=>a-b),med=amts[Math.floor((amts.length-1)/2)];
        if(amts.some(v=>Math.abs(v-med)>med*.25))continue;
        list.sort((a,b)=>a.month<b.month?-1:1);
        const last=list[list.length-1],prev=list[list.length-2];
        out.push({name:last.name,last,prev,months:ms.length,of:keys.length,avg:Math.round(amts.reduce((a,b)=>a+b,0)/amts.length),change:last.cents-prev.cents,missing:!per[now]});
      }
      return out.sort((a,b)=>b.avg-a.avg);
    }
    const installments=rows=>rows.filter(r=>r.inst).map(r=>({row:r,left:r.inst.of-r.inst.n,rest:r.cents*(r.inst.of-r.inst.n)}));
    function gaps(months){
      const keys=Object.keys(months).sort(),out=[];
      for(let k=keys[0];k&&k<keys[keys.length-1];k=shift(k,1))if(!months[k])out.push(k);
      return out;
    }
    // v141: which statement (month × card) was imported, and what is still missing. A card is expected from its first
    // month on; the range runs to the last month imported, or to the month before `today` (its statement is due), if later.
    // cell: {state:'final'|'partial'|'missing'|'before', n, total, asOf, chargeDate}.
    function coverage(state,today){
      const keys=Object.keys(state.months||{}).sort();
      if(!keys.length)return {months:[],cards:[],missing:[]};
      const due=isDate(today)?shift(today.slice(0,7),-1):'',end=due>keys[keys.length-1]?due:keys[keys.length-1];
      const months=[];for(let k=keys[0];k<=end;k=shift(k,1))months.push(k);
      const cards=cardList(state).map(x=>{
        const cells={},miss=[];
        for(const k of months){
          const m=state.months[k],meta=m?.cards?.[x.card],rs=m?m.rows.filter(r=>r.card===x.card):[];
          if(meta||rs.length)cells[k]={state:meta&&meta.final===false?'partial':'final',n:rs.length,total:rs.reduce((a,r)=>a+r.cents,0),asOf:meta?.asOf||'',chargeDate:meta?.chargeDate||'',...(meta?.manual?{manual:true}:{})};
          else if(k<x.first)cells[k]={state:'before'};
          else{cells[k]={state:'missing'};miss.push(k);}
        }
        return {card:x.card,issuer:x.issuer,name:x.name||'',cells,missing:miss};
      });
      return {months,cards,missing:cards.flatMap(c=>c.missing.map(k=>({card:c.card,month:k})))};
    }

    // ---------- cards ----------
    // Every card there is, in the order it first appeared. slot is its place in that order: its colour follows the card
    // and does not move when months are added, removed or filtered.
    function cardList(state){
      const at=new Map(),seen=(c,k,issuer)=>{
        if(!c)return;const x=at.get(c)||{card:c,issuer:'',first:k,last:k,months:new Set()};
        if(issuer)x.issuer=issuer;if(k<x.first)x.first=k;if(k>x.last)x.last=k;x.months.add(k);at.set(c,x);
      };
      for(const k of Object.keys(state.months).sort()){
        const m=state.months[k];
        for(const [c,v] of Object.entries(m.cards||{}))seen(c,k,v.issuer);
        for(const r of m.rows)seen(r.card,k,'');
      }
      return [...at.values()].sort((a,b)=>a.first<b.first?-1:a.first>b.first?1:a.card<b.card?-1:1)
        .map((x,slot)=>({card:x.card,issuer:x.issuer,first:x.first,last:x.last,months:x.months.size,slot,name:state.cardNames?.[x.card]||''}));
    }
    // The name the user gave a card, or the company and the last digits.
    const cardLabel=(state,c)=>state.cardNames?.[c]||c;
    // One summary per card of the rows given; the month's total is the sum of the cards' totals.
    function byCard(rows,set){
      const g={};for(const r of rows)(g[r.card]=g[r.card]||[]).push(r);
      const out={};
      for(const [c,list] of Object.entries(g)){
        const s=summary(list,set),live=list.filter(r=>r.share!==0);
        out[c]={...s,rows:list.length,avg:s.spendN?Math.round(s.spend/s.spendN):0,
          largest:live.reduce((m,r)=>!m||mine(r)>mine(m)?r:m,null),
          standing:sumIf(live,r=>r.standing),standingN:live.filter(r=>r.standing).length,
          abroad:sumIf(live,r=>r.abroad),inst:installments(list).reduce((t,x)=>t+x.rest,0)};
      }
      return out;
    }
    const sumIf=(list,has)=>list.reduce((t,r)=>has(r)?t+mine(r):t,0);
    // Only the rows of one card, in every month (for the screens that filter by card).
    function onlyCard(months,c){
      if(!c)return months;
      const out={};
      for(const [k,m] of Object.entries(months)){const rows=m.rows.filter(r=>r.card===c);if(rows.length||m.cards?.[c])out[k]={cards:m.cards?.[c]?{[c]:m.cards[c]}:{},rows};}
      return out;
    }
    const CARD_NAME=30;
    function nameCard(state,c,raw){
      const name=clean(raw).slice(0,CARD_NAME),cardNames={...state.cardNames};
      if(name&&name!==c)cardNames[c]=name;else delete cardNames[c];
      return {state:{...state,cardNames}};
    }

    // ---------- monthly targets per category (v075) ----------
    // state.targets: {categoryId: agorot}. One amount per month for all the cards together; no target = nothing shown.
    const TARGET_MAX=1e9;
    function setTarget(state,id,cents){
      if(!state.tree.some(c=>c.id===id))return {error:'הקטגוריה לא נמצאה'};
      const targets={...state.targets};
      if(Number.isInteger(cents)&&cents>0&&cents<=TARGET_MAX)targets[id]=cents;else delete targets[id];
      return {state:{...state,targets}};
    }
    // sum: summary() of the month. Categories in the user's order; pace = the part of the month that has passed (0-1), or null.
    // ahead: over half the target, and more than the part of the month that has passed (a bill early in the month is not a warning).
    function targetReport(state,sum,pace){
      return state.tree.filter(c=>state.targets?.[c.id]>0).map(c=>{
        const target=state.targets[c.id],spent=sum.cat[c.id]||0;
        return {id:c.id,name:c.name,target,spent,left:target-spent,pct:spent/target*100,over:spent>target,
          ahead:pace!==null&&pace!==undefined&&pace<1&&spent<=target&&spent>target*Math.max(pace,.5)};
      });
    }

    // ---------- the user's own classifications (v080) ----------
    // state.dims: [{id,name,shop,values:[{id,name}]}]; a charge keeps its values in r.tags ({dimId: valueId}, only the ones set).
    // shop: a value given to a charge also goes to the other charges of the same shop that have none, and to the next files;
    // it is remembered in state.dimShops ({dimId: {shop: valueId}}). Without it the value is for the chosen charges only.
    const DIMS={dims:8,values:40};
    const dimNameError=(list,name,self)=>!name?'צריך לכתוב שם':name.length>LIMIT.name?'השם ארוך מדי':/^ללא\b/.test(name)?'השם הזה שמור':
      list.some(x=>x.id!==self&&x.name.toUpperCase()===name.toUpperCase())?'השם כבר קיים':'';
    const setDim=(state,id,f)=>({...state,dims:(state.dims||[]).map(d=>d.id===id?f(d):d)});
    // f(tags,row) returns the new tags of a charge; a charge whose tags did not change stays the same object.
    function mapTags(state,f){
      let changed=0;const months={};
      for(const [k,m] of Object.entries(state.months)){
        let any=false;const rows=m.rows.map(r=>{const cur=r.tags||{},t=f(cur,r);if(t===cur)return r;any=true;changed++;const n={...r};if(Object.keys(t).length)n.tags=t;else delete n.tags;return n;});
        months[k]=any?{...m,rows}:m;
      }
      return {state:{...state,months},changed};
    }
    function addDim(state,raw){
      const dims=state.dims||[],name=clean(raw),error=dimNameError(dims,name)||(dims.length>=DIMS.dims?'אפשר עד '+DIMS.dims+' סיווגים משלך':'');
      if(error)return {error};
      const d={id:newId('d-'),name,shop:false,values:[]};
      return {state:{...state,dims:[...dims,d]},id:d.id};
    }
    function editDim(state,id,patch){
      const d=(state.dims||[]).find(x=>x.id===id);if(!d)return {error:'הסיווג לא נמצא'};
      const p={};
      if('name' in patch){p.name=clean(patch.name);const error=dimNameError(state.dims,p.name,id);if(error)return {error};}
      if('shop' in patch)p.shop=!!patch.shop;
      return {state:setDim(state,id,x=>({...x,...p}))};
    }
    function removeDim(state,id){
      if(!(state.dims||[]).some(x=>x.id===id))return {error:'הסיווג לא נמצא'};
      const r=mapTags(state,t=>{if(!(id in t))return t;const n={...t};delete n[id];return n;}),dimShops={...r.state.dimShops};delete dimShops[id];
      return {state:{...r.state,dims:r.state.dims.filter(x=>x.id!==id),dimShops},changed:r.changed};
    }
    function addDimValue(state,id,raw){
      const d=(state.dims||[]).find(x=>x.id===id),name=clean(raw);if(!d)return {error:'הסיווג לא נמצא'};
      const error=dimNameError(d.values,name)||(d.values.length>=DIMS.values?'יש יותר מדי ערכים':'');if(error)return {error};
      const v={id:newId('v-'),name};
      return {state:setDim(state,id,x=>({...x,values:[...x.values,v]})),id:v.id};
    }
    function renameDimValue(state,id,val,raw){
      const d=(state.dims||[]).find(x=>x.id===id),name=clean(raw);if(!d||!d.values.some(v=>v.id===val))return {error:'הערך לא נמצא'};
      const error=dimNameError(d.values,name,val);if(error)return {error};
      return {state:setDim(state,id,x=>({...x,values:x.values.map(v=>v.id===val?{...v,name}:v)}))};
    }
    // Its charges go to another value of the same classification, or stay without one.
    function removeDimValue(state,id,val,to){
      const d=(state.dims||[]).find(x=>x.id===id);if(!d||!d.values.some(v=>v.id===val))return {error:'הערך לא נמצא'};
      if(to&&(to===val||!d.values.some(v=>v.id===to)))return {error:'הערך לא נמצא'};
      const r=mapTags(state,t=>{if(t[id]!==val)return t;const n={...t};if(to)n[id]=to;else delete n[id];return n;});
      const shops={};for(const [k,v] of Object.entries(state.dimShops?.[id]||{}))if(v!==val)shops[k]=v;else if(to)shops[k]=to;
      return {state:{...setDim(r.state,id,x=>({...x,values:x.values.filter(v=>v.id!==val)})),dimShops:{...state.dimShops,[id]:shops}},changed:r.changed};
    }
    // Gives the value (or '' = none) to these charges; with a classification by shop, also to the shop's other charges that
    // have no value yet, and to its next charges. only: these charges and nothing else.
    function setTag(state,ids,id,val,only){
      const d=(state.dims||[]).find(x=>x.id===id);if(!d)return {error:'הסיווג לא נמצא'};
      if(val&&!d.values.some(v=>v.id===val))return {error:'הערך לא נמצא'};
      const set=ids instanceof Set?ids:new Set(ids),spread=d.shop&&!only,keys=new Set();
      if(spread)for(const m of Object.values(state.months))for(const r of m.rows)if(set.has(r.id))keys.add(shop(r.name));
      const put=t=>{if((t[id]||'')===val)return t;const n={...t};if(val)n[id]=val;else delete n[id];return n;};
      let own=0;
      const r=mapTags(state,(t,row)=>{
        if(set.has(row.id)){const n=put(t);if(n!==t)own++;return n;}
        return spread&&val&&!t[id]&&keys.has(shop(row.name))?put(t):t;
      });
      let dimShops=state.dimShops||{};
      if(spread){const m={...dimShops[id]};for(const k of keys)if(val)m[k]=val;else delete m[k];dimShops={...dimShops,[id]:m};}
      return {state:{...r.state,dimShops},changed:r.changed-own,spread:!!spread&&keys.size>0};
    }
    // New charges of a remembered shop get its value; a value already there stays.
    function tagByShop(state,rows){
      const dims=(state.dims||[]).filter(d=>d.shop&&Object.keys(state.dimShops?.[d.id]||{}).length);if(!dims.length)return rows;
      return rows.map(r=>{
        const cur=r.tags||{};let t=cur;
        for(const d of dims){const v=state.dimShops[d.id][shop(r.name)];if(v&&!t[d.id]&&d.values.some(x=>x.id===v))t={...t,[d.id]:v};}
        return t===cur?r:{...r,tags:t};
      });
    }
    // How many charges have each value.
    function dimUsage(state){
      const out={};
      for(const m of Object.values(state.months))for(const r of m.rows)for(const [d,v] of Object.entries(r.tags||{})){const o=out[d]=out[d]||{rows:0,values:{}};o.rows++;o.values[v]=(o.values[v]||0)+1;}
      return out;
    }

    // ---------- stored state ----------
    // own: 1 once the user wrote a ceiling. Until then `high` is only our starting number, and no screen may show it as theirs.
    const SETTINGS={small:100,low:3000,high:4000,top:40,own:0};
    const ceiling=set=>set?.high>0&&(set.own===1||set.high!==4000)?set.high:0;
    const str=(v,n)=>String(v??'').slice(0,n),isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
    function normLabel(v,C){
      const c=v&&typeof v==='object'?C.get(v.cat):null;if(!c)return null;
      return {cat:c.id,sub:C.sub(c,v.sub)?.id||'',type:TYPES.includes(v.type)?v.type:'שוטף',need:NEEDS.includes(v.need)?v.need:c.need};
    }
    function normGone(o,present){
      const out={};
      if(o&&typeof o==='object'&&!Array.isArray(o))for(const [k,v] of Object.entries(o))if(!present.has(k))out[str(k,60)]=typeof v==='string'?str(v,60):'';
      return out;
    }
    function normTree(list){
      if(!Array.isArray(list))return freshTree();
      const out=[],ids=new Set(),text=v=>clean(str(v,LIMIT.name));
      for(const c of list.slice(0,LIMIT.cats)){
        const id=str(c?.id,60),name=text(c?.name);if(!id||!name||ids.has(id))continue;ids.add(id);
        const subs=[],seen=new Set();
        for(const s of Array.isArray(c.subs)?c.subs.slice(0,LIMIT.subs):[]){const sid=str(s?.id,60),n=text(s?.name);if(sid&&n&&!seen.has(sid)){seen.add(sid);subs.push({id:sid,name:n});}}
        out.push({id,name,need:NEEDS.includes(c.need)?c.need:'צורך',once:!!c.once,subs,gone:normGone(c.gone,seen)});
      }
      return out.length?out:freshTree();
    }
    function normRow(r,C){
      if(!r||typeof r!=='object'||!isDate(r.date)||!Number.isInteger(r.cents)||!r.id)return null;
      const c=C.get(r.cat),cat=c?.id||'',i=r.inst;
      return {id:str(r.id,200),date:r.date,name:str(r.name,160),cents:r.cents,orig:Number.isFinite(r.orig)?r.orig:null,origCur:str(r.origCur,6),voucher:str(r.voucher,40),
        inst:i&&Number.isInteger(i.n)&&Number.isInteger(i.of)&&i.n>0&&i.of>=i.n?{n:i.n,of:i.of}:null,
        credit:!!r.credit,standing:!!r.standing,abroad:!!r.abroad,online:!!r.online,discount:str(r.discount,20),chargedOn:isDate(r.chargedOn)?r.chargedOn:null,
        sec:['regular','immediate','pending'].includes(r.sec)?r.sec:'regular',card:str(r.card,12),share:[0,.5,1].includes(r.share)?r.share:1,
        cat,sub:C.sub(c,r.sub)?.id||'',need:NEEDS.includes(r.need)?r.need:'',type:TYPES.includes(r.type)?r.type:'חדפ',
        how:['excel','learned','word','mine','rule','old','none'].includes(r.how)?r.how:'none',ok:!!r.ok&&!!cat};
    }
    // What the user wrote down when it was spent, before any statement (quick-expense.js): apart from the charges, so a month
    // with these alone does not pass for a month that was imported. row: the charge it turned out to be; not: charges it is not.
    function normQuick(list,C){
      const out=[],ids=new Set();
      for(const e of Array.isArray(list)?list:[]){
        const id=str(e?.id,60);if(!id||ids.has(id)||!isDate(e.date)||!Number.isInteger(e.cents)||e.cents<=0)continue;ids.add(id);
        const c=C.get(e.cat),cash=e.pay==='cash',not=(Array.isArray(e.not)?e.not:[]).slice(0,20).map(x=>str(x,200));
        out.push({id,date:e.date,cents:e.cents,cat:c?.id||'',sub:C.sub(c,e.sub)?.id||'',note:clean(str(e.note,60)),pay:cash?'cash':'card',
          of:!cash&&Number.isInteger(e.of)&&e.of>1&&e.of<=60?e.of:1,at:Number.isFinite(e.at)?e.at:0,...(e.row?{row:str(e.row,200)}:{}),...(not.length?{not}:{})});
      }
      return out;
    }
    const QUICK_PARTS=['bills','living','spending','out'];
    function normDims(list){
      const out=[],ids=new Set(),names=new Set(),text=v=>clean(str(v,LIMIT.name));
      for(const d of Array.isArray(list)?list.slice(0,DIMS.dims):[]){
        const id=str(d?.id,60),name=text(d?.name);if(!id||!name||ids.has(id)||names.has(name.toUpperCase()))continue;ids.add(id);names.add(name.toUpperCase());
        const values=[],seen=new Set();
        for(const v of Array.isArray(d.values)?d.values.slice(0,DIMS.values):[]){const vid=str(v?.id,60),n=text(v?.name);if(vid&&n&&!seen.has(vid)){seen.add(vid);values.push({id:vid,name:n});}}
        out.push({id,name,shop:!!d.shop,values});
      }
      return out;
    }
    function normTags(t,D){
      if(!isObj(t))return null;const o={};
      for(const [d,v] of Object.entries(t))if(D.get(d)?.has(v))o[d]=v;
      return Object.keys(o).length?o:null;
    }
    function normalize(raw){
      const s={schema:1,settings:{...SETTINGS},tree:freshTree(),gone:{},months:{},shops:{},words:{},history:null,cardNames:{},targets:{},dims:[],dimShops:{},quick:[],quickParts:{}};
      if(!raw||typeof raw!=='object')return s;
      for(const k of Object.keys(SETTINGS)){const v=raw.settings?.[k];if(Number.isFinite(v)&&v>=0&&v<=1e7)s.settings[k]=v;}
      s.tree=normTree(raw.tree);s.gone=normGone(raw.gone,new Set(s.tree.map(c=>c.id)));
      s.dims=normDims(raw.dims);const D=new Map(s.dims.map(d=>[d.id,new Set(d.values.map(v=>v.id))]));
      const C=catalog(s);
      for(const [k,m] of Object.entries(raw.months||{})){
        if(!isMonth(k)||!m||!Array.isArray(m.rows))continue;
        const rows=[],ids=new Set();
        for(const r of m.rows){const n=normRow(r,C);if(n&&!ids.has(n.id)){ids.add(n.id);const t=normTags(r.tags,D);if(t)n.tags=t;rows.push(n);}}
        const cards={};for(const [c,v] of Object.entries(m.cards||{}))if(v&&typeof v==='object')cards[str(c,12)]={issuer:str(v.issuer,40),final:v.final!==false,asOf:isDate(v.asOf)?v.asOf:'',chargeDate:isDate(v.chargeDate)?v.chargeDate:'',...(v.manual===true?{manual:true}:{})};
        s.months[k]={cards,rows};
      }
      s.quick=normQuick(raw.quick,C);
      if(isObj(raw.quickParts))for(const [k,v] of Object.entries(raw.quickParts))if(C.get(k)?.id===k&&QUICK_PARTS.includes(v))s.quickParts[k]=v;
      for(const [k,v] of Object.entries(raw.shops||{})){const l=normLabel(v,C);if(l)s.shops[str(k,160)]={...l,firm:true};}
      for(const [k,v] of Object.entries(raw.words||{})){const l=normLabel(v,C),w=shop(str(k,80));if(l&&w.length>1)s.words[w]=l;}
      if(isObj(raw.targets)){const ids=new Set(s.tree.map(c=>c.id));for(const [k,v] of Object.entries(raw.targets))if(ids.has(k)&&Number.isInteger(v)&&v>0&&v<=TARGET_MAX)s.targets[k]=v;}
      if(isObj(raw.dimShops))for(const [d,m] of Object.entries(raw.dimShops)){const vals=D.get(d);if(!vals||!isObj(m))continue;const o={};for(const [k,v] of Object.entries(m))if(vals.has(v))o[str(k,160)]=v;s.dimShops[d]=o;}
      if(isObj(raw.cardNames))for(const [k,v] of Object.entries(raw.cardNames)){const n=clean(str(v,CARD_NAME));if(k&&n)s.cardNames[str(k,12)]=n;}
      const h=raw.history;
      if(h&&typeof h==='object'){
        const exact={},shops={};
        for(const [k,v] of Object.entries(h.exact||{})){const l=normLabel(v,C);if(l)exact[str(k,200)]=l;}
        for(const [k,v] of Object.entries(h.shops||{})){const l=normLabel(v,C);if(l)shops[str(k,160)]={...l,firm:!!v.firm,d:isDate(v.d)?v.d:''};}
        s.history={exact,shops,rows:Number.isInteger(h.rows)?h.rows:0,sheets:Number.isInteger(h.sheets)?h.sheets:0};
      }
      return s;
    }
    // Categories the user added: losing one while reading must be noticed like losing a charge.
    const countCats=raw=>Array.isArray(raw?.tree)?raw.tree.filter(c=>String(c?.id||'').startsWith('c-')).length:0;
    const countRows=raw=>Object.values(raw?.months||{}).reduce((n,m)=>n+(Array.isArray(m?.rows)?m.rows.length:0),0);
    // For PortfolioStore: two tabs, three-way merge. Rows of a month merge by id, everything else by key.
    function merge(base,here,there,tools){
      const months={},keys=new Set([...Object.keys(here.months),...Object.keys(there.months)]);
      for(const k of keys){
        const b=base.months[k],h=here.months[k],t=there.months[k];
        const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
        if(!h){if(!b||!same(t,b))months[k]=t;continue;}
        if(!t){if(!b||!same(h,b))months[k]=h;continue;}
        months[k]={cards:tools.mergeMap(b?.cards||{},h.cards,t.cards),rows:tools.mergeList(b?.rows||[],h.rows,t.rows)};
      }
      const pick=(b,h,t)=>JSON.stringify(h)===JSON.stringify(b)?t:h;
      const order=x=>x.tree.map(c=>c.id).join('|');
      let tree=tools.mergeList(base.tree,here.tree,there.tree);
      // The order is this tab's, unless only the other tab changed it.
      if(order(here)===order(base)){const at=new Map(there.tree.map((c,i)=>[c.id,i]));tree=[...tree].sort((a,b)=>(at.get(a.id)??99)-(at.get(b.id)??99));}
      if(!tree.length)tree=freshTree();
      const gone=tools.mergeMap(base.gone,here.gone,there.gone);for(const c of tree)delete gone[c.id];
      const out={schema:1,settings:tools.mergeMap(base.settings,here.settings,there.settings),tree,gone,months,shops:tools.mergeMap(base.shops,here.shops,there.shops),words:tools.mergeMap(base.words,here.words,there.words),history:pick(base.history,here.history,there.history),
        cardNames:tools.mergeMap(base.cardNames||{},here.cardNames||{},there.cardNames||{}),
        targets:tools.mergeMap(base.targets||{},here.targets||{},there.targets||{}),
        quick:tools.mergeList(base.quick||[],here.quick||[],there.quick||[]),quickParts:tools.mergeMap(base.quickParts||{},here.quickParts||{},there.quickParts||{}),
        dims:tools.mergeList(base.dims||[],here.dims||[],there.dims||[]),dimShops:tools.mergeMap(base.dimShops||{},here.dimShops||{},there.dimShops||{})};
      for(const k of Object.keys(out.dimShops))if(!out.dims.some(d=>d.id===k))delete out.dimShops[k];
      for(const k of Object.keys(out.targets))if(!tree.some(c=>c.id===k))delete out.targets[k];
      // One tab may have labelled with what the other one removed.
      // A value one tab removed may still be on a charge the other tab tagged.
      const D=new Map(out.dims.map(d=>[d.id,new Set(d.values.map(v=>v.id))]));
      const clean2=mapTags(out,t=>{const n=normTags(t,D)||{};return Object.keys(n).length===Object.keys(t).length?t:n;}).state;
      return mapLabels(clean2,catalog(clean2).fit);
    }
    return {addDim,editDim,removeDim,addDimValue,renameDimValue,removeDimValue,setTag,tagByShop,dimUsage,DIMS,setTarget,targetReport,MONTHS,TYPES,NEEDS,TREE,SETTINGS,ceiling,FOOD,GROCERY,isMonth,isDate,monthName,shift,cents,clean,shop,freshTree,catalog,suggest,ready,build,mergeRows,addStatement,setManual,learnedOf,relabel,setLabel,addCat,editCat,moveCat,removeCat,addSub,renameSub,removeSub,setShop,setWord,dropWord,wordHits,usage,mine,summary,recurring,repeats,installments,gaps,coverage,cardList,cardLabel,byCard,onlyCard,nameCard,normalize,normLabel,countRows,countCats,merge};
  })();
