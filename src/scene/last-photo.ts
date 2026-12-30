import type * as THREE from 'three';
import type { IcingState } from '../core/types';
import { finishedIcing } from './icing-draw';
import { HAND } from './ink';
import { paint, svg } from './pictures';

/**
 * The photo for the empty frame: Grandma and Grandad behind the cake the players made,
 * with the icing exactly as they drew it. The ending starts so close to it that it
 * fills the screen, so it is drawn at 1280 by 2000.
 */
export const PHOTO = { w: 1280, h: 2000 };
/** The picture inside the white border, in the drawing's own units. */
const [W, H] = [300, 440];
const K = 1160 / W;
const LEFT = 60;
const TOP = 60;
/** The cake's top, seen from in front. */
const CAKE = { x: 150, y: 338, rx: 84, ry: 29 };

const hair = '#f3f0ea';
const skin = '#efbd9b';
const line = '#3a2a22';
const rosy = (x: number, y: number) => `<ellipse cx="${x}" cy="${y}" rx="7" ry="5" fill="#e07f68" opacity=".5"/>`;
/** Eyes squeezed shut with laughing. */
const laughing = (x: number, y: number, s = 1) => `<path d="M${x - 6 * s} ${y + 1}q${6 * s} ${-8 * s} ${12 * s} 0" fill="none" stroke="${line}" stroke-width="2.3" stroke-linecap="round"/>`;
const crow = (x: number, y: number, s: number) => `<path d="M${x} ${y}l${5 * s} -2.5M${x} ${y + 2.5}l${5.5 * s} 1.2" stroke="#c98b6b" stroke-width="1.1" stroke-linecap="round"/>`;

const BUNTING = (() => {
  const at = (t: number) => [t * W, 26 + 34 * 4 * t * (1 - t)] as const;
  const colours = ['#c2503f', '#e8bd5a', '#f4ead2', '#5f7fa0', '#6f9a72'];
  let out = '<path d="M0 26Q150 94 300 26" fill="none" stroke="#efe3c6" stroke-width="1.6"/>';
  for (let i = 0; i < 11; i++) {
    const [x, y] = at((i + 0.5) / 11);
    const tilt = (0.5 - (i + 0.5) / 11) * 26;
    out += `<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt.toFixed(1)})" d="M-9 0H9L0 21z" fill="${colours[i % 5]}"/>`;
  }
  return out;
})();
const SNOW = [[24, 118], [38, 134], [58, 112], [70, 140], [30, 158], [52, 166], [76, 170], [44, 100], [66, 96], [20, 176]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1.4 + (i % 3) * 0.6}" fill="#fff" opacity=".85"/>`).join('');

const behind = `<defs>
<linearGradient id="wall" x2="0" y2="1"><stop stop-color="#7f9f8d"/><stop offset="1" stop-color="#5d7c6c"/></linearGradient>
<linearGradient id="night" x2="0" y2="1"><stop stop-color="#23324f"/><stop offset="1" stop-color="#4d6285"/></linearGradient>
<linearGradient id="wood" x2="0" y2="1"><stop stop-color="#b57d4c"/><stop offset="1" stop-color="#7f4e2c"/></linearGradient>
<linearGradient id="dress" x2="1" y2="1"><stop stop-color="#6e90b2"/><stop offset="1" stop-color="#4b6a8b"/></linearGradient>
<linearGradient id="knit" x2="1" y2="1"><stop stop-color="#a8553c"/><stop offset="1" stop-color="#7f3a29"/></linearGradient>
<radialGradient id="face" cx=".45" cy=".65"><stop stop-color="#f8d0ad"/><stop offset="1" stop-color="${skin}"/></radialGradient>
<radialGradient id="candle" cx=".5" cy=".5"><stop stop-color="#ffd88f" stop-opacity=".75"/><stop offset="1" stop-color="#ffb14d" stop-opacity="0"/></radialGradient></defs>
<path d="M0 0H300V440H0z" fill="url(#wall)"/>
<g opacity=".16" fill="#f4ead2">${Array.from({ length: 40 }, (_, i) => `<path transform="translate(${(i % 8) * 40 + (Math.floor(i / 8) % 2) * 20} ${24 + Math.floor(i / 8) * 62})" d="M0 -7Q5 0 0 7Q-5 0 0 -7zM-6 4Q0 2 0 8Q-6 9 -6 4zM6 4Q0 2 0 8Q6 9 6 4z"/>`).join('')}</g>
<path d="M4 82H92V196H4z" fill="#f4ead2"/><path d="M10 88H86V190H10z" fill="url(#night)"/><path d="M10 172Q34 158 54 170T86 164V190H10z" fill="#e8eef3"/><path d="M62 170l9-22 9 22z" fill="#2f4a45"/>${SNOW}<path d="M48 88V190M10 138H86" stroke="#f4ead2" stroke-width="4.5"/><path d="M0 194H96V203H0z" fill="#e4d6b6"/>
<path d="M210 104H300V112H210z" fill="#7a4e2f"/><path d="M222 80h17v24h-17z" fill="#efe3c6"/><path d="M222 87h17" stroke="#b5533f" stroke-width="4"/><path d="M247 70h20v34h-20z" fill="#e6d7b4"/><path d="M247 80h20" stroke="#5f7fa0" stroke-width="4"/><path d="M275 88q0-6 8-6t8 6v16h-16z" fill="#c98a4a"/>
${BUNTING}
<ellipse cx="150" cy="300" rx="190" ry="150" fill="url(#candle)" opacity=".55"/>`;

/** She has a little icing on her finger, and he has it on his nose. */
const grandad = `<g transform="translate(213 176)">
<path d="M-68 216Q-66 74 -28 64H30Q72 76 74 216z" fill="url(#knit)"/>
<g stroke="#6d3022" stroke-width="1.3" opacity=".45">${Array.from({ length: 13 }, (_, i) => `<path d="M${-58 + i * 10} ${100 + Math.abs(6 - i) * 2}V216"/>`).join('')}</g>
<path d="M-18 40H22V74Q2 88 -18 74z" fill="#e2a983"/><path d="M-26 66L2 86 -16 98-32 72zM30 66L4 86 22 98 36 72z" fill="#f4ecda"/>
<path d="M-12 84L2 90 -12 98zM16 84L4 90 16 98z" fill="#d6a23c"/><circle cx="3" cy="91" r="4" fill="#b98426"/>
<g transform="rotate(7)">
<ellipse cx="-36" cy="10" rx="8" ry="11" fill="#e8b08b"/><ellipse cx="40" cy="10" rx="8" ry="11" fill="#e8b08b"/>
<path d="M-36 -2Q-40 -46 2 -47 44 -46 40 -2 40 46 2 50 -36 46 -36 -2z" fill="url(#face)"/>
<path d="M-38 6Q-50 -14 -38 -27 -31 -24 -33 0zM42 6Q54 -14 42 -27 35 -24 37 0z" fill="${hair}"/>
<path d="M-20 -26q10 -5 18 -1M8 -27q9 -4 17 1" stroke="#dba382" stroke-width="1.6" fill="none"/>
<path d="M-22 -9q7 -7 15 -3M12 -12q8 -3 15 4" stroke="${hair}" stroke-width="5.4" stroke-linecap="round" fill="none"/>
${laughing(-13, 3, 1.15)}${laughing(18, 3, 1.15)}${crow(-28, 1, -1)}${crow(33, 1, 1)}
${rosy(-23, 16)}${rosy(28, 16)}
<path d="M-15 25Q3 31 21 25 19 47 3 47 -13 47 -15 25z" fill="#7c2b2b"/><path d="M-11 26.500Q3 31 17 26.500L16 31Q3 34 -10 31z" fill="#fff"/><path d="M-7 42Q3 36 13 42 9 47 3 47 -3 47 -7 42z" fill="#d9707a"/>
<path d="M3 20Q-8 14 -20 23 -29 29 -33 21 -31 35 -17 33 -5 32 3 26 11 32 23 33 37 35 39 21 35 29 26 23 14 14 3 20z" fill="${hair}"/><path d="M-24 28q8 1 14-4M30 28q-8 1-14-4" stroke="#d9d3c8" stroke-width="1.2" fill="none"/>
<ellipse cx="3" cy="13" rx="8.500" ry="7.500" fill="#eaa47f"/><path d="M-2 9q3-4 8-2 5 0 4 5 0 4-6 3-7 1-6-6z" fill="#dc5a77"/><circle cx="1" cy="9" r="1.300" fill="#ffc6d0"/>
<g transform="translate(6 -40) rotate(10)"><path d="M-22 0Q0 9 24 0L2 -52z" fill="#5f7fa0"/><path d="M-15 -14Q1 -7 17 -14L13 -24Q1 -18 -11 -24z" fill="#f0cf72"/><path d="M-6 -35Q2 -31 8 -35L2 -52z" fill="#f0cf72"/><circle cx="2" cy="-54" r="6" fill="#c2503f"/><path d="M-22 0Q0 9 24 0" stroke="#f4ead2" stroke-width="3.500" fill="none"/></g>
</g></g>`;
const grandma = `<g transform="translate(92 200)">
<path d="M-70 192Q-64 64 -26 54H28Q66 62 74 192z" fill="url(#dress)"/>
<g fill="#f4ecda" opacity=".55">${[[-46, 100], [-40, 130], [50, 96], [54, 126], [-52, 152], [58, 154], [42, 76], [-36, 78]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.300"/>`).join('')}</g>
<path d="M-32 192V88Q0 102 34 88V192z" fill="#f4ecda"/><path d="M-24 55L-30 90M28 55L32 90" stroke="#f4ecda" stroke-width="9"/><path d="M-13 118Q1 128 17 118" stroke="#dccfb2" stroke-width="2" fill="none"/>
<path d="M-12 28H15V60Q2 72 -12 60z" fill="#e2a983"/><path d="M-22 56Q2 76 25 56L20 51Q2 66 -16 51z" fill="#f4ecda"/>
<g transform="rotate(-8)">
<circle cx="-2" cy="-49" r="18" fill="${hair}"/><path d="M-14 -51q12 -9 24 0M-15 -45q12 -6 26 1" stroke="#d9d3c8" stroke-width="1.500" fill="none"/>
<path d="M-38 8Q-48 -42 1 -45 50 -42 41 8z" fill="${hair}"/>
<path d="M-32 0Q-32 -34 2 -34 36 -34 35 0 35 38 2 42 -32 38 -32 0z" fill="url(#face)"/>
<path d="M-34 0Q-25 -30 6 -26 28 -24 37 0 42 -40 2 -40 -40 -38 -34 0z" fill="#fbf9f5"/><path d="M-24 -20Q-8 -32 8 -30M4 -31Q24 -29 31 -14" stroke="#ddd7cc" stroke-width="1.400" fill="none"/>
${laughing(-12, 2, 1.1)}${laughing(17, 2, 1.1)}${crow(-26, 5, -1)}${crow(31, 5, 1)}
<g fill="#fff" fill-opacity=".14" stroke="#8a6b3a" stroke-width="1.900"><circle cx="-12" cy="2" r="12"/><circle cx="17" cy="2" r="12"/><path d="M0 1q2.500 -3 5 0M-24 0l-8 -3M29 0l7 -3" fill="none"/></g>
${rosy(-20, 18)}${rosy(26, 18)}<path d="M2 6q5 7 -1 9" stroke="#cf8f6e" stroke-width="1.700" fill="none" stroke-linecap="round"/>
<path d="M-13 19Q3 25 19 18 17 37 3 37 -11 37 -13 19z" fill="#7c2b2b"/><path d="M-10 20.500Q3 25 16 19.500L15 24Q3 28 -8.500 25z" fill="#fff"/><path d="M-5 33Q3 28 11 33 8 37 3 37 -2 37 -5 33z" fill="#d9707a"/>
<path d="M-18 15q-4 4 -2 8M24 14q4 4 2 8" stroke="#cf8f6e" stroke-width="1.300" fill="none"/>
<circle cx="-33" cy="13" r="2.600" fill="#e8bd5a"/><circle cx="37" cy="12" r="2.600" fill="#e8bd5a"/>
</g></g>
<path d="M142 268Q168 262 178 226" stroke="#58789a" stroke-width="25" fill="none" stroke-linecap="round"/><path d="M174 236L181 219" stroke="#f4ecda" stroke-width="25"/>
<g transform="translate(184 211) rotate(20)"><path d="M-10 8Q-13 -8 -3 -10 9 -12 11 -2 12 10 2 13 -7 14 -10 8z" fill="${skin}"/><path d="M4 -7L14 -20" stroke="${skin}" stroke-width="7" stroke-linecap="round"/><path d="M-4 -2q5 -3 10 0M-5 3q5 -3 11 0" stroke="#d39a78" stroke-width="1.200" fill="none"/><circle cx="15" cy="-21.500" r="4.300" fill="#dc5a77"/></g>`;

const { x, y, rx, ry } = CAKE;
const TALL = 62;
const dollop = (a: number) => {
  const [px, py] = [x + Math.cos(a) * rx, y + Math.sin(a) * ry];
  return `<g transform="translate(${px.toFixed(1)} ${py.toFixed(1)})"><path d="M-9 3Q-10 -4 -3 -5 0 -11 4 -5 10 -3 9 3 0 8 -9 3z" fill="#fffaf0" stroke="#e2d3b6" stroke-width=".8"/><circle cy="-8" r="5" fill="#b3202f"/><circle cx="-1.600" cy="-9.600" r="1.300" fill="#f3a0a5"/></g>`;
};
const ring = (from: number, to: number) => Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2).filter((a) => Math.sin(a) >= from && Math.sin(a) < to).map(dollop).join('');
const cake = `<defs><linearGradient id="sponge"><stop stop-color="#b9793a"/><stop offset=".35" stop-color="#d99a50"/><stop offset="1" stop-color="#a96a30"/></linearGradient></defs><path d="M0 384H300V440H0z" fill="url(#wood)"/><path d="M0 384H300v5H0z" fill="#d7a26e"/><g stroke="#6b4022" stroke-width="1" opacity=".35" fill="none"><path d="M0 404Q90 398 170 406T300 402M0 424Q120 418 300 426"/></g>
<ellipse cx="${x + 4}" cy="424" rx="84" ry="11" fill="#3a2010" opacity=".4"/><path d="M128 420Q142 410 142 400H160Q160 410 174 420Q151 428 128 420z" fill="#e6ded0"/><ellipse cx="${x}" cy="${y + TALL}" rx="${rx + 27}" ry="${ry + 5}" fill="#d9cfbd"/><ellipse cx="${x}" cy="${y + TALL - 3}" rx="${rx + 27}" ry="${ry + 5}" fill="#f6f0e4"/>
<path d="M${x - rx} ${y}V${y + TALL - 6}Q${x - rx} ${y + TALL + ry - 6} ${x} ${y + TALL + ry - 6}T${x + rx} ${y + TALL - 6}V${y}z" fill="url(#sponge)"/>
<path d="M${x - rx} ${y + 30}Q${x - rx} ${y + 30 + ry} ${x} ${y + 30 + ry}T${x + rx} ${y + 30}v10Q${x + rx} ${y + 40 + ry} ${x} ${y + 40 + ry}T${x - rx} ${y + 40}z" fill="#fff6e4"/>
<path d="M${x - rx - 1} ${y}C${x - rx - 2} ${y + 26} ${x - rx + 9} ${y + 32} ${x - rx + 13} ${y + 22}C${x - rx + 18} ${y + 16} ${x - rx + 22} ${y + 44} ${x - rx + 31} ${y + 38}C${x - rx + 38} ${y + 32} ${x - rx + 42} ${y + 28} ${x - rx + 49} ${y + 36}C${x - rx + 55} ${y + 52} ${x - rx + 65} ${y + 50} ${x - rx + 69} ${y + 38}C${x - 8} ${y + 32} ${x + 2} ${y + 34} ${x + 6} ${y + 44}C${x + 12} ${y + 54} ${x + 21} ${y + 48} ${x + 24} ${y + 36}C${x + 30} ${y + 30} ${x + 38} ${y + 32} ${x + 42} ${y + 40}C${x + 48} ${y + 44} ${x + 56} ${y + 38} ${x + 58} ${y + 26}C${x + 64} ${y + 18} ${x + 68} ${y + 30} ${x + 74} ${y + 26}C${x + rx} ${y + 20} ${x + rx + 1} ${y + 12} ${x + rx + 1} ${y}z" fill="#fffaf0"/>
<ellipse cx="${x}" cy="${y}" rx="${rx + 1}" ry="${ry}" fill="#fbf1dd"/><ellipse cx="${x - 8}" cy="${y - 3}" rx="${rx - 14}" ry="${ry - 7}" fill="#fffaf0"/>`;

/** Round the edge, like on the real cake, so that the drawing in the middle stays clear. */
const candle = (a: number, colour: string) => {
  const [px, py] = [x + Math.cos(a) * rx * 0.83, y + Math.sin(a) * ry * 0.83];
  return `<g transform="translate(${px.toFixed(1)} ${py.toFixed(1)})"><ellipse cy="1" rx="5" ry="2" fill="#b9a480" opacity=".6"/><path d="M-3 0V-34H3V0Q0 2 -3 0z" fill="${colour}"/><path d="M-3 -6L3 -12M-3 -16L3 -22M-3 -26L3 -32" stroke="#fff6e4" stroke-width="1.800"/><path d="M0 -34V-38" stroke="${line}" stroke-width="1.200"/><circle cy="-46" r="21" fill="url(#candle)"/><path d="M0 -37Q-6 -42 0 -57 6 -42 0 -37z" fill="#ffb23e"/><path d="M0 -38Q-3 -42 0 -49 3 -42 0 -38z" fill="#fff3c4"/></g>`;
};
const front = `<defs><radialGradient id="candle" cx=".5" cy=".5"><stop stop-color="#ffd88f" stop-opacity=".75"/><stop offset="1" stop-color="#ffb14d" stop-opacity="0"/></radialGradient><radialGradient id="edge" r=".78"><stop offset=".6" stop-color="#5a2f12" stop-opacity="0"/><stop offset="1" stop-color="#4a240c" stop-opacity=".5"/></radialGradient></defs>
${ring(-2, 0)}${[[-2.75, '#a8323a'], [-0.4, '#c87f3a'], [-1.57, '#3f6f95'], [2.65, '#d3a637'], [0.5, '#4b6b3c']].map(([a, colour]) => candle(a as number, colour as string)).join('')}${ring(0, 2)}
<g fill="#f0cf72" opacity=".9">${[[16, 398], [40, 412], [268, 396], [286, 414], [250, 428], [22, 430]].map(([px, py], i) => `<path transform="translate(${px} ${py}) rotate(${i * 50})" d="M-3 -1.500H3V1.500H-3z" fill="${['#c2503f', '#f0cf72', '#5f7fa0'][i % 3]}"/>`).join('')}</g>
<path d="M0 0H300V440H0z" fill="url(#edge)"/>`;

/** Paints it into a canvas of any size with the photo's proportions, once the browser has read the drawings. */
export function paintLastPhoto(map: THREE.CanvasTexture, icing: IcingState) {
  const canvas = map.image as HTMLCanvasElement;
  const c = canvas.getContext('2d')!;
  const view = `0 0 ${W} ${H}`;
  paint(svg(view, W * K, H * K, behind + grandad + grandma + cake), (back) =>
    paint(svg(view, W * K, H * K, front), (over) => {
      c.save();
      c.scale(canvas.width / PHOTO.w, canvas.height / PHOTO.h);
      c.fillStyle = '#f7f0df';
      c.fillRect(0, 0, PHOTO.w, PHOTO.h);
      c.drawImage(back, LEFT, TOP, W * K, H * K);
      const top = Object.assign(document.createElement('canvas'), { width: 900, height: 900 });
      finishedIcing(top.getContext('2d')!, icing, 900);
      const [w, h] = [rx * 1.72 * K, ry * 1.72 * K];
      c.drawImage(top, LEFT + x * K - w / 2, TOP + y * K - h / 2, w, h);
      c.drawImage(over, LEFT, TOP, W * K, H * K);
      // Forty years have not been over this one yet: only a little warmth.
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = 'rgba(255,232,196,.5)';
      c.fillRect(LEFT, TOP, W * K, H * K);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#2b3247';
      c.textAlign = 'center';
      c.font = `600 128px ${HAND}`;
      c.fillText('Her turn, at last.', PHOTO.w / 2, 1910);
      c.restore();
      map.needsUpdate = true;
    }),
  );
}
