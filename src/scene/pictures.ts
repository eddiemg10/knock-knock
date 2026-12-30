import * as THREE from 'three';
import type { Animal, Cake, Child, Ingredient, SugarSheet } from '../core/types';
import { ANIMALS } from '../puzzles/card';
import { VISIBLE } from '../puzzles/mixing';
import { CAKES } from '../puzzles/photos';
import { SHEETS } from '../puzzles/sugar';
import { animal, cakeShape } from './ink';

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

// --- the birthday wall ------------------------------------------------------------------------
/** Six faces nobody asked for, and six things going wrong at a party. */
const FACES = ['<circle cx="0" cy="7" r="4.5" fill="#fffaf0"/><path d="M-6 15Q0 21 6 15" stroke="#3a2a22" stroke-width="2" fill="none"/>','<path d="M-9 12Q0 24 9 12z" fill="#7c2f2f"/><path d="M-6 13h4v4h-4zM3 13h4v4H3z" fill="#fff"/>','<path d="M-6 13H6" stroke="#3a2a22" stroke-width="2"/><path d="M-2 13V21Q2 25 5 20V13z" fill="#e0607a"/>','<circle cx="-12" cy="10" r="7" fill="#f19c86"/><circle cx="12" cy="10" r="7" fill="#f19c86"/><circle cx="0" cy="13" r="2.4" fill="#7c2f2f"/>','<path d="M-7 18Q0 9 7 18" stroke="#3a2a22" stroke-width="2" fill="none"/><path d="M-8 6q-2 8 0 11M8 6q2 8 0 11" stroke="#6bb0dc" stroke-width="3.4" stroke-linecap="round"/>','<path d="M-11 11Q0 15 11 11 14 19 8 19 0 24 -8 19-14 19-11 11z" fill="#f7efe0" stroke="#c9b891"/>'];
const MISHAPS = ['<path d="M118 66l-5 14 9-4-4 12" stroke="#f0b13a" stroke-width="3" fill="none"/>','<path d="M126 58q-10 14 0 20 12-4 6-14-2 5-6-6z" fill="#ef7d2d"/>','<g fill="#4a4a52"><path d="M103 156V146Q104 138 116 140L117 134 120 136 124 134 124 143Q122 148 120 149V156H117V150H108V156z"/></g>','<g fill="#f0c53a"><circle cx="60" cy="30" r="2.5"/><circle cx="120" cy="50" r="2.5" fill="#c8325a"/><circle cx="104" cy="28" r="2.5" fill="#3f72c0"/><circle cx="132" cy="34" r="2.5"/></g>','<ellipse cx="122" cy="44" rx="10" ry="13" fill="#c8325a"/><path d="M122 57q-4 14 2 26" stroke="#5d3a22" fill="none"/>','<path d="M104 164q6-8 14-2t16 0" fill="#f7efe0"/>'];
/** The chart's lines in a photo, 1 unit to 1/150 of its width. */
const RUNG = (animal: number) => 184 - animal * 22;
const FLOOR = 232;
/** A child at the growth chart, with a dashed line from the top of the head to an animal. `n` picks the face. */
const childPicture = (who: Child, tall: number, n: number) => {
  const line = RUNG(tall);
  const [x, k] = [76, 1 + tall * 0.045];
  const girl = who === 'girl';
  const head = line + 18 * k;
  const neck = Math.min(head + 16 * k, FLOOR - 12);
  const wide = 11 * k;
  return svg('0 0 150 244', 572, 930, `<path d="M0 0H150V224H0z" fill="${['#d9b98a', '#c9c39a', '#dcae93', '#b9c5b5', '#d8c19a', '#c7b3a7'][n]}"/><path d="M0 222H150V244H0z" fill="#8a5d3a"/><path d="M4 38H38V226H4z" fill="#f4ead2" stroke="#8a6b4a"/>
 <path d="M6 ${line}H${x + 14}" stroke="#b5281c" stroke-width="2" stroke-dasharray="5 3"/>
 <path d="M${x - wide * 0.7} ${neck + 6}Q${x - wide * 2.4} ${neck + 4} ${x - wide * 2.1} ${neck - 12}M${x + wide * 0.7} ${neck + 6}Q${x + wide * 2.2} ${neck + 12} ${x + wide * 2.5} ${neck - 4}" stroke="#e7b48e" stroke-width="${4.5 * k}" fill="none" stroke-linecap="round"/>
 <path d="M${x - wide} ${neck}H${x + wide}L${x + wide * 1.5} ${FLOOR - 7 - tall * 5}H${x - wide * 1.5}z" fill="${girl ? '#b8483a' : '#3f7a55'}"/><path d="M${x - 6 * k} ${FLOOR - 7 - tall * 5}V${FLOOR + 2}M${x + 6 * k} ${FLOOR - 7 - tall * 5}V${FLOOR + 2}" stroke="#e7b48e" stroke-width="5"/><path d="M${x - 6 * k} ${FLOOR + 2}h-6M${x + 6 * k} ${FLOOR + 2}h6" stroke="#4a2f1f" stroke-width="5" stroke-linecap="round"/>
 <g transform="translate(${x} ${head}) scale(${k})">${girl ? '<path d="M-15 0Q-26 6 -22 20M15 0Q26 6 22 20" stroke="#6b4128" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="-22" cy="21" r="3" fill="#f0c53a"/><circle cx="22" cy="21" r="3" fill="#f0c53a"/>' : ''}<circle cy="2" r="17" fill="#f3c8a6"/>${girl ? '<path d="M-17 1Q-18 -18 0 -18T17 1Q8 -10 0 -10T-17 1z" fill="#6b4128"/>' : '<path d="M-17 -2Q-16 -18 0 -18T17 -2H28V2H-17z" fill="#2f5a94"/>'}<circle cx="-6" cy="2" r="2.3" fill="#33291f"/><circle cx="6" cy="2" r="2.3" fill="#33291f"/>${FACES[n]}</g>
 <g transform="translate(${n === 5 ? 0 : 3} ${[66, 80, 74, 50, 50, 64][n]})">${MISHAPS[n]}</g><path d="M98 192H148V197H98zM103 197L100 232M143 197L146 232" fill="#5c3b26" stroke="#5c3b26" stroke-width="3"/>`);
};
/** Paints one into a 640 by 1000 canvas, white border and all, once the browser has read it. */
export function birthdayPhoto(map: THREE.CanvasTexture, who: Child, reaches: Animal, cake: Cake) {
  paint(childPicture(who, ANIMALS.indexOf(reaches), CAKES.indexOf(cake)), (image) => {
    const c = (map.image as HTMLCanvasElement).getContext('2d')!;
    const unit = 572 / 150;
    c.fillStyle = '#f4ecd9';
    c.fillRect(0, 0, 640, 1000);
    c.drawImage(image, 34, 34);
    ANIMALS.forEach((which, i) => animal(c, which, 34 + 21 * unit, 34 + (RUNG(i) + 10) * unit, 78));
    cakeShape(c, cake, 34 + 123 * unit, 34 + 192.5 * unit, 172);
    // Forty years on a wall.
    c.globalCompositeOperation = 'multiply';
    c.fillStyle = 'rgba(240,210,160,.35)';
    c.fillRect(34, 34, 572, 932);
    c.globalCompositeOperation = 'source-over';
    const fade = c.createRadialGradient(320, 500, 300, 320, 500, 660);
    fade.addColorStop(0, 'rgba(60,34,12,0)');
    fade.addColorStop(1, 'rgba(60,34,12,.36)');
    c.fillStyle = fade;
    c.fillRect(34, 34, 572, 932);
    map.needsUpdate = true;
  });
}
