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
  /** Kitchen. Turns one of the cupboard's four picture wheels on by one cake. */
  | { type: 'cupboard/turn'; index: number }
  | { type: 'cupboard/try' }
  /** Living room. Uses the rose key, which has to come from the kitchen's cupboard. */
  | { type: 'desk/unlock' }
  /** Kitchen. One scoop of an ingredient, with one of the four whole cups. */
  | { type: 'cups/scoop'; into: Dry; cup: Cup }
  /** Kitchen. Takes the last scoop out of a bowl again. */
  | { type: 'cups/back'; from: Dry }
  /** Kitchen. Tries all three amounts at once. */
  | { type: 'cups/try' }
  /** Kitchen. Hangs a page at a place on the string, 0 to 6; the others make room. */
  | { type: 'pages/move'; page: Stain; to: number }
  | { type: 'pages/try' }
  /** Living room. Lays a tile (by its index in this round's tiles) in the tray, or takes one out with null. */
  | { type: 'tray/lay'; slot: number; tile: number | null }
  | { type: 'tray/try' }
  /** Kitchen, last round only. */
  | { type: 'jar/pick'; index: number }
  /** Living room. Granny's kitchen timer, in fives. */
  | { type: 'timer/set'; minutes: number }
  /** Kitchen. The oven dial, 1 to 12. */
  | { type: 'oven/turn'; mark: number }
  /** Either room. Send true when they start holding and false when they let go. */
  | { type: 'oven/hold'; on: boolean }
  /** Living room. At the fire, while holding the candles. */
  | { type: 'candles/light' }
  /** Either room. Send true when they start blowing and false when they stop. */
  | { type: 'candles/blow'; on: boolean }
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
export type ItemId = 'card' | 'key' | 'deskKey' | 'candles';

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

export type Child = 'girl' | 'boy';
export type Cake = 'train' | 'crown' | 'boat' | 'house' | 'castle' | 'windmill';

export interface PhotosPuzzle {
  /** On the living room wall, left to right. Never draw these in the kitchen. */
  photos: readonly { child: Child; reaches: Animal; cake: Cake }[];
  /** Marks beside the kitchen's growth chart. Never draw these in the living room. */
  marks: readonly { child: Child; reaches: Animal; year: number }[];
  /** The year under each of the cupboard's wheels, left to right. */
  wheels: readonly number[];
}
export interface PhotosState {
  puzzle: PhotosPuzzle;
  /** What each wheel shows, as an index into CAKES. */
  wheels: number[];
  tries: number;
  /** The cupboard is open: cups, pages and the rose key. */
  open: boolean;
  /** The living room's desk is open: the sketch of the cups and the baking photos. */
  desk: boolean;
}

export type Cup = 'blue' | 'striped' | 'gold' | 'dotted';
export type Dry = 'flour' | 'sugar' | 'milk';

export interface CupsPuzzle {
  /** What each cup holds, in roses. Never show it: working it out is the puzzle. */
  holds: Record<Cup, number>;
  /** Granny's scales, in the living room's desk: both sides weigh the same. */
  scales: readonly { left: readonly (Cup | 'rose')[]; right: readonly (Cup | 'rose')[] }[];
  /** Drawn as roses on the second line of the card. */
  amounts: Record<Dry, number>;
}
export interface CupsState {
  puzzle: CupsPuzzle;
  /** Up to two scoops in each bowl. */
  bowls: Record<Dry, Cup[]>;
  tries: number;
  solved: boolean;
}

export type Stain = 'egg' | 'cocoa' | 'raspberry' | 'pistachio' | 'blueberry' | 'cream' | 'poppy';

export interface MixingPuzzle {
  /** The answer. Never show it. */
  order: readonly Stain[];
  /** For each page, the stains lying under its own. Kitchen only. */
  under: Record<Stain, readonly Stain[]>;
  /** Granny's apron in each photo. `carrot` is the other cake: it has an orange stain too. Living room only. */
  photos: readonly { stains: readonly Stain[]; carrot: boolean }[];
}
export interface MixingState {
  puzzle: MixingPuzzle;
  /** The pages on the string, left to right. */
  string: Stain[];
  tries: number;
  solved: boolean;
}

/** One of granny's little fellows. Each number picks a look; see TRAITS in puzzles/fellows.ts. */
export interface Fellow {
  body: number;
  hat: number;
  eyes: number;
  holds: number;
}
export interface FellowsPuzzle {
  /** Two rounds: the kitchen's jars, left to right, and the living room's tiles. */
  rounds: readonly { jars: readonly Fellow[]; tiles: readonly Fellow[] }[];
  /** The last round: the kitchen's jars, and the order the living room's drawing goes through them. */
  last: { jars: readonly Fellow[]; targets: readonly number[] };
}
export interface FellowsState {
  puzzle: FellowsPuzzle;
  /** 0 and 1: the tray. 2: the swapped round. */
  round: number;
  tray: (number | null)[];
  tries: number;
  /** Wrong jars so far. The living room's drawing is last.jars[last.targets[sneezes % targets.length]]. */
  sneezes: number;
  solved: boolean;
}

export type Programme = 'news' | 'play' | 'music' | 'football' | 'garden' | 'story' | 'dance';
export type Dish = 'biscuits' | 'pie' | 'roast';
export interface OvenPuzzle {
  /** The living room's radio guide. `at` is minutes after midnight. */
  guide: readonly { programme: Programme; at: number }[];
  /** On the kitchen's fridge. */
  dishes: readonly { dish: Dish; mark: number; minutes: number }[];
  /** The answer. Never show it. */
  minutes: number;
  mark: number;
}
export interface OvenState {
  puzzle: OvenPuzzle;
  /** The living room's timer. */
  timer: number;
  /** The kitchen's dial. 0 is off. */
  mark: number;
  holding: Record<Role, boolean>;
  tries: number;
  /** The cake is in, for good. */
  baking: boolean;
}
export interface EndingState {
  lit: boolean;
  blowing: Record<Role, boolean>;
  /** The candles are out: the level is won. */
  won: boolean;
}

export type PuzzleId = 'opening' | 'swap' | 'breakers' | 'heat' | 'photos' | 'cups' | 'mixing' | 'fellows' | 'oven';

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
  photos: PhotosState;
  cups: CupsState;
  mixing: MixingState;
  fellows: FellowsState;
  oven: OvenState;
  ending: EndingState;
}

/** A player's own camera, so that a spectator sees what they see. Cosmetic: never affects the rules. */
export interface Pose {
  position: [x: number, y: number, z: number];
  yaw: number;
  pitch: number;
  /** Vertical field of view in degrees. It narrows when they look closely. */
  fov: number;
  /** Width of their view divided by its height. */
  aspect: number;
}

/**
 * What only one player's own screen knows, for a spectator: the note in their hand, a page they have
 * open. Plain JSON, made and read by the scene. It comes from another browser, so check it before use.
 */
export type Seen = Record<string, unknown>;
