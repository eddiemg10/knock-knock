import { CAKES } from '../puzzles/photos';
import { CUPS, DRY } from '../puzzles/cups';
import { TRAITS } from '../puzzles/fellows';
import { INGREDIENTS, onTop } from '../puzzles/mixing';
import { LINES, linesOf, pack } from '../puzzles/icing';
import { MARKS, TIMER_MAX } from '../puzzles/oven';
import type { Fellow, GameState, Intent, Role } from '../core/types';

const looks = (f: Fellow) => [TRAITS.body[f.body], TRAITS.hat[f.hat], TRAITS.eyes[f.eyes], TRAITS.holds[f.holds]].join(', ');
const clock = (at: number) => `${Math.floor(at / 60)}:${String(at % 60).padStart(2, '0')}`;

/** The plain text version of everything after the card: photos, cups, mixing, fellows, oven and candles. */
export function createDebugLevel(root: HTMLElement, role: Role, onIntent: (intent: Intent) => void) {
  const box = document.createElement('div');
  root.append(box);
  /** Elements are kept from one state to the next, so a click is never lost to a redraw. */
  const nodes = new Map<string, HTMLElement>();
  let shown = new Set<string>();
  const keep = <T extends HTMLElement>(key: string, make: () => T): T => {
    let node = nodes.get(key) as T | undefined;
    if (!node) nodes.set(key, (node = make()));
    node.dataset.level = key;
    shown.add(key);
    return node;
  };
  const text = (key: string, words: string) => void (keep(key, () => document.createElement('p')).textContent = words);
  const button = (key: string, words: string, intent: Intent) => {
    const node = keep(key, () => Object.assign(document.createElement('button'), { type: 'button' }));
    node.textContent = words;
    node.onclick = () => onIntent(intent);
  };

  function kitchen({ card, photos, cups, mixing, fellows, oven, icing, ending, items }: GameState) {
    text('marks', `Beside the chart: ${photos.puzzle.marks.map((m) => `${m.child} ${m.reaches} ${m.year}`).join('; ')}`);
    if (card.revealed && !photos.open) {
      photos.puzzle.wheels.forEach((year, index) => button(`wheel-${index}`, `${year}: ${CAKES[photos.wheels[index]!]}`, { type: 'cupboard/turn', index }));
      button('cupboard', `Try the cupboard${photos.tries ? ' (still shut)' : ''}`, { type: 'cupboard/try' });
    }
    if (photos.open && !cups.solved) {
      for (const into of DRY) {
        text(`bowl-${into}`, `${into}: ${cups.bowls[into].join(' ') || 'empty'}`);
        button(`back-${into}`, `Take a scoop out of the ${into}`, { type: 'cups/back', from: into });
        for (const cup of CUPS) button(`scoop-${into}-${cup}`, `${into}: a ${cup} cup`, { type: 'cups/scoop', into, cup });
      }
      button('cups-try', `Try the amounts${cups.tries ? ' (a puff of flour)' : ''}`, { type: 'cups/try' });
    }
    if (cups.solved && !mixing.solved) {
      text('bowl', `In the bowl: ${mixing.bowl.join(' ') || 'nothing'}`);
      for (const what of INGREDIENTS) button(`put-${what}`, `${mixing.bowl.includes(what) ? 'Take out' : 'Put in'}: ${what}`, { type: 'bowl/put', what });
      button('mix', `Mix${mixing.tries ? ` (tries: ${mixing.tries})` : ''}`, { type: 'bowl/mix' });
    }
    if (mixing.solved && !fellows.solved) {
      fellows.puzzle.jars.forEach((jar, index) => button(`jar-${index}`, `${fellows.picked.includes(index) ? '[down] ' : ''}${looks(jar)}`, { type: 'jar/pick', index }));
      button('pinch', `Add a pinch of both${fellows.tries ? ` (tries: ${fellows.tries})` : ''}`, { type: 'jar/pinch' });
    }
    if (fellows.solved && !oven.baking) {
      text('dishes', `Drawings: ${oven.puzzle.dishes.map((d) => `${d.dish} mark ${d.mark} ${d.minutes} minutes`).join('; ')}`);
      button('dial', `Oven dial: ${oven.mark || 'off'}`, { type: 'oven/turn', mark: (oven.mark + 1) % (MARKS + 1) });
      hold(oven.holding.kitchen);
    }
    text('goal', `Her pattern on the cake: a ${icing.puzzle.picture}. ${icing.solved ? 'All iced' : `Line ${icing.line + 1} of ${LINES}, flower ${icing.flower}`}, ${icing.slips} slips`);
    if (ending.lit && !ending.won && items.candles === 'kitchen') blow(ending.blowing.kitchen);
  }

  function living({ photos, cups, mixing, fellows, oven, icing, ending, items }: GameState) {
    text('photos', `Birthday photos: ${photos.puzzle.photos.map((p) => `${p.child} ${p.reaches} ${p.cake}`).join('; ')}`);
    text('snapshots', `Snapshots of the bowl, bottom to top: ${mixing.puzzle.snapshots.map((s) => onTop(s).join(' ')).join('; ')}`);
    if (items.deskKey === 'living' && !photos.desk) button('desk', 'Unlock the desk', { type: 'desk/unlock' });
    if (photos.desk) {
      text('scales', `Scales: ${cups.puzzle.scales.map((s) => `${s.left.join(' ')} = ${s.right.join(' ')}`).join('; ')}`);
    }
    text('party', `The party: ${fellows.puzzle.seats.map((i) => (i === null ? 'empty chair' : looks(fellows.puzzle.jars[i]!))).join('; ')}`);
    if (fellows.solved && !oven.baking) {
      text('guide', `Radio guide: ${oven.puzzle.guide.map((g) => `${g.programme} ${clock(g.at)}`).join('; ')}`);
      button('timer', `Timer: ${oven.timer}`, { type: 'timer/set', minutes: (oven.timer + 5) % (TIMER_MAX + 5) });
      hold(oven.holding.living);
    }
    if (oven.baking && !icing.solved) {
      const { points, flowers } = linesOf(icing.puzzle)[icing.line]!;
      const flower = icing.flower + 1;
      const trail = pack(points.slice(0, flowers[flower]! + 1).filter((_, i, all) => i % 4 === 0 || i === all.length - 1));
      button('ice', 'Pull the handle to the next flower', { type: 'icing/reach', line: icing.line, flower, trail });
      button('slip', 'Pull it the wrong way', { type: 'icing/slip' });
    }
    if (icing.solved && !ending.lit && items.candles === 'living') button('light', 'Light the candles', { type: 'candles/light' });
    if (ending.lit && !ending.won && items.candles === 'kitchen') blow(ending.blowing.living);
  }
  const hold = (on: boolean) => button('hold', on ? 'Let go' : 'Hold to start the oven', { type: 'oven/hold', on: !on });
  const blow = (on: boolean) => button('blow', on ? 'Stop blowing' : 'Blow', { type: 'candles/blow', on: !on });

  return (state: GameState) => {
    shown = new Set();
    (role === 'kitchen' ? kitchen : living)(state);
    if (state.oven.baking) text('cake', !state.icing.solved ? 'The cake is in the oven.' : state.ending.won ? 'The candles are out. Happy birthday!' : `The cake is ready${state.ending.lit ? ', the candles are lit' : ''}.`);
    for (const [key, node] of nodes) if (!shown.has(key)) (node.remove(), nodes.delete(key));
    for (const key of shown) if (!nodes.get(key)!.isConnected) box.append(nodes.get(key)!);
    root.dataset.won = String(state.ending.won);
  };
}
