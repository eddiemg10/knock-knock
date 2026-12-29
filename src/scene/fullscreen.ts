/**
 * Full screen for the whole page, so that the microphone, hints and typing box come along.
 * iPhones do not offer it to games; there the way in is adding the game to the home screen.
 */
interface WebKitDocument {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?(): void;
}
const doc = document as Document & WebKitDocument;
const page = document.documentElement as HTMLElement & { webkitRequestFullscreen?(): void };
/** Chrome and Edge can hand Escape to the game while it fills the screen. */
const keyboard = (navigator as { keyboard?: { lock?(keys: string[]): Promise<void>; unlock?(): void } }).keyboard;

const possible = Boolean((doc.fullscreenEnabled || doc.webkitFullscreenEnabled) && (page.requestFullscreen || page.webkitRequestFullscreen));
/** Opened from the home screen, there is nothing left to hide. */
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const isFull = () => Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
/** Apple's own close button sits in the top left corner, over the microphone. */
const apple = navigator.maxTouchPoints > 1 && /Mac|iP(ad|hone)/.test(navigator.userAgent);

const onChange = () => {
  page.classList.toggle('full', isFull());
  page.classList.toggle('full-apple', isFull() && apple);
  if (isFull()) void keyboard?.lock?.(['Escape']).catch(() => undefined);
  else keyboard?.unlock?.();
};
document.addEventListener('fullscreenchange', onChange);
document.addEventListener('webkitfullscreenchange', onChange);

export function leaveFull() {
  if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => undefined);
  else doc.webkitExitFullscreen?.();
}

/** Only works from a click, tap or key press. */
export async function toggleFull() {
  if (!possible) return;
  if (isFull()) return leaveFull();
  try {
    if (page.requestFullscreen) await page.requestFullscreen({ navigationUI: 'hide' });
    else page.webkitRequestFullscreen?.();
  } catch {
    /* refused by the browser: carry on in the window */
  }
}

/** `explain` tells the player what to do where the browser cannot. */
export function fullButton(explain: () => void) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'cabin-full' });
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="grow" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><path class="shrink" d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>';
  const name = () => {
    button.title = isFull() ? 'Leave full screen (F)' : 'Full screen (F)';
    button.setAttribute('aria-label', isFull() ? 'Leave full screen' : 'Full screen');
  };
  name();
  button.hidden = installed() || (!possible && !apple);
  button.onclick = () => (possible ? void toggleFull() : explain());
  document.addEventListener('fullscreenchange', name);
  document.addEventListener('webkitfullscreenchange', name);
  return {
    button,
    dispose() {
      document.removeEventListener('fullscreenchange', name);
      document.removeEventListener('webkitfullscreenchange', name);
    },
  };
}
