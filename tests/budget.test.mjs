// Budget area tests, ported from ANAV-OLD tests/budget.test.cjs. Fixtures are made up; only the layout is real.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PortfolioStore as S } from '../js/portfolio-store.js';
import { ExcelImport as X } from '../js/excel-import.js';
import { BudgetEngine as B } from '../js/budget-engine.js';
import { BudgetImport as I } from '../js/budget-import.js';
import fs from 'node:fs';
const plain=x=>JSON.parse(JSON.stringify(x));

// ---- a stored (uncompressed) zip, enough for the reader ----
function zip(files){
  const parts=[],central=[];let off=0;
  for(const [name,text] of Object.entries(files)){
    const n=Buffer.from(name),d=Buffer.from(text),h=Buffer.alloc(30),c=Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50,0);h.writeUInt32LE(d.length,18);h.writeUInt32LE(d.length,22);h.writeUInt16LE(n.length,26);
    c.writeUInt32LE(0x02014b50,0);c.writeUInt32LE(d.length,20);c.writeUInt32LE(d.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(off,42);
    parts.push(h,n,d);central.push(c,n);off+=30+n.length+d.length;
  }
  const cd=Buffer.concat(central),e=Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(Object.keys(files).length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(off,16);
  const b=Buffer.concat([...parts,cd,e]);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
}
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const col=i=>String.fromCharCode(65+i);
function book(sheets,p='x:'){
  const ns=p?' xmlns:x="m"':'',f={};
  f['xl/workbook.xml']='<?xml version="1.0"?><'+p+'workbook'+ns+' xmlns:r="r"><'+p+'sheets>'+sheets.map((s,i)=>'<'+p+'sheet name="'+esc(s[0])+'" sheetId="'+(i+1)+'" r:id="R'+(i+1)+'"/>').join('')+'</'+p+'sheets></'+p+'workbook>';
  f['xl/_rels/workbook.xml.rels']='<Relationships>'+sheets.map((s,i)=>'<Relationship Type="t" Target="/xl/worksheets/sheet'+(i+1)+'.xml" Id="R'+(i+1)+'"/>').join('')+'</Relationships>';
  sheets.forEach((s,i)=>{f['xl/worksheets/sheet'+(i+1)+'.xml']='<?xml version="1.0"?><'+p+'worksheet'+ns+'><'+p+'sheetData>'+s[1].map((r,y)=>r.length?'<'+p+'row r="'+(y+1)+'">'+r.map((v,x)=>v===null?'':typeof v==='number'?'<'+p+'c r="'+col(x)+(y+1)+'"><'+p+'v>'+v+'</'+p+'v></'+p+'c>':'<'+p+'c r="'+col(x)+(y+1)+'" t="str"><'+p+'v>'+esc(v)+'</'+p+'v></'+p+'c>').join('')+'</'+p+'row>':'').join('')+'</'+p+'sheetData></'+p+'worksheet>';});
  return zip(f);
}
const HEAD=['תאריך רכישה','שם בית עסק','סכום עסקה','מטבע עסקה','סכום חיוב','מטבע חיוב',"מס' שובר",'פירוט נוסף'];
const REG=[['02.03.26','סופר לדוגמה',200,'₪',200,'₪','1001',''],['05.03.26','ביטוח לדוגמה',300,'₪',300,'₪','1002','הוראת קבע'],['06.03.26','רהיטי דמיון',900,'₪',150,'₪','1003','תשלום 2 מתוך 6'],
  ['07.03.26','קיוסק דמיון',20,'₪',20,'₪','1004',''],['08.03.26','קיוסק דמיון',20,'₪',20,'₪','1005',''],['09.03.26','העברה בBIT',60,'₪',60,'₪','1006',''],['10.03.26','דמי כרטיס לדוגמה',12,'₪',0,'₪','1007','הנחה ₪12 ']];
const IMM=[['11.03.26','RISTORANTE FINTO   ',25,'€',100,'₪','2001','בוצע בחו"ל','12.03.26'],['12.03.26','NETFLIX',40,'₪',40,'₪','2002','אתר חו"ל\nהוראת קבע','13.03.26'],['13.03.26','SHOP FINTO',-50,'₪',-50,'₪','2003','אתר חו"ל','14.03.26']];
const PEND=[['20.03.26','חנות ממתינה בע"מ ארוך',70,'₪']];
function sheet({reg=REG,imm=IMM,pend=PEND,total,final=false,asOf='21/03/2026',card='1234',month='אפריל 2026'}={}){
  const sum=total??reg.reduce((s,r)=>s+r[4],0);
  return [[],['פירוט עסקאות',null,month],[],['‫מסטרקארד‬ - '+card,null,null,null,null,null,null,'₪ '+sum],['על שם אדם לדוגמה',null,null,null,null,null,null,'לחיוב ב-10.04'],final?[]:['מסגרת:','₪ 1',null,null,null,null,null,'‫*החיוב אינו סופי‬'],[],
    ...(pend.length?[['עסקאות שטרם נקלטו'],HEAD.slice(0,4),...pend,['','סה"כ עסקאות שטרם נקלטו',70,'₪']]:[]),
    ['עסקאות למועד חיוב'],HEAD,...reg,['','סה"כ לחיוב החודש בכרטיס בש"ח','','',sum,'₪','',''],[],
    ['עסקאות בחיוב מחוץ למועד'],[...HEAD,'חיוב בחשבון הבנק'],...imm,[],['תנאים משפטיים\nהנתונים במסך זה אינם סופיים ונכונים לתאריך '+asOf+'\nטקסט']];
}
const parse=async o=>I.statement(await I.open(book([['פירוט עסקאות',sheet(o)]])));
const empty=()=>B.normalize(null);
const month=(s,k='2026-03')=>s.months[k].rows;
const byName=(rows,n)=>rows.find(r=>r.name===n);

test('the statement file is read although every XML tag has a prefix',async()=>{
  const s=await parse();
  assert.equal(s.card,'1234');assert.equal(s.month,'2026-04');assert.equal(s.period,'2026-03','named after the purchases, like the Excel sheets');
  assert.equal(s.chargeDate,'2026-04-10');assert.equal(s.final,false);assert.equal(s.asOf,'2026-03-21');
  assert.deepEqual([s.sections.regular.length,s.sections.immediate.length,s.sections.pending.length],[7,3,1]);
  assert.deepEqual(plain(s.totals),{pending:7000,regular:75000,immediate:9000});
  assert.equal(s.matches,true);assert.equal(s.problems.length,0);
  const f=byName(s.sections.regular,'רהיטי דמיון');assert.deepEqual(plain(f.inst),{n:2,of:6});assert.equal(f.cents,15000);assert.equal(f.orig,900);
  const a=byName(s.sections.immediate,'RISTORANTE FINTO');assert.equal(a.abroad,true);assert.equal(a.origCur,'€');assert.equal(a.chargedOn,'2026-03-12');
  assert.equal(byName(s.sections.immediate,'NETFLIX').standing,true);
});
test('a printed total that does not match, and unreadable rows, are reported',async()=>{
  assert.equal((await parse({total:1})).matches,false);
  const s=await parse({reg:[...REG,['10.03.26','בלי סכום','','₪','','₪','1','']],total:750});
  assert.equal(s.problems.length,1);assert.match(s.problems[0],/סכום לא מזוהה/);
});
test('other workbooks are not statements',async()=>{
  assert.equal(I.statement(await I.open(book([['x',[['סתם','טקסט']]]],''))),null);
});
test('suggestions: known words, trips wait for the user, unknown shops are left empty',async()=>{
  const r=month(B.addStatement(empty(),await parse()).state);
  assert.equal(byName(r,'סופר לדוגמה').cat,B.FOOD);assert.equal(byName(r,'סופר לדוגמה').ok,true);
  assert.equal(byName(r,'ביטוח לדוגמה').sub,'תשלומים לגופים');assert.equal(byName(r,'NETFLIX').sub,'מינויים');
  assert.equal(byName(r,'RISTORANTE FINTO').cat,'טיול - לא מקוזז');assert.equal(byName(r,'RISTORANTE FINTO').ok,false);
  assert.equal(byName(r,'קיוסק דמיון').cat,'');assert.equal(byName(r,'קיוסק דמיון').ok,false);
  assert.equal(byName(r,'SHOP FINTO').cat,'קיזוז','a refund');assert.equal(byName(r,'העברה בBIT').ok,false);
});
test('the month summary counts each charge once and nothing is shifted',async()=>{
  const r=month(B.addStatement(empty(),await parse()).state),s=B.summary(r,B.SETTINGS);
  assert.equal(s.total,84000);assert.equal(s.n,10);
  const all=o=>Object.values(o).reduce((a,b)=>a+b,0);
  for(const k of ['need','type','cat'])assert.equal(all(s[k]),s.total,k+' adds up to the month');
  assert.equal(s.cat['שירותים'],34000);assert.equal(s.sub['מינויים'],4000);
  // Zero charges and refunds are not small purchases.
  assert.equal(s.smallN,4);assert.equal(s.small,2000+2000+6000+4000);assert.equal(Math.round(s.smallPct),50);
  assert.equal(s.level,'low');assert.equal(B.summary(r,{...B.SETTINGS,low:840,high:900}).level,'mid');assert.equal(B.summary(r,{...B.SETTINGS,low:1,high:800}).level,'high');
  assert.deepEqual([...s.top].map(id=>r.find(x=>x.id===id).name),['ביטוח לדוגמה'],'largest charges within 40%');
});
test('half and excluded charges change the summary, not the charge',async()=>{
  const st=B.addStatement(empty(),await parse()).state,r=month(st).map(x=>x.name==='ביטוח לדוגמה'?{...x,share:.5}:x.name==='סופר לדוגמה'?{...x,share:0}:x),s=B.summary(r,B.SETTINGS);
  assert.equal(s.total,84000-15000-20000);assert.equal(s.n,9);assert.equal(byName(r,'ביטוח לדוגמה').cents,30000);
});
test('labelling a charge teaches the shop; a trip or one charge only does not',async()=>{
  const st=B.addStatement(empty(),await parse()).state,ids=month(st).filter(r=>r.name==='קיוסק דמיון').map(r=>r.id);
  assert.equal(new Set(ids).size,2);
  const a=B.setLabel(st,ids[0],{cat:'קניות מותרות'});
  assert.equal(a.changed,1);assert.equal(month(a.state).find(r=>r.id===ids[1]).cat,'קניות מותרות');assert.equal(month(a.state).find(r=>r.id===ids[0]).need,'מותרות');
  const next=B.addStatement(a.state,await parse({month:'מאי 2026'})).state;
  assert.equal(byName(month(next,'2026-04'),'קיוסק דמיון').how,'learned');
  const only=B.setLabel(st,ids[0],{cat:'קניות מותרות'},true);
  assert.equal(only.changed,0);assert.equal(Object.keys(only.state.shops).length,0);assert.equal(month(only.state).find(r=>r.id===ids[1]).cat,'');
  const trip=B.setLabel(st,ids[0],{cat:'טיול - מקוזז'});assert.equal(Object.keys(trip.state.shops).length,0);assert.equal(trip.changed,0);
});
test('a newer file of the same month keeps labels, shares and approvals, and adds nothing twice',async()=>{
  let st=B.addStatement(empty(),await parse(),{pending:true}).state;
  const id=n=>byName(month(st),n).id;
  st=B.setLabel(st,id('קיוסק דמיון'),{cat:'אוכל בחוץ'}).state;
  st=B.setLabel(st,id('חנות ממתינה בע"מ ארוך'),{cat:'ביגוד'}).state;
  st={...st,months:{'2026-03':{...st.months['2026-03'],rows:month(st).map(r=>r.name==='סופר לדוגמה'?{...r,share:.5}:r.name==='RISTORANTE FINTO'?{...r,ok:true}:r)}}};
  const same=B.addStatement(st,await parse(),{pending:true});
  assert.equal(same.rows.length,11);assert.equal(same.added,0);assert.equal(same.removed,0);
  // The pending charge got its voucher, with its name cut shorter.
  const later=B.addStatement(st,await parse({pend:[],reg:[...REG,['20.03.26','חנות ממתינה בע"מ',70,'₪',70,'₪','1010','']],asOf:'10/04/2026',final:true}));
  const r=month(later.state);
  assert.equal(r.length,11);assert.equal(later.added,0);assert.equal(byName(r,'חנות ממתינה בע"מ').cat,'ביגוד');
  assert.equal(byName(r,'קיוסק דמיון').how,'mine');assert.equal(byName(r,'סופר לדוגמה').share,.5);assert.equal(byName(r,'RISTORANTE FINTO').ok,true);
  assert.equal(later.state.months['2026-03'].cards['1234'].final,true);
});
test('two cards share a month without touching each other',async()=>{
  const a=B.addStatement(empty(),await parse()).state,b=B.addStatement(a,await parse({card:'9999'})).state;
  assert.equal(month(b).length,20);assert.equal(new Set(month(b).map(r=>r.id)).size,20);
  assert.deepEqual(Object.keys(b.months['2026-03'].cards).sort(),['1234','9999']);
  assert.equal(month(B.addStatement(b,await parse()).state).length,20);
});
test('several downloads of one month: only the newest is imported, and an older one never replaces it',async()=>{
  const f=async(n,o)=>({name:n,sheets:await I.open(book([['פירוט עסקאות',sheet(o)]]))});
  const p=I.plan([await f('new',{asOf:'30/03/2026'}),await f('old',{asOf:'21/03/2026'}),{name:'x',error:'bad'}],empty());
  assert.deepEqual(plain(p.statements.map(s=>[s.file,!!s.skip])),[['old',true],['new',false]]);assert.equal(p.bad.length,1);
  const st=B.addStatement(empty(),p.statements[1].s).state;
  assert.match(I.plan([await f('old',{})],st).statements[0].skip,/כבר נקלט/);
});

const WB=[['ישן',[['תאריך ','בית עסק','סכום בשקלים','שוטף\\חד"פ','קטגוריה','תת קטגוריה'],['02.01.26','קיוסק דמיון',33,'שוטף','פינוק','מותרות'],['03.01.26','מכבסת דמיון',44,'שוטף','שירותים','מינויים'],['04.01.26','עמום',5,'שוטף','פינוק','משהו']]],
  ['חדש',[['תאריך ','בית עסק','סכום בשקלים','שוטף\\חד"פ','מותרות או צורך','קטגוריה','תת קטגוריה','סיכום'],['02.03.26','סופר לדוגמה',200,'חדפ','מותרות','קניות מותרות',null,null],['11.03.26','RISTORANTE FINTO',100,'חדפ','מותרות','טיול - מקוזז'],['07.03.26','קיוסק דמיון',20,'שוטף','צורך',B.FOOD,'השלמות']]]];
test('the workbook teaches: this very charge first, then the shop, the current vocabulary over the old one',async()=>{
  const h=I.history(await I.open(book(WB,'')));
  assert.equal(h.sheets,2);assert.equal(h.rows,5,'a label that does not say enough is skipped');
  const st=B.addStatement({...empty(),history:h},await parse()).state,r=month(st);
  const s=byName(r,'סופר לדוגמה');assert.equal(s.how,'excel');assert.equal(s.cat,'קניות מותרות');assert.equal(s.type,'חדפ');
  const t=byName(r,'RISTORANTE FINTO');assert.equal(t.cat,'טיול - מקוזז');assert.equal(t.ok,true);assert.equal(h.shops['RISTORANTE FINTO'],undefined,'a trip is not remembered for the shop');
  const k=r.filter(x=>x.name==='קיוסק דמיון');assert.deepEqual(plain(k.map(x=>[x.how,x.cat,x.sub])),[['excel',B.FOOD,'השלמות'],['learned',B.FOOD,'השלמות']]);
  assert.equal(h.shops['מכבסת דמיון'].firm,false);
});
test('learning later relabels what the user did not touch',async()=>{
  let st=B.addStatement(empty(),await parse()).state;
  st=B.setLabel(st,byName(month(st),'סופר לדוגמה').id,{cat:'כלב'},true).state;
  st=B.relabel({...st,history:I.history(await I.open(book(WB,'')))});
  assert.equal(byName(month(st),'סופר לדוגמה').cat,'כלב');assert.equal(byName(month(st),'RISTORANTE FINTO').cat,'טיול - מקוזז');
});
test('recurring charges, price changes, missing ones, instalments and missing months',async()=>{
  let st=B.addStatement(empty(),await parse()).state;
  st=B.addStatement(st,await parse({month:'יוני 2026',reg:REG.map(r=>r[1]==='ביטוח לדוגמה'?[...r.slice(0,2),330,'₪',330,...r.slice(5)]:r),imm:IMM.filter(r=>r[1]!=='NETFLIX')})).state;
  const list=B.recurring(st.months,'2026-05'),ins=list.find(x=>x.name==='ביטוח לדוגמה'),nf=list.find(x=>x.name==='NETFLIX');
  assert.equal(ins.change,3000);assert.equal(ins.months,2);assert.equal(ins.missing,false);
  assert.equal(nf,undefined,'seen once, and not in this month');
  assert.equal(B.recurring(st.months,'2026-03').find(x=>x.name==='NETFLIX').months,1);
  assert.equal(list.some(x=>x.name==='קיוסק דמיון'),false);
  const i=B.installments(month(st))[0];assert.deepEqual([i.left,i.rest],[4,60000]);
  assert.deepEqual(plain(B.gaps(st.months)),['2026-04']);
});
test('stored state: round trip, and bad records are dropped without breaking the rest',async()=>{
  const st=B.addStatement(empty(),await parse()).state,again=B.normalize(JSON.parse(JSON.stringify(st)));
  assert.deepEqual(plain(again),plain(st));
  const bad=JSON.parse(JSON.stringify(st));bad.months['2026-03'].rows.push({id:'z',date:'nope',cents:1},{id:'y',date:'2026-03-01',cents:1.5});bad.months.junk={rows:[]};bad.shops={a:{cat:'לא קיים'}};bad.settings.high=-4;
  const n=B.normalize(bad);assert.equal(month(n).length,10);assert.deepEqual(Object.keys(n.months),['2026-03']);assert.deepEqual(plain(n.shops),{});assert.equal(n.settings.high,4000);
});

test('the category list is stored, and old data without one keeps every label',async()=>{
  const st=B.addStatement(empty(),await parse()).state,old=JSON.parse(JSON.stringify(st));delete old.tree;delete old.gone;delete old.words;
  assert.deepEqual(plain(B.normalize(old)),plain(st));
  assert.equal(st.tree.length,Object.keys(B.TREE).length);
  const bad=JSON.parse(JSON.stringify(st));bad.tree.push({id:'',name:'x'},{id:'c-1',name:'  '},null,{id:st.tree[0].id,name:'כפול'});
  assert.equal(B.normalize(bad).tree.length,st.tree.length);
  assert.equal(B.normalize({tree:[]}).tree.length,st.tree.length,'never without categories');
});
test('a rename touches no charge and is understood by the rules and by sheets with either name',async()=>{
  const before=B.addStatement(empty(),await parse()).state,st=B.editCat(before,B.FOOD,{name:'מכולת הבית'}).state,C=B.catalog(st);
  assert.deepEqual(plain(st.months),plain(before.months));assert.equal(C.name(byName(month(st),'סופר לדוגמה').cat),'מכולת הבית');
  assert.equal(byName(B.addStatement(st,await parse({month:'מאי 2026'})).state.months['2026-04'].rows,'סופר לדוגמה').cat,B.FOOD);
  for(const n of [B.FOOD,'מכולת הבית'])assert.equal(I.canon(n,'השלמות',C).cat,B.FOOD);
  const taken=B.addCat(B.editCat(st,'רכב',{name:'תחבורה'}).state,'רכב');assert.notEqual(taken.id,'רכב','the old name is free, as another category');
  assert.equal(I.canon('רכב','',B.catalog(taken.state)).cat,taken.id);
  assert.match(B.editCat(st,'רכב',{name:'מכולת הבית'}).error,/כבר קיים/);assert.match(B.addCat(st,'  ').error,/שם/);assert.match(B.addCat(st,'ללא קטגוריה').error,/שמור/);
  const r=B.renameSub(st,'שירותים','מינויים','מנויים').state;assert.equal(B.catalog(r).subName('שירותים','מינויים'),'מנויים');
});
test('a removed category hands over its charges, shops and rules, or leaves them to be labelled',async()=>{
  let st=B.addStatement(empty(),await parse()).state;
  st=B.setLabel(st,byName(month(st),'קיוסק דמיון').id,{cat:B.FOOD}).state;
  const n=month(st).filter(r=>r.cat===B.FOOD).length,total=B.summary(month(st),st.settings).total;
  const to=B.removeCat(st,B.FOOD,'אוכל בחוץ');assert.equal(to.changed,n);
  assert.equal(to.state.shops['קיוסק דמיון'].cat,'אוכל בחוץ');assert.equal(month(to.state).some(r=>r.cat===B.FOOD),false);
  assert.equal(B.summary(month(to.state),st.settings).total,total);
  assert.equal(byName(B.addStatement(to.state,await parse({month:'מאי 2026'})).state.months['2026-04'].rows,'סופר לדוגמה').cat,'אוכל בחוץ','the general rule follows');
  const none=B.removeCat(st,B.FOOD,'').state,r=byName(month(none),'סופר לדוגמה');
  assert.deepEqual([r.cat,r.ok,r.how],['',false,'none']);assert.equal(none.shops['קיוסק דמיון'],undefined);
  assert.equal(byName(month(B.relabel(none)),'סופר לדוגמה').cat,'','a rule without a category is skipped');
  assert.deepEqual(plain(B.normalize(JSON.parse(JSON.stringify(to.state)))),plain(to.state));
  const back=B.addCat(none,B.FOOD);assert.equal(back.id,B.FOOD);assert.equal(byName(month(B.relabel(back.state)),'סופר לדוגמה').cat,B.FOOD);
  let one=st;for(const c of one.tree.slice(1))one=B.removeCat(one,c.id,'').state;assert.match(B.removeCat(one,one.tree[0].id,'').error,/לפחות/);
});
test('what waits for a look: a trip and money between people, not a charge of zero',()=>{
  const C=B.catalog(B.normalize(null)),s=cat=>({how:'rule',cat});
  assert.deepEqual([[0,'קיזוז'],[500,'קיזוז'],[-500,'קיזוז'],[500,'טיול - לא מקוזז'],[500,'רכב']].map(([c,k])=>B.ready({cents:c},s(k),C)),[true,false,true,false,true]);
});
test('sub-categories: add, remove with and without a replacement',async()=>{
  let st=B.addStatement(empty(),await parse()).state;
  const a=B.addSub(st,'שירותים','בידור');st=a.state;assert.match(B.addSub(st,'שירותים','בידור').error,/קיים/);
  const id=byName(month(st),'NETFLIX').id,moved=B.removeSub(st,'שירותים','מינויים',a.id);
  assert.equal(moved.changed,month(st).filter(r=>r.sub==='מינויים').length);assert.equal(month(moved.state).find(r=>r.id===id).sub,a.id);
  assert.equal(byName(B.addStatement(moved.state,await parse({month:'מאי 2026'})).state.months['2026-04'].rows,'NETFLIX').sub,a.id);
  assert.equal(month(B.removeSub(st,'שירותים','מינויים','').state).find(r=>r.id===id).sub,'');
});
test('a new default need changes what had the old default, not what was set otherwise',async()=>{
  let st=B.addStatement(empty(),await parse()).state;
  const s=byName(month(st),'סופר לדוגמה');st=B.setLabel(st,s.id,{need:'מותרות'},true).state;
  const o=month(st).filter(r=>r.cat===B.FOOD&&r.id!==s.id).length,r=B.editCat(st,B.FOOD,{need:'אחר'});
  assert.equal(r.changed,o);assert.equal(month(r.state).find(x=>x.id===s.id).need,'מותרות');
});
test('words of the user come before the general rules and after the shop; a one-charge category is not learned',async()=>{
  let st=B.addStatement(empty(),await parse()).state;
  st=B.setWord(st,'לדוגמה',{cat:'רכב'}).state;
  assert.deepEqual([byName(month(st),'סופר לדוגמה').cat,byName(month(st),'סופר לדוגמה').how,byName(month(st),'סופר לדוגמה').ok],['רכב','word',true]);
  st=B.setWord(st,'סופר לדוגמה',{cat:'כלב'}).state;assert.equal(byName(month(st),'סופר לדוגמה').cat,'כלב','the longer word');
  assert.ok(B.wordHits(st,'לדוגמה')>=1);
  st=B.setLabel(st,byName(month(st),'סופר לדוגמה').id,{cat:'אלכוהול'}).state;
  assert.equal(byName(B.addStatement(st,await parse({month:'מאי 2026'})).state.months['2026-04'].rows,'סופר לדוגמה').cat,'אלכוהול');
  st=B.dropWord(st,'לדוגמה').state;assert.equal(byName(month(st),'ביטוח לדוגמה').cat,'שירותים');
  assert.match(B.setWord(st,'א',{cat:'רכב'}).error,/אותיות/);assert.match(B.setWord(st,'מילה',{cat:''}).error,/קטגוריה/);
  const c=B.addCat(st,'אירוע'),once=B.editCat(c.state,c.id,{once:true}).state;
  assert.equal(B.setLabel(once,byName(month(once),'קיוסק דמיון').id,{cat:c.id}).spread,false);
});
test('editing a remembered shop changes the charges that follow it, not the ones labelled otherwise',async()=>{
  let st=B.addStatement(empty(),await parse()).state;
  const k=month(st).filter(r=>r.name==='קיוסק דמיון');st=B.setLabel(st,k[0].id,{cat:'אלכוהול'}).state;
  st=B.setLabel(st,k[1].id,{cat:'ביגוד'},true).state;
  const r=B.setShop(st,'קיוסק דמיון',{cat:'רכב',sub:'דלק'});
  assert.equal(month(r.state).find(x=>x.id===k[0].id).cat,'רכב');assert.equal(month(r.state).find(x=>x.id===k[1].id).cat,'ביגוד');assert.equal(r.changed,1);
  const v=plain(r.state.shops['קיוסק דמיון']);assert.deepEqual([v.cat,v.sub,v.need,v.firm],['רכב','דלק','צורך',true]);
});

function memory(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,key:i=>[...m.keys()][i]??null,get length(){return m.size;},setItem:(k,v)=>m.set(k,String(v)),map:m};}
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const open=storage=>{const s=S.create({storage,key:'anav.budget.v1',normalize:B.normalize,kind:{merge:(b,m,t)=>B.merge(b,m,t,S),valid:d=>[d.months,d.shops].every(v=>v===undefined||isObj(v)),count:B.countRows,missingIds:()=>false}});return {s,st:s.load().state};};
test('two tabs: labels and months from both are kept, and a deleted month stays deleted',async()=>{
  const m=memory(),first=open(m);first.st=first.s.save(B.addStatement(first.st,await parse()).state).state;
  const a=open(m),b=open(m),id=n=>byName(month(a.st),n).id;
  a.s.save(B.setLabel(a.st,id('ביטוח לדוגמה'),{cat:'רכב'}).state);
  const r=b.s.save(B.addStatement(B.setLabel(b.st,id('סופר לדוגמה'),{cat:'כלב'}).state,await parse({month:'מאי 2026'})).state);
  assert.equal(r.merged,true);
  const now=open(m).st;
  assert.equal(byName(month(now),'ביטוח לדוגמה').cat,'רכב');assert.equal(byName(month(now),'סופר לדוגמה').cat,'כלב');assert.deepEqual(Object.keys(now.months).sort(),['2026-03','2026-04']);assert.equal(Object.keys(now.shops).length,2);
  const c=open(m),d=open(m);c.s.save({...c.st,months:{'2026-04':c.st.months['2026-04']}});d.s.save({...d.st,settings:{...d.st.settings,high:5000}});
  const end=open(m).st;assert.deepEqual(Object.keys(end.months),['2026-04']);assert.equal(end.settings.high,5000);
});
test('two tabs: a category removed in one while the other one uses it, and lists edited in both',async()=>{
  const m=memory(),first=open(m);first.s.save(B.addStatement(first.st,await parse()).state);
  const a=open(m),b=open(m);
  a.s.save(B.removeCat(a.st,'אלכוהול','אוכל בחוץ').state);
  const added=B.addCat(b.st,'חדשה בטאב');
  b.s.save(B.setLabel(added.state,byName(month(b.st),'סופר לדוגמה').id,{cat:'אלכוהול'}).state);
  const now=open(m).st;
  assert.equal(byName(month(now),'סופר לדוגמה').cat,'אוכל בחוץ');assert.equal(now.shops['סופר לדוגמה'].cat,'אוכל בחוץ');
  assert.equal(now.tree.some(c=>c.id==='אלכוהול'),false);assert.equal(now.tree.some(c=>c.id===added.id),true);
});
test('damaged budget text is copied before anything is written',()=>{
  const m=memory();m.setItem('anav.budget.v1','{"months":[1]');
  const t=open(m);t.s.save(B.normalize(null));
  assert.ok([...m.map].some(([k,v])=>k.startsWith('anav.budget.v1.damaged.')&&v==='{"months":[1]'));
});

test.skip('the area is wired: markup, modules, styles, and no figures in the HTML', /* UI not ported yet: reads ANAV-OLD markup/styles */ ()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),man=require('../tools/manifest.json'),js=n=>man.javascript.indexOf(n),css=n=>man.css.indexOf(n);
  assert.match(html,/data-area-target="budget" aria-controls="budgetApp"/);
  for(const v of ['month','fixed','months','labels']){assert.match(html,new RegExp('id="budgetTab-'+v+'" data-budget-view="'+v+'" aria-controls="budgetView-'+v+'"'));assert.match(html,new RegExp('<div class="invest-body" id="budgetBody-'+v+'"></div>'));}
  assert.ok(js('97-excel-import')<js('97-budget-engine')&&js('97-budget-engine')<js('97-budget-import')&&js('97-budget-import')<js('98-area-shell')&&js('98-investments')<js('98-budget')&&js('98-budget')<js('99-startup'));
  assert.ok(css('99-investments')<css('99-budget')&&css('99-budget')<css('99-fit-and-tips'));
  const area=html.slice(html.indexOf('id="budgetApp"'),html.indexOf('class="mobile-summary"'));assert.doesNotMatch(area,/[₪$]\s?\d|\d\s?[₪$%]/);
  const src=null;assert.doesNotMatch(src,/\bconst cats=(?!\(\)=>)/,'cats() is the category list');assert.doesNotMatch(src,/mirvach\.finance/);assert.doesNotMatch(src,/setItem\(KEY,/,'the budget is saved only through the store');
});

test.skip('dense rows: a remembered choice that changes only the look', /* UI not ported yet: reads ANAV-OLD markup/styles */ ()=>{
  const src=null,css=fs.readFileSync(path.join(root,'styles/src/99-budget.css'),'utf8');
  assert.match(src,/dense:ui\.dense/);assert.match(src,/ui\.dense=s\.dense===true/);assert.match(src,/classList\.toggle\('bud-dense',ui\.dense\)/);
  assert.match(css,/\.bud-dense \.bud-table td\{[^}]*height:26px/);
});
test('card by card: the cards in the order they first came, totals that add up to the month, and one card alone',async()=>{
  let st=B.addStatement(empty(),await parse({card:'9999',month:'מאי 2026'})).state;
  st=B.addStatement(st,await parse()).state;st=B.addStatement(st,await parse({card:'5555'})).state;
  const L=B.cardList(st);
  assert.deepEqual(plain(L.map(x=>[x.card,x.slot,x.first,x.months])),[['1234',0,'2026-03',1],['5555',1,'2026-03',1],['9999',2,'2026-04',1]],'first month, then the number; the slot keeps the colour');
  const rows=month(st),per=B.byCard(rows,st.settings),whole=B.summary(rows,st.settings);
  assert.deepEqual(Object.keys(per).sort(),['1234','5555']);
  assert.equal(per['1234'].total+per['5555'].total,whole.total);
  assert.equal(per['1234'].total,B.summary(rows.filter(r=>r.card==='1234'),st.settings).total);
  assert.equal(per['1234'].standingN,2);assert.equal(per['1234'].inst,60000);assert.ok(per['1234'].abroad>0);
  assert.equal(per['1234'].largest.name,'ביטוח לדוגמה');
  const one=B.onlyCard(st.months,'9999');
  assert.deepEqual(Object.keys(one),['2026-04']);assert.ok(one['2026-04'].rows.every(r=>r.card==='9999'));
  assert.deepEqual(Object.keys(B.onlyCard(st.months,'1234')['2026-03'].cards),['1234']);
  assert.equal(B.onlyCard(st.months,''),st.months,'no card chosen: every month as it is');
});
test('a card can be given a name; it is stored, merged between tabs, and an empty name gives the number back',async()=>{
  const st=B.addStatement(empty(),await parse()).state;
  const named=B.nameCard(st,'1234','  הכרטיס של דנה ').state;
  assert.equal(named.cardNames['1234'],'הכרטיס של דנה');assert.equal(B.cardLabel(named,'1234'),'הכרטיס של דנה');assert.equal(B.cardList(named)[0].name,'הכרטיס של דנה');
  assert.equal(B.nameCard(named,'1234','').state.cardNames['1234'],undefined);assert.equal(B.cardLabel(st,'1234'),'1234');
  assert.equal(B.nameCard(st,'1234','x'.repeat(80)).state.cardNames['1234'].length,30);
  assert.deepEqual(plain(B.normalize(JSON.parse(JSON.stringify(named)))),plain(named));
  assert.deepEqual(plain(B.normalize({...plain(named),cardNames:{'1234':'   ',5555:'בסדר'}}).cardNames),{5555:'בסדר'});
  assert.deepEqual(plain(B.normalize({...plain(named),cardNames:['x']}).cardNames),{});
  const there=B.nameCard(st,'7777','השני').state,m=B.merge(st,named,there,S);
  assert.deepEqual(plain(m.cardNames),{1234:'הכרטיס של דנה',7777:'השני'});
  assert.equal(month(named).length,month(st).length,'a name changes no charge');
});
test.skip('card screens: the picker filters the other screens but edits keep every card', /* UI not ported yet: reads ANAV-OLD markup/styles */ ()=>{
  const src=null,html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert.match(html,/id="budCard"/);assert.match(html,/data-budget-view="cards"/);assert.match(html,/id="budgetBody-cards"/);
  assert.match(src,/const mapRows=f=>\(\{\.\.\.bg,months:\{\.\.\.bg\.months,\[ui\.month\]:\{\.\.\.bg\.months\[ui\.month\],rows:rows\(\)\.map\(f\)/,'edits map over every card of the month');
  assert.match(src,/return vis\(\)\.filter/);assert.match(src,/card:ui\.card/);
});

// ---- v075: a monthly target per category ----
test('targets: set, clear, cleaned when read, and gone with their category',()=>{
  const s0=B.normalize({}),[a,b]=s0.tree.map(c=>c.id);
  let s=B.setTarget(s0,a,150000).state;
  assert.equal(s.targets[a],150000);
  assert.equal(B.setTarget(s0,'nope',100).error,'הקטגוריה לא נמצאה');
  assert.equal(B.setTarget(s,a,0).state.targets[a],undefined);          // zero or empty clears it
  assert.equal(B.setTarget(s,a,12.5).state.targets[a],undefined);       // only whole agorot
  const read=B.normalize({...plain(s),targets:{[a]:150000,[b]:-5,ghost:100}});
  assert.deepEqual(plain(read.targets),{[a]:150000});
  assert.deepEqual(plain(B.normalize({tree:s.tree}).targets),{});       // an older copy without targets
  assert.equal(B.removeCat(s,a,b).state.targets[a],undefined);
});
test('targets: merged by category between tabs; a removed category takes its target with it',()=>{
  const base=B.normalize({}),[a,b,c]=base.tree.map(x=>x.id);
  const here=B.setTarget(base,a,100000).state,there=B.setTarget(base,b,200000).state;
  assert.deepEqual(plain(B.merge(base,here,there,S).targets),{[a]:100000,[b]:200000});
  const withC=B.setTarget(base,c,5000).state,removed=B.removeCat(withC,c,a).state;
  assert.equal(B.merge(withC,removed,B.setTarget(withC,a,7000).state,S).targets[c],undefined);
});
test('targets report: spent against the target, and ahead of the month\'s pace',()=>{
  const s0=B.normalize({}),[a,b]=s0.tree.map(x=>x.id);
  const s=B.setTarget(B.setTarget(s0,a,100000).state,b,50000).state;
  const sum={cat:{[a]:60000,[b]:70000}};
  const r=B.targetReport(s,sum,.5);
  assert.deepEqual(plain(r.map(x=>[x.id,x.spent,x.left,x.over,x.ahead])),[[a,60000,40000,false,true],[b,70000,-20000,true,false]]);
  assert.equal(B.targetReport(s,sum,null)[0].ahead,false);              // a finished month has no pace
  assert.equal(B.targetReport(s,{cat:{[a]:20000}},.05)[0].ahead,false); // an early bill, under half the target
  assert.equal(B.targetReport(s0,sum,.5).length,0);
});

// ---- v080: classifications the user makes ----
test('own classification: values, charges, by shop and the next files',()=>{
  const r0=(id,name,cents)=>({id,date:'2026-03-0'+id.slice(-1),name,cents,card:'1111',share:1,how:'none'});
  let s=B.normalize({months:{'2026-03':{cards:{'1111':{final:true}},rows:[r0('a1','גן ירקות',1000),r0('a2','גן ירקות',2000),r0('a3','אחר',500)]}}});
  assert.equal(B.addDim(s,'').error,'צריך לכתוב שם');
  let r=B.addDim(s,'פרויקט');s=r.state;const d=r.id;
  assert.equal(B.addDim(s,'פרויקט').error,'השם כבר קיים');
  r=B.addDimValue(s,d,'שיפוץ');s=r.state;const fix=r.id;
  r=B.addDimValue(s,d,'חתונה');s=r.state;const wed=r.id;
  // per charge
  r=B.setTag(s,['a1'],d,fix);s=r.state;
  assert.deepEqual(plain(s.months['2026-03'].rows.map(x=>x.tags?.[d]||'')),[fix,'','']);
  // by shop: the other charge of the shop too, and remembered
  s=B.editDim(s,d,{shop:true}).state;
  r=B.setTag(s,['a1'],d,wed);s=r.state;
  assert.equal(r.changed,1);assert.ok(r.spread);
  assert.deepEqual(plain(s.months['2026-03'].rows.map(x=>x.tags?.[d]||'')),[wed,wed,'']);
  assert.equal(s.dimShops[d][B.shop('גן ירקות')],wed);
  assert.deepEqual(plain(B.tagByShop(s,[{id:'n',name:'גן ירקות'}])[0].tags),{[d]:wed});
  // stored and read back; a value that does not exist is dropped
  const back=B.normalize(plain(s));
  assert.deepEqual(plain(back.dims),plain(s.dims));
  assert.equal(back.months['2026-03'].rows[0].tags[d],wed);
  const bad=plain(s);bad.months['2026-03'].rows[2].tags={[d]:'v-nope',x:'y'};
  assert.equal(B.normalize(bad).months['2026-03'].rows[2].tags,undefined);
  // removing a value moves its charges; removing the classification clears them
  r=B.removeDimValue(s,d,wed,fix);
  assert.equal(r.changed,2);assert.equal(r.state.months['2026-03'].rows[1].tags[d],fix);
  r=B.removeDim(s,d);
  assert.equal(r.state.dims.length,0);assert.ok(r.state.months['2026-03'].rows.every(x=>!x.tags));
  assert.equal(r.state.dimShops[d],undefined);
});
test('own classification: two tabs merge; a value removed in one tab leaves no charge pointing at it',()=>{
  const r0=(id,name)=>({id,date:'2026-03-01',name,cents:100,card:'1111',share:1,how:'none'});
  let base=B.normalize({months:{'2026-03':{cards:{'1111':{final:true}},rows:[r0('a1','x'),r0('a2','y')]}}});
  let r=B.addDim(base,'מי');base=r.state;const d=r.id;r=B.addDimValue(base,d,'אני');base=r.state;const me=r.id;
  const here=B.removeDimValue(base,d,me,'').state;
  const there=B.setTag(base,['a2'],d,me).state;
  const m=B.merge(base,here,there,S);
  assert.equal(m.dims[0].values.length,0);
  assert.ok(m.months['2026-03'].rows.every(x=>!x.tags));
});

test('repeats: a charge that comes every month without a standing order',()=>{
  const r=(name,cents,date,o={})=>({id:name+date,name,cents,date,share:1,inst:null,sec:'regular',standing:false,...o});
  const months={};
  [['2026-01',[r('חדר כושר דמיון',20000,'2026-01-03'),r('מכולת דמיון',5000,'2026-01-04'),r('מכולת דמיון',7000,'2026-01-09'),r('סטרים דמיון',3990,'2026-01-02',{standing:true})]],
   ['2026-02',[r('חדר כושר דמיון',20000,'2026-02-03'),r('מכולת דמיון',6000,'2026-02-04'),r('חנות פעם דמיון',9000,'2026-02-10')]],
   ['2026-03',[r('חדר כושר דמיון',21000,'2026-03-03'),r('סטרים דמיון',3990,'2026-03-02'),r('חנות פעם דמיון',30000,'2026-03-10')]],
   ['2026-04',[r('חדר כושר דמיון',22000,'2026-04-03'),r('חנות פעם דמיון',9500,'2026-04-11')]]].forEach(([k,rows])=>{months[k]={cards:{},rows};});
  const list=plain(B.repeats(months,'2026-04'));
  assert.deepEqual(list.map(x=>x.name),['חדר כושר דמיון'],'the shop with a standing order, the one visited twice a month and the one with a far amount are not');
  assert.equal(list[0].months,4);assert.equal(list[0].change,1000);assert.equal(list[0].missing,false);
  assert.equal(plain(B.repeats(months,'2026-05'))[0].missing,true,'not in the month asked for');
  assert.equal(plain(B.repeats(months,'2026-02')).length,0,'two months are not a pattern');
});
test('coverage (141): every month × card imported, partial, or missing up to the month before today',async()=>{
  assert.deepEqual(plain(B.coverage(empty(),'2026-07-10')),{months:[],cards:[],missing:[]});
  let st=B.addStatement(empty(),await parse()).state;
  st=B.addStatement(st,await parse({month:'יוני 2026'})).state;
  const keys=Object.keys(st.months).sort(),card=B.cardList(st)[0].card,last=keys[keys.length-1];
  const c=B.coverage(st,'2026-01-05');   // today before the data: the range ends at the last month imported
  assert.equal(c.months[0],keys[0]);assert.equal(c.months[c.months.length-1],last);
  assert.deepEqual(plain(c.missing),[{card,month:'2026-04'}]);
  assert.equal(c.cards[0].cells[keys[0]].state,st.months[keys[0]].cards[card].final===false?'partial':'final');
  assert.ok(c.cards[0].cells[keys[0]].n>0);
  assert.equal(c.cards[0].cells[keys[0]].total,month(st,keys[0]).filter(r=>r.card===card).reduce((a,r)=>a+r.cents,0));
  // Two months after the last one: the month before today is due and missing, today's month is not.
  const later=B.shift(last,2)+'-03',d=B.coverage(st,later);
  assert.equal(d.months[d.months.length-1],B.shift(last,1));
  assert.deepEqual(plain(d.missing.map(x=>x.month)),['2026-04',B.shift(last,1)]);
  // A not-final statement is partial.
  const m={...st.months[last],cards:{[card]:{...st.months[last].cards[card],final:false}}};
  assert.equal(B.coverage({...st,months:{...st.months,[last]:m}},'2026-01-05').cards[0].cells[last].state,'partial');
});
