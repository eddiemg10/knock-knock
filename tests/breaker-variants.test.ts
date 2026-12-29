import { expect, test } from 'vitest';
import { type BreakerVariant, allNumbers, variantFor } from '../src/puzzles/breaker-variants';

/** The knob's rules from design/breakers.md, written out again so the generator can't mark its own work. */
function lights({ circuits, stoveDraw, green }: BreakerVariant, bits: number, rules = { fan: true, burnt: true }): boolean {
  const on = circuits.filter((_, i) => bits & (1 << i));
  const load = on.reduce((sum, c) => sum + c.draw, 0);
  return (
    load <= green &&
    on.filter((c) => c.feeds === 'stove').length === 2 &&
    (!rules.fan || on.some((c) => c.feeds === 'fan')) &&
    (!rules.burnt || !on.some((c) => c.burnt)) &&
    load + stoveDraw === green
  );
}
const ALL = Array.from({ length: 256 }, (_, bits) => bits);
const wins = (v: BreakerVariant, rules?: { fan: boolean; burnt: boolean }) => ALL.filter((bits) => lights(v, bits, rules));
const bitsOf = (v: BreakerVariant, on: (feeds: string) => boolean) => v.circuits.reduce((bits, c, i) => bits | (on(c.feeds) ? 1 << i : 0), 0);
const SEEDS = Array.from({ length: 5000 }, (_, i) => Math.imul(i, 2654435761) >>> 0);

test('every seed gives exactly one answer, needs every clue, and has no shortcut', () => {
  for (const seed of SEEDS) {
    const v = variantFor(seed);
    const draw = (id: string) => v.circuits.find((c) => c.feeds === id)!.draw;
    const at = `seed ${seed}`;
    const answers = wins(v);
    expect(answers.length, at).toBe(1);
    expect(wins(v, { fan: false, burnt: true }).length, at).toBeGreaterThan(1);
    expect(wins(v, { fan: true, burnt: false }).length, at).toBeGreaterThan(1);

    // Fan and ceiling light reach the green, and only the burn mark stops them.
    expect(draw('fan') + draw('pendant') + v.stoveDraw, at).toBe(v.green);

    // The fridge note is true.
    const said = v.writing.fridge[0]!;
    const pair = [['kettle', /\btea\b/i], ['toaster', /\btoast\b/i], ['radio', /\bradio\b/i]] as const;
    const named = pair.filter(([, word]) => word.test(said)).map(([id]) => id as string);
    expect(named.length, at).toBe(2);
    expect(named.reduce((sum, id) => sum + draw(id), 0), at).toBe(v.stoveDraw);

    // Switching off only what the notes mention, all or some of it, never wins.
    for (const off of [['pendant', ...named], ['pendant', named[0]!], ['pendant', named[1]!], ['pendant'], named])
      expect(answers, at).not.toContain(bitsOf(v, (feeds) => !off.includes(feeds)));

    // The start trips, and the dial can show the green and some red.
    expect(v.circuits.reduce((sum, c) => sum + c.draw, 0), at).toBeGreaterThan(v.green);
    expect(v.green, at).toBeLessThanOrEqual(18);
  }
});

test('the row of switches is laid out fairly', () => {
  for (const seed of SEEDS) {
    const { circuits } = variantFor(seed);
    const feeds = circuits.map((c) => c.feeds);
    expect([...feeds].sort()).toEqual(['fan', 'fridge', 'kettle', 'pendant', 'radio', 'stove', 'stove', 'toaster']);
    expect(['kettle', 'radio', 'toaster']).toContain(feeds[0]);
    expect(feeds.lastIndexOf('stove') - feeds.indexOf('stove')).toBeGreaterThan(1);
    expect(circuits.filter((c) => c.burnt).map((c) => c.feeds)).toEqual(['pendant']);
  }
});

test('the same seed gives the same puzzle, and different seeds rarely do', () => {
  expect(variantFor(12345)).toEqual(variantFor(12345));
  expect(variantFor(-1)).toEqual(variantFor(0xffffffff));
  const answers = new Set(SEEDS.map((seed) => wins(variantFor(seed))[0]));
  const puzzles = new Set(SEEDS.map((seed) => JSON.stringify(variantFor(seed))));
  console.log(`${allNumbers().length} number sets; in ${SEEDS.length} seeds: ${puzzles.size} different puzzles, ${answers.size} different switch answers`);
  expect(puzzles.size).toBeGreaterThan(4500);
  expect(answers.size).toBeGreaterThan(30);
});

/** If this changes, two players on different versions of the page would get different puzzles. */
test('seed 1 stays put', () => {
  expect(variantFor(1)).toMatchInlineSnapshot(`
    {
      "circuits": [
        {
          "draw": 6,
          "feeds": "kettle",
        },
        {
          "draw": 0,
          "feeds": "stove",
        },
        {
          "draw": 5,
          "feeds": "toaster",
        },
        {
          "draw": 4,
          "feeds": "radio",
        },
        {
          "burnt": true,
          "draw": 7,
          "feeds": "pendant",
        },
        {
          "draw": 0,
          "feeds": "stove",
        },
        {
          "draw": 1,
          "feeds": "fan",
        },
        {
          "draw": 2,
          "feeds": "fridge",
        },
      ],
      "green": 17,
      "stoveDraw": 9,
      "writing": {
        "fridge": [
          "Toast AND the radio at once is as much as the whole stove.",
          "One at a time, please, or we sit in the dark again.",
        ],
        "hood": [
          "NO FAN, NO FLAME.",
        ],
        "plate": [
          "WATER TURBINE",
          "When the stove is lit, the needle must land in the green.",
          "Too little or too much, and the main drops.",
        ],
        "stove": [
          "She's greedy, this one. Two switches all to herself, and she does nothing with only one.",
          "And don't trust the switch with the burn mark. I learned that the hard way.",
        ],
      },
    }
  `);
});
