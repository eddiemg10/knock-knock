import * as THREE from 'three';
import type { Ingredient, SugarSheet } from '../core/types';
import { VISIBLE } from '../puzzles/mixing';
import { SHEETS } from '../puzzles/sugar';

/**
 * Pictures kept as SVG text: what lies in the mixing bowl, and Grandma at it.
 * The bowl in the kitchen and the bowl in her snapshots come from the same
 * drawing, so the two rooms always describe the same thing.
 */
const NS = 'xmlns="http://www.w3.org/2000/svg"';
export const svg = (viewBox: string, w: number, h: number, inside: string) => `<svg ${NS} viewBox="${viewBox}" width="${w}" height="${h}">${inside}</svg>`;

/** Draws an SVG into a canvas once the browser has read it, which takes a moment. */
export function paint(source: string, then: (image: HTMLImageElement) => void) {
  const image = new Image();
  image.onload = () => then(image);
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
}
/** A texture showing whichever SVG it was last given. */
export function picture(w: number, h: number, first?: string) {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  let latest = '';
  const show = (source: string) => {
    if (source === latest) return;
    latest = source;
    paint(source, (image) => {
      if (source !== latest) return; // a newer one is on its way
      const c = canvas.getContext('2d')!;
      c.clearRect(0, 0, w, h);
      c.drawImage(image, 0, 0, w, h);
      map.needsUpdate = true;
    });
  };
  if (first) show(first);
  return { map, show };
}

// Seen from above. Three are white on purpose; each has a surface of its own.
const FROM_ABOVE: Record<Ingredient, string> = {flour:'<path d="M-26 6Q-34 -10 -18 -16 -10 -32 6 -24 24 -28 26 -10 38 2 24 14 14 28 -2 22 -20 28 -26 6z" fill="#f3efe4" stroke="#d3ccb8"/>',
sugar:'<path d="M-26 6Q-32 -12 -16 -18 -4 -30 10 -22 28 -20 28 0 30 18 10 22 -14 28 -26 6z" fill="#fbfbfb" stroke="#cfd3d6"/><g fill="#93a7b5">'+[[-14,-8],[-4,-16],[8,-12],[17,-3],[12,8],[-1,3],[-13,9],[1,14],[-20,1]].map(([x,y])=>`<path d="M${x!} ${y!-3}l1.4 3 -1.4 3 -1.4-3z"/>`).join('')+'</g>',
milk:'<ellipse rx="30" ry="25" fill="#fff" stroke="#dcdfe0"/><path d="M-18 -9Q-8 -19 6 -17" stroke="#cbd4da" stroke-width="4" fill="none" stroke-linecap="round"/>',
eggs:'<path d="M-28 2Q-28 -22 -6 -24 24 -28 28 -2 28 22 2 24 -24 24 -28 2z" fill="#fff6d8" stroke="#e5d8ab"/><circle cx="1" r="13" fill="#f2a71f"/><circle cx="-4" cy="-5" r="3" fill="#ffd981"/>',
cocoa:'<circle r="22" fill="#6b3b22"/><g fill="#6b3b22">'+[[-26,-5],[-22,14],[-8,25],[13,22],[26,6],[23,-14],[7,-26],[-15,-21]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3"/>`).join('')+'</g>',
butter:'<g fill="#f8dc74" stroke="#d6b341"><path d="M-24 -16H-4V4H-24zM0 -22H20V-2H0zM-10 4H12V24H-10z"/></g>',
raspberries:'<g fill="#c22a4d" stroke="#8c1935">'+[[-14,-10],[6,-15],[17,3],[-3,3],[-17,11],[7,17]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="10"/>`).join('')+'</g>'};

/** The last things that went in, the newest on top. Place and turn depend only on how many went in before. */
export const layers = (bowl: readonly Ingredient[]) =>
  bowl
    .map((what, i) => {
      const a = i * 2.094 + 0.5;
      return `<g transform="translate(${(60 + 17 * Math.cos(a)).toFixed(1)} ${(60 + 17 * Math.sin(a)).toFixed(1)}) rotate(${i * 37})">${FROM_ABOVE[what]}</g>`;
    })
    .slice(-VISIBLE)
    .join('');
export const BATTER = '<circle cx="60" cy="60" r="51" fill="#e8d9b4"/>';
const SMOOTH = '<path d="M28 60a32 32 0 0 1 56-20a22 22 0 0 1-32 30a12 12 0 0 1 12-18" stroke="#cfb67c" stroke-width="4" fill="none" stroke-linecap="round"/>';
/** The inside of the bowl, to its rim. */
export const bowlFrom = (bowl: readonly Ingredient[], mixed: boolean) => svg('9 9 102 102', 512, 512, mixed ? BATTER + SMOOTH : (bowl.length ? BATTER : '') + layers(bowl));

/** Three moods. `n` picks her face, how she leans and the colour of the wall. */
export function grandma(n: number, bowl: readonly Ingredient[]): string {
  const face = [
 '<path d="M-13 1q5-6 10 0M4 1q5-6 10 0" /><path d="M-10 13Q1 25 12 13z" fill="#8c3b34"/>',
 '<path d="M-13 -1q5 5 10 0M4 -1q5 5 10 0M-6 15q7 5 14 0"/><ellipse cx="1" cy="8" rx="5" ry="3.5" fill="#fff" stroke="none"/>',
 '<circle cx="-8" cy="0" r="2" fill="#3a2a22"/><circle cx="9" cy="0" r="2" fill="#3a2a22"/><path d="M-14 -7l9-2M6 -10l9 4M-7 14Q1 20 11 12"/>'][n]!;
  const lean = [-7, 0, 6][n]!;
 const wall=['#8fae9b', '#c99a83', '#93a6b8'][n]!;
  return svg('0 0 240 250', 720, 750, `<defs><linearGradient id="t${n}" x2="0" y2="1"><stop stop-color="#b98251"/><stop offset="1" stop-color="#94603a"/></linearGradient><radialGradient id="v${n}" r=".8"><stop offset=".55" stop-color="#fff0" stop-opacity="0"/><stop offset="1" stop-color="#5a2f12" stop-opacity=".38"/></radialGradient></defs>
 <path d="M0 0H240V120H0z" fill="${wall}"/><path d="M0 0H70V78H0z" fill="#f7ead0"/><path d="M0 0H62V70H0z" fill="#cfe3e6"/><path d="M30 0V70M0 34H62" stroke="#f7ead0" stroke-width="5"/><path d="M170 42H240V48H170z" fill="#7a4e2f"/><path d="M180 22h16v20h-16zM203 14h18v28h-18z" fill="#efe3c6"/><path d="M180 28h16M203 22h18" stroke="#b5533f" stroke-width="4"/>
 <g transform="translate(120 58) rotate(${lean})"><path d="M-58 90Q-54 32 -20 27H22Q56 32 60 90z" fill="#5f7fa0"/><path d="M-26 90V44Q0 54 28 44V90z" fill="#f4ecda"/><path d="M-22 27L-26 46M24 27L28 46" stroke="#f4ecda" stroke-width="7"/><path d="M-9 14H11V32Q1 40 -9 32z" fill="#e2ab88"/>
 <circle cx="1" cy="-36" r="13" fill="#eceae6"/><path d="M-27 4Q-34 -30 1 -32 36 -30 29 4z" fill="#eceae6"/><ellipse cx="1" cy="2" rx="22" ry="24" fill="#efbd9b"/><path d="M-22 -4Q-14 -24 6 -20 20 -18 24 -4 28 -26 1 -28-26 -26 -22 -4z" fill="#f6f4f0"/>
 <circle cx="-13" cy="9" r="5" fill="#e58d78" opacity=".55"/><circle cx="15" cy="9" r="5" fill="#e58d78" opacity=".55"/>
 <g fill="none" stroke="#3a2a22" stroke-width="2" stroke-linecap="round">${face}<circle cx="-8" cy="0" r="7.5" stroke="#8a6b3a" stroke-width="1.5"/><circle cx="9" cy="0" r="7.5" stroke="#8a6b3a" stroke-width="1.5"/></g></g>
 <path d="M0 118H240V250H0z" fill="url(#t${n})"/><path d="M0 118H240v5H0z" fill="#d7a26e"/><g fill="#fff" opacity=".5"><circle cx="28" cy="222" r="3"/><circle cx="42" cy="236" r="2"/><circle cx="215" cy="150" r="3"/><circle cx="206" cy="234" r="2.4"/></g>
 <ellipse cx="126" cy="196" rx="76" ry="48" fill="#4a2a15" opacity=".35"/>
 <g transform="translate(48 106) scale(1.2 1.14)"><circle cx="60" cy="60" r="59" fill="#e9e4d6"/><circle cx="60" cy="60" r="59" fill="none" stroke="#5f7fa0" stroke-width="3"/><circle cx="60" cy="60" r="51" fill="#e8d9b4"/>${layers(bowl)}</g>
 <path d="M66 112Q30 128 42 166" stroke="#5f7fa0" stroke-width="23" fill="none" stroke-linecap="round"/><path d="M40 158q-8 20 10 27 14 2 13-10l-6-18z" fill="#efbd9b"/>
 <path d="M178 112Q210 116 204 140" stroke="#5f7fa0" stroke-width="23" fill="none" stroke-linecap="round"/><path d="M208 134q8 16-4 22-15 3-16-9l4-15z" fill="#efbd9b"/><path d="M194 150L222 92" stroke="#a8713f" stroke-width="7" stroke-linecap="round"/><ellipse cx="225" cy="86" rx="9" ry="13" transform="rotate(25 225 86)" fill="#a8713f"/>
 <path d="M0 0H240V250H0z" fill="url(#v${n})"/>`);
}

// --- the sugar on top -------------------------------------------------------------------------
/** One sheet in a box from -100 to 100, turned, with its shape cut right through. */
const sugarSheet = ({ sheet, turn }: SugarSheet) => {
  const { colour, hole, cut } = SHEETS[sheet]!;
  const id = `cut${sheet}`;
  return `<g transform="rotate(${turn * 90})"><mask id="${id}" maskUnits="userSpaceOnUse" x="-101" y="-101" width="202" height="202"><circle r="100" fill="#fff"/><path d="${hole}" fill="#000"/></mask><circle r="100" fill="${colour}" mask="url(#${id})"/><path d="${cut === 'flower' ? '' : hole}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="2"/></g>`;
};
export const sheetPicture = (sheet: SugarSheet) => svg('-101 -101 202 202', 512, 512, sugarSheet(sheet));
const CHERRY = '<path d="M0 -113q3-10 12-13" stroke="#3f6b3a" stroke-width="2.5" fill="none"/><circle cy="-109" r="8.5" fill="#c4163a"/><circle cx="-3" cy="-112" r="2.3" fill="#fff"/>';
const MINT = '<path d="M100 0Q109 -15 124 0 109 15 100 0z" fill="#3f9a5a"/><path d="M103 0H121" stroke="#e8f5e4"/>';
const top = (stack: readonly SugarSheet[]) => `<circle r="129" fill="#dfe3dc"/><circle r="118" fill="#8a5a38"/><circle r="103" fill="#fffaf0"/>${stack.map(sugarSheet).join('')}${CHERRY}${MINT}`;
/** The cake from above on its plate, cherry at the top and mint leaf on the right. */
export const cakeFromAbove = (stack: readonly SugarSheet[]) => svg('-130 -130 260 260', 720, 720, top(stack));
/** Only the sugar, for the cake itself. */
export const sugarTop = (stack: readonly SugarSheet[]) => svg('-104 -104 208 208', 720, 720, `<circle r="103" fill="#fffaf0"/>${stack.map(sugarSheet).join('')}`);
/** Grandma's page: the finished cake, and a slice from the side with every colour in its order. */
export const cakePage = (stack: readonly SugarSheet[]) =>
  svg('0 0 620 430', 1488, 1032, `<g transform="translate(200 215) scale(1.32)">${top(stack)}</g><g transform="translate(404 96) scale(1.62)"><path d="M8 66H112V124H8z" fill="#8a5a38"/><path d="M8 92H112" stroke="#f7e4c4" stroke-width="7"/><path d="M8 56H112V67H8z" fill="#fffaf0"/>${stack.map(({ sheet }, n) => `<path d="M8 ${46 - n * 10}H112V${57 - n * 10}H8z" fill="${SHEETS[sheet]!.colour}" stroke="#000" stroke-opacity=".2"/>`).join('')}</g>`);
