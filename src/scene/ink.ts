import type { Animal } from '../core/types';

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
