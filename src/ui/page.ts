import { glow } from './glow';

/** Per-tab, so two tabs can be two players and a reload keeps its seat. */
export const store = {
  get<T>(key: string): T | null {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown) {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage blocked: the game still works, it just won't survive a reload */
    }
  },
};

/** Tiny element helper. Text only, never HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export const words = (tag: 'p' | 'h1' | 'h2', className: string, text: string) => glow(el(tag, { className }), text);
export const act = (text: string, onclick?: (this: HTMLButtonElement) => void) => el('button', { type: 'button', className: 'act soft', onclick }, text);
export const hearth = () => {
  const node = el('div', { className: 'hearth' });
  node.setAttribute('aria-hidden', 'true');
  return node;
};

/** Messages over the dark, for one screen. */
export function notice(game: HTMLElement) {
  const bar = el('div', { className: 'status', hidden: true });
  bar.setAttribute('role', 'status');
  game.append(hearth(), el('div', { className: 'dusk' }), bar);
  /** Shows a message, or none. The old words stay in place while they drift off. */
  return (...content: (Node | string)[]) => {
    if (content.length) bar.replaceChildren(...content.map((part) => (typeof part === 'string' ? words('p', '', part) : part)));
    bar.hidden = content.length === 0;
    game.classList.toggle('away', content.length > 0);
    game.classList.remove('over');
  };
}
