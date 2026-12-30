/**
 * Whether the player is using fingers right now. Starts from what the device mostly is, then
 * follows what they last used, so an iPad with a mouse or a laptop with a touch screen both work.
 */
let touching = matchMedia('(pointer: coarse)').matches;
const listeners = new Set<() => void>();
const show = () => document.documentElement.classList.toggle('touch', touching);
show();
window.addEventListener(
  'pointerdown',
  (event) => {
    const now = event.pointerType !== 'mouse';
    if (now === touching) return;
    touching = now;
    show();
    for (const listener of listeners) listener();
  },
  true,
);

export const usingTouch = () => touching;
export function onTouchChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The stick reaches full speed this many pixels from where the thumb came down. */
const STICK = 52;
/** Less than this is a tap, not a drag. */
const SLOP = 10;
const TAP_MS = 900;

interface Finger {
  does: 'nothing yet' | 'walk' | 'look' | 'hold';
  /** Where it came down, or for walking, the middle of the stick. */
  fromX: number;
  fromY: number;
  x: number;
  y: number;
  walks: boolean;
  at: number;
}

interface Actions {
  /** Press what is under the finger if it has to be held. True if it was. */
  hold(x: number, y: number): boolean;
  release(): void;
  /** The holding finger moved. True if it is moving something about, so that it keeps hold. */
  drag(dx: number, dy: number): boolean;
  /** A finger came down here and may become a tap. */
  touch(x: number, y: number): void;
  /** It did not, or it is over. */
  lift(): void;
  tap(x: number, y: number): void;
  look(dx: number, dy: number): void;
  /** Fingers spread apart, or pinched together. */
  zoom(near: boolean): void;
}

/**
 * Two thumbs: one that comes down low on the left and moves is a walking stick, any other that
 * moves turns the head. A finger that comes and goes without moving uses what it touched.
 */
export function makeFingers(root: HTMLElement, canvas: HTMLCanvasElement, act: Actions) {
  const base = Object.assign(document.createElement('div'), { className: 'cabin-stick' });
  const knob = document.createElement('i');
  base.append(knob);
  root.append(base);
  const fingers = new Map<number, Finger>();
  const stick = { x: 0, y: 0 };
  let walker: Finger | null = null;
  let spread = 0;

  const rest = () => {
    walker = null;
    stick.x = stick.y = 0;
    base.classList.remove('on');
    base.style.left = base.style.top = knob.style.transform = '';
  };
  const looking = () => [...fingers.values()].filter((f) => !f.walks);
  const between = ([a, b]: Finger[]) => (a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0);

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    // While something is being typed, a tap elsewhere only puts the keyboard away.
    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur();
      return;
    }
    const box = canvas.getBoundingClientRect();
    const x = event.clientX;
    const y = event.clientY;
    const walks = !walker && x - box.left < box.width * 0.42 && y - box.top > box.height * 0.4;
    const finger: Finger = { does: 'nothing yet', fromX: x, fromY: y, x, y, walks, at: event.timeStamp };
    fingers.set(event.pointerId, finger);
    act.touch(x, y);
    if (act.hold(x, y)) finger.does = 'hold';
    spread = between(looking());
  });

  // Otherwise the browser follows a tap with a made-up mouse click, which takes the focus off a label just opened.
  canvas.addEventListener('touchend', (event) => event.cancelable && event.preventDefault(), { passive: false });

  const onMove = (event: PointerEvent) => {
    const f = fingers.get(event.pointerId);
    if (!f) return;
    const dx = event.clientX - f.x;
    const dy = event.clientY - f.y;
    f.x = event.clientX;
    f.y = event.clientY;
    const far = Math.hypot(f.x - f.fromX, f.y - f.fromY);
    // A thumb rolls while it presses, so holding forgives more.
    if (f.does === 'hold' && act.drag(dx, dy)) return;
    if (f.does === 'hold') {
      if (far < SLOP * 4) return;
      act.release();
      f.does = 'look';
    }
    if (f.does === 'nothing yet') {
      if (far < SLOP) return;
      act.lift();
      f.does = f.walks && !walker ? 'walk' : 'look';
      if (f.does === 'walk') {
        walker = f;
        base.classList.add('on');
      }
    }
    if (f.does === 'walk') {
      let sx = f.x - f.fromX;
      let sy = f.y - f.fromY;
      if (far > STICK) {
        // The stick follows a thumb that wanders off.
        sx *= STICK / far;
        sy *= STICK / far;
        f.fromX = f.x - sx;
        f.fromY = f.y - sy;
      }
      stick.x = sx / STICK;
      stick.y = -sy / STICK;
      const box = root.getBoundingClientRect();
      base.style.left = `${f.fromX - box.left}px`;
      base.style.top = `${f.fromY - box.top}px`;
      knob.style.transform = `translate(${sx}px, ${sy}px)`;
      return;
    }
    const pair = looking();
    if (pair.length > 1) {
      const now = between(pair);
      if (now > spread + 40) act.zoom(true);
      else if (now < spread - 40) act.zoom(false);
      else return;
      spread = now;
    } else act.look(dx, dy);
  };
  const onEnd = (event: PointerEvent) => {
    const f = fingers.get(event.pointerId);
    if (!f) return;
    fingers.delete(event.pointerId);
    act.lift();
    if (f === walker) rest();
    if (f.does === 'hold') act.release();
    if (f.does === 'nothing yet' && event.type === 'pointerup' && event.timeStamp - f.at < TAP_MS) act.tap(f.x, f.y);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onEnd);
  window.addEventListener('pointercancel', onEnd);

  return {
    /** How far the walking thumb is pushed: x to the right, y forward, each -1 to 1. */
    stick,
    holding: () => [...fingers.values()].some((f) => f.does === 'hold'),
    drop() {
      fingers.clear();
      rest();
    },
    dispose() {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    },
  };
}
