import { describe, expect, it } from 'vitest';
import { createSharpness } from '../src/scene/sharpness';

const LATE = 26;
/** Plays `seconds` on a machine whose frame time depends on the pixels. */
function play(s: ReturnType<typeof createSharpness>, seconds: number, cost: (value: number, frame: number) => number) {
  const seen: number[] = [];
  let left = seconds * 1000;
  for (let i = 0; left > 0; i++) {
    const ms = cost(s.value, i);
    left -= ms;
    if (s.frame(ms, LATE)) seen.push(s.value);
  }
  return seen;
}

describe('sharpness', () => {
  it('stays sharp while frames are on time, whatever hiccups there are', () => {
    const s = createSharpness(1);
    expect(play(s, 60, (_, i) => (i % 20 ? 16.7 : 180))).toEqual([]);
  });
  it('gives up pixels when that makes it smooth, and never goes below 0.8', () => {
    const s = createSharpness(1.75);
    play(s, 4, (v) => (v > 1.2 ? 33 : 16.7));
    expect(s.value).toBeCloseTo(1.12);
    const slow = createSharpness(1);
    play(slow, 10, (v) => 40 * v * v);
    expect(slow.value).toBeCloseTo(0.8);
  });
  it('comes back to full sharpness once the slow patch is over', () => {
    const s = createSharpness(1.75);
    play(s, 5, (v) => 30 * v);
    expect(s.value).toBeLessThan(1);
    play(s, 30, () => 16.7);
    expect(s.value).toBe(1.75);
  });
  it('tries less and less often when full sharpness is really too much', () => {
    const s = createSharpness(1);
    const changes = play(s, 120, (v) => (v > 0.9 ? 33 : 16.7));
    expect(changes.length).toBeLessThan(12);
    expect(s.value).toBeCloseTo(0.8);
  });
  it('stays sharp if fewer pixels do not help', () => {
    const s = createSharpness(1);
    let blurred = 0;
    play(s, 120, (v) => ((blurred += v < 1 ? 33.3 : 0), 33.3));
    expect(s.value).toBe(1);
    expect(blurred).toBeLessThan(8000);
  });
  it('does not stay blurred because of a slow start on a screen that only does 30 frames a second', () => {
    for (const best of [1, 1.75]) {
      const s = createSharpness(best);
      play(s, 1.5, () => 60);
      play(s, 60, () => 33.3);
      expect(s.value).toBe(best);
    }
  });
  it('notices when every third frame is late, as when one page draws both rooms', () => {
    const s = createSharpness(1);
    play(s, 3, (v, i) => (v > 0.9 && i % 3 === 0 ? 34 : 16.7));
    expect(s.lowered).toBe(true);
  });
});
