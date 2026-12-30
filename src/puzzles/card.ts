import { seeded, shuffled } from '../core/random';
import type { Animal, CardPuzzle, CardState, Flame, GameState, ItemId, Role } from '../core/types';

/**
 * The swap under the door, and puzzle 2, heating the card.
 * Implements design/level-1/level-1.md, sections 1 and 2.
 * The living room's letter shows four animals. The kitchen's growth chart shows
 * how tall each animal is: of the ones in the letter, the lowest is the small
 * flame and the highest the large one.
 */

/** The growth chart on the kitchen's door frame, from the floor up. The same in every game. */
export const ANIMALS: readonly Animal[] = ['snail', 'rabbit', 'fox', 'sheep', 'deer', 'bear', 'giraffe'];
export const FLAMES = 4;

export const CARD_WRITING = {
  title: "Grandma's Birthday Cake Recipe",
  /** Browned into the card by the right heat, top to bottom. */
  lines: [
    'The cupboard opens for the children.',
    'Measure with my cups.',
    'Mix it the way I always did.',
    'And a pinch of whoever isn\'t at the table.',
    'In after the news, out before the play.',
  ],
  letter: [
    "My best secrets are in lemon juice. You'll see nothing until the page is warm.",
    'Never the fire! That is how we lost the apple pie.',
  ],
  scrap: 'Apple Pie',
} as const;

/** Vague on purpose, and true for every seed. Timed from when both tins are open. */
export const SWAP_HINTS = [
  { afterMinutes: 3, text: 'Not everything was packed for the right room.' },
  { afterMinutes: 6, text: 'Even a stuck door has a gap.' },
] as const;
/** Timed from when the stove lights. */
export const HEAT_HINTS = [
  { afterMinutes: 3, text: 'That letter is more than a letter.' },
  { afterMinutes: 6, text: 'Small creatures, small appetites.' },
] as const;

/** Three animals, one of them twice, never the same one twice running. */
export function variantFor(seed: number): CardPuzzle {
  const random = seeded(seed, 'card');
  const three = shuffled(ANIMALS, random).slice(0, 3);
  let letter: Animal[];
  do letter = shuffled([...three, three[0]!], random);
  while (letter.some((animal, i) => animal === letter[i + 1]));
  return { letter };
}

/** The flames the letter asks for: 0 small, 1 middle, 2 large. */
export function answer({ letter }: CardPuzzle): Flame[] {
  const byHeight = ANIMALS.filter((animal) => letter.includes(animal));
  return letter.map((animal) => byHeight.indexOf(animal) as Flame);
}

export const initial = (puzzle: CardPuzzle): CardState => ({ puzzle, onStove: false, flames: [], fades: 0, revealed: false });

/** Who has what when the tins open. */
export const startingItems = (): Record<ItemId, Role> => ({ card: 'living', key: 'kitchen', deskKey: 'kitchen', candles: 'kitchen' });

/** Push something under the door. Only what you hold, and not a card that is lying on the stove. */
export function slide({ items, card, opening, photos, oven, ending }: GameState, role: Role, item: ItemId): Pick<GameState, 'items'> {
  const free: Record<ItemId, boolean> = {
    card: !card.onStove,
    key: !opening.panelOpen,
    // Behind the cupboard door until the photos are solved.
    deskKey: photos.open && !photos.desk,
    candles: oven.baking && !ending.won,
  };
  if (!Object.hasOwn(items, item) || items[item] !== role || !free[item] || !(opening.open.kitchen && opening.open.living)) return { items };
  return { items: { ...items, [item]: role === 'kitchen' ? 'living' : 'kitchen' } };
}

/** Lay the card on the burner, or pick it up. Picking it up half way lets the ink fade. */
export function place({ items, card }: GameState): CardState {
  if (items.card !== 'kitchen') return card;
  return { ...card, onStove: !card.onStove, flames: [] };
}

export function heat({ card, breakers }: GameState, flame: Flame): CardState {
  if (!breakers.solved || !card.onStove || card.revealed || ![0, 1, 2].includes(flame)) return card;
  const flames = [...card.flames, flame];
  if (flames.length < FLAMES) return { ...card, flames };
  if (answer(card.puzzle).every((right, i) => right === flames[i])) return { ...card, flames, revealed: true };
  return { ...card, flames: [], fades: card.fades + 1 };
}
