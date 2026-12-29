import { HINTS, canAsk } from '../core/hints';
import { otherRole, type HintState, type Role } from '../core/types';
import { settings } from '../scene/settings';
import { onTouchChange, usingTouch } from '../scene/touch';
import { glow } from './glow';

const LANTERN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5a3 3 0 0 1 6 0M7 8h10l1 10H6zM5 21h14M7 5h10v3H7zM12 11c-2 2-1.6 4 0 4s2-2 0-4z"/></svg>';

/**
 * The hint button and its card. The button does not exist until time unlocks a
 * hint. It only opens and closes the card, so it can never spend a hint: a new
 * line always takes a separate yes, and lines already given can be reread freely.
 * The card opens by itself for one thing only, the partner's request, because
 * that one needs an answer.
 */
export function createHints(root: HTMLElement, hud: HTMLElement, send: (type: 'hint/ask' | 'hint/decline') => void) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string) => Object.assign(document.createElement(tag), { className });
  const button = Object.assign(make('button', 'hint'), { type: 'button', hidden: true, title: 'H' });
  button.innerHTML = LANTERN; // our own drawing
  const card = make('div', 'hint-card shaded');
  card.hidden = true;
  card.setAttribute('role', 'status');
  const lines = make('div', 'hint-lines');
  const question = make('div', 'hint-ask');
  const words = make('p', '');
  const yes = Object.assign(make('button', 'act yes'), { type: 'button' });
  const no = Object.assign(make('button', 'act no'), { type: 'button' });
  const buttons = make('div', 'acts');
  buttons.append(yes, no);
  question.append(words, buttons);
  card.append(lines, question);
  root.append(card);
  hud.append(button);

  let state: HintState | null = null;
  let role: Role = 'living';
  let open = false;

  const now = () => {
    const other = otherRole(role);
    return {
      given: state?.given[role] ?? [],
      fresh: state !== null && canAsk({ hints: state }, role),
      mine: state?.asking[role] ?? false,
      theirs: state?.asking[other] ?? false,
      refused: state?.declined === other,
      together: state?.puzzle ? HINTS[state.puzzle].together : false,
    };
  };

  const draw = () => {
    const { given, fresh, mine, theirs, refused, together } = now();
    button.hidden = !fresh && !given.length;
    if (button.hidden) open = false;
    card.hidden = !open;
    question.hidden = !fresh;
    yes.hidden = mine;
    const want = given.length ? 'Do you want the next hint?' : 'Do you want a hint?';
    const says = mine
      ? 'You asked for a hint. Waiting for their answer.'
      : theirs
        ? 'The other player wants a hint. Do you want it too?'
        : refused
          ? 'The other player would like to keep trying. Ask again?'
          : together
            ? `${want} You both have to say yes.`
            : want;
    if (!fresh) glow(words, '');
    else if (open) glow(words, says);
    else if (!open) delete words.dataset.text; // it lights up again next time
    const key = (letter: string) => (usingTouch() ? '' : ` [${letter}]`);
    glow(yes, `Yes${key('Y')}`);
    glow(no, `${mine ? 'Take it back' : 'Not yet'}${key('N')}`);
    button.classList.toggle('open', open);
    button.classList.toggle('fresh', fresh && !mine && !theirs);
    button.classList.toggle('waiting', mine);
    button.classList.toggle('wanted', theirs);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close the hints' : theirs ? 'The other player wants a hint' : 'Hints');
  };
  const toggle = () => {
    if (button.hidden) return;
    open = !open;
    draw();
  };
  const answer = (agree: boolean) => {
    const { given, fresh, mine, theirs } = now();
    if (!open || !fresh || (agree && mine)) return;
    if (agree) send('hint/ask');
    else {
      if (mine || theirs) send('hint/decline');
      open = given.length > 0 && theirs; // back to the line they were reading, if any
      draw();
    }
  };
  // Leaving focus on a button would make Enter and Space press it again instead of playing.
  const press = (node: HTMLButtonElement, run: () => void) => {
    node.onclick = () => {
      node.blur();
      run();
    };
  };
  press(button, toggle);
  press(yes, () => answer(true));
  press(no, () => answer(false));
  // Keys as well, because a first-person scene captures the mouse.
  const onKey = (event: KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
    const key = event.key.toLowerCase();
    if (key === 'h') toggle();
    else if (key === 'y') answer(true);
    else if (key === 'n') answer(false);
  };
  window.addEventListener('keydown', onKey);
  const offTouch = onTouchChange(draw);

  /** The partner may be looking anywhere, so their request makes a small sound too. */
  const call = () => {
    const rustle = new Audio(`${import.meta.env.BASE_URL}assets/sfx/paper_pick.mp3`);
    rustle.volume = settings.volume;
    void rustle.play().catch(() => undefined);
  };

  return {
    apply(next: HintState, as: Role, initial: boolean) {
      const before = now();
      state = next;
      role = as;
      const after = now();
      if (after.theirs && !before.theirs) {
        open = true;
        call();
      }
      // The request was taken back, so nothing is left to answer.
      if (before.theirs && !after.theirs && !after.given.length) open = false;
      if (!initial && (after.given.length > before.given.length || (after.refused && !before.refused))) open = true;
      while (lines.children.length > after.given.length) lines.lastChild!.remove(); // a new puzzle
      after.given.forEach((text, i) => glow((lines.children[i] as HTMLElement | undefined) ?? lines.appendChild(document.createElement('p')), text));
      draw();
    },
    close() {
      window.removeEventListener('keydown', onKey);
      offTouch();
    },
  };
}
