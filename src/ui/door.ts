import type { Visitor } from '../core/session';
import { settings } from '../scene/settings';
import { onTouchChange, usingTouch } from '../scene/touch';
import { glow } from './glow';
import { el } from './page';

/** Asks the room's creator about one visitor at a time. Keys as well, because the game may hold the mouse. */
export function createDoor(root: HTMLElement, answer: (id: string, yes: boolean) => void) {
  const text = el('p');
  const yes = el('button', { type: 'button', className: 'act' });
  const no = el('button', { type: 'button', className: 'act' });
  const card = el('div', { className: 'visitor shaded', hidden: true }, text, el('div', { className: 'acts' }, yes, no));
  card.setAttribute('role', 'alert');
  root.append(card);

  let visitors: Visitor[] = [];
  const draw = () => {
    const [first] = visitors;
    card.hidden = !first;
    if (!first) return void delete text.dataset.text; // it lights up again for the next one
    const more = visitors.length - 1;
    // The name is the visitor's own words, so nothing in it is drawn as a key.
    glow(text, `${first.name} wants to ${first.as === 'player' ? 'come in and play' : 'watch and listen'}${more ? `, and ${more} more ${more > 1 ? 'are' : 'is'} waiting` : ''}`, { keys: false });
    const key = (letter: string) => (usingTouch() ? '' : ` [${letter}]`);
    glow(yes, `Let them in${key('L')}`);
    glow(no, `Not now${key('X')}`);
  };
  const say = (agree: boolean) => visitors[0] && answer(visitors[0].id, agree);
  for (const [button, agree] of [[yes, true], [no, false]] as const)
    button.onclick = () => {
      button.blur(); // so Enter and Space play again instead of pressing this
      say(agree);
    };
  const onKey = (event: KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
    const key = event.key.toLowerCase();
    if (key === 'l') say(true);
    else if (key === 'x') say(false);
  };
  window.addEventListener('keydown', onKey);
  const offTouch = onTouchChange(draw);

  return {
    set(next: Visitor[]) {
      const known = new Set(visitors.map(({ id }) => id));
      if (next.some(({ id }) => !known.has(id))) {
        // Not a knock: in this game a knock means something.
        const rustle = new Audio(`${import.meta.env.BASE_URL}assets/sfx/paper_pick.mp3`);
        rustle.volume = settings.volume;
        void rustle.play().catch(() => undefined);
      }
      visitors = next;
      draw();
    },
    close() {
      window.removeEventListener('keydown', onKey);
      offTouch();
    },
  };
}

const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></svg>';
const NEWS_MS = 7000;

/** Shown for as long as anyone is watching, so that players always know they are heard. */
export function createWatchedSign(root: HTMLElement) {
  const text = el('span');
  const icon = el('i');
  icon.innerHTML = EYE; // our own drawing
  const sign = el('div', { className: 'watched-by', hidden: true }, icon, text);
  sign.setAttribute('role', 'status');
  root.append(sign);
  let name: string | null = null;
  let timer = 0;
  return (next: string | null) => {
    if (next === name) return;
    name = next;
    clearTimeout(timer);
    sign.hidden = name === null;
    if (name === null) return;
    glow(text, `${name} is watching and can hear you`, { keys: false });
    timer = window.setTimeout(() => glow(text, '1 watching'), NEWS_MS);
  };
}
