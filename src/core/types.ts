/**
 * The contract between the game core and everything that draws it.
 *
 * GameState is plain JSON. It is the whole truth about the game, it is what
 * travels between the two browsers, and only `reduce` may produce a new one.
 */

export type Role = 'kitchen' | 'living';
export const ROLES: readonly Role[] = ['kitchen', 'living'];
export const otherRole = (role: Role): Role => (role === 'kitchen' ? 'living' : 'kitchen');

/** What a player asks for. The core decides whether anything comes of it. */
export type Intent = { type: 'breaker/toggle'; index: number };

export interface BreakersState {
  /** Panel switches in the living room, left to right. true = on. */
  switches: boolean[];
  /** Things in the kitchen that currently have power, by appliance id. */
  powered: Record<string, boolean>;
  /** true while the main fuse is out. */
  fuseOut: boolean;
  /** Goes up by one on every trip, so a trip is never missed or replayed. */
  trips: number;
  solved: boolean;
}

export interface GameState {
  breakers: BreakersState;
}

/** Where a player stands and looks. Cosmetic: never affects the rules. */
export interface Pose {
  position: [x: number, y: number, z: number];
  yaw: number;
  pitch: number;
}
