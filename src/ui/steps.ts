import { STEPS, type Step } from '../core/jump';
import { onTouchChange, usingTouch } from '../scene/touch';
import { act, el } from './page';
import { glow } from './glow';

/** Testing alone: a list of the level's steps over both rooms. The one being played is lit, and picking it starts it again. */
export function createSteps(jump: (step: Step) => void) {
  const open = el('button', { type: 'button', className: 'steps-open' });
  const list = el('div', { className: 'steps', hidden: true, tabIndex: -1 });
  list.setAttribute('role', 'dialog');
  list.setAttribute('aria-label', 'Jump to a step');
  const root = el('div', {}, open, list);
  const label = () => glow(open, usingTouch() ? 'Steps' : 'Steps [J]');
  label();
  onTouchChange(label);

  const show = (visible: boolean) => {
    list.hidden = !visible;
    if (!visible) return;
    if (document.pointerLockElement) document.exitPointerLock();
    list.focus();
  };
  const buttons = STEPS.map(({ id, name }) => ({
    id,
    button: act(name, () => {
      show(false);
      jump(id);
    }),
  }));
  list.append(...buttons.map(({ button }) => button), el('p', {}, 'Same answers, wherever you jump.'));
  open.onclick = () => show(true);
  list.onclick = (event) => event.target === list && show(false);

  // First in line, so that Escape closes the list without also leaving full screen, and no key reaches the rooms behind it.
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
      const toggles = event.key.toLowerCase() === 'j' && !event.repeat;
      if (list.hidden && !toggles) return;
      event.stopImmediatePropagation();
      if (toggles) show(Boolean(list.hidden));
      else if (event.key === 'Escape') show(false);
    },
    { capture: true },
  );

  return {
    root,
    /** The step being played. */
    set(step: Step) {
      for (const { id, button } of buttons) {
        if (id === step) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      }
    },
  };
}
