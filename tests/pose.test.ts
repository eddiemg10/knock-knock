import { expect, test } from 'vitest';
import { POSE_MS, packPose, poseTrack, unpackPose } from '../src/core/pose';
import type { Pose } from '../src/core/types';

const pose = (x: number): Pose => ({ position: [x, 1.5, 0], yaw: x, pitch: 0, fov: 62, aspect: 1.5 });

test('a pose survives the trip in 36 bytes, and anything else is refused', () => {
  const packed = packPose(1, 1234, pose(2));
  expect(packed.byteLength).toBe(36);
  expect(unpackPose(packed)).toEqual({ role: 1, at: 1234, pose: pose(2) });
  expect(unpackPose(new Float32Array(3))).toBe(null);
  expect(unpackPose(new Float32Array([0, 0, NaN, 0, 0, 0, 0, 62, 1]))).toBe(null);
});

test('uneven, late and lost deliveries still play as even movement', () => {
  const track = poseTrack();
  // Walking 1 m a second; the clocks differ by 5000; each delivery takes 20 to 80 ms; every seventh is lost.
  const arrivals = Array.from({ length: 60 }, (_, i) => ({ sent: i * POSE_MS, due: 5000 + i * POSE_MS + 20 + ((i * 37) % 61), i })).filter(({ i }) => i % 7 !== 3);
  arrivals.sort((a, b) => a.due - b.due);
  const steps: number[] = [];
  let before: number | null = null;
  for (let now = 5000; now < 8800; now += 1000 / 60) {
    while (arrivals[0] && arrivals[0].due <= now) {
      const { sent, due } = arrivals.shift()!;
      track.push(sent, pose(sent / 1000), due);
    }
    const x = track.at(now)?.position[0];
    if (x === undefined) continue;
    if (before !== null && now > 5700) steps.push(x - before);
    before = x;
  }
  const even = 1 / 60;
  expect(Math.min(...steps)).toBeGreaterThan(even * 0.8);
  expect(Math.max(...steps)).toBeLessThan(even * 1.25);
});

test('after standing still, the next step starts there instead of sliding for a second', () => {
  const track = poseTrack();
  track.push(0, pose(0), 0);
  track.push(1000, pose(0.2), 1000);
  expect(track.at(1000 + 100)!.position[0]).toBeLessThan(0.01);
  expect(track.at(1000 + 260)!.position[0]).toBeCloseTo(0.2);
});

test('a reload starts the sender clock over', () => {
  const track = poseTrack();
  track.push(90_000, pose(1), 0);
  track.push(10, pose(7), 5000);
  expect(track.at(5000)!.position[0]).toBe(7);
});
