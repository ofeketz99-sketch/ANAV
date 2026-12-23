// The A.NAV symbol, drawn as vectors: a glass ribbon in the shape of an A over a faint price chart.
// svg() is the full picture, svg({ square: true }) fills the corners (iOS and Android cut them on their own),
// small() is the same A with fewer, heavier lines, for 16 to 32 pixels.
const DEEP = '#443e8e';

// The two long edges of the ribbon, then the faces between them.
const FRONT = 'M150 236C160 190 178 142 206 111C222 95 238 90 254 91C284 94 308 124 319 160C328 192 329 220 316 243C303 263 280 280 246 285C206 290 172 283 138 298C108 311 80 338 73 366C70 388 86 400 108 401C140 401 168 376 184 342';
const INNER = 'M183 344C202 304 207 262 218 214C228 174 246 142 298 126';
const BACK = 'M254 91C276 88 296 89 312 91C346 99 374 146 379 192C381 232 358 272 318 289C284 302 236 304 196 303';
const TOP = 'M304 255C262 249 220 237 180 235C130 236 82 260 58 294C46 312 45 330 54 346C60 356 66 362 73 368';
const LEG = 'M317 291C316 330 325 366 343 396C358 420 376 432 392 432C404 431 412 424 424 416C434 409 440 406 447 402';
const FOOT = 'M364 256C366 288 376 318 388 350C398 376 416 396 434 402C450 405 461 392 460 370C457 334 428 294 368 266';

const FACES = [
  // the left leg, from the apex down behind the bar
  ['M150 236C160 190 178 142 206 111C222 95 238 90 254 91C272 92 284 104 294 124L287 129C246 142 228 174 218 214C212 240 208 262 203 286L140 290Z', 'legL'],
  // the loop under the bar
  ['M73 366C80 338 108 311 138 298C160 288 182 286 206 286C202 306 196 322 184 342C168 376 140 401 108 401C86 400 70 388 73 366Z', 'loop'],
  // the bar, and its turn around the left end
  ['M304 255C262 249 220 237 180 235C130 236 82 260 58 294C46 312 45 330 54 346C60 356 66 362 73 368C80 338 108 311 138 298C172 283 206 290 246 285C270 281 290 272 304 258Z', 'bar'],
  // the right leg and the turn at its foot
  ['M317 291C340 282 354 270 363 256C367 288 376 318 388 350C398 376 416 396 434 402C442 404 450 402 455 398C446 404 434 409 424 416C412 424 404 431 392 432C376 432 358 420 343 396C325 366 316 330 317 291Z', 'legR'],
  ['M378 273C430 296 457 336 460 370C461 392 450 405 434 402C416 396 398 376 388 350C378 324 372 300 378 273Z', 'foot'],
  // the arch: the wide side of the ribbon, from the apex down and round into the bar
  ['M254 91C276 88 296 89 312 91C346 99 374 146 379 192C381 232 358 272 318 289C284 302 236 304 196 303L186 287C206 289 226 288 246 285C280 280 303 263 316 243C329 220 328 192 319 160C308 124 284 94 254 91Z', 'arch'],
];

const grad = (id, [x1, y1, x2, y2], stops) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
const W = '#fff', L = '#c9cbf4', M = '#8f8fd6', D = '#3f3a8c';
const DEFS = grad('tile', [180, 0, 300, 512], [[0, '#5d56a6', 1], [.5, '#4e489b', 1], [1, DEEP, 1]])
  + grad('rim', [0, 0, 0, 512], [[0, '#a9a4e0', .75], [.3, '#8a84cc', .4], [.7, '#2e2970', .25], [1, '#231f60', .8]])
  + grad('legL', [240, 92, 172, 290], [[0, L, .3], [.17, W, .5], [.27, M, .42], [.6, M, .3], [1, L, .42]])
  + grad('loop', [180, 300, 90, 400], [[0, L, .3], [.45, L, .16], [1, W, .4]])
  + grad('bar', [48, 330, 310, 262], [[0, L, .42], [.2, M, .34], [.3, L, .5], [.55, L, .34], [.8, M, .34], [1, L, .4]])
  + grad('legR', [330, 270, 400, 430], [[0, L, .55], [.24, L, .3], [.6, M, .16], [.85, L, .3], [1, W, .6]])
  + grad('foot', [390, 280, 440, 402], [[0, M, .2], [.6, M, .3], [1, W, .6]])
  + grad('arch', [290, 90, 330, 300], [[0, L, .45], [.16, W, .66], [.3, L, .42], [.6, M, .5], [.76, L, .55], [1, L, .5]])
  + grad('edge', [70, 110, 440, 420], [[0, W, .9], [.1, L, .4], [.18, W, .95], [.27, L, .35], [.36, W, .9], [.44, L, .5], [.52, W, .95], [.6, L, .35], [.69, W, .9], [.78, L, .4], [.88, W, .95], [1, W, .8]])
  + grad('core', [70, 420, 440, 100], [[0, W, .85], [.08, M, .1], [.16, L, .45], [.24, D, .4], [.32, W, .6], [.4, M, .08], [.49, L, .55], [.57, D, .4], [.65, L, .35], [.74, W, .8], [.82, M, .08], [.91, W, .6], [1, M, .15]])
  + `<filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.5"/></filter><filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3"/></filter><filter id="fall" x="-20%" y="-20%" width="150%" height="150%"><feGaussianBlur stdDeviation="12"/></filter>`
  + FACES.map(([d, id]) => `<clipPath id="c-${id}"><path d="${d}"/></clipPath>`).join('');

const GRID = '<g fill="none" stroke="#a9a5e6" stroke-opacity=".1" stroke-width="2.4"><path d="M103 60V455M153 60V455M204 60V455M255 60V455M306 60V455M356 60V455M406 60V455M52 109H458M52 159H458M52 209H458M52 259H458M52 307H458M52 356H458M52 406H458"/></g>'
  + '<g fill="none" stroke="#a09be0" stroke-opacity=".3" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><path d="M55 455H456" stroke-width="3.5"/><path d="M55 449L112 402L150 425L209 348L257 381L310 311M330 288L442 110"/><path d="M57 409L118 340M250 246L285 189L318 222M376 260H404L456 174"/></g>'
  + '<path d="M457 86L455 118L430 101Z" fill="#a09be0" fill-opacity=".5" stroke="#a09be0" stroke-opacity=".3" stroke-width="2" stroke-linejoin="round"/>';

// One bevelled edge: a bright line on either side of a darker glass core.
const edge = (d, w = 11) => `<g stroke-linecap="butt"><path d="${d}" stroke="url(#edge)" stroke-width="${w}"/><path d="${d}" stroke="#5751a6" stroke-opacity=".62" stroke-width="${w - 2.4}"/><path d="${d}" stroke="url(#core)" stroke-width="${w - 2.4}"/></g>`;
const glint = (face, d, a = .8, blur = true) => `<g clip-path="url(#c-${face})"><path d="${d}" fill="#fff" fill-opacity="${a}"${blur ? ' filter="url(#soft)"' : ''}/></g>`;
const face = id => `<path d="${FACES.find(f => f[1] === id)[0]}" fill="url(#${id})"/>`;
const flash = (d, w = 7, a = .95) => `<path d="${d}" stroke="#fff" stroke-opacity="${a}" stroke-width="${w}" filter="url(#glow)"/>`;

const RIBBON = `<g fill="none" stroke-linecap="round" stroke-linejoin="round">`
  + `<g transform="translate(9 17)" filter="url(#fall)" fill="#1d1858" fill-opacity=".34">${FACES.map(f => `<path d="${f[0]}"/>`).join('')}</g>`
  + face('legL') + glint('legL', 'M188 128L232 92L236 116L196 148Z', .6) + glint('legL', 'M170 205L205 150L212 190L180 250Z', .14)
  + face('foot') + glint('foot', 'M392 350L404 366L402 372L388 356Z', .8) + glint('foot', 'M416 384L460 352L464 410L426 410Z', .7)
  + edge(FOOT, 10)
  + face('legR') + glint('legR', 'M322 292L372 262L374 330L346 320Z', .3) + glint('legR', 'M384 420L440 396L420 424L396 436Z', .7)
  + '<path d="M324 322C334 311 347 317 356 327C364 334 372 331 378 332" stroke="#eceefe" stroke-opacity=".75" stroke-width="3"/>'
  + edge(LEG, 11)
  + face('loop') + glint('loop', 'M134 328L176 326L176 350L146 358Z', .5) + glint('loop', 'M76 380L124 378L128 404L84 404Z', .7)
  + '<path d="M97 360C90 372 99 379 116 378C140 376 160 360 172 338" stroke="#e4e6fd" stroke-opacity=".5" stroke-width="2.6"/>'
  + face('bar') + glint('bar', 'M90 262L138 238L138 300L102 314Z', .62) + glint('bar', 'M146 236L186 236L194 288L136 296Z', .78) + glint('bar', 'M56 300L72 330L78 350L62 346Z', .7) + glint('bar', 'M246 258L300 256L280 276L240 280Z', .3)
  + edge(TOP, 9)
  + edge(INNER, 12)
  + face('arch') + glint('arch', 'M280 92L304 92L322 122L300 122Z', .75) + glint('arch', 'M324 98L350 120L334 128L314 112Z', .55) + glint('arch', 'M280 274L320 254L330 280L290 290Z', .8)
  + `<g clip-path="url(#c-arch)"><path d="M334 232L364 214L360 256L340 256Z" fill="#544fae" fill-opacity=".5" filter="url(#soft)"/></g>`
  + edge(BACK, 9) + edge(FRONT, 12)
  // where the light catches the edges
  + flash('M293 134C308 150 316 172 318 196', 9) + flash('M124 306C142 296 158 293 174 291', 9) + flash('M78 380C84 394 98 399 114 398', 7) + flash('M176 350C166 370 150 386 134 393', 6)
  + flash('M243 156C230 176 224 198 218 222', 5, .85) + flash('M372 158C379 184 379 206 374 226', 4, .8) + flash('M332 374C338 388 344 396 351 405', 7) + flash('M388 430C396 431 404 427 410 423', 6)
  + flash('M457 354C460 366 460 378 456 388', 6) + flash('M282 272C294 268 304 262 312 252', 6) + flash('M50 312C49 326 52 338 58 348', 4, .85) + flash('M373 282C374 306 380 328 388 346', 4, .8)
  + '</g>';

const wrap = (body, defs) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="A.NAV"><defs>${defs}</defs>${body}</svg>\n`;

/** scale < 1 draws the content smaller on a full ground, for Android's round cut. */
export function svg({ square = false, scale = 1 } = {}) {
  const art = GRID + RIBBON, inner = scale === 1 ? art : `<g transform="translate(${256 * (1 - scale)} ${256 * (1 - scale)}) scale(${scale})">${art}</g>`;
  return wrap(square ? `<rect width="512" height="512" fill="url(#tile)"/>${inner}`
    : `<rect width="512" height="512" rx="122" fill="url(#tile)"/><rect x="3" y="3" width="506" height="506" rx="119" fill="none" stroke="url(#rim)" stroke-width="6"/>${inner}`, DEFS);
}

export function small() {
  const defs = grad('t', [180, 0, 300, 512], [[0, '#6962ba', 1], [1, '#403a8c', 1]]) + grad('g', [120, 90, 380, 430], [[0, W, 1], [.5, '#d9dbfb', 1], [1, W, 1]]);
  return wrap(`<rect width="512" height="512" rx="122" fill="url(#t)"/><g transform="translate(-20 -22) scale(1.08)" fill="none" stroke-linecap="round" stroke-linejoin="round">`
    + '<path d="M343 240C334 326 350 404 394 412C448 414 446 334 366 286" stroke="url(#g)" stroke-width="44"/>'
    + '<path d="M344 290C300 292 240 262 178 262C116 264 72 306 72 346C76 394 142 398 172 340C202 276 196 116 280 112C350 116 368 226 318 262C300 274 276 280 250 278" stroke="url(#g)" stroke-width="44"/></g>', defs);
}
