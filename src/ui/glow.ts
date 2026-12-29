/**
 * On-screen words, the same everywhere: they light up one after another and drift off like smoke.
 * The motion itself is in style.css. Write a key in square brackets, such as `[Esc]`, to draw it
 * as a small keyboard key. `keys: false` is for words a player typed.
 */
export function glow<T extends HTMLElement>(node: T, text: string, { keys = true } = {}): T {
  if (node.dataset.text === text) return node; // redrawing the same words must not light them again
  node.dataset.text = text;
  const words = text.split(' ').filter(Boolean);
  node.replaceChildren(
    ...words.flatMap((word, i) => {
      const span = document.createElement('span');
      span.className = 'w';
      span.style.setProperty('--i', String(Math.min(i, 14)));
      for (const part of keys ? word.split(/(\[[^\]]+\])/).filter(Boolean) : [word]) {
        const key = keys && /^\[([^\]]+)\]$/.exec(part)?.[1];
        span.append(key ? Object.assign(document.createElement('kbd'), { textContent: key }) : part);
      }
      return i ? [' ', span] : [span];
    }),
  );
  return node;
}

/** Long enough for the last word to finish leaving. */
const LEAVE_MS = 1300;

/** Lets an element drift off, then removes it. */
export function leave(node: Element) {
  if (node.classList.contains('leave')) return;
  node.classList.add('leave');
  node.setAttribute('aria-hidden', 'true');
  setTimeout(() => node.remove(), LEAVE_MS);
}

/** One line that comes and goes in place. An empty text only lets the old one leave. */
export function whisper(className: string) {
  const root = Object.assign(document.createElement('div'), { className: `whisper ${className}` });
  let text = '';
  return {
    root,
    get text() {
      return text;
    },
    set(next: string) {
      if (next === text) return;
      text = next;
      for (const old of root.querySelectorAll('p')) leave(old);
      if (next) root.append(glow(document.createElement('p'), next));
    },
  };
}
