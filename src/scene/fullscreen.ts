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
  button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path class="grow" d="M3 7.5V3h4.5M12.5 3H17v4.5M17 12.5V17h-4.5M7.5 17H3v-4.5"/><path class="shrink" d="M7.5 3v4.5H3M17 7.5h-4.5V3M12.5 17v-4.5H17M3 12.5h4.5V17"/></svg>';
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
