// Writes every icon file of the site from the two 1024-pixel masters beside this file: the tile, and the same picture with filled corners.
// Edge does the resizing, by halves, so that no detail is skipped.
// A small size loses the thin lines of the glass to the averaging, and looks blurred: it is sharpened after the resizing (SHARP). The drawing stays the same.
// Run from the project folder: node tools/icons.mjs
// For another app's icon, cut to its tile so that all fill the same square: node tools/icons.mjs <picture.png> <out.ico>
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', PORT = 9333, out = (name, data) => fs.writeFileSync(name, data);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'anav-icons-'));
const edge = spawn(EDGE, ['--headless', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const SHARP = z => (z <= 48 ? 1.2 : z <= 64 ? 0.8 : z <= 96 ? 0.5 : z <= 128 ? 0.3 : 0);
let page;
for (let i = 0; i < 60 && !page; i++) {
  try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x => x.type === 'page'); } catch { /* not up yet */ }
  if (!page) await new Promise(r => setTimeout(r, 250));
}
if (!page) { edge.kill(); throw new Error('Edge did not start'); }
const ws = new WebSocket(page.webSocketDebuggerUrl), wait = {}; let n = 0;
await new Promise(r => { ws.onopen = r; });
ws.onmessage = e => { const m = JSON.parse(e.data); wait[m.id]?.(m); };
const call = (method, params = {}) => new Promise((ok, no) => { const id = ++n; wait[id] = m => (m.error ? no(new Error(m.error.message)) : ok(m.result)); ws.send(JSON.stringify({ id, method, params })); });
const load = (name, file) => call('Runtime.evaluate', { awaitPromise: true, expression: `(async()=>{const i=new Image;i.src='data:image/png;base64,${fs.readFileSync(file).toString('base64')}';await i.decode();window.${name}=i})()` });
// Cuts the empty margin around a picture's tile.
const trim = name => call('Runtime.evaluate', { expression: `(()=>{const i=${name},c=document.createElement('canvas'),w=c.width=i.width,h=c.height=i.height,x=c.getContext('2d');x.drawImage(i,0,0);const d=x.getImageData(0,0,w,h).data;
    let l=w,t=h,r=-1,b=-1;for(let v=0;v<h;v++)for(let u=0;u<w;u++)if(d[(v*w+u)*4+3]>100){l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v)}
    const o=document.createElement('canvas');o.width=o.height=1024;const y=o.getContext('2d');y.imageSmoothingQuality='high';y.drawImage(i,l,t,r-l+1,b-t+1,0,0,1024,1024);window.${name}=o})()` });
const png = async (name, size) => {
  const r = await call('Runtime.evaluate', { returnByValue: true, expression: `(()=>{const at=(from,z)=>{const c=document.createElement('canvas');c.width=c.height=z;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(from,0,0,z,z);return c};
    let a=${name},z=1024;const to=${size};while(z/2>=to){z/=2;a=at(a,z)}a=at(a,to);
    const k=${SHARP(size)};if(k){const x=a.getContext('2d'),m=x.getImageData(0,0,to,to),d=m.data,s=d.slice();
      for(let v=0;v<to;v++)for(let u=0;u<to;u++){const p=(v*to+u)*4;if(s[p+3])for(let h=0;h<3;h++){let sum=0,w=0;
        for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const X=u+i,Y=v+j;if(X<0||Y<0||X>=to||Y>=to)continue;const q=(Y*to+X)*4,g=(2-Math.abs(i))*(2-Math.abs(j))*s[q+3];sum+=g*s[q+h];w+=g}
        d[p+h]=s[p+h]+k*(s[p+h]-sum/w)}}
      x.putImageData(m,0,0)}
    return a.toDataURL().split(',')[1]})()` });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return Buffer.from(r.result.value, 'base64');
};
const [other, target] = process.argv.slice(2);
try {
  if (other && !target) throw new Error('Name the .ico file to write');
  await load('tile', other || 'tools/icon-master.png');
  if (other) await trim('tile');
  else {
    fs.mkdirSync('icons', { recursive: true }); await load('square', 'tools/icon-master-square.png');
    for (const z of [48, 64, 96, 128, 192, 512, 1024]) out(`icons/icon-${z}.png`, await png('tile', z));
    out('icons/favicon-32.png', await png('tile', 32));
    out('icons/apple-touch-icon.png', await png('square', 180));
  }
  const sizes = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256], pics = [];
  for (const z of sizes) pics.push(await png('tile', z));
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((z, i) => { const p = 6 + 16 * i; head[p] = head[p + 1] = z % 256; head.writeUInt16LE(1, p + 4); head.writeUInt16LE(32, p + 6); head.writeUInt32LE(pics[i].length, p + 8); head.writeUInt32LE(at, p + 12); at += pics[i].length; });
  out(target || 'favicon.ico', Buffer.concat([head, ...pics]));
} finally {
  await call('Browser.close').catch(() => {}); ws.close();
}
process.exit(0);
