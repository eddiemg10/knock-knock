/**
 * How many pixels to draw for each point on the screen. Fewer on a machine that cannot keep up, but only
 * while that helps, and back to sharp as soon as there is room for it again.
 */
/** Enough frames to judge by: this many, or fewer on a machine so slow that it would take long. */
const WINDOW = 45;
const FEW = 15;
const WINDOW_MS = 1200;
/** Below this it reads as blur, which is worse than a few frames less. */
const LOWEST = 0.8;
const STEP = 0.8;
/** Share of frames that has to be late. A third is what it looks like when every third frame draws two rooms. */
const LATE = 0.3;
/** Fewer pixels have to make at least this much of a difference. */
const HELPS = 0.93;
const PATIENCE_MS = 5000;
const GIVE_UP_MS = 30_000;
const LONGEST_MS = 240_000;

export function createSharpness(best: number) {
  const levels = [best];
  while (levels.at(-1)! * STEP >= LOWEST) levels.push(levels.at(-1)! * STEP);
  let level = 0;
  let frames: number[] = [];
  let total = 0;
  /** The first frames after a change pay for the change itself. */
  let settle = 0;
  let calm = 0;
  let patience = PATIENCE_MS;
  /** Windows left before a step up counts as a success. */
  let trying = 0;
  /** Average frame before the first step down. */
  let before = 0;
  let giveUp = GIVE_UP_MS;
  let resting = 0;
  /** How long the fewest pixels have still been too slow, and how long that may go on before looking again. */
  let stuck = 0;
  let recheck = GIVE_UP_MS;

  const restart = () => {
    frames = [];
    total = 0;
    settle = 6;
  };
  const go = (to: number) => {
    level = to;
    calm = stuck = 0;
    restart();
  };
  return {
    get value() {
      return levels[level]!;
    },
    get lowered() {
      return level > 0;
    },
    /** Something else happened, such as going to the other room: start measuring again. */
    restart,
    /** One frame took `ms`; more than `late` is too slow. True if `value` has changed. */
    frame(ms: number, late: number): boolean {
      if (ms > 400) {
        restart(); // the page was in the background
        return false;
      }
      resting = Math.max(0, resting - ms);
      if (settle > 0) {
        settle--;
        return false;
      }
      frames.push(ms);
      total += ms;
      if (frames.length < (total > WINDOW_MS ? FEW : WINDOW)) return false;
      const took = total;
      const mean = took / frames.length;
      const strained = frames.filter((f) => f > late).length >= frames.length * LATE;
      const was = level;
      frames = [];
      total = 0;
      if (!strained) {
        calm += took;
        if (trying > 0 && --trying === 0) patience = PATIENCE_MS;
        if (level > 0 && calm >= patience) {
          go(level - 1);
          trying = 4;
        }
      } else {
        calm = 0;
        if (trying > 0) {
          // Too soon. Wait longer before the next try.
          trying = 0;
          patience = Math.min(LONGEST_MS, patience * 2);
          go(level + 1);
        } else if (resting > 0) return false;
        else if (level < levels.length - 1) {
          if (level === 0) before = mean;
          go(level + 1);
        } else if (level > 0 && mean > before * HELPS) {
          // Not the pixels: a browser saving battery, or a slow processor. No reason to look at a blurred room.
          go(0);
          resting = giveUp;
          giveUp = Math.min(LONGEST_MS, giveUp * 2);
        } else if ((stuck += took) > recheck) {
          // `before` may have been a bad moment, such as just after loading. Compare with full sharpness as it is now.
          recheck = Math.min(LONGEST_MS, recheck * 2);
          go(0);
        }
      }
      return level !== was;
    },
  };
}

/** Both rooms of a shared page use the same graphics card, so they share this too. */
export const sharpness = createSharpness(Math.min(globalThis.devicePixelRatio || 1, 1.75));
