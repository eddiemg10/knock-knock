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
  /** Kitchen. Puts an ingredient in the mixing bowl, or takes it out again with everything on top of it. */
  | { type: 'bowl/put'; what: Ingredient }
  | { type: 'bowl/mix' }
  /** Kitchen. Takes a spice jar down, or puts it back. */
  | { type: 'jar/pick'; index: number }
  /** Kitchen. A pinch from both jars into the bowl. */
  | { type: 'jar/pinch' }
  /** Living room. Granny's kitchen timer, in fives. */
  | { type: 'timer/set'; minutes: number }
  /** Kitchen. The oven dial, 1 to 12. */
  | { type: 'oven/turn'; mark: number }
  /** Either room. Send true when they start holding and false when they let go. */
  | { type: 'oven/hold'; on: boolean }
  /** Living room. The arm has come to the next flower; `trail` is the icing on this line. */
  | { type: 'icing/reach'; line: number; flower: number; trail: string }
  /** Living room. It went too far off, and the icing since the last flower fell off. */
  | { type: 'icing/slip' }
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

export type Ingredient = 'flour' | 'sugar' | 'milk' | 'eggs' | 'cocoa' | 'butter' | 'raspberries';

export interface MixingPuzzle {
  /** The answer. Never show it. */
  order: readonly Ingredient[];
  /** What was in the bowl in each snapshot, first to last. Only the last three can be seen. Living room only. */
  snapshots: readonly (readonly Ingredient[])[];
}
export interface MixingState {
  puzzle: MixingPuzzle;
  /** What is in the bowl, first to last. */
  bowl: Ingredient[];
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
  /** The kitchen's spice rack, left to right and top to bottom. */
  jars: readonly Fellow[];
  /** The living room's picture: who sits where, by jar number, or null for an empty chair. */
  seats: readonly (number | null)[];
  /** The answer, by jar number. Never show it. */
  missing: readonly number[];
}
export interface FellowsState {
  puzzle: FellowsPuzzle;
  /** The jars taken down, at most two, by number. */
  picked: number[];
  tries: number;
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
export type Drawing = 'house' | 'boat' | 'duck' | 'cat' | 'rabbit' | 'whale' | 'teapot' | 'snail';
export interface IcingPuzzle {
  /** Grandma's pattern on the cake. Never show it, or name it, in the living room before the ending. */
  picture: Drawing;
  flip: boolean;
}
/** The icing on the cake: one player pulls the arm, the other steers. Rules in puzzles/icing.ts. */
export interface IcingState {
  puzzle: IcingPuzzle;
  /** Which of the picture's three lines comes next. */
  line: number;
  /** The last flower reached on it. */
  flower: number;
  /** The icing on this line up to that flower, packed. */
  trail: string;
  /** The finished lines as they were really drawn, packed. */
  done: string[];
  slips: number;
  solved: boolean;
}
export interface EndingState {
  lit: boolean;
  blowing: Record<Role, boolean>;
  /** The candles are out: the level is won. */
  won: boolean;
}

export type PuzzleId = 'opening' | 'swap' | 'breakers' | 'heat' | 'photos' | 'cups' | 'mixing' | 'fellows' | 'oven' | 'icing' | 'candles';
/** What the pair is stuck on: a puzzle, or one half of it. */
export type HintTopic =
  | 'opening'
  | `swap/${'key' | 'panel'}`
  | `breakers/${'start' | 'needle'}`
  | `heat/${'blank' | 'flames'}`
  | 'photos'
  | `cups/${'key' | 'scales'}`
  | 'mixing'
  | 'fellows'
  | `oven/${'time' | 'dial'}`
  | `icing/${'arm' | 'steer'}`
  | 'candles';

/** Hints for the topic in play. Rules in core/hints.ts. */
export interface HintState {
  topic: HintTopic | null;
  /** Host's clock when this topic started. */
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
  icing: IcingState;
  ending: EndingState;
}

/** Where the living room has pulled the icing arm, in cake radii. Drawn as it moves; the rules only hear of flowers and slips. */
export interface ArmPose {
  x: number;
  y: number;
  /** Icing is coming out. */
  icing: boolean;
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
