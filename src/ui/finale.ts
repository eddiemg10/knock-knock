import type { GameState } from '../core/types';
import { createScene } from '../scene';
import type { Scene } from '../scene/api';
import { FILM_SECONDS, lastShot } from '../scene/cutscene';
import { el } from './page';

/** The candles' smoke is seen first, then the dark. */
const SMOKE_MS = 2600;
const DARK_MS = 1100;
/** Longer than this for the other room to load, and the words come without the film. */
const PATIENCE_MS = 9000;

/**
 * The ending both players see: the last photo, and the camera drawing back from it.
 * It hangs in the living room, so the kitchen brings that room in ahead of time.
 */
export function createFinale(game: HTMLElement, role: 'kitchen' | 'living', own: () => Scene | null, alone: boolean) {
  const set = el('div', { className: 'stage' });
  const curtain = el('div', { className: 'finale', hidden: true }, set, el('i', { className: 'black' }));
  game.append(curtain);
  let other: Scene | null = null;
  let began: number | null = null;
  let over = false;
  const aspect = () => Math.max(0.1, game.clientWidth / Math.max(1, game.clientHeight));
  const pose = () => lastShot(began === null ? 0 : (performance.now() - began) / 1000, aspect());
  const wait = (ms: number, until?: () => boolean) =>
    new Promise<void>((done) => {
      const from = performance.now();
      const look = () => (performance.now() - from >= ms || until?.() ? done() : void setTimeout(look, 60));
      look();
    });

  return {
    /** Candles are lit: nothing else is left to do in the kitchen, so the living room can load behind it. */
    prepare(state: GameState) {
      if (role !== 'kitchen' || alone) return;
      if (!other) {
        curtain.hidden = false; // it needs a size to draw its first frames
        other = createScene(set, { role: 'living', onIntent: () => undefined, watching: { pose } });
        other.show?.(false);
      }
      other.applyState(state, { initial: true });
    },
    /** Resolves when the camera has come to rest, or a click has had enough of it. */
    async play(state: GameState): Promise<void> {
      if (role === 'kitchen' && alone) return new Promise(() => undefined); // the living room beside it plays the one film
      this.prepare(state);
      await wait(SMOKE_MS);
      if (over) return;
      if (document.pointerLockElement) document.exitPointerLock();
      curtain.hidden = false;
      game.classList.add('filming');
      await wait(DARK_MS);
      const ready = () => role === 'living' || set.querySelector('.cabin[data-ready], .debug-scene') !== null;
      await wait(PATIENCE_MS, ready);
      if (over || !ready()) return;
      if (role === 'kitchen') {
        own()?.film?.('away');
        other?.show?.(true);
      } else own()?.film?.(pose);
      let skipped = false;
      began = performance.now();
      await wait(700); // its first frames are drawn in the dark
      began = performance.now();
      game.classList.add('rolling');
      const skip = () => (skipped = began !== null && performance.now() - began > 1500);
      curtain.addEventListener('pointerdown', skip);
      await wait(FILM_SECONDS * 1000 + 900, () => skipped);
      curtain.removeEventListener('pointerdown', skip);
    },
    /** Back into the player's own room. */
    end() {
      over = true;
      game.classList.remove('filming', 'rolling');
      curtain.hidden = true;
      own()?.film?.(null);
      other?.dispose();
      other = null;
      began = null;
    },
  };
}
