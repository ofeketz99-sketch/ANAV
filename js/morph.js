// Draws HTML again over what is already there: where the shape is the same only the numbers and the places change, so nothing
// blinks and what is under the pointer stays the same thing. A part whose shape did change is simply replaced.
export function morph(box, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  sync(box, t.content);
}
function sync(old, next) {
  const a = [...old.childNodes], b = [...next.childNodes];
  if (a.length !== b.length || a.some((n, i) => n.nodeName !== b[i].nodeName)) { old.replaceChildren(...b); return; }
  a.forEach((n, i) => {
    const m = b[i];
    if (n.nodeType !== 1) { if (n.data !== m.data) n.data = m.data; return; }
    for (const { name } of [...n.attributes]) if (!m.hasAttribute(name)) n.removeAttribute(name);
    for (const { name, value } of m.attributes) if (n.getAttribute(name) !== value) n.setAttribute(name, value);
    sync(n, m);
  });
}
