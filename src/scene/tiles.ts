import * as THREE from 'three';
import type { Animal, CardPuzzle } from '../core/types';
import { answer } from '../puzzles/card';
import { animal, roseHead } from './ink';
import { texture } from './opening';

/**
 * A few of the wall's own tiles behind the hob, painted by hand. Three of them show the letter's
 * animals across six tiles, each by the size of fire it likes; the rest are flowers, sprigs and pears.
 */
type C = CanvasRenderingContext2D;
const SIZE = 0.0967;
const GLAZE = '#3f5a66';

/** A flame standing on (0, 0), about 100 high. */
export function flamePrint(c: C, colour: string) {
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(0, 0);
  c.bezierCurveTo(-42, -4, -44, -46, -16, -66);
  c.bezierCurveTo(-16, -48, -6, -46, -4, -58);
  c.bezierCurveTo(-2, -78, 4, -92, 8, -104);
  c.bezierCurveTo(12, -80, 44, -62, 40, -30);
  c.bezierCurveTo(38, -8, 22, 0, 0, 0);
  c.fill();
}
/** An animal and the box it fills, so that each takes the same room on its tile. */
function trimmed(who: Animal) {
  const n = 400;
  const map = Object.assign(document.createElement('canvas'), { width: n, height: n });
  const c = map.getContext('2d', { willReadFrequently: true })!;
  animal(c, who, n / 2, 350, 280);
  const { data } = c.getImageData(0, 0, n, n);
  let [x0, y0, x1, y1] = [n, n, 0, 0];
  for (let i = 0; i < n * n; i++)
    if (data[i * 4 + 3]! > 20) {
      const [x, y] = [i % n, Math.floor(i / n)];
      [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    }
  return { map, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
const leaf = (c: C, x: number, y: number, rx: number, ry: number, turn: number) => {
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, 7);
  c.fill();
};
/** Across three tiles by two: the animal on the left, its fire on the right, small, middling or large. */
const creature = (who: Animal, flame: number) => (c: C) => {
  const { map, x, y, w, h } = trimmed(who);
  const fit = Math.min(480 / w, 420 / h);
  c.drawImage(map, x, y, w, h, 266 - (w * fit) / 2, 480 - h * fit, w * fit, h * fit);
  // Ground under both, so that they read as one picture.
  c.strokeStyle = GLAZE;
  c.lineWidth = 8;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(30, 487);
  c.quadraticCurveTo(380, 497, 740, 486);
  c.stroke();
  c.translate(630, 480);
  const k = [0.85, 1.95, 3.6][flame]!;
  c.scale(k * 0.84, k);
  flamePrint(c, '#b04a22');
};
const sprig = (c: C) => {
  c.strokeStyle = c.fillStyle = GLAZE;
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(128, 212);
  c.quadraticCurveTo(120, 140, 128, 60);
  c.stroke();
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) leaf(c, 128 + s * 28, 92 + i * 30, 25, 9, s * -0.6);
};
const rose = (c: C) => {
  roseHead(c, 128, 118, 40, '#9b5a4c');
  c.fillStyle = GLAZE;
  for (const s of [-1, 1]) leaf(c, 128 + s * 44, 176, 28, 11, s * -0.5);
};
const pear = (c: C) => {
  c.fillStyle = '#b98a3e';
  c.beginPath();
  c.moveTo(128, 78);
  c.bezierCurveTo(100, 100, 74, 150, 92, 184);
  c.bezierCurveTo(108, 206, 148, 206, 164, 184);
  c.bezierCurveTo(182, 150, 156, 100, 128, 78);
  c.fill();
  c.strokeStyle = GLAZE;
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(128, 80);
  c.lineTo(136, 52);
  c.stroke();
};
/** Column from the middle of the hob, row up from the worktop. */
const ANIMAL_AT = [[-5, 4], [-1, 3], [3, 4]] as const;
const OTHERS = [[sprig, -5, 2], [pear, -2, 6], [rose, 2, 6], [rose, 4, 2], [pear, 1, 1]] as const;

export function wallTiles(puzzle: CardPuzzle) {
  const flames = answer(puzzle);
  const wall = new THREE.Group();
  /** `wide` by `tall` tiles, from the one at (col, row) up and to the right. */
  const lay = (draw: (c: C) => void, col: number, row: number, wide = 1, tall = 1) => {
    const [w, h] = [256 * wide, 256 * tall];
    const map = texture(w, h, (c) => {
      c.save();
      c.translate(-4, -8);
      c.scale(1.02, 1.02);
      draw(c);
      c.restore();
      // Each tile was painted by itself: nothing on the grout between them.
      for (let k = 1; k < wide; k++) c.clearRect(k * 256 - 7, 0, 14, h);
      for (let k = 1; k < tall; k++) c.clearRect(0, k * 256 - 7, w, 14);
    });
    const tile = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * (wide - 0.06), SIZE * (tall - 0.06)), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.2, depthWrite: false }));
    tile.position.set((col + wide / 2) * SIZE + 0.022, 0.901 + (row + tall / 2) * SIZE, -1.9855);
    wall.add(tile);
  };
  [...new Set(puzzle.letter)].sort().forEach((who, i) => {
    const [col, row] = ANIMAL_AT[i]!;
    lay(creature(who, flames[puzzle.letter.indexOf(who)]!), col, row, 3, 2);
  });
  for (const [draw, col, row] of OTHERS) lay(draw, col, row);
  return wall;
}
