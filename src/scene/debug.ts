import { DIAL_MAX, GREEN, KNOB_COOLDOWN_MS, LABEL_MAX, WRITING, CIRCUITS } from '../puzzles/breakers';
import type { BreakersState, KnobResult } from '../core/types';
import type { CreateScene } from './api';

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
export const createDebugScene: CreateScene = (container, { role, onIntent }) => {
  const root = document.createElement('div');
  root.className = 'debug-scene';
  root.dataset.role = role;
  const list = document.createElement('div');
  list.className = 'debug-list';
  const event = line();
  event.setAttribute('aria-live', 'polite');
  root.append(Object.assign(document.createElement('h2'), { textContent: role === 'living' ? 'Living room' : 'Kitchen' }), list, event);
  container.append(root);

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
    list.before(line(WRITING.plate.join(' ')), needle, lamps, main);
    update = (state, { tripped, turned }) => {
      main.textContent = state.main ? 'Main handle: up' : 'Main handle: down (lift it)';
      needle.textContent = `Needle: ${state.load > DIAL_MAX ? 'off the end' : state.load} of ${DIAL_MAX}. Green is ${GREEN}.`;
      lamps.textContent = `Lamps: LOW ${state.warning === 'LOW' ? 'LIT' : 'off'}, HIGH ${state.warning === 'HIGH' ? 'LIT' : 'off'}`;
      needle.dataset.load = String(state.load);
      rows.forEach(({ toggle, label }, i) => {
        toggle.setAttribute('aria-pressed', String(state.switches[i]));
        toggle.textContent = `Switch ${i + 1}: ${state.switches[i] ? 'ON' : 'off'}${CIRCUITS[i]?.burnt ? ' (burn mark)' : ''}`;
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
    for (const [place, lines] of [['On the stove', WRITING.stove], ['On the fridge', WRITING.fridge], ['On the hood', WRITING.hood]] as const)
      note.append(Object.assign(line(`${place}: ${lines.join(' ')}`), { className: place === 'On the fridge' ? 'fridge-note' : '' }));
    list.before(note);
    list.after(knob);
    let stove: number | null = null;
    update = (state, { tripped, turned }) => {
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
      const feeds = CIRCUITS.filter((c, i) => c.feeds === 'stove' && state.switches[i]).length;
      note.querySelector('.fridge-note')?.classList.toggle('highlight', state.fridgeHint);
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
    applyState({ breakers }, { initial }) {
      update(breakers, { tripped: !initial && breakers.trips !== trips, turned: !initial && breakers.knob.turns !== turns });
      trips = breakers.trips;
      turns = breakers.knob.turns;
      root.dataset.solved = String(breakers.solved);
    },
    setRemotePlayer() {},
    getPose: () => ({ position: [0, 1.6, 0], yaw: 0, pitch: 0 }),
    dispose: () => root.remove(),
  };
};
