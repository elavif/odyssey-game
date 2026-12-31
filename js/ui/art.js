// Black-figure drawings used by the HUD and the title screen. Figures use currentColor; --inc is the colour of incised lines.
const svg = (box, body, cls = '') => `<svg class="${cls}" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  sword: svg('0 0 64 64', `<g transform="rotate(42 32 32)"><path fill="currentColor" d="M32-3C37 7 39 15 37.5 24 36.5 31 35.6 37 35.4 42H28.6C28.4 37 27.5 31 26.5 24 25 15 27 7 32-3Z"/>
    <path fill="currentColor" d="M22 41.5H42L40 46.5H24ZM29.6 46.5H34.4L34 57H30Z"/><ellipse cx="32" cy="60" rx="5" ry="3.6" fill="currentColor"/>
    <path d="M32 6V40M30 50H34M30 53.4H34" stroke="var(--inc)" stroke-width="1.3" fill="none"/></g>`),
  spear: svg('0 0 64 64', `<g transform="rotate(42 32 32)"><path fill="currentColor" d="M32-10C36.6-2 37.6 4 34 12L33.6 17H30.4L30 12C26.4 4 27.4-2 32-10ZM30.6 16H33.4V66H30.6ZM30 65H34L32 76Z"/>
    <path fill="currentColor" d="M29.4 31H34.6V41H29.4Z"/><path d="M32-3V11M29.4 33.5H34.6M29.4 36H34.6M29.4 38.5H34.6" stroke="var(--inc)" stroke-width="1.2" fill="none"/></g>`),
  bow: svg('0 0 64 64', `<g transform="rotate(-42 32 32)"><path fill="none" stroke="currentColor" stroke-width="4.6" stroke-linecap="round" d="M27 0C20 2 22 8 27 10 41 15 44 25 39 32 44 39 41 49 27 54 22 56 20 62 27 64"/>
    <path fill="none" stroke="currentColor" stroke-width="1.3" d="M24.5 2 24.5 62"/><path fill="currentColor" d="M8 31H56V33H8ZM54 27.5 64 32 54 36.5ZM6 28H14L17 31.6H9ZM6 36H14L17 32.4H9Z"/>
    <path fill="currentColor" d="M36.4 26.5H42.6V37.5H36.4Z"/><path d="M37 28.6H42M37 35.4H42" stroke="var(--inc)" stroke-width="1.2"/></g>`),
  jar: svg('0 0 20 30', `<path fill="var(--jar,currentColor)" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" d="M7 2H13L12.4 4.6 12.6 9C17 11 17.6 16 15.4 20.5 14.2 23.4 12.6 25 12.4 26L14 28.4H6L7.6 26C7.4 25 5.8 23.4 4.6 20.5 2.4 16 3 11 7.4 9L7.6 4.6Z"/>
    <path fill="none" stroke="currentColor" stroke-width="1.4" d="M7.4 4.6C3 4.4 2.4 9 4.4 12M12.6 4.6C17 4.4 17.6 9 15.6 12"/>`),
};

const wave = (y, n, w) => { // running-spiral sea along the foot of the frieze
  let d = `M-20 ${y + 80}V${y + 12}`;
  for (let i = 0; i < n; i++) { const x = -20 + i * w; d += `C${x + w * .2} ${y + 12} ${x + w * .26} ${y} ${x + w * .58} ${y}C${x + w * .9} ${y} ${x + w * .9} ${y + 13} ${x + w * .66} ${y + 11}C${x + w * .74} ${y + 8} ${x + w * .7} ${y + 5} ${x + w * .58} ${y + 6}C${x + w * .5} ${y + 8} ${x + w * .6} ${y + 17} ${x + w} ${y + 12}`; }
  return d + `V${y + 80}Z`;
};
const ship = (() => {
  let oars = '', men = '';
  for (let i = 0; i < 9; i++) {
    const x = 186 + i * 24;
    oars += `<path d="M${x} 190 ${x - 20} 232" stroke="currentColor" stroke-width="2.6"/><path d="M${x - 16} 223 ${x - 22} 238" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>`;
    men += `<path fill="currentColor" d="M${x - 1} 182C${x - 5} 172 ${x + 1} 164 ${x + 6} 164 ${x + 12} 166 ${x + 13} 176 ${x + 11} 182Z"/><circle cx="${x + 3}" cy="158" r="5"/><path d="M${x - 1} 160 ${x - 4} 167 ${x + 3} 163Z"/><path d="M${x + 4} 168 ${x - 8} 176" stroke="currentColor" stroke-width="3"/>`;
  }
  let stripes = ''; for (let i = 1; i < 8; i++) stripes += `<path d="M${196 + i * 21} 55C${193 + i * 21.6} 88 ${195 + i * 21} 118 ${204 + i * 19} 141"/>`;
  return `<g fill="currentColor">${oars}${men}
    <path d="M82 197 126 190C122 176 116 160 124 146L136 144C134 160 142 176 170 180L400 181C440 180 464 160 468 126 469 112 458 106 446 116 454 92 488 96 484 130 478 180 452 209 408 210H152C130 210 112 206 82 197Z"/>
    <path d="M278 34H284V182H278ZM190 48H372V53H190Z"/><path d="M196 55H364C373 86 368 118 356 142 310 150 250 150 204 142 192 118 187 86 196 55Z"/>
    <path fill="none" stroke="currentColor" stroke-width="1.6" d="M281 34 130 150M281 34 462 112M204 142 176 180M356 142 398 180"/></g>
    <g fill="none" stroke="var(--inc)" stroke-width="1.7">${stripes}<path d="M150 197H414M150 202H410"/><path d="M194 98C250 104 312 104 369 98"/></g>
    <ellipse cx="143" cy="194" rx="8" ry="5.2" fill="var(--cream)"/><circle cx="142" cy="194" r="2.7" fill="currentColor"/>`;
})();
// A giant with a boulder raised over his head, facing left, feet at (0,0), about 170 tall
const giant = `<g fill="currentColor" stroke="none">
  <path d="M-14-86C-24-62-40-52-44-34L-42-6-58-2C-60 2-56 3-52 3H-30L-28-30C-20-44-4-52 4-70Z"/>
  <path d="M0-88C18-78 26-58 26-42 26-32 40-16 40-4L30-1C30 3 32 4 36 4H54C54-8 46-26 46-42 48-64 36-84 20-92Z"/>
  <path d="M-20-80C-26-96-30-118-24-134-14-144 14-144 24-134 30-116 26-98 22-80 8-72-8-72-20-80Z"/>
  <path d="M-22-84 24-84 32-60C14-54-14-54-30-62Z"/>
  <path d="M-24-122C-40-128-52-146-50-166L-40-168C-38-152-28-142-10-136ZM22-120C38-130 44-150 36-170L26-168C30-152 22-144 6-136Z"/>
  <path d="M-16-140C-20-156-10-166 0-165 12-164 16-154 13-142 10-134 0-132-8-132Z"/>
  <path d="M-15-150-20-146-15-143C-22-136-26-128-22-120-14-122-6-128-2-136ZM10-160C20-156 22-144 18-132L8-136Z"/>
  <path d="M-62-176C-60-196-36-210-10-208 20-208 48-198 48-182 46-168 24-164-4-163-32-162-58-164-62-176Z"/></g>
  <g fill="none" stroke="var(--inc)" stroke-width="1.6" stroke-linecap="round">
  <path d="M-14-126C-8-118 0-118 2-126 6-118 14-118 18-126M0-120V-92M-10-108H10M-10-100H10M-24-78C-8-72 12-72 26-78M-18-74-22-60M-6-72-8-57M8-72 8-57M20-75 24-60M-36-40C-32-36-30-34-28-32M34-44C38-40 42-40 45-42"/>
  <path d="M-18-134C-14-130-12-130-8-134M-20-128C-16-125-12-126-8-130"/><circle cx="-9" cy="-151" r="2"/><path d="M-44-190C-34-196-24-198-12-198M10-178C20-180 30-182 36-188"/></g>`;
const boulder = (x, y, r) => `<g transform="translate(${x} ${y}) scale(${r})"><path fill="currentColor" d="M-1-.2C-.9-.8-.2-1.05.3-.95.9-.85 1.1-.2.95.3.8.85.1 1.05-.4.9-.9.75-1.05.3-1-.2Z"/><path d="M-.55-.3C-.35-.6 0-.7.2-.66M.1.5C.4.5.6.3.66.1" fill="none" stroke="var(--inc)" stroke-width=".09"/></g>`;

export const FRIEZE = `<svg class="frieze-art" viewBox="0 24 1280 244" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <path fill="currentColor" d="M1010 300V224L1030 218 1046 208 1100 204 1160 206 1190 198 1400 192V300ZM-100 300V216L40 212 158 214 178 230 204 250 214 300Z"/>
  <g fill="none" stroke="var(--inc)" stroke-width="1.5"><path d="M1030 228 1056 242M1080 220 1130 228M1160 222 1210 214M1110 254 1160 248M50 232 96 227M116 246 150 251"/></g>
  <g transform="translate(1088 206) scale(.82)">${giant}</g><g transform="translate(1190 200) scale(.66)">${giant}</g>
  <g transform="translate(118 214) scale(-.82 .82)">${giant}</g>
  <g transform="translate(462 16)">${ship}</g>
  <g transform="translate(204 120) scale(.62) rotate(13 280 200)">${ship}</g>
  ${boulder(984, 66, 19)}${boulder(330, 74, 15)}${boulder(548, 88, 13)}
  <g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M1008 54C1016 50 1024 48 1032 48M1010 66C1018 63 1024 62 1030 62M308 64C298 57 290 55 282 55M308 76C300 72 292 71 286 71"/></g>
  <path fill="currentColor" d="${wave(240, 34, 40)}"/></svg>`;



// ---- chapter cards of the title screen (both 730 x 236 units)
export const HARBOUR = FRIEZE.replace('viewBox="0 24 1280 244"', 'viewBox="496 28 730 236"').replace('frieze-art', 'card-art');

const RED = '#8a2114'; // the added red of the potters
// A flame standing on (0,0), 1 unit high
const flame = (x, y, w, t) => `<g transform="translate(${x} ${y}) scale(${w} ${t})"><path fill="${RED}" d="M-.5 0C-.62-.25-.42-.38-.4-.58-.28-.5-.25-.42-.24-.34-.2-.6-.02-.7 0-1 .16-.84 .2-.64 .18-.46 .26-.5 .3-.58 .31-.68 .48-.48 .6-.2 .5 0Z"/><path fill="#e8a25f" d="M-.22 0C-.28-.16-.1-.26-.06-.44 .06-.32 .2-.2 .16 0Z"/></g>`;
// A Greek warrior facing right, feet at (0,0), 54 tall to the crest
const warrior = (x, y, s = 1, dir = 1) => `<g transform="translate(${x} ${y}) scale(${s * dir} ${s})"><path d="M23-55 11 2" stroke="currentColor" stroke-width="1.6"/><path fill="currentColor" d="M23.6-61 26-53 21-54ZM-9-52C-6-59 4-60 7-52L4-51C2-54-2-54-4-50L-8-38-11-38Z"/>
  <path fill="currentColor" d="M-4-49C-3-54 5-54 5-48L7-45 4-44 4-41H-2ZM-6-40C-2-43 5-42 8-38L6-22-6-22ZM-7-24H7L10-13-9-14Z"/><path fill="currentColor" d="M-7-15-1-15-3-7-9 0H-4L-3 1.6H-13L-13-1-9-8ZM2-15 9-14 11-6 10 0 16 1.6H6L6-6Z"/><path d="M4-37 17-31" stroke="currentColor" stroke-width="3.6"/>
  <circle cx="4" cy="-28" r="10.5" fill="currentColor" stroke="var(--inc)" stroke-width="1.1"/><circle cx="4" cy="-28" r="7.4" fill="none" stroke="var(--inc)" stroke-width="1"/><path d="M4-33 5.3-29.3 9-28 5.3-26.7 4-23 2.7-26.7-1-28 2.7-29.3Z" fill="var(--inc)"/><circle cx="3" cy="-49" r=".9" fill="var(--inc)"/></g>`;
// A man letting himself down a rope at (0,0) = his upper hand
const climber = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})" fill="currentColor"><path d="M0 0-3 10-6 15M1 9-2 14-7 17" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M-13 4C-12-3-4-3-4 4L-3 7-5 10H-11ZM-16 6C-17-3-10-6-5-3L-8-1C-12-2-13 2-13 8L-16 15Z"/>
  <path d="M-14 11C-10 9-5 10-4 13L-6 28-15 28ZM-16 26-5 26-4 33-17 34Z"/><path d="M-13 32-5 36-1 34M-9 31-3 41 1 39 1 45" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="-16" cy="19" r="8.5" stroke="var(--inc)" stroke-width="1"/><circle cx="-16" cy="19" r="5.6" fill="none" stroke="var(--inc)" stroke-width=".9"/></g>`;
const wheel = x => `<circle cx="${x}" cy="207" r="14" fill="currentColor"/><g stroke="var(--inc)" stroke-width="1.4" fill="none"><circle cx="${x}" cy="207" r="10.5"/><path d="M${x} 197V217M${x - 10} 207H${x + 10}"/></g><circle cx="${x}" cy="207" r="2.6" fill="var(--inc)"/>`;
const horse = `<g fill="currentColor"><path d="M262 190 270 152C264 142 260 134 262 118L292 118C294 134 286 146 284 156L280 184 288 190ZM286 190 293 152C288 140 288 130 290 118H314C314 134 308 146 306 156L303 184 311 190ZM374 190 377 154C370 142 368 130 370 116H394C396 132 391 144 390 156L388 184 396 190ZM396 190 400 153C394 142 392 130 394 114H416C418 130 414 144 412 156L410 184 418 190Z"/>
  <path d="M256 82C268 66 292 68 314 74 338 80 358 76 372 66 386 54 394 34 408 18 412 13 417 11 420 12L422 2 429 13C437 17 443 24 447 32L460 50C463 56 459 63 452 62L444 60C437 58 431 55 427 50 425 62 428 76 427 92 426 110 420 124 404 126 380 124 356 126 334 124 312 122 298 130 280 130 258 130 248 100 256 82Z"/>
  <path d="M260 78C242 72 232 90 234 112 236 136 228 152 218 164 236 164 250 150 252 128 253 110 250 98 262 92Z"/></g>
  <path fill="${RED}" d="M417 10C402 14 392 30 382 46 376 56 368 64 360 70L372 70C386 60 394 46 402 34 408 24 414 18 421 15Z"/>
  <g fill="none" stroke="var(--inc)" stroke-width="1.5" stroke-linecap="round"><path d="M396 26 402 32M389 36 396 41M382 47 389 51M374 57 381 62M264 90C300 84 350 92 408 82M259 104C300 98 350 106 418 98M266 118C300 110 350 118 414 113M300 87V101M346 90V104M284 101V115M330 103V116M372 88V102M392 100V114"/>
  <path d="M430 14C434 24 432 36 426 46M431 32 448 40M444 28 440 56M238 100C242 122 236 142 228 156M245 100C248 124 244 142 236 156M267 160 282 160M291 160 305 160M377 160 389 160M399 160 411 160"/><circle cx="439" cy="28" r="2.4"/></g><circle cx="456" cy="53" r="1.3" fill="var(--inc)"/>
  <path d="M320 107H344V123H320Z" fill="var(--inc)"/><path d="M322 109H342V123H322Z" fill="#6d2c14"/><path fill="currentColor" d="M344 122 349 123 353 143 347 144Z"/>
  <path fill="currentColor" d="M234 189H446V200H234Z"/><path d="M240 194.5H440" stroke="var(--inc)" stroke-width="1.4"/>${wheel(268)}${wheel(412)}`;
const wall = (x0, x1, top, merlon = 12) => { let d = `M${x0} 260V${top}`; for (let x = x0; x < x1 - 1; x += merlon * 2) d += `V${top - 9}H${Math.min(x1, x + merlon)}V${top}H${Math.min(x1, x + merlon * 2)}`; return `<path fill="currentColor" d="${d}V260Z"/>`; };
const stones = (x0, x1, y0, y1) => { let d = ''; for (let y = y0, r = 0; y < y1; y += 15, r++) { d += `M${x0} ${y}H${x1}`; for (let x = x0 + (r % 2 ? 10 : 22); x < x1; x += 26) d += `M${x} ${y}V${Math.min(y + 15, y1)}`; } return `<path d="${d}" stroke="var(--inc)" stroke-width="1" opacity=".75" fill="none"/>`; };
export const TROY = `<svg class="card-art" viewBox="-36 -4 730 236" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  ${flame(-16, 104, 40, 56)}${flame(24, 100, 44, 74)}${flame(52, 106, 34, 52)}${flame(104, 128, 30, 42)}${flame(130, 128, 38, 62)}${flame(562, 128, 32, 46)}${flame(636, 98, 46, 70)}${flame(676, 98, 34, 48)}
  ${wall(-70, 74, 92)}${wall(74, 158, 126)}${wall(546, 594, 126)}${wall(594, 738, 88)}
  ${stones(-40, 72, 104, 214)}${stones(78, 156, 138, 214)}${stones(550, 592, 138, 214)}${stones(598, 700, 100, 214)}
  <path fill="#d57a47" d="M24 128H36V146H24ZM622 124H634V142H622Z"/>${flame(30, 146, 9, 15)}${flame(628, 142, 9, 15)}
  <path fill="currentColor" d="M-60 218H720V240H-60Z"/>${horse}
  <path d="M332 112 334 160 333 219" fill="none" stroke="currentColor" stroke-width="2"/>${climber(334, 122, 0.9)}<g transform="translate(333 167) scale(-1 1)">${climber(0, 0, 0.9)}</g>
  ${warrior(478, 219, 1.02, 1)}${warrior(196, 219, 1.02, -1)}${warrior(518, 219, 1.02, 1)}
  </svg>`;
