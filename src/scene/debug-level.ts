import { CAKES } from '../puzzles/photos';
import { CUPS, DRY } from '../puzzles/cups';
import { TRAITS, target } from '../puzzles/fellows';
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

  function kitchen({ card, photos, cups, mixing, fellows, oven, ending, items }: GameState) {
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
      mixing.string.forEach((page, i) => {
        text(`page-${i}`, `${page} over ${mixing.puzzle.under[page].join(' ') || 'nothing'}`);
        button(`left-${i}`, `Move ${page} left`, { type: 'pages/move', page, to: i - 1 });
      });
      button('pages-try', `Try the order${mixing.tries ? ' (they sneeze)' : ''}`, { type: 'pages/try' });
    }
    if (mixing.solved && !fellows.solved) {
      const round = fellows.puzzle.rounds[fellows.round];
      if (round) text('jars', `Jars: ${round.jars.map(looks).join('; ')}`);
      else fellows.puzzle.last.jars.forEach((jar, index) => button(`jar-${index}`, looks(jar), { type: 'jar/pick', index }));
    }
    if (fellows.solved && !oven.baking) {
      text('dishes', `Drawings: ${oven.puzzle.dishes.map((d) => `${d.dish} mark ${d.mark} ${d.minutes} minutes`).join('; ')}`);
      button('dial', `Oven dial: ${oven.mark || 'off'}`, { type: 'oven/turn', mark: (oven.mark + 1) % (MARKS + 1) });
      hold(oven.holding.kitchen);
    }
    if (ending.lit && !ending.won && items.candles === 'kitchen') blow(ending.blowing.kitchen);
  }

  function living({ photos, cups, mixing, fellows, oven, ending, items }: GameState) {
    text('photos', `Birthday photos: ${photos.puzzle.photos.map((p) => `${p.child} ${p.reaches} ${p.cake}`).join('; ')}`);
    if (items.deskKey === 'living' && !photos.desk) button('desk', 'Unlock the desk', { type: 'desk/unlock' });
    if (photos.desk) {
      text('scales', `Scales: ${cups.puzzle.scales.map((s) => `${s.left.join(' ')} = ${s.right.join(' ')}`).join('; ')}`);
      text('aprons', `Baking photos: ${mixing.puzzle.photos.map((p) => `${p.stains.join(' ')}${p.carrot ? ' orange' : ''}`).join('; ')}`);
    }
    const round = fellows.puzzle.rounds[fellows.round];
    if (mixing.solved && round) {
      round.tiles.forEach((tile, i) => {
        const at = fellows.tray.indexOf(i);
        button(`tile-${i}`, `${at < 0 ? '' : `[${at + 1}] `}${looks(tile)}`, { type: 'tray/lay', slot: at < 0 ? fellows.tray.indexOf(null) : at, tile: at < 0 ? i : null });
      });
      button('tray', `Try the tray${fellows.tries ? ` (tries: ${fellows.tries})` : ''}`, { type: 'tray/try' });
    } else if (mixing.solved && !fellows.solved) text('drawing', `A drawing: ${looks(fellows.puzzle.last.jars[target(fellows)]!)}`);
    if (fellows.solved && !oven.baking) {
      text('guide', `Radio guide: ${oven.puzzle.guide.map((g) => `${g.programme} ${clock(g.at)}`).join('; ')}`);
      button('timer', `Timer: ${oven.timer}`, { type: 'timer/set', minutes: (oven.timer + 5) % (TIMER_MAX + 5) });
      hold(oven.holding.living);
    }
    if (oven.baking && !ending.lit && items.candles === 'living') button('light', 'Light the candles', { type: 'candles/light' });
    if (ending.lit && !ending.won && items.candles === 'kitchen') blow(ending.blowing.living);
  }
  const hold = (on: boolean) => button('hold', on ? 'Let go' : 'Hold to start the oven', { type: 'oven/hold', on: !on });
  const blow = (on: boolean) => button('blow', on ? 'Stop blowing' : 'Blow', { type: 'candles/blow', on: !on });

  return (state: GameState) => {
    shown = new Set();
    (role === 'kitchen' ? kitchen : living)(state);
    if (state.oven.baking) text('cake', state.ending.won ? 'The candles are out. Happy birthday!' : `The cake is ready${state.ending.lit ? ', the candles are lit' : ''}.`);
    for (const [key, node] of nodes) if (!shown.has(key)) (node.remove(), nodes.delete(key));
    for (const key of shown) if (!nodes.get(key)!.isConnected) box.append(nodes.get(key)!);
    root.dataset.won = String(state.ending.won);
  };
}
