// Ported from ANAV-OLD scripts/src/97-budget-import.js. Added here: any file format (file-reader.js), and other companies' statements
// (card-statement.js) when the exact reader below does not know the file.
import { BudgetEngine } from './budget-engine.js';
import { readFile } from './file-reader.js';
import { cardStatements } from './card-statement.js';

  // Reads the card company's statement (Isracard, "פירוט עסקאות") and the user's own budget workbook. No DOM.
  // The statement is checked against the total printed in it; nothing is saved here.
export const BudgetImport=(()=>{
    const B=BudgetEngine,clean=B.clean;
    const cellsOf=sheet=>sheet.rows.map(r=>Array.from(r.cells,c=>c?.v??null));
    const tables=sheets=>sheets.map(s=>({name:s.name,rows:cellsOf(s),nums:s.rows.map(r=>r.n)}));
    async function open(buffer,name){return tables((await readFile(buffer,name)).sheets);}
    function date(v){
      if(typeof v==='number'&&v>20000&&v<80000)return new Date(Date.UTC(1899,11,30)+Math.round(v)*864e5).toISOString().slice(0,10);
      const m=clean(v).match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})$/);if(!m)return null;
      const y=m[3].length===2?2000+ +m[3]:+m[3],d=new Date(Date.UTC(y,+m[2]-1,+m[1]));
      return d.getUTCDate()===+m[1]&&d.getUTCMonth()===+m[2]-1?d.toISOString().slice(0,10):null;
    }
    const num=v=>{if(typeof v==='number')return Number.isFinite(v)?v:null;const s=String(v??'').replace(/[^\d.\-]/g,'');return /\d/.test(s)&&Number.isFinite(+s)?+s:null;};
    // ---------- statement ----------
    const SECTIONS=[['pending',/^עסקאות שטרם נקלטו$/],['regular',/^עסקאות למועד חיוב$/],['immediate',/^עסקאות בחיוב (מחוץ למועד|מיידי)$/]];
    function statement(sheets){
      for(const sh of sheets){
        const flat=sh.rows.map(r=>r.map(clean));
        if(!flat.some(r=>r[0]==='פירוט עסקאות')||!flat.some(r=>r[0]==='תאריך רכישה'))continue;
        const out={issuer:'ישראכרט',card:'',month:'',period:'',chargeDate:'',final:true,asOf:'',declared:null,sections:{pending:[],regular:[],immediate:[]},totals:{},matches:null,problems:[]};
        const all=flat.map(r=>r.join(' ')).join('\n');
        const mm=all.match(/פירוט עסקאות\s+(\S+) (\d{4})/);
        if(mm&&B.MONTHS.includes(mm[1]))out.month=mm[2]+'-'+String(B.MONTHS.indexOf(mm[1])+1).padStart(2,'0');
        if(!out.month)throw Error('לא נמצא חודש החיוב בקובץ');
        const cd=all.match(/לחיוב ב-?(\d{1,2})\.(\d{1,2})/);if(cd)out.chargeDate=out.month.slice(0,4)+'-'+cd[2].padStart(2,'0')+'-'+cd[1].padStart(2,'0');
        const ca=all.match(/- (\d{4})(?!\d)/);if(ca)out.card=ca[1];
        out.final=!/החיוב אינו סופי/.test(all);
        const ao=all.match(/נכונים לתאריך (\d{2})\/(\d{2})\/(\d{4})/);if(ao)out.asOf=ao[3]+'-'+ao[2]+'-'+ao[1];
        let sec=null,col=null;
        sh.rows.forEach((raw,i)=>{
          const r=flat[i],head=r[0]||'',at='שורה '+(sh.nums?.[i]??i+1);
          const s=SECTIONS.find(([,re])=>re.test(head));if(s){sec=s[0];col=null;return;}
          if(head==='תאריך רכישה'){col={};r.forEach((h,j)=>{col[h]=j;});return;}
          if(!sec||!col)return;
          if(/^סה"?כ/.test(r[1]||'')){if(sec==='regular')out.declared=num(raw[col['סכום חיוב']]);return;}
          const d=date(raw[0]);
          if(!d){if(head&&r[1])out.problems.push(at+': תאריך לא מזוהה');return;}
          const get=h=>col[h]===undefined?null:raw[col[h]];
          const amount=num(get('סכום חיוב')??get('סכום עסקה'));
          if(amount===null){out.problems.push(at+': סכום לא מזוהה');return;}
          // A pending charge has only the sum of the purchase, in the purchase's own currency.
          const cur=clean(get('מטבע חיוב')||(get('סכום חיוב')===null?get('מטבע עסקה'):'')||'₪');
          if(cur!=='₪'){out.problems.push(at+': חיוב ב־'+cur+' לא נכלל');return;}
          const ex=String(get('פירוט נוסף')??'').split(/[\r\n]+/).map(clean).filter(Boolean).join(' · '),inst=ex.match(/תשלום (\d+) מתוך (\d+)/);
          out.sections[sec].push({date:d,name:clean(get('שם בית עסק')),cents:B.cents(amount),orig:num(get('סכום עסקה')),origCur:clean(get('מטבע עסקה')),voucher:clean(get("מס' שובר")),
            inst:inst?{n:+inst[1],of:+inst[2]}:null,credit:/קרדיט/.test(ex),standing:/הוראת קבע/.test(ex),abroad:/בוצע בחו/.test(ex),online:/אתר חו/.test(ex),
            discount:(ex.match(/הנחה ₪?\s*([\d.,]+)/)||[])[1]||'',chargedOn:date(get('חיוב בחשבון הבנק'))});
        });
        out.period=B.shift(out.month,-1);
        for(const k of Object.keys(out.sections))out.totals[k]=out.sections[k].reduce((a,r)=>a+r.cents,0);
        out.matches=out.declared===null?null:B.cents(out.declared)===out.totals.regular;
        return out;
      }
      return null;
    }
    // ---------- the user's budget workbook: what each charge and shop was labelled ----------
    const F=B.FOOD,OLD={'כלב':'כלב','אוכל':F,'קניות':F,'סופר':F,'השלמות':F,'דלק':'רכב','רכב':'רכב','שירותים':'שירותים'};
    // Older sheets used another vocabulary. Returns null when the old label does not say enough.
    function canon(cat,sub,cats){
      const C=cats||B.catalog(null);cat=clean(cat);sub=clean(sub);
      const to=(id,s)=>{const c=C.get(id);return c?{cat:c.id,sub:C.sub(c,s)?.id||''}:null;};
      const c=cat&&C.match(cat);
      if(c)return sub==='הפלגה'&&c.id!=='הפלגה'&&C.get('הפלגה')?to('הפלגה',''):{cat:c.id,sub:C.matchSub(c,sub)?.id||''};
      if(sub==='הפלגה')return to('הפלגה','');
      if(cat==='פינוק')return /אוכל בחוץ/.test(sub)?to('אוכל בחוץ',''):/מותרות/.test(sub)?to('קניות מותרות',''):null;
      // A dog's own name may serve as the category; the sub-label then says what it is.
      const o=OLD[cat]||(/כלב/.test(sub)?'כלב':'');if(!o)return null;
      return to(o,cat==='דלק'||sub==='דלק'?'דלק':o==='כלב'?(/טיפול/.test(sub)?'טיפולים':'מוצרים לכלב'):o===F?(cat==='השלמות'?'השלמות':/לבית/.test(sub)?'קניות לבית':/עבודה/.test(sub)?'מוצרי עבודה':B.GROCERY):'');
    }
    function history(sheets,state){
      const C=B.catalog(state),out={exact:{},shops:{},rows:0,sheets:0};
      for(const sh of sheets){
        const hr=sh.rows.findIndex(r=>r.some(v=>clean(v)==='בית עסק')&&r.some(v=>clean(v)==='סכום בשקלים'));if(hr<0)continue;
        const H={};sh.rows[hr].forEach((v,i)=>{const t=clean(v);if(t&&H[t]===undefined)H[t]=i;});
        const at=(r,h)=>H[h]===undefined?'':clean(r[H[h]]),body=sh.rows.slice(hr+1).filter(r=>date(r[H['תאריך']])&&at(r,'בית עסק'));
        // A sheet that already uses the current tree outranks older vocabularies.
        const cats=body.map(r=>at(r,'קטגוריה')).filter(Boolean);
        const firm=cats.length>0&&cats.filter(c=>C.match(c)).length>=cats.length*.9&&H['מותרות או צורך']!==undefined;
        let used=0;
        for(const r of body){
          const d=date(r[H['תאריך']]),name=at(r,'בית עסק'),a=num(r[H['סכום בשקלים']]),c=canon(at(r,'קטגוריה'),at(r,'תת קטגוריה'),C);
          if(a===null||!c)continue;
          const type=at(r,'שוטף\\חד"פ'),need=at(r,'מותרות או צורך'),k=B.shop(name);
          const val={cat:c.cat,sub:c.sub,type:B.TYPES.includes(type)?type:'שוטף',need:B.NEEDS.includes(need)?need:C.get(c.cat).need};used++;
          if(firm)out.exact[d+'|'+B.cents(a)+'|'+k]=val;
          if(C.once(c.cat)&&!/BIT/.test(k))continue;
          const old=out.shops[k];
          if(!old||(firm&&!old.firm)||(firm===old.firm&&d>=old.d))out.shops[k]={...val,d,firm};
        }
        if(used){out.sheets++;out.rows+=used;}
      }
      return out.rows?out:null;
    }
    // What a set of files holds. Several downloads of one month and card: only the newest counts.
    function plan(files,state,kept){
      const statements=[],maps=[];let hist=null;const bad=[];
      for(const f of files){
        if(f.error){bad.push({file:f.name,message:f.error});continue;}
        try{
          let s=null,why=null;try{s=statement(f.sheets);}catch(e){why=e;}
          if(s)statements.push({file:f.name,s,pending:false,skip:''});
          else{const h=history(f.sheets,state);if(h)hist=h;else{
            const g=cardStatements(f.sheets,f.name,kept);
            for(const x of g.list)statements.push({file:f.name,s:x,pending:false,skip:''});
            for(const m of g.maps)if(!maps.some(x=>x.t.form===m.t.form))maps.push(m);
            if(!g.list.length&&!g.maps.length)throw why||Error('לא נמצאה בקובץ טבלה של חיובים');
          }}
        }catch(e){bad.push({file:f.name,message:e.message||'לא ניתן לקרוא'});}
      }
      const key=p=>p.s.period+'|'+p.s.card;
      statements.sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:a.s.asOf<b.s.asOf?-1:a.s.asOf>b.s.asOf?1:0);
      statements.forEach((p,i)=>{
        const cur=state.months[p.s.period]?.cards?.[p.s.card];
        if(statements.slice(i+1).some(x=>key(x)===key(p)))p.skip='יש קובץ חדש יותר לחודש הזה';
        else if(cur?.asOf&&p.s.asOf&&p.s.asOf<cur.asOf)p.skip='כבר נקלט קובץ חדש יותר';
      });
      return {statements,history:hist,bad,maps};
    }
    return {open,tables,date,num,statement,history,canon,plan};
  })();
