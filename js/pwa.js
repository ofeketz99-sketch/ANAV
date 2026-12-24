// The site as an app of its own: the button that installs it (settings, "נתונים"), and the worker that opens it without a
// connection (sw.js). On this computer's preview the worker is off, so that what is edited is what is seen; ?pwa turns it on.
import { tell } from './ask.js';

const alone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** button: installs · bar: the <meta name="theme-color">, kept in the colour of the top of the page */
export function initPwa(button, bar) {
  let offer = null;
  const draw = () => { button.hidden = alone() || !(offer || apple()); };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; draw(); });
  addEventListener('appinstalled', () => { offer = null; draw(); });
  button.addEventListener('click', async () => {
    if (!offer) { tell('ב־iPhone וב־iPad ההתקנה היא מהדפדפן: לוחצים על כפתור השיתוף, ואז על "הוספה למסך הבית". האפליקציה שומרת נתונים בנפרד מהדפדפן, ולכן מעבירים אותם פעם אחת בגיבוי ובשחזור.'); return; }
    const ask = offer;
    offer = null;   // an offer can be shown once
    await ask.prompt();
    draw();
  });
  draw();

  const paint = () => { bar.content = getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim(); };
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  paint();

  // Installed: the browser is asked not to clear the data when it needs room.
  if (alone()) navigator.storage?.persist?.().catch(() => {});
  if (!('serviceWorker' in navigator) || !(location.protocol === 'https:' || new URLSearchParams(location.search).has('pwa'))) return;
  const start = async () => {
    try { await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); (await navigator.serviceWorker.ready).active.postMessage('up'); } catch (_) { /* the site works without it */ }
  };
  if (document.readyState === 'complete') start(); else addEventListener('load', start);
}
