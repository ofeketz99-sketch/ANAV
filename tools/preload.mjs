// Writes the list of the site's modules into index.html, so that a browser asks for all of them at once. Without it each file is found only
// after the one that needs it was read, and on a phone the opening waited for them one behind the other. Run after a file is added to js/
// or removed from it: node tools/preload.mjs (tests/pwa.test.mjs says when it was forgotten).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = p => fileURLToPath(new URL('../' + p, import.meta.url));
/** Every module that js/app.js needs, itself first. */
export function modules() {
  const found = [], take = name => {
    if (found.includes(name)) return;
    found.push(name);
    for (const [, next] of readFileSync(at('js/' + name), 'utf8').matchAll(/^(?:import|export)\b[^;]*?from\s*'\.\/([^']+)'/gm)) take(next);
  };
  take('app.js');
  return found;
}
export const block = () => '<!-- modules: tools/preload.mjs -->\n' + modules().map(m => `  <link rel="modulepreload" href="js/${m}" />\n`).join('') + '  <!-- /modules -->';
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = at('index.html'), html = readFileSync(file, 'utf8'), old = /<!-- modules: [\s\S]*?<!-- \/modules -->/;
  const next = old.test(html) ? html.replace(old, block()) : html.replace(/(<link rel="stylesheet" href="styles\/app.css" \/>\r?\n)/, (m, x) => x + '  ' + block() + '\n');
  writeFileSync(file, next);
  console.log(modules().length + ' modules');
}
