import type { GameState, Intent, Pose, Role } from '../core/types';

/**
 * The seam between the game core and the 3D scene.
 * The scene never decides an outcome and never touches the network: it reports
 * what the player did, and draws whatever state it is given.
 */
export interface SceneOptions {
  role: Role;
  onIntent(intent: Intent): void;
  onToggleMute?(): void;
  /** The column of small buttons, for the scene to add its own to. */
  controls?: HTMLElement;
}

export interface Scene {
  /**
   * Draw this state, animating and playing sounds for whatever differs from the
   * last one. `initial: true` means snap silently (first draw, late join, reconnect).
   */
  applyState(state: GameState, options: { initial: boolean }): void;
  /** The other player's position, or null when they are not connected. */
  setRemotePlayer(pose: Pose | null): void;
  setMuted?(muted: boolean): void;
  getPose(): Pose;
  /** What only this screen knows (in hand, open page, chosen cup). A new object whenever it changes. */
  view?(): Record<string, unknown>;
  setView?(view: Record<string, unknown>): void;
  dispose(): void;
}

export type CreateScene = (container: HTMLElement, options: SceneOptions) => Scene;
