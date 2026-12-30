import type { IcingState } from '../core/types';
import { linesOf, unpack, type Point } from '../puzzles/icing';

/** Flat drawing of the cake's top from above: Grandma's dusted pattern, the sugar flowers and the icing. */
type C = CanvasRenderingContext2D;

/** Puts (0, 0) in the middle and the cake's rim at 1. */
function onCake(c: C, size: number, draw: () => void) {
  c.save();
  c.translate(size / 2, size / 2);
  c.scale(size / 2, size / 2);
  c.lineCap = c.lineJoin = 'round';
  draw();
  c.restore();
}

/** One line of piped raspberry icing, thick enough to catch the light. */
function pipe(c: C, points: readonly Point[]) {
  if (!points.length) return;
  const run = (dx: number, dy: number, width: number, colour: string) => {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x + dx, y + dy) : c.moveTo(x + dx, y + dy)));
    if (points.length === 1) c.lineTo(points[0]![0] + dx + 0.001, points[0]![1] + dy);
    c.stroke();
  };
  run(0.012, 0.03, 0.1, 'rgba(90,40,38,.35)');
  run(0, 0, 0.092, '#a52f4c');
  run(-0.004, -0.008, 0.068, '#dc5a77');
  c.setLineDash([0.045, 0.058]);
  run(-0.014, -0.02, 0.016, '#ffc6d0');
  c.setLineDash([]);
}

function flower(c: C, [x, y]: Point, r: number, next: boolean) {
  c.save();
  c.translate(x, y);
  c.fillStyle = 'rgba(80,45,30,.25)';
  c.beginPath();
  c.arc(0.006, 0.012, r * 1.1, 0, 7);
  c.fill();
  c.lineWidth = r * 0.12;
  c.strokeStyle = next ? '#b8761a' : '#bfa088';
  c.fillStyle = next ? '#ffc93f' : '#fffdf6';
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
    c.beginPath();
    c.ellipse(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62, r * 0.5, r * 0.42, a, 0, 7);
    c.fill();
    c.stroke();
  }
  c.fillStyle = next ? '#96461a' : '#eba33a';
  c.beginPath();
  c.arc(0, 0, r * 0.32, 0, 7);
  c.fill();
  c.restore();
}

/** Only the icing, on nothing: for the cake as it is served, and for the last photo. */
export function finishedIcing(c: C, icing: IcingState, size: number) {
  onCake(c, size, () => {
    for (const line of icing.done) pipe(c, unpack(line));
  });
}

/**
 * What the kitchen sees while the arm is working. `wet` is the icing since the last flower, as it comes out.
 * The dots lead to the yellow flower; the rest of this line and the lines after it are fainter.
 */
export function cakeTop(c: C, icing: IcingState, wet: readonly Point[], size: number) {
  c.fillStyle = '#f7ead4';
  c.fillRect(0, 0, size, size);
  onCake(c, size, () => {
    const glow = c.createRadialGradient(-0.3, -0.4, 0.1, 0, 0, 1);
    glow.addColorStop(0, 'rgba(255,253,246,.9)');
    glow.addColorStop(1, 'rgba(214,184,146,.35)');
    c.fillStyle = glow;
    c.fillRect(-1, -1, 2, 2);
    if (icing.solved) return;
    const lines = linesOf(icing.puzzle);
    const from = lines[icing.line]!.flowers[icing.flower]!;
    const to = lines[icing.line]!.flowers[icing.flower + 1]!;
    lines.forEach(({ points }, l) => {
      if (l < icing.line) return;
      const now = l === icing.line;
      for (let i = now ? from + 4 : 0; i < points.length; i += 7) {
        const lead = now && i <= to;
        c.fillStyle = lead ? '#4f2412' : now ? 'rgba(120,78,50,.75)' : 'rgba(150,112,84,.38)';
        c.beginPath();
        c.arc(points[i]![0], points[i]![1], lead ? 0.02 : 0.013, 0, 7);
        c.fill();
      }
    });
  });
  finishedIcing(c, icing, size);
  onCake(c, size, () => {
    if (icing.solved) return;
    const { points, flowers } = linesOf(icing.puzzle)[icing.line]!;
    pipe(c, [...unpack(icing.trail), ...wet]);
    // The last ones first, so that the one to aim for lies on top where a line comes back to its start.
    for (let i = flowers.length - 1; i > icing.flower; i--) flower(c, points[flowers[i]!]!, i === icing.flower + 1 ? 0.062 : 0.045, i === icing.flower + 1);
  });
}
