import type { Animal, Cake, Child, Cup, CupsPuzzle, Dry } from '../core/types';

/** Small ink-and-wash pictures, drawn in code. Each fills a box `size` wide, standing on (x, y) at its bottom centre. */
type C = CanvasRenderingContext2D;
export const HAND = 'Caveat, "Segoe Print", cursive';
const INK = '#3a2c22';

/** Runs `draw` with the box as 100 by 100, the ground at 95. */
function inBox(c: C, x: number, y: number, size: number, draw: () => void) {
  c.save();
  c.translate(x - size / 2, y - size * 0.95);
  c.scale(size / 100, size / 100);
  c.lineJoin = c.lineCap = 'round';
  c.lineWidth = 3;
  c.strokeStyle = INK;
  draw();
  c.restore();
}
const shape = (c: C, d: string, fill: string | null, line = true) => {
  const p = new Path2D(d);
  if (fill) {
    c.fillStyle = fill;
    c.fill(p);
  }
  if (line) c.stroke(p);
};
const oval = (c: C, x: number, y: number, rx: number, ry: number, fill: string | null, turn = 0, line = true) => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) c.stroke();
};
const eye = (c: C, x: number, y: number, r = 2.4) => oval(c, x, y, r, r, INK, 0, false);

const ANIMAL: Record<Animal, (c: C) => void> = {
  snail(c) {
    shape(c, 'M10 92 Q8 76 14 66 Q20 58 26 66 Q28 80 38 84 L84 86 Q96 90 92 95 L14 95Z', '#d9bd8b');
    shape(c, 'M15 66 L8 50 M22 64 L23 48', null);
    eye(c, 8, 49, 3);
    eye(c, 23, 47, 3);
    oval(c, 58, 60, 27, 27, '#a8683c');
    shape(c, 'M58 87 Q38 84 38 62 Q40 44 58 44 Q74 46 74 62 Q72 74 60 74 Q50 72 51 62 Q54 55 61 59', null);
  },
  rabbit(c) {
    oval(c, 28, 24, 6, 20, '#b9a78f', -0.15);
    oval(c, 41, 24, 6, 20, '#b9a78f', 0.12);
    oval(c, 86, 68, 8, 8, '#f6eedd');
    oval(c, 60, 70, 27, 23, '#b9a78f');
    oval(c, 32, 54, 17, 15, '#b9a78f');
    oval(c, 34, 90, 12, 5, '#cfc0a8');
    oval(c, 70, 90, 16, 5, '#cfc0a8');
    eye(c, 27, 51);
    shape(c, 'M16 57 L20 59 M18 62 L6 60 M18 64 L8 67', null);
  },
  fox(c) {
    shape(c, 'M74 62 Q100 28 98 62 Q98 86 72 76Z', '#c8692f');
    shape(c, 'M97 48 Q100 28 92 40 Q86 46 84 52Z', '#f6eedd');
    shape(c, 'M36 72 L36 95 L43 95 L45 76 M66 74 L68 95 L75 95 L76 72', '#6b3a22');
    oval(c, 56, 66, 26, 14, '#c8692f');
    shape(c, 'M4 58 L16 48 L16 26 L28 38 L40 28 L44 50 L34 66 L14 64Z', '#c8692f');
    shape(c, 'M4 58 L22 54 L34 66 L14 64Z', '#f6eedd');
    eye(c, 25, 48);
    eye(c, 5, 58, 3);
  },
  sheep(c) {
    shape(c, 'M40 72 L40 95 M50 74 L50 95 M66 74 L66 95 M76 72 L76 95', null);
    c.lineWidth = 6;
    shape(c, 'M40 80 L40 94 M50 80 L50 94 M66 80 L66 94 M76 80 L76 94', null);
    c.lineWidth = 3;
    shape(c, 'M30 44 Q30 28 46 32 Q54 20 66 30 Q82 24 84 42 Q98 48 90 62 Q92 78 76 76 Q66 86 56 77 Q42 84 36 72 Q20 68 26 56 Q22 48 30 44Z', '#f3ead6');
    shape(c, 'M46 46 q6 -6 10 0 M64 44 q6 -6 10 0 M54 60 q6 -6 10 0 M72 60 q5 -5 9 0', null);
    oval(c, 22, 50, 10, 15, '#4a403a', 0.2);
    oval(c, 33, 42, 8, 4, '#4a403a', 0.5);
    eye(c, 20, 47, 0.1);
    oval(c, 20, 46, 2.4, 2.4, '#f6eedd', 0, false);
  },
  deer(c) {
    shape(c, 'M40 64 L38 95 M48 66 L47 95 M70 66 L71 95 M78 62 L81 95', null);
    shape(c, 'M36 58 L22 34 L32 26 L54 48Z', '#b27a48');
    oval(c, 58, 58, 24, 12, '#b27a48');
    shape(c, 'M80 52 L90 46 L86 58Z', '#f6eedd');
    oval(c, 20, 30, 13, 7, '#b27a48', 0.25);
    oval(c, 34, 24, 7, 3.5, '#b27a48', -0.4);
    shape(c, 'M25 23 Q16 14 18 2 M20 12 L8 6 M28 22 Q34 12 44 8 M35 13 L36 1', null);
    eye(c, 18, 28);
    eye(c, 8, 33, 2.8);
    for (const [x, y] of [[50, 54], [60, 52], [70, 55], [56, 61], [66, 62]] as const) oval(c, x, y, 2.4, 2.4, '#f6eedd', 0, false);
  },
  bear(c) {
    shape(c, 'M32 70 L30 95 L46 95 L48 76 M68 76 L70 95 L87 95 L86 66', '#6d4a30');
    oval(c, 60, 58, 33, 25, '#6d4a30');
    oval(c, 14, 28, 7, 7, '#6d4a30');
    oval(c, 38, 26, 7, 7, '#6d4a30');
    oval(c, 26, 42, 20, 18, '#6d4a30');
    oval(c, 15, 48, 10, 8, '#c39a6c');
    eye(c, 8, 45, 3.4);
    eye(c, 25, 38);
  },
  giraffe(c) {
    shape(c, 'M52 62 L50 95 M59 64 L58 95 M78 64 L79 95 M85 60 L88 95', null);
    shape(c, 'M88 56 Q96 62 93 74', null);
    shape(c, 'M48 60 L24 16 L36 10 L66 48Z', '#e0b255');
    oval(c, 68, 57, 21, 11, '#e0b255');
    oval(c, 22, 14, 14, 7, '#e0b255', 0.2);
    shape(c, 'M28 8 L27 1 M34 9 L36 2', null);
    eye(c, 20, 12);
    for (const [x, y, r] of [[36, 24, 4], [43, 36, 4.5], [52, 48, 5], [62, 56, 5], [74, 53, 5], [81, 60, 4], [70, 63, 3.5]] as const) oval(c, x, y, r, r * 0.85, '#94602a', 0.4, false);
  },
};
export const animal = (c: C, which: Animal, x: number, y: number, size: number) => inBox(c, x, y, size, () => ANIMAL[which](c));

export type Sign = 'height' | 'rose' | 'apron' | 'doodle' | 'radio';
const SIGN: Record<Sign, (c: C) => void> = {
  height: (c) => shape(c, 'M34 6 L34 95 M66 6 L66 95 M34 22 L50 22 M34 40 L56 40 M34 58 L50 58 M34 76 L56 76', null),
  rose: (c) => {
    shape(c, 'M50 62 Q48 80 52 95 M51 80 Q66 66 74 74 Q66 86 51 82', null);
    oval(c, 50, 36, 27, 26, null);
    shape(c, 'M50 38 Q44 32 50 28 Q60 28 60 38 Q58 48 46 47 Q34 42 38 28 Q48 16 62 22 M28 44 Q40 60 58 56 Q70 50 72 40', null);
  },
  apron: (c) => shape(c, 'M36 10 Q50 26 64 10 M36 10 L36 40 Q20 46 18 92 L82 92 Q80 46 64 40 L64 10 M36 40 L64 40 M36 58 L64 58 L62 76 L38 76Z', null),
  doodle: (c) => {
    shape(c, 'M28 48 Q26 24 50 24 Q76 26 74 54 Q74 84 50 84 Q24 82 28 48Z M40 84 L38 95 M60 84 L62 95 M28 60 L14 50 M74 60 L88 68', null);
    eye(c, 42, 48, 4);
    eye(c, 59, 48, 4);
    shape(c, 'M42 64 Q50 72 60 63 M36 24 L44 6 L62 8 L64 25', null);
  },
  radio: (c) => {
    shape(c, 'M12 36 Q12 28 20 28 L80 28 Q88 28 88 36 L88 86 Q88 92 80 92 L20 92 Q12 92 12 86Z M70 28 L86 4', null);
    oval(c, 36, 60, 16, 16, null);
    shape(c, 'M62 48 L80 48 M62 58 L80 58', null);
    oval(c, 71, 76, 6, 6, null);
  },
};
/** Line drawings in one colour, as they brown into the card. */
export const sign = (c: C, which: Sign, x: number, y: number, size: number, colour: string) =>
  inBox(c, x, y, size, () => {
    c.strokeStyle = colour;
    c.lineWidth = 5;
    SIGN[which](c);
  });

/** Paper with some age on it. */
export function paper(c: C, w: number, h: number, colour = '#f1e7cf', wear = 0.24) {
  c.fillStyle = colour;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 500; i++) {
    c.fillStyle = `rgba(${i % 2 ? '90,60,20' : '255,250,230'},${Math.random() * 0.05})`;
    c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 8, 1 + Math.random() * 3);
  }
  const age = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  age.addColorStop(0, 'rgba(140,90,35,0)');
  age.addColorStop(1, `rgba(140,90,35,${wear})`);
  c.fillStyle = age;
  c.fillRect(0, 0, w, h);
}

export function wrap(c: C, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/** A child's wax-crayon creature. Not one of the spice fellows. */
export const crayonFellow = (c: C, x: number, y: number, size: number) =>
  inBox(c, x, y, size, () => {
    c.lineWidth = 4;
    for (let k = 0; k < 3; k++) {
      c.save();
      c.translate(k * 1.4 - 1.4, k * 1.1 - 1);
      c.globalAlpha = 0.6;
      c.strokeStyle = '#4b6b3c';
      shape(c, 'M22 60 Q14 30 44 26 Q82 22 82 54 Q84 82 52 84 Q28 86 22 60Z', null);
      c.strokeStyle = '#a8321f';
      shape(c, 'M34 84 L30 95 M66 82 L72 95 M22 58 L4 40 M82 56 L97 74 M38 26 L30 8 M64 24 L72 6', null);
      c.restore();
    }
    c.globalAlpha = 0.45;
    c.strokeStyle = '#4b6b3c';
    c.beginPath();
    for (let k = 0; k < 13; k++) {
      c.moveTo(26 + k * 4, 78 - k);
      c.lineTo(32 + k * 4, 34 - k * 0.3);
    }
    c.stroke();
    c.globalAlpha = 1;
    c.strokeStyle = INK;
    oval(c, 42, 48, 7, 8, '#f6eedd');
    oval(c, 62, 46, 7, 8, '#f6eedd');
    eye(c, 43, 50, 3);
    eye(c, 60, 48, 3);
    shape(c, 'M36 66 Q52 78 68 64', null);
  });

/** Two teacups on a seesaw, one side down. A joke, not a sum. */
export const seesaw = (c: C, x: number, y: number, size: number) =>
  inBox(c, x, y, size, () => {
    const cup = (cx: number, cy: number, s: number, fill: string) => {
      shape(c, `M${cx - s} ${cy - s * 1.4} L${cx - s * 0.7} ${cy} L${cx + s * 0.7} ${cy} L${cx + s} ${cy - s * 1.4}Z`, fill);
      shape(c, `M${cx + s * 0.95} ${cy - s * 1.1} q${s * 0.7} ${s * 0.1} ${-s * 0.1} ${s * 0.75}`, null);
    };
    shape(c, 'M50 66 L40 92 L60 92Z', '#b98d5a');
    shape(c, 'M6 48 L94 82', null);
    cup(19, 51, 9, '#d8c9ad');
    cup(80, 74, 14, '#b9c6cc');
    shape(c, 'M74 48 q-5 -6 0 -12 M84 46 q-5 -6 0 -12', null);
  });

export const dish = (c: C, which: 0 | 1 | 2, x: number, y: number, size: number) =>
  inBox(c, x, y, size, () => {
    if (which === 0) {
      shape(c, 'M12 62 L88 62 L78 90 L22 90Z', '#a4502f');
      shape(c, 'M12 62 Q18 36 34 46 Q42 24 56 42 Q74 30 88 62Z', '#e0b46c');
    } else if (which === 1) {
      shape(c, 'M10 78 L90 78 L84 90 L16 90Z', '#8d8478');
      shape(c, 'M18 78 Q14 44 50 44 Q86 44 82 78Z', '#c98d4b');
      shape(c, 'M36 52 L42 66 M50 49 L54 64 M64 52 L68 66', null);
    } else {
      for (const cx of [24, 50, 76]) {
        shape(c, `M${cx - 11} 72 L${cx - 8} 90 L${cx + 8} 90 L${cx + 11} 72Z`, '#d8c9ad');
        shape(c, `M${cx - 13} 72 Q${cx - 12} 54 ${cx} 54 Q${cx + 12} 54 ${cx + 13} 72Z`, '#8b5a35');
      }
    }
  });

// --- the birthday photos and the cupboard -----------------------------------------------------
const CAKE: Record<Cake, (c: C) => void> = {
  train(c) {
    shape(c, 'M10 74 L10 40 L38 40 L38 52 L72 52 Q86 52 86 66 L86 74Z', '#b5443a');
    shape(c, 'M5 34 L43 34 L43 41 L5 41Z', '#f1dfb8');
    shape(c, 'M17 46 L31 46 L31 58 L17 58Z', '#f1dfb8');
    shape(c, 'M66 52 L63 34 L79 34 L76 52Z', '#4a6f8f');
    oval(c, 24, 80, 11, 11, '#3f5d46');
    oval(c, 50, 83, 8, 8, '#3f5d46');
    oval(c, 73, 83, 8, 8, '#3f5d46');
    shape(c, 'M71 26 q-5 -7 3 -10 q8 -4 13 4', null);
  },
  crown(c) {
    shape(c, 'M12 80 L6 32 L29 52 L50 22 L71 52 L94 32 L88 80Z', '#e0b13c');
    shape(c, 'M12 80 L88 80 L87 92 L13 92Z', '#b5443a');
    for (const [x, y] of [[6, 30], [50, 19], [94, 30]] as const) oval(c, x, y, 6, 6, '#b5443a');
    for (const x of [30, 50, 70]) oval(c, x, 70, 4, 4, '#f1dfb8');
  },
  boat(c) {
    shape(c, 'M6 66 L94 66 L78 90 L22 90Z', '#4a6f8f');
    shape(c, 'M49 66 L49 8', null);
    shape(c, 'M53 12 L53 60 L86 60Z', '#f1dfb8');
    shape(c, 'M45 22 L45 60 L20 60Z', '#b5443a');
  },
  house(c) {
    shape(c, 'M17 50 L83 50 L83 92 L17 92Z', '#f1dfb8');
    shape(c, 'M70 36 L70 14 L80 14 L80 44Z', '#8b5a35');
    shape(c, 'M6 52 L50 16 L94 52Z', '#b5443a');
    shape(c, 'M43 92 L43 68 L58 68 L58 92Z', '#3f5d46');
    shape(c, 'M24 60 L36 60 L36 72 L24 72Z M65 60 L77 60 L77 72 L65 72Z', '#8fb2c4');
  },
  castle(c) {
    shape(c, 'M28 92 L28 52 L34 52 L34 59 L42 59 L42 52 L50 52 L50 59 L58 59 L58 52 L66 52 L66 59 L72 59 L72 92Z', '#c9b48a');
    shape(c, 'M8 92 L8 40 L30 40 L30 92Z M70 92 L70 40 L92 40 L92 92Z', '#d8c69c');
    shape(c, 'M4 41 L19 12 L34 41Z M66 41 L81 12 L96 41Z', '#6d5a8a');
    shape(c, 'M41 92 L41 80 Q50 68 59 80 L59 92Z', '#4a3a2c');
  },
  windmill(c) {
    shape(c, 'M34 92 L40 44 L60 44 L66 92Z', '#f1dfb8');
    shape(c, 'M37 46 Q50 26 63 46Z', '#b5443a');
    shape(c, 'M45 92 L45 76 L55 76 L55 92Z', '#3f5d46');
    c.save();
    c.translate(50, 42);
    for (let i = 0; i < 4; i++) {
      c.rotate(i ? Math.PI / 2 : Math.PI / 4);
      shape(c, 'M0 0 L0 -40 M0 -12 L13 -12 L13 -40 L0 -40Z', '#4a6f8f');
    }
    c.restore();
    oval(c, 50, 42, 4, 4, '#e0b13c');
  },
};
export const cakeShape = (c: C, which: Cake, x: number, y: number, size: number) => inBox(c, x, y, size, () => CAKE[which](c));

/** A small plait with its ribbon, or a cap: whose mark it is. */
export const childSign = (c: C, who: Child, x: number, y: number, size: number) =>
  inBox(c, x, y, size, () => {
    if (who === 'girl') {
      c.lineWidth = 4;
      for (let i = 0; i < 4; i++) oval(c, 50 + (i % 2 ? 3 : -3), 18 + i * 16, 13 - i, 11, '#7a4a26');
      shape(c, 'M50 76 L32 68 L32 86Z M50 76 L68 68 L68 86Z', '#b5443a');
      shape(c, 'M46 80 L42 95 M54 80 L58 95', null);
    } else {
      c.lineWidth = 4;
      shape(c, 'M14 64 Q14 26 48 26 Q82 26 82 64Z', '#3f5d6e');
      shape(c, 'M70 56 Q98 58 98 70 L68 68Z', '#2c4350');
      oval(c, 48, 25, 5, 4, '#2c4350');
      shape(c, 'M48 28 Q40 44 40 64', null);
    }
  });

/** Heights in metres: where the chart starts, and the line each animal stands on. */
export const CHART = { foot: 0.5, height: 1.25, line: (animalIndex: number) => 0.57 + 0.17 * animalIndex };

/** A birthday photo: a child at the growth chart, next to a cake. `H` is the child's height in pixels. */
export function birthdayPhoto(c: C, animals: readonly Animal[], who: Child, reaches: Animal, cake: Cake) {
  const [W, H] = [640, 1000];
  const metre = 470;
  const floor = 900;
  const y = (m: number) => floor - m * metre;
  c.fillStyle = '#f4ecd9';
  c.fillRect(0, 0, W, H);
  c.save();
  c.beginPath();
  c.rect(34, 34, W - 68, H - 68);
  c.clip();
  c.fillStyle = '#cdb68c';
  c.fillRect(0, 0, W, floor - 20);
  c.fillStyle = '#8a6440';
  c.fillRect(0, floor - 20, W, 200);
  c.fillStyle = '#b79c70';
  c.fillRect(0, floor - 60, W, 40);
  // the chart
  c.fillStyle = '#efe2c4';
  c.fillRect(62, y(CHART.foot + CHART.height), 128, CHART.height * metre);
  c.strokeStyle = INK;
  c.lineWidth = 4;
  c.strokeRect(62, y(CHART.foot + CHART.height), 128, CHART.height * metre);
  animals.forEach((a, i) => {
    c.strokeStyle = '#a4502f';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(70, y(CHART.line(i)));
    c.lineTo(182, y(CHART.line(i)));
    c.stroke();
    animal(c, a, 126, y(CHART.line(i)), 76);
  });
  // the child
  const top = y(CHART.line(animals.indexOf(reaches)) + 0.07);
  const tall = floor - top;
  const r = 34 + tall * 0.036;
  const x = 318;
  const neck = top + r * 2;
  const hip = floor - (floor - neck) * 0.44;
  const w = r * 0.86;
  c.strokeStyle = INK;
  c.lineWidth = 5;
  c.lineJoin = c.lineCap = 'round';
  const skin = '#e3b58d';
  const path = (d: string, fill: string | null) => shape(c, d, fill);
  // legs, arms, clothes
  c.lineWidth = r * 0.42;
  c.strokeStyle = skin;
  c.beginPath();
  for (const s of [-1, 1]) {
    c.moveTo(x + s * w * 0.42, hip);
    c.lineTo(x + s * w * 0.46, floor - 6);
  }
  const shoulder = neck + r * 0.32;
  c.moveTo(x - w * 0.8, shoulder);
  c.lineTo(x - w * 1.25, hip - 4);
  c.moveTo(x + w * 0.8, shoulder);
  c.lineTo(x + w * 1.5, hip - (hip - neck) * 0.35);
  c.stroke();
  c.strokeStyle = '#3a2c22';
  c.lineWidth = r * 0.36;
  c.beginPath();
  for (const s of [-1, 1]) {
    c.moveTo(x + s * w * 0.42, floor - 4);
    c.lineTo(x + s * w * 0.7, floor - 4);
  }
  c.stroke();
  c.strokeStyle = INK;
  c.lineWidth = 4;
  const hem = hip + (floor - hip) * 0.38;
  if (who === 'girl') path(`M${x - w * 0.7} ${neck} L${x + w * 0.7} ${neck} L${x + w * 1.35} ${hem} L${x - w * 1.35} ${hem}Z`, '#a8493c');
  else {
    path(`M${x - w * 0.95} ${hip - 6} L${x + w * 0.95} ${hip - 6} L${x + w * 0.95} ${hem} L${x + w * 0.08} ${hem} L${x} ${hip + 14} L${x - w * 0.08} ${hem} L${x - w * 0.95} ${hem}Z`, '#6b5236');
    path(`M${x - w * 0.85} ${neck} L${x + w * 0.85} ${neck} L${x + w * 0.95} ${hip} L${x - w * 0.95} ${hip}Z`, '#5d7f6a');
  }
  // the head; the top of the hair or cap is what touches the pencil line
  const cy = top + r + 4;
  if (who === 'girl') {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) oval(c, x + s * (r * 1.12 + (i % 2) * 3), cy + r * (0.35 + i * 0.42), r * 0.27, r * 0.26, '#7a4a26');
      path(`M${x + s * r * 1.14} ${cy + r * 2} l${-r * 0.32} ${-r * 0.2} l0 ${r * 0.4}Z M${x + s * r * 1.14} ${cy + r * 2} l${r * 0.32} ${-r * 0.2} l0 ${r * 0.4}Z`, '#d8a83a');
    }
    oval(c, x, cy, r, r, '#7a4a26');
    oval(c, x, cy + r * 0.2, r * 0.82, r * 0.78, skin);
  } else {
    oval(c, x, cy + r * 0.1, r * 0.9, r * 0.9, skin);
    path(`M${x - r * 1.02} ${cy - r * 0.12} Q${x - r} ${top} ${x} ${top} Q${x + r} ${top} ${x + r * 1.02} ${cy - r * 0.12}Z`, '#3f5d6e');
    path(`M${x + r * 0.3} ${cy - r * 0.14} Q${x + r * 1.7} ${cy - r * 0.2} ${x + r * 1.7} ${cy + r * 0.1} L${x + r * 0.4} ${cy + r * 0.02}Z`, '#2c4350');
  }
  eye(c, x - r * 0.3, cy + r * 0.24, r * 0.08);
  eye(c, x + r * 0.34, cy + r * 0.24, r * 0.08);
  path(`M${x - r * 0.3} ${cy + r * 0.52} Q${x} ${cy + r * 0.8} ${x + r * 0.34} ${cy + r * 0.52}`, null);
  // the pencil line from the top of the head to the chart
  c.strokeStyle = '#b5281c';
  c.lineWidth = 5;
  c.setLineDash([14, 9]);
  c.beginPath();
  c.moveTo(x, top);
  c.lineTo(150, top);
  c.stroke();
  c.setLineDash([]);
  // the cake
  c.strokeStyle = INK;
  c.lineWidth = 4;
  path('M452 716 L590 716 L590 734 L452 734Z M470 734 L460 900 M572 734 L582 900', '#8b5a35');
  oval(c, 521, 712, 82, 11, '#f4ecd9');
  cakeShape(c, cake, 521, 716, 158);
  // forty years on a wall
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = 'rgba(232,196,138,.55)';
  c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = 'source-over';
  const fade = c.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 640);
  fade.addColorStop(0, 'rgba(255,240,205,.1)');
  fade.addColorStop(1, 'rgba(60,34,12,.42)');
  c.fillStyle = fade;
  c.fillRect(0, 0, W, H);
  c.restore();
}

// --- the cups ---------------------------------------------------------------------------------
export type Crockery = Cup | 'rose';
export const CUP_COLOUR: Record<Crockery, string> = { blue: '#3f6f95', striped: '#efe4cc', gold: '#d3a637', dotted: '#4b6b3c', rose: '#f3ece0' };
/** The pattern round a cup, over a w by h stretch. */
export function glaze(c: C, which: Crockery, x: number, y: number, w: number, h: number, repeats: number) {
  c.fillStyle = CUP_COLOUR[which];
  c.fillRect(x, y, w, h);
  const step = w / repeats;
  if (which === 'striped') {
    c.fillStyle = '#a8432c';
    for (let i = 0; i < repeats; i++) c.fillRect(x + i * step + step * 0.25, y, step * 0.42, h);
  } else if (which === 'dotted') {
    c.fillStyle = '#f1e7cf';
    for (let row = 0; row < 3; row++)
      for (let i = 0; i <= repeats; i++) {
        c.beginPath();
        c.arc(x + (i + (row % 2) / 2) * step, y + (h * (row + 0.75)) / 3.5, Math.min(step * 0.25, h * 0.1), 0, 7);
        c.fill();
      }
  } else if (which === 'gold') {
    c.fillStyle = 'rgba(255,240,190,.5)';
    c.fillRect(x, y + h * 0.16, w, h * 0.07);
    c.fillRect(x, y + h * 0.78, w, h * 0.07);
  }
}
export function roseHead(c: C, x: number, y: number, r: number, colour = '#a8323a') {
  c.save();
  c.translate(x, y);
  c.fillStyle = colour;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    c.beginPath();
    c.arc(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.52, 0, 7);
    c.fill();
  }
  c.strokeStyle = 'rgba(255,235,215,.85)';
  c.lineWidth = Math.max(1, r * 0.13);
  c.lineCap = 'round';
  c.beginPath();
  for (let t = 0; t < 22; t++) c.lineTo(Math.cos(t * 0.55) * r * 0.028 * t, Math.sin(t * 0.55) * r * 0.028 * t);
  c.stroke();
  c.restore();
}
/** A cup drawn by granny, standing on (x, y). */
export function cupDrawing(c: C, which: Crockery, x: number, y: number, size: number) {
  const outline = new Path2D(`M${x - size * 0.4} ${y - size * 0.72} L${x + size * 0.4} ${y - size * 0.72} Q${x + size * 0.38} ${y - size * 0.1} ${x + size * 0.18} ${y} L${x - size * 0.18} ${y} Q${x - size * 0.38} ${y - size * 0.1} ${x - size * 0.4} ${y - size * 0.72}Z`);
  c.save();
  c.strokeStyle = INK;
  c.lineWidth = size * 0.045;
  c.beginPath();
  c.ellipse(x + size * 0.42, y - size * 0.42, size * 0.14, size * 0.17, 0, -1.4, 1.5);
  c.stroke();
  c.save();
  c.clip(outline);
  glaze(c, which, x - size * 0.42, y - size * 0.74, size * 0.84, size * 0.76, 4);
  if (which === 'rose') roseHead(c, x, y - size * 0.4, size * 0.2);
  c.restore();
  c.stroke(outline);
  c.restore();
}
const DRY_SHAPE: Record<Dry, (c: C) => void> = {
  flour(c) {
    shape(c, 'M22 30 Q14 60 18 92 L82 92 Q86 60 78 30Z', '#e6d5ae');
    shape(c, 'M22 30 Q30 20 24 8 L76 8 Q70 20 78 30Z', '#e6d5ae');
    shape(c, 'M50 84 L50 44 M50 56 Q36 54 36 42 Q50 42 50 56 M50 56 Q64 54 64 42 Q50 42 50 56 M50 72 Q36 70 36 58 Q50 58 50 72 M50 72 Q64 70 64 58 Q50 58 50 72', '#c98d2f');
  },
  sugar(c) {
    const cube = (x: number, y: number) => {
      shape(c, `M${x} ${y} l20 -9 l20 9 l-20 9Z`, '#fffaf0');
      shape(c, `M${x} ${y} l20 9 l0 24 l-20 -9Z`, '#efe4cf');
      shape(c, `M${x + 40} ${y} l-20 9 l0 24 l20 -9Z`, '#dccfb6');
    };
    cube(30, 26);
    cube(8, 60);
    cube(52, 60);
  },
  milk(c) {
    shape(c, 'M38 8 L62 8 L62 28 Q76 38 76 52 L76 92 L24 92 L24 52 Q24 38 38 28Z', '#dfe8ea');
    shape(c, 'M24 56 Q50 48 76 56 L76 92 L24 92Z', '#fffdf6');
    shape(c, 'M36 4 L64 4 L64 14 L36 14Z', '#3f6f95');
  },
};
export const dryGoods = (c: C, which: Dry, x: number, y: number, size: number) => inBox(c, x, y, size, () => DRY_SHAPE[which](c));

/** Granny's scales: four rows, and in each both sides weigh the same. */
export function scalesPage(c: C, scales: CupsPuzzle['scales']) {
  paper(c, 1000, 1240, '#efe3c6');
  scales.forEach(({ left, right }, i) => {
    const y = 235 + i * 290;
    c.strokeStyle = INK;
    c.lineWidth = 7;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(70, y);
    c.lineTo(430, y + 1);
    c.moveTo(570, y);
    c.lineTo(930, y - 1);
    c.moveTo(250, y);
    c.quadraticCurveTo(250, y + 44, 500, y + 40);
    c.quadraticCurveTo(750, y + 44, 750, y);
    c.stroke();
    shape(c, `M500 ${y + 38} L462 ${y + 92} L538 ${y + 92}Z`, '#b98d5a');
    for (const [heap, middle] of [[left, 250], [right, 750]] as const) heap.forEach((piece, k) => cupDrawing(c, piece, middle + (k - (heap.length - 1) / 2) * 92 - 4, y - 5, heap.length > 3 ? 92 : 100));
  });
}

/** The seventh birthday photo: this cake, just after the candles went out. */
export function cakePhoto(c: C) {
  const [W, H] = [640, 1000];
  c.fillStyle = '#f4ecd9';
  c.fillRect(0, 0, W, H);
  c.save();
  c.beginPath();
  c.rect(34, 34, W - 68, H - 68);
  c.clip();
  const wall = c.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, '#4a5f52');
  wall.addColorStop(1, '#7c6a4a');
  c.fillStyle = wall;
  c.fillRect(0, 0, W, H);
  const light = c.createRadialGradient(W / 2, 470, 20, W / 2, 470, 430);
  light.addColorStop(0, 'rgba(255,214,140,.85)');
  light.addColorStop(1, 'rgba(255,190,100,0)');
  c.fillStyle = light;
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#7a5232';
  c.translate(0, -120);
  c.fillRect(0, 790, W, 340);
  // both of them, one on each side
  const head = (x: number, who: Child) => {
    c.lineWidth = 5;
    c.strokeStyle = INK;
    shape(c, `M${x - 74} 800 Q${x - 78} 640 ${x} 634 Q${x + 78} 640 ${x + 74} 800Z`, who === 'girl' ? '#a8493c' : '#5d7f6a');
    if (who === 'girl') {
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) oval(c, x + s * 62, 560 + i * 24, 16, 14, '#7a4a26');
      oval(c, x, 560, 58, 60, '#7a4a26');
      oval(c, x, 572, 47, 46, '#e3b58d');
    } else {
      oval(c, x, 566, 52, 54, '#e3b58d');
      shape(c, `M${x - 56} 552 Q${x - 54} 496 ${x} 496 Q${x + 54} 496 ${x + 56} 552Z`, '#3f5d6e');
      shape(c, `M${x + 20} 540 Q${x - 90} 536 ${x - 92} 556 L${x + 10} 554Z`, '#2c4350');
    }
    shape(c, `M${x - 26} 572 q9 -9 18 0 M${x + 8} 572 q9 -9 18 0`, null);
    oval(c, x, 598, 8, 9, '#8f4128');
  };
  head(146, 'girl');
  head(496, 'boy');
  // the cake
  c.lineWidth = 5;
  c.strokeStyle = INK;
  shape(c, 'M300 880 L342 880 L334 812 L308 812Z', '#efe8d8');
  oval(c, 321, 812, 176, 22, '#efe8d8');
  shape(c, 'M186 682 L456 682 L456 802 Q321 832 186 802Z', '#c98d4b');
  shape(c, 'M186 738 Q321 766 456 738 L456 754 Q321 784 186 754Z', '#f6ecd8');
  shape(c, 'M186 684 Q186 726 208 722 Q226 716 232 736 Q246 752 262 730 Q284 722 296 746 Q312 762 330 738 Q350 726 366 744 Q386 754 398 728 Q420 716 434 726 Q456 726 456 684Z', '#f6ecd8');
  oval(c, 321, 682, 135, 26, '#f6ecd8');
  ['#a8323a', '#d3a637', '#3f6f95', '#4b6b3c', '#c87f3a'].forEach((colour, i) => {
    const x = 233 + i * 44;
    shape(c, `M${x - 7} 676 L${x - 7} 590 L${x + 7} 590 L${x + 7} 676Z`, colour);
    shape(c, `M${x} 590 L${x} 578`, null);
    c.strokeStyle = 'rgba(245,235,215,.75)';
    shape(c, `M${x} 570 q-16 -24 0 -46 q16 -22 2 -48`, null);
    c.strokeStyle = INK;
  });
  for (let i = 0; i < 6; i++) oval(c, 208 + i * 45, 692 + Math.sin((i / 5) * Math.PI) * 14, 10, 10, '#a8232f');
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = 'rgba(248,222,176,.5)';
  c.fillRect(0, 0, W, H + 120);
  c.restore();
}
