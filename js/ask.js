// The site's own small questions and messages, in place of the browser's confirm and alert: they open and close like its
// other windows (styles/app.css, "Openings and closings").
// other: a third answer between the two; the promise gives true, false or 'other'.
export function ask(text, { yes = 'אישור', no = 'ביטול', other = '', danger = false } = {}) {
  return new Promise(done => {
    const box = document.createElement('dialog'), p = document.createElement('p'), row = document.createElement('div');
    box.className = 'ask';
    p.id = 'askText'; p.textContent = text;
    box.setAttribute('aria-labelledby', p.id);
    row.className = 'form-actions';
    const button = (label, cls, value) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = label; b.addEventListener('click', () => box.close(value)); row.append(b); return b; };
    const ok = button(yes, danger ? 'btn-primary is-danger' : 'btn-primary', 'yes'), third = other ? button(other, 'btn-ghost is-strong', 'other') : null, cancel = no ? button(no, 'btn-ghost', '') : null;
    box.append(p, row);
    // A press here is not a press outside the panel that asked.
    for (const type of ['pointerdown', 'click', 'keydown']) box.addEventListener(type, e => e.stopPropagation());
    box.addEventListener('pointerdown', e => { if (e.target === box) { const r = box.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) box.close(''); } });
    box.addEventListener('close', () => { p.removeAttribute('id'); setTimeout(() => box.remove(), 400); done(box.returnValue === 'other' ? 'other' : box.returnValue === 'yes'); });
    document.body.append(box);
    box.showModal();
    (danger && cancel ? cancel : ok).focus();
  });
}
export const tell = text => ask(text, { yes: 'הבנתי', no: '' });
