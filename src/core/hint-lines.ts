import type { GameState, HintTopic } from './types';

/**
 * Every hint in the game. A topic is what the pair is stuck on right now, so a
 * puzzle with two halves has two topics. Grandma speaks first and only points;
 * the lines after her say plainly where to look. None gives an answer.
 * Lines stay under 90 characters, or they cover the room.
 */
export interface TopicHints {
  /** Both players have to ask, and then both see the line. Otherwise each asks alone. */
  together: boolean;
  /** Minutes after the topic starts, in order. */
  lines: readonly { afterMinutes: number; text: string }[];
}
const topic = (minutes: readonly number[], texts: readonly string[], together = true): TopicHints => ({
  together,
  lines: texts.map((text, i) => ({ afterMinutes: minutes[i]!, text })),
});

export const HINTS: Record<HintTopic, TopicHints> = {
  // Before they can talk, neither could know that the other wants one.
  opening: topic([4, 7, 10], [
    '“The children hung those shapes up to be counted, dear.”',
    "The shapes on your tin hang in the other room. Only your partner can count them.",
    'Knock the number beside a shape to ask about it. They knock back how many hang there.',
  ], false),
  'swap/key': topic([2, 4, 6], [
    '“I always did pack things for the wrong room.”',
    'Something in the kitchen’s tin fits something in the living room.',
    'There is a gap under the door. Take the key and slide it through.',
  ]),
  'swap/panel': topic([2, 4], [
    '“That key hangs with the lights, dear.”',
    'The key opens the metal cover on the living room wall.',
  ]),
  'breakers/start': topic([4, 7, 10], [
    '“I never wrote a note without a reason.”',
    'Each switch wakes something in the kitchen. Try one at a time and write down what it does.',
    'The stove needs two switches at once. With only one it stays dead.',
  ]),
  'breakers/needle': topic([5, 9, 13], [
    '“Toast and tea. That’s all she eats, my stove.”',
    "Everything you switch on pushes the needle, even the things you don't need.",
    'One of the kitchen notes says how much the stove needs. Leave room for it.',
  ]),
  'heat/blank': topic([3, 5, 8], [
    '“I never could cook without leaving rings on things.”',
    'Turn the recipe over. It wants to be warm, but not at the fireplace.',
    'Lay the recipe on the stove in the kitchen, on the ring.',
  ]),
  'heat/flames': topic([3, 5, 8], [
    '“Every animal on my wall keeps its own fire.”',
    'The tiles behind the stove show how big a flame each animal likes.',
    'Four animals on the living room’s card, four flames, in the same order.',
  ]),
  photos: topic([4, 7, 10], [
    '“My cupboard only remembers birthdays.”',
    'Each year on the cupboard is also on the growth chart, beside a child and an animal.',
    'Find the photo of that child at that height. The cake in it goes over the year.',
  ]),
  'cups/key': topic([2, 4, 6], [
    '“I keep my sums behind a rose, on his side.”',
    'The rose key from the cupboard fits something in the living room with the same rose.',
    'Slide the rose key under the door. It opens the drawer of the writing desk.',
  ]),
  'cups/scales': topic([4, 8, 12], [
    '“Weigh one cup against my roses first, dear.”',
    'One scale has a single cup against roses only. Start there.',
    'The recipe counts in rose cups. Fill each bowl with cups that add up to its number.',
  ]),
  mixing: topic([4, 7, 10], [
    '“He took a picture whenever I’d forgotten he was there.”',
    'Two snapshots share an ingredient. One was taken just after the other.',
    'The bowl only shows the last three things that went in, the newest on top.',
  ]),
  fellows: topic([4, 7, 10], [
    '“Somebody never turned up to my party.”',
    'Everyone on the spice rack was invited. Count the empty chairs.',
    'Two jars have a face that isn’t in the party picture. A pinch of both goes in.',
  ]),
  'oven/time': topic([3, 5, 8], [
    '“I never owned a clock I trusted. I had the radio.”',
    'You need two times from the radio guide. The gap is the baking time.',
    'The news is over when the next programme starts. Count from there to the play.',
  ]),
  'oven/dial': topic([3, 6, 9], [
    '“Look at what I baked before, dear. The steps between are all the same.”',
    'The first step on the dial is not like the others. Count from one of her drawings.',
    'With the timer and the dial both set, hold them down at the same moment.',
  ]),
  'icing/arm': topic([2, 4, 6], [
    '“He held the handle, dear. I did the looking.”',
    'The red handle in the living room moves the nozzle over the cake.',
    'Only the kitchen sees her pattern. Say which way to pull, and when to stop.',
  ]),
  'icing/steer': topic([4, 7, 10], [
    '“Slowly. He never minded being told to stop.”',
    'Aim for one sugar flower at a time, and stop there before you turn.',
    'Let go now and then. The icing settles on the line, and a slip only costs the last bit.',
  ]),
  candles: topic([2, 4, 6], [
    '“Candles want a real fire. My stove doesn’t count.”',
    'Only the living room has a fire. The candles fit under the door.',
    'Once they are lit and back on the cake, both of you blow at the same moment.',
  ]),
};

/** What the pair is stuck on, or null when there is nothing left to do. */
export function topicOf(state: GameState): HintTopic | null {
  const { opening, items, breakers, card, photos, cups, mixing, fellows, oven, icing, ending } = state;
  if (!opening.open.kitchen || !opening.open.living) return 'opening';
  if (!opening.panelOpen) return items.key === 'living' ? 'swap/panel' : 'swap/key';
  if (!breakers.solved) return breakers.trips > 0 ? 'breakers/needle' : 'breakers/start';
  if (!card.revealed) return card.onStove || card.fades > 0 ? 'heat/flames' : 'heat/blank';
  if (!photos.open) return 'photos';
  if (!cups.solved) return photos.desk ? 'cups/scales' : 'cups/key';
  if (!mixing.solved) return 'mixing';
  if (!fellows.solved) return 'fellows';
  if (!oven.baking) return oven.timer ? 'oven/dial' : 'oven/time';
  if (!icing.solved) return icing.line || icing.flower ? 'icing/steer' : 'icing/arm';
  return ending.won ? null : 'candles';
}
