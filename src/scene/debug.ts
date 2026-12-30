import { DIAL_MAX, KNOB_COOLDOWN_MS, LABEL_MAX } from '../puzzles/breakers';
import type { BreakersState, Flame, GameState, ItemId, KnobResult, OpeningState, Seen } from '../core/types';
import { ANIMALS, CARD_WRITING, slide as slideItem } from '../puzzles/card';
import { OPENING_WRITING } from '../puzzles/opening';
import type { CreateScene } from './api';
import { createDebugLevel } from './debug-level';

const KNOB_TEXT: Record<KnobResult, string> = {
  DEAD: 'A dry click.',
  NO_POWER: 'A dry click. No lamp.',
  NO_FAN: 'The igniter ticks. A red lamp on the hood blinks three times.',
  BURNT: 'The light flares, then everything stops.',
  TOO_LITTLE: 'The burner glows dull and fades, then everything stops.',
  TOO_MUCH: 'The burner flares white and dies. Everything stops.',
  LIT: 'The burner glows orange. The stove is lit!',
};

const button = (text: string, onclick: () => void) => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick });
const line = (text = '') => Object.assign(document.createElement('p'), { textContent: text });

/** Plain HTML stand-in for the 3D scene: enough to play the whole puzzle and to test it. */
export const createDebugScene: CreateScene = (container, { role, onIntent, watching }) => {
  const root = document.createElement('div');
  root.className = 'debug-scene';
  root.dataset.role = role;
  const list = document.createElement('div');
  list.className = 'debug-list';
  const event = line();
  event.setAttribute('aria-live', 'polite');
  root.append(Object.assign(document.createElement('h2'), { textContent: role === 'living' ? 'Living room' : 'Kitchen' }), list, event);
  container.append(root);

  // The opening, above the room itself.
  const heard = line();
  heard.dataset.heard = '0';
  const wheels = [0, 1, 2].map((index) => {
    const wheel = button('', () => onIntent({ type: 'tin/turn', index }));
    wheel.dataset.wheel = String(index);
    return wheel;
  });
  const tin = button('Try the tin', () => onIntent({ type: 'tin/try' }));
  tin.dataset.tin = '';
  const cover = button('Unlock the breaker panel', () => onIntent({ type: 'panel/unlock' }));
  cover.dataset.cover = '';
  const knock = button('Knock on the door', () => onIntent({ type: 'door/knock' }));
  knock.dataset.knock = '';
  const chart = document.createElement('ol');
  const hanging = line();
  root.prepend(
    knock,
    heard,
    line(`${OPENING_WRITING.title}. ${OPENING_WRITING.note}`),
    chart,
    hanging,
    ...wheels,
    tin,
    ...(role === 'living' ? [cover] : []),
  );
  const updateOpening = (state: OpeningState) => {
    const { puzzle } = state;
    chart.replaceChildren(...puzzle.chart.map((picture) => Object.assign(document.createElement('li'), { textContent: picture })));
    hanging.textContent = `Hanging up: ${Object.entries(puzzle.hanging[role]).map(([picture, n]) => `${picture} `.repeat(n)).join('')}`;
    const count = state.knocks[role === 'living' ? 'kitchen' : 'living'];
    heard.dataset.heard = String(count);
    heard.textContent = `Knocks heard so far: ${count}`;
    wheels.forEach((wheel, i) => (wheel.textContent = `${puzzle.tin[role][i]}: ${state.wheels[role][i]}`));
    tin.textContent = state.open[role] ? 'The tin is open' : `Try the tin${state.tries[role] ? ' (still shut)' : ''}`;
    root.dataset.tin = String(state.open[role]);
    cover.disabled = state.panelOpen;
    root.dataset.panel = String(state.panelOpen);
  };

  // The things that go under the door, and heating the card.
  const slides = (['card', 'key', 'deskKey', 'candles'] as const).map((item: ItemId) => {
    const slide = button(`Slide the ${item} under the door`, () => onIntent({ type: 'item/slide', item }));
    slide.dataset.slide = item;
    return { item, slide };
  });
  const card = line();
  card.dataset.card = '';
  const place = button('', () => onIntent({ type: 'card/place' }));
  place.dataset.place = '';
  const flames = ['small', 'middle', 'large'].map((size, i) => {
    const flame = button(`Flame: ${size}`, () => onIntent({ type: 'stove/flame', flame: i as Flame }));
    flame.dataset.flame = String(i);
    return flame;
  });
  const letter = line();
  letter.dataset.letter = '';
  const growth = line(`Growth chart, from the floor up: ${ANIMALS.join(' ')}`);
  growth.dataset.growth = '';
  const smoke = line();
  smoke.dataset.smoke = '0';
  root.append(card, ...slides.map(({ slide }) => slide), ...(role === 'kitchen' ? [growth, place, ...flames] : [letter, line(`A charred scrap on the hearth: ${CARD_WRITING.scrap}`), smoke]));
  const updateCard = (state: GameState) => {
    const { items, card: c, opening, breakers } = state;
    for (const { item, slide } of slides) slide.hidden = slideItem(state, role, item).items === items;
    const mine = items.card === role && opening.open[role];
    card.hidden = !mine;
    card.textContent = `The card: ${CARD_WRITING.title}. ${c.revealed ? `${CARD_WRITING.lines.join(' ')} In roses: ${Object.entries(state.cups.puzzle.amounts).map(([dry, n]) => `${dry} ${n}`).join(', ')}.` : c.flames.length ? `The ink darkens (${c.flames.length}).` : 'Blank.'} On the back: ${CARD_WRITING.back}`;
    place.hidden = !mine;
    place.textContent = c.onStove ? 'Pick up the card' : 'Lay the card on the stove';
    for (const flame of flames) flame.hidden = !breakers.solved || !c.onStove || c.revealed;
    letter.textContent = opening.open[role] ? `A card of animals. Drawn below: ${c.puzzle.letter.join(' ')}` : '';
    smoke.dataset.smoke = String(c.fades);
    smoke.textContent = c.fades ? `Wisps of smoke under the door so far: ${c.fades}` : '';
    root.dataset.revealed = String(c.revealed);
    root.dataset.key = String(items.key === role);
  };

  const updateLevel = createDebugLevel(root, role, onIntent);

  // For the spectator's test: what they are typing, and where they are.
  let seen: Seen = {};
  root.addEventListener('input', (event) => (seen = { label: (event.target as HTMLInputElement).value }));
  const follow = watching && setInterval(() => (root.dataset.pose = String(Math.round(watching.pose()?.position[0] ?? -1))), 50);

  let trips = 0;
  let turns = 0;
  let update: (state: BreakersState, changed: { tripped: boolean; turned: boolean }) => void;

  if (role === 'living') {
    const main = button('', () => onIntent({ type: 'breaker/lift-main' }));
    main.dataset.main = '';
    const needle = line();
    const lamps = line();
    const rows = Array.from({ length: 8 }, (_, index) => {
      const toggle = button('', () => onIntent({ type: 'breaker/toggle', index }));
      toggle.dataset.switch = String(index);
      const label = Object.assign(document.createElement('input'), { maxLength: LABEL_MAX, placeholder: 'label' });
      label.setAttribute('aria-label', `Label for switch ${index + 1}`);
      label.onchange = () => onIntent({ type: 'breaker/label', index, text: label.value });
      const row = document.createElement('div');
      row.className = 'debug-row';
      row.append(toggle, label);
      list.append(row);
      return { toggle, label };
    });
    const plate = line();
    list.before(plate, needle, lamps, main);
    update = (state, { tripped, turned }) => {
      const { circuits, green, writing } = state.puzzle;
      plate.textContent = writing.plate.join(' ');
      main.textContent = state.main ? 'Main handle: up' : 'Main handle: down (lift it)';
      needle.textContent = `Needle: ${state.load > DIAL_MAX ? 'off the end' : state.load} of ${DIAL_MAX}. Green is ${green}.`;
      lamps.textContent = `Lamps: LOW ${state.warning === 'LOW' ? 'LIT' : 'off'}, HIGH ${state.warning === 'HIGH' ? 'LIT' : 'off'}`;
      needle.dataset.load = String(state.load);
      rows.forEach(({ toggle, label }, i) => {
        toggle.setAttribute('aria-pressed', String(state.switches[i]));
        toggle.textContent = `Switch ${i + 1}: ${state.switches[i] ? 'ON' : 'off'}${circuits[i]?.burnt ? ' (burn mark)' : ''}`;
        if (document.activeElement !== label) label.value = state.labels[i] ?? '';
      });
      const result = turned ? state.knob.result : null;
      event.textContent =
        result === 'BURNT'
          ? 'Sparks at the burnt switch! The main drops.'
          : result === 'TOO_LITTLE'
            ? 'The LOW lamp lights, then the main drops.'
            : result === 'TOO_MUCH'
              ? 'The HIGH lamp lights, then the main drops.'
              : result === 'DEAD'
                ? 'A clunk from the panel.'
                : tripped
                ? 'Clunk! The main drops.'
                : state.solved
                ? 'The needle settles in the green. Solved!'
                : '';
    };
  } else {
    const items = new Map<string, HTMLElement>();
    const knob = button('Turn the stove knob', () => {
      onIntent({ type: 'stove/turn-knob' });
      knob.disabled = true;
      setTimeout(() => (knob.disabled = false), KNOB_COOLDOWN_MS);
    });
    knob.dataset.knob = '';
    const note = document.createElement('blockquote');
    const notes = (['stove', 'fridge', 'hood'] as const).map((place) => ({ place, text: Object.assign(line(), { className: `${place}-note` }) }));
    note.append(...notes.map(({ text }) => text));
    list.before(note);
    list.after(knob);
    let stove: number | null = null;
    update = (state, { tripped, turned }) => {
      for (const { place, text } of notes) text.textContent = `On the ${place}: ${state.puzzle.writing[place].join(' ')}`;
      for (const [id, on] of Object.entries(state.powered)) {
        let item = items.get(id);
        if (!item) {
          item = document.createElement('div');
          item.dataset.appliance = id;
          items.set(id, item);
          list.append(item);
        }
        item.dataset.on = String(on);
        item.textContent = `${id}: ${on ? 'ON' : 'off'}`;
      }
      const feeds = state.puzzle.circuits.filter((c, i) => c.feeds === 'stove' && state.switches[i]).length;
      const clunk = stove === null || feeds === stove ? '' : feeds > stove ? 'A metal clunk inside the stove.' : 'A softer click inside the stove.';
      stove = feeds;
      event.textContent =
        turned && state.knob.result
          ? KNOB_TEXT[state.knob.result]
          : tripped
            ? 'Everything stops. A dull clunk through the wall.'
            : clunk || (state.solved ? KNOB_TEXT.LIT : '');
    };
  }

  return {
    applyState(state, { initial }) {
      const { breakers, opening } = state;
      updateOpening(opening);
      updateCard(state);
      updateLevel(state);
      update(breakers, { tripped: !initial && breakers.trips !== trips, turned: !initial && breakers.knob.turns !== turns });
      trips = breakers.trips;
      turns = breakers.knob.turns;
      root.dataset.solved = String(breakers.solved);
    },
    // There is no camera here, so how far down the page they are stands in for it.
    getPose: () => ({ position: [root.scrollTop, 1.6, 0], yaw: 0, pitch: 0, fov: 62, aspect: 1 }),
    getSeen: () => seen,
    setSeen: (next) => void (root.dataset.sees = String(next.label ?? '')),
    dispose: () => {
      clearInterval(follow);
      root.remove();
    },
  };
};
