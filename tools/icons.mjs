// Writes every icon file of the site from tools/icon-art.mjs. Edge draws the PNGs, each straight from the vectors at its own size.
// Run from the project folder: node tools/icons.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { svg, small } from './icon-art.mjs';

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
const png = async (picture, size) => {
  const uri = 'data:image/svg+xml;base64,' + Buffer.from(picture).toString('base64');
  const r = await call('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{const i=new Image(${size},${size});i.src=${JSON.stringify(uri)};await i.decode();const c=document.createElement('canvas');c.width=c.height=${size};c.getContext('2d').drawImage(i,0,0,${size},${size});return c.toDataURL().split(',')[1]})()` });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return Buffer.from(r.result.value, 'base64');
};
try {
  fs.mkdirSync('icons', { recursive: true });
  out('icons/icon.svg', svg()); out('icons/icon-small.svg', small());
  for (const z of [192, 512, 1024]) out(`icons/icon-${z}.png`, await png(svg(), z));
  out('icons/apple-touch-icon.png', await png(svg({ square: true }), 180));
  out('icons/icon-maskable-512.png', await png(svg({ square: true, scale: .8 }), 512));
  // favicon.ico: the simple drawing up to 32 pixels, the full one above
  const sizes = [16, 24, 32, 48, 64, 128, 256], pics = [];
  for (const z of sizes) pics.push(await png(z <= 32 ? small() : svg(), z));
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach((z, i) => { const p = 6 + 16 * i; head[p] = head[p + 1] = z % 256; head.writeUInt16LE(1, p + 4); head.writeUInt16LE(32, p + 6); head.writeUInt32LE(pics[i].length, p + 8); head.writeUInt32LE(at, p + 12); at += pics[i].length; });
  out('favicon.ico', Buffer.concat([head, ...pics]));
} finally {
  await call('Browser.close').catch(() => {}); ws.close();
}
process.exit(0);
