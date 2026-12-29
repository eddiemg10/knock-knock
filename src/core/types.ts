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
export type Intent =
  /** Either room. One knock on the door between them. */
  | { type: 'door/knock' }
  /** Either room. Yes to the next unlocked hint. Saying it twice changes nothing. */
  | { type: 'hint/ask' }
  /** Either room. No to the partner's request, or taking back one's own. */
  | { type: 'hint/decline' }
  /** Either room, on its own tin. Turns wheel 0 to 2 on by one. */
  | { type: 'tin/turn'; index: number }
  /** Either room. Tries the tin's catch. */
  | { type: 'tin/try' }
  /** Either room. Pushes something this player holds under the door, once both tins are open. */
  | { type: 'item/slide'; item: ItemId }
  /** Kitchen. Lays the card on the burner, or picks it up again. */
  | { type: 'card/place' }
  /** Kitchen. Warms the card on the lit stove with a small, middle or large flame. */
  | { type: 'stove/flame'; flame: Flame }
  /** Living room. Uses the key on the cover of the breaker panel. It has to come from the kitchen first. */
  | { type: 'panel/unlock' }
  /** Living room. Switches are numbered 0 to 7, left to right. */
  | { type: 'breaker/toggle'; index: number }
  /** Living room. Send once the handle has been held for a full second. */
  | { type: 'breaker/lift-main' }
  /** Living room. Writes on the paper label over a switch. */
  | { type: 'breaker/label'; index: number; text: string }
  /** Kitchen. Ignored for three seconds after the last turn. */
  | { type: 'stove/turn-knob' };

export type DeviceId = 'radio' | 'kettle' | 'pendant' | 'fridge' | 'fan' | 'toaster';

/** What came of turning the stove knob. LIT is the win. */
export type KnobResult = 'DEAD' | 'NO_POWER' | 'NO_FAN' | 'BURNT' | 'TOO_LITTLE' | 'TOO_MUCH' | 'LIT';

/** One game's breaker answers. Made from the seed when the game starts, and never changed. */
export interface BreakersPuzzle {
  /** What each switch feeds, left to right. */
  circuits: readonly { feeds: DeviceId | 'stove'; draw: number; burnt?: true }[];
  stoveDraw: number;
  /** The needle must sit exactly here to light the stove. One more trips the main. */
  green: number;
  /** Every readable text of this puzzle, by the thing it is written on. */
  writing: Record<'stove' | 'fridge' | 'hood' | 'plate', readonly string[]>;
}

export interface BreakersState {
  puzzle: BreakersPuzzle;
  /** The main handle: true = up. */
  main: boolean;
  /** Panel switches, left to right. They keep their position through a trip. */
  switches: boolean[];
  /** What the living room wrote on each switch. Never draw these in the kitchen. */
  labels: string[];
  /** Kitchen devices running right now. Never draw these in the living room. */
  powered: Record<DeviceId, boolean>;
  /** Where the needle rests.. Never draw this in the kitchen. */
  load: number;
  /** Set (host's clock) during the one second an overloaded panel runs before it trips. */
  surgeUntil: number | null;
  /** Which of the two lamps beside the dial is lit: why the main last dropped. Living room only. */
  warning: 'LOW' | 'HIGH' | null;
  /** Goes up by one each time the main drops. */
  trips: number;
  /** `turns` goes up by one per turn; play `result` when it changes. `at` is the host's clock. */
  knob: { turns: number; result: KnobResult | null; at: number };
  /** The stove is lit, for good. */
  solved: boolean;
}

export type Picture = 'star' | 'heart' | 'bell' | 'fish' | 'bird' | 'moon';

/** One game's opening answers. Made from the seed when the game starts, and never changed. */
export interface OpeningPuzzle {
  /** The child's drawing, the same in both rooms: knock once for the first, twice for the second... */
  chart: readonly Picture[];
  /** How many of each picture hang in each room. Never use these six shapes for decoration: players count them. */
  hanging: Record<Role, Partial<Record<Picture, number>>>;
  /** The pictures over each tin's three wheels, left to right. They hang in the other room. */
  tin: Record<Role, readonly Picture[]>;
}

/** The opening: no voices until both tins are open. Rules in puzzles/opening.ts. */
export interface OpeningState {
  puzzle: OpeningPuzzle;
  /** How many times each player has knocked. Play one knock when it goes up. */
  knocks: Record<Role, number>;
  /** Host's clock, to drop double clicks. */
  lastKnock: Record<Role, number>;
  /** The three wheels on each room's tin, 0 to 9. Never draw the other room's. */
  wheels: Record<Role, number[]>;
  /** Goes up each time a player tries the catch. */
  tries: Record<Role, number>;
  open: Record<Role, boolean>;
  /** The cover is off the breaker panel. Until then the breakers can't be touched. */
  panelOpen: boolean;
}

/** Things that go under the door. */
export type ItemId = 'card' | 'key';

/** The animals painted up the growth chart. */
export type Animal = 'snail' | 'rabbit' | 'fox' | 'sheep' | 'deer' | 'bear' | 'giraffe';
/** 0 small, 1 middle, 2 large. */
export type Flame = 0 | 1 | 2;

export interface CardPuzzle {
  /** Drawn on granny's letter, left to right. Living room only. */
  letter: readonly Animal[];
}

/** The birthday cake card. Rules in puzzles/card.ts. */
export interface CardState {
  puzzle: CardPuzzle;
  /** Lying on the burner. Only possible while the kitchen holds it. */
  onStove: boolean;
  /** Flames used in this go. The ink darkens a little with each, right or wrong. */
  flames: Flame[];
  /** Goes up by one each time a wrong go lets the ink fade: smoke goes under the door. */
  fades: number;
  /** The recipe can be read, for good, in whichever room the card is. */
  revealed: boolean;
}

export type PuzzleId = 'opening' | 'swap' | 'breakers' | 'heat';

/** Hints for the puzzle in play. Rules in core/hints.ts. */
export interface HintState {
  puzzle: PuzzleId | null;
  /** Host's clock when this puzzle started. */
  since: number | null;
  /** How many hints time has unlocked. */
  unlocked: number;
  asking: Record<Role, boolean>;
  /** Who last said no to the other's request, until somebody asks again. */
  declined: Role | null;
  /** The lines each player has been given, oldest first. */
  given: Record<Role, string[]>;
}

export interface GameState {
  hints: HintState;
  /** Decides every answer in this game. The host picks it; `?seed=` in the link fixes it. */
  seed: number;
  opening: OpeningState;
  breakers: BreakersState;
  /** Which room each thing is in. Before both tins are open, it is still inside that room's tin. */
  items: Record<ItemId, Role>;
  card: CardState;
}

/** Where a player stands and looks. Cosmetic: never affects the rules. */
export interface Pose {
  position: [x: number, y: number, z: number];
  yaw: number;
  pitch: number;
}
