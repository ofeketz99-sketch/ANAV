// Writes every icon file of the site from the two 1024-pixel masters beside this file: the tile, and the same picture with filled corners.
// Edge does the resizing, by halves, so that no detail is skipped.
// Run from the project folder: node tools/icons.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', PORT = 9333, out = (name, data) => fs.writeFileSync(name, data);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'anav-icons-'));
const edge = spawn(EDGE, ['--headless', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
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
// scale < 1 leaves room around the picture, for Android's round cut; the ground there is the picture's own edge, stretched
const png = async (name, size, scale = 1) => {
  const r = await call('Runtime.evaluate', { returnByValue: true, expression: `(()=>{const at=(from,z)=>{const c=document.createElement('canvas');c.width=c.height=z;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(from,0,0,z,z);return c};
    let a=${name},z=1024;const to=Math.round(${size * scale});while(z/2>=to){z/=2;a=at(a,z)}a=at(a,to);
    if(to!==${size}){const c=document.createElement('canvas');c.width=c.height=${size};const x=c.getContext('2d'),m=Math.floor((${size}-to)/2),e=${size}-m-to;
      for(const[sx,sw,dx,dw]of[[0,1,0,m],[0,to,m,to],[to-1,1,m+to,e]])for(const[sy,sh,dy,dh]of[[0,1,0,m],[0,to,m,to],[to-1,1,m+to,e]])x.drawImage(a,sx,sy,sw,sh,dx,dy,dw,dh);a=c}
    return a.toDataURL().split(',')[1]})()` });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return Buffer.from(r.result.value, 'base64');
};
try {
  fs.mkdirSync('icons', { recursive: true });
  await load('tile', 'tools/icon-master.png'); await load('square', 'tools/icon-master-square.png');
  for (const z of [192, 512, 1024]) out(`icons/icon-${z}.png`, await png('tile', z));
  out('icons/favicon-32.png', await png('tile', 32));
  out('icons/apple-touch-icon.png', await png('square', 180));
  out('icons/icon-maskable-512.png', await png('square', 512, .8));
  const sizes = [16, 24, 32, 48, 64, 128, 256], pics = [];
  for (const z of sizes) pics.push(await png('tile', z));
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((z, i) => { const p = 6 + 16 * i; head[p] = head[p + 1] = z % 256; head.writeUInt16LE(1, p + 4); head.writeUInt16LE(32, p + 6); head.writeUInt32LE(pics[i].length, p + 8); head.writeUInt32LE(at, p + 12); at += pics[i].length; });
  out('favicon.ico', Buffer.concat([head, ...pics]));
} finally {
  await call('Browser.close').catch(() => {}); ws.close();
}
process.exit(0);
