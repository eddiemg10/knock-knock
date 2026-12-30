import type { Pose } from '../core/types';
import { LAST_PHOTO } from './desk';

/**
 * The last shot: so close to the photo that it fills the screen, then slowly back
 * until the frame hangs with the others, over the desk and its wireless.
 */
const HOLD = 3.4;
const PULL = 11;
/** The camera has come to rest. It keeps drifting a little, so that the room does not freeze. */
export const FILM_SECONDS = HOLD + PULL;

const smoother = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Where the camera is after `t` seconds, for a view of this shape. */
export function lastShot(t: number, aspect: number): Pose {
  const fov = 44;
  const half = Math.tan((fov * Math.PI) / 360);
  // Tall screens show more of the photo from the start, and the same width of wall at the end.
  const near = Math.max(0.112 / 2 / half, 0.13 / 2 / half / aspect);
  const far = Math.min(3.7, Math.max(2.2, 2.45 / 2 / half / aspect));
  const k = smoother(Math.min(1, Math.max(0, (t - HOLD) / PULL)));
  // Even steps in how large the photo looks, not in metres.
  const creep = 1 + Math.min(t, HOLD) * 0.016 + Math.max(0, t - FILM_SECONDS) * 0.0015;
  const d = near * (far / near) ** k * creep;
  // It leaves along the wall's own axis and only then drifts to the middle of the room.
  const late = k ** 5;
  const x = mix(LAST_PHOTO[0], 0.8, late);
  const y = mix(LAST_PHOTO[1] - 0.006, 1.66, late);
  const to = [mix(LAST_PHOTO[0], 0.96, late), mix(LAST_PHOTO[1] - 0.006, 1.47, late)] as const;
  return { position: [x, y, LAST_PHOTO[2] - d], yaw: Math.PI + Math.atan2(to[0] - x, d), pitch: Math.atan2(to[1] - y, d), fov, aspect };
}
