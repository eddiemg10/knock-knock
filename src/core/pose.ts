import type { ArmPose, Pose } from './types';

/** How often a watched player's camera is sent. */
export const POSE_MS = 1000 / 15;
/** Somebody standing still is repeated this rarely, in case the last one was lost. */
export const POSE_IDLE_MS = 1000;
/** Spectators see the players this much late, so there is nearly always a next position to move towards. */
const DELAY_MS = 200;
/** A bigger gap than this is a pause, not a movement. */
const GAP_MS = 400;

/** 9 numbers, 36 bytes. The first says whose camera it is, for when the host passes it on. */
export const packPose = (role: number, at: number, { position: [x, y, z], yaw, pitch, fov, aspect }: Pose) => new Float32Array([role, at, x, y, z, yaw, pitch, fov, aspect]);

export function unpackPose(numbers: Float32Array): { role: number; at: number; pose: Pose } | null {
  if (numbers.length !== 9 || !numbers.every(Number.isFinite)) return null;
  const [role, at, x, y, z, yaw, pitch, fov, aspect] = numbers as unknown as [number, number, number, number, number, number, number, number, number];
  return { role, at, pose: { position: [x, y, z], yaw, pitch, fov: Math.min(120, Math.max(10, fov)), aspect: Math.min(5, Math.max(0.2, aspect)) } };
}

/** Told apart from a camera by its length. */
export const packArm = ({ x, y, icing }: ArmPose) => new Float32Array([x, y, Number(icing)]);

export function unpackArm(numbers: Float32Array): ArmPose | null {
  if (numbers.length !== 3 || !numbers.every(Number.isFinite)) return null;
  const [x, y, icing] = numbers as unknown as [number, number, number];
  return Math.hypot(x, y) > 1.01 ? null : { x, y, icing: icing === 1 };
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Turns poses that arrive unevenly into smooth movement. Times are in milliseconds. */
export function poseTrack() {
  let samples: { at: number; pose: Pose }[] = [];
  /** This clock minus the sender's, by the quickest delivery lately. */
  let offset = 0;
  /** What is used: it follows `offset` gently, so a correction never shows as a jerk. */
  let steady = 0;
  return {
    /** `at` is the sender's clock. */
    push(at: number, pose: Pose, now: number) {
      const last = samples.at(-1);
      // Out of order. A long way back is the sender's clock starting over, after a reload.
      if (last && at <= last.at && last.at - at < 2000) return;
      if (last && at <= last.at) samples = [];
      const seen = now - at;
      // Creeping up slowly lets a clock that drifts, or a connection that got slower, correct itself.
      offset = samples.length ? Math.min(seen, offset + 0.5) : seen;
      if (!samples.length) steady = offset;
      if (last && samples.length && at - last.at > GAP_MS) samples.push({ at: at - POSE_MS, pose: last.pose });
      samples.push({ at, pose });
      if (samples.length > 40) samples.shift();
    },
    /** Where the camera is now, or null before the first one arrives. */
    at(now: number): Pose | null {
      steady += (offset - steady) * 0.04;
      const time = now - steady - DELAY_MS;
      while (samples.length > 1 && samples[1]!.at <= time) samples.shift();
      const [a, b] = samples;
      if (!a) return null;
      if (!b || time <= a.at) return a.pose;
      const t = (time - a.at) / (b.at - a.at);
      const [p, q] = [a.pose, b.pose];
      return {
        position: [mix(p.position[0], q.position[0], t), mix(p.position[1], q.position[1], t), mix(p.position[2], q.position[2], t)],
        yaw: mix(p.yaw, q.yaw, t),
        pitch: mix(p.pitch, q.pitch, t),
        fov: mix(p.fov, q.fov, t),
        aspect: q.aspect,
      };
    },
  };
}
