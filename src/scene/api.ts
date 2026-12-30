import type { ArmPose, GameState, Intent, Pose, Role, Seen } from '../core/types';

/**
 * The seam between the game core and the 3D scene.
 * The scene never decides an outcome and never touches the network: it reports
 * what the player did, and draws whatever state it is given.
 */
export interface SceneOptions {
  role: Role;
  onIntent(intent: Intent): void;
  onToggleMute?(): void;
  /** Living room: the icing arm moved. Called many times a second, and never for a change of the rules. */
  onArm?(arm: ArmPose): void;
  /** One person playing both rooms: what they hold down stays held while they go to the other room. */
  alone?: boolean;
  /** The column of small buttons, for the scene to add its own to. */
  controls?: HTMLElement;
  /**
   * For a spectator. The scene takes no input and shows no prompts; its camera is the player's own,
   * asked for on every frame (null until the first one arrives).
   */
  watching?: { pose(): Pose | null };
}

export interface Scene {
  /**
   * Draw this state, animating and playing sounds for whatever differs from the
   * last one. `initial: true` means snap silently (first draw, late join, reconnect).
   */
  applyState(state: GameState, options: { initial: boolean }): void;
  setMuted?(muted: boolean): void;
  /** This player's camera, exactly as it is drawn. */
  getPose(): Pose;
  /** The living room moved the icing arm. */
  setArm?(arm: ArmPose): void;
  /** What only this screen knows: the note being read, for example. A new object whenever it changes. */
  getSeen?(): Seen;
  /** Watching only. Show what `getSeen` gave on the player's own screen. It crossed the network, so check it. */
  setSeen?(seen: Seen): void;
  /** Watching only. A hidden room stops drawing and falls silent, but stays ready. */
  show?(visible: boolean): void;
  /** The ending: a camera of its own instead of the player's, 'away' while another room is on screen, or null to hand it back. */
  film?(camera: (() => Pose) | 'away' | null): void;
  dispose(): void;
}

export type CreateScene = (container: HTMLElement, options: SceneOptions) => Scene;
