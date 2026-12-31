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

