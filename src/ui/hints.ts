import { HINTS, canAsk } from '../core/hints';
import { otherRole, type HintState, type Role } from '../core/types';

const LANTERN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5a3 3 0 0 1 6 0M7 8h10l1 10H6zM5 21h14M7 5h10v3H7zM12 11c-2 2-1.6 4 0 4s2-2 0-4z"/></svg>';

/**
 * The hint button. It does not exist until time unlocks a hint, and it never
 * opens by itself. The same press asks, takes a request back, opens and closes.
 */
export function createHints(root: HTMLElement, ask: () => void) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'hint', hidden: true, title: 'H' });
  button.innerHTML = LANTERN; // our own drawing
  const card = Object.assign(document.createElement('div'), { className: 'hint-card', hidden: true });
  card.setAttribute('role', 'status');
  const note = Object.assign(document.createElement('p'), { className: 'hint-ask', hidden: true });
  note.setAttribute('role', 'status');
  const box = Object.assign(document.createElement('div'), { className: 'hints' });
  box.append(card, note, button);
  root.append(box);

  let state: HintState | null = null;
  let role: Role = 'living';
  let open = false;

  const draw = () => {
    if (!state) return;
    const given = state.given[role];
    const fresh = canAsk({ hints: state }, role);
    const mine = state.asking[role];
    const theirs = state.asking[otherRole(role)];
    button.hidden = !fresh && !given.length;
    if (!given.length) open = false;
    card.hidden = !open;
    note.hidden = open || !(mine || theirs);
    note.textContent = mine ? 'Waiting for the other player to want a hint too.' : 'The other player would like a hint. Agree?';
    button.classList.toggle('open', open);
    button.classList.toggle('fresh', fresh && !mine && !theirs);
    button.classList.toggle('waiting', mine);
    button.classList.toggle('wanted', theirs && !mine);
    const together = state.puzzle !== null && HINTS[state.puzzle].together;
    button.setAttribute(
      'aria-label',
      open ? 'Put the hint away' : mine ? 'Take back the request for a hint' : theirs ? 'Agree to a hint' : fresh ? (together ? 'Ask for a hint together' : 'Get a hint') : 'Show the hint again',
    );
  };
  const press = () => {
    if (!state || button.hidden) return;
    if (open) open = false;
    else if (canAsk({ hints: state }, role)) ask();
    else open = true;
    draw();
  };
  button.onclick = () => {
    press();
    button.blur(); // so Enter and Space go back to the game
  };
  // A key as well, because a first-person scene captures the mouse.
  const onKey = (event: KeyboardEvent) => {
    if (event.key.toLowerCase() === 'h' && !event.repeat && !event.ctrlKey && !event.metaKey && !(event.target instanceof HTMLInputElement)) press();
  };
  window.addEventListener('keydown', onKey);

  return {
    apply(next: HintState, as: Role, initial: boolean) {
      const before = state?.given[role].length ?? 0;
      state = next;
      role = as;
      const lines = next.given[role];
      if (lines.length > before && !initial) open = true;
      card.replaceChildren(...lines.map((text) => Object.assign(document.createElement('p'), { textContent: text })));
      draw();
    },
    close: () => window.removeEventListener('keydown', onKey),
  };
}
