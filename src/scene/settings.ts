import { isAdmin, relayOnly } from '../admin';
import { routes } from '../net/relay';
import { glow } from '../ui/glow';

/** Player preferences, shared by every scene on the page and remembered in this browser. */
export interface Settings {
  /** Everything, 0 to 1. */
  volume: number;
  /** Wind, fire and clock, 0 to 1. */
  ambience: number;
  /** Looking around, as a multiple of normal. */
  sensitivity: number;
}

const KEY = 'knock-knock:settings';
const DEFAULTS: Settings = { volume: 0.8, ambience: 0.5, sensitivity: 1 };
const LIMITS: Record<keyof Settings, [number, number]> = { volume: [0, 1], ambience: [0, 1], sensitivity: [0.3, 2] };

function read(): Settings {
  const result = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
      const value = saved[key];
      if (typeof value === 'number' && Number.isFinite(value)) result[key] = Math.min(LIMITS[key][1], Math.max(LIMITS[key][0], value));
    }
  } catch {
    /* storage blocked or damaged: use the defaults */
  }
  return result;
}

export const settings = read();
const listeners = new Set<() => void>();

export function onSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function change(key: keyof Settings, value: number) {
  settings[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* it still applies until the page is closed */
  }
  for (const listener of listeners) listener();
}

const SLIDERS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>';

/** The button, and what it opens: three sliders over the darkened room. Shown while the mouse is free, so Escape leads here. */
export function settingsPanel({ watching = false } = {}) {
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'gear', title: 'Settings' });
  button.innerHTML = SLIDERS; // our own drawing
  button.setAttribute('aria-label', 'Settings');
  const panel = Object.assign(document.createElement('div'), { className: 'cabin-settings', hidden: true });
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Settings');
  const names: Partial<Record<keyof Settings, string>> = { volume: 'Volume', ambience: 'Cabin sounds', ...(!watching && { sensitivity: 'Look speed' }) };
  const show = (input: HTMLInputElement, key: keyof Settings) => {
    const [min, max] = LIMITS[key];
    input.value = String(settings[key]);
    input.style.setProperty('--p', String(((settings[key] - min) / (max - min)) * 100));
  };
  const inputs = (Object.keys(names) as (keyof Settings)[]).map((key) => {
    const [min, max] = LIMITS[key];
    const input = Object.assign(document.createElement('input'), { type: 'range', min: String(min), max: String(max), step: '0.05' });
    input.name = key;
    input.oninput = () => {
      change(key, Number(input.value));
      show(input, key);
    };
    const label = document.createElement('label');
    label.append(glow(document.createElement('span'), names[key]!), input);
    panel.append(label);
    return { key, input };
  });
  const keys = glow(Object.assign(document.createElement('p'), { className: 'keys' }), watching ? '[1] living room, [2] kitchen, [F] full screen' : '[W][A][S][D] walk, [H] hint, [M] mute, [Enter] type, [F] full screen');
  const back = Object.assign(document.createElement('button'), { type: 'button', className: 'act', textContent: 'Back to the cabin' });
  /** For testing: how this page reaches the others. */
  const route = Object.assign(document.createElement('p'), { className: 'keys route', hidden: true });
  const showRoute = async () => {
    const found = await routes();
    route.hidden = !found.length;
    route.textContent = `Connection: ${found.join(', ')}${relayOnly() ? ' (relay forced)' : ''}`;
  };
  panel.append(back, keys, route);
  let routeTimer = 0;
  const set = (open: boolean) => {
    if (open === !panel.hidden) return;
    clearInterval(routeTimer);
    if (open) inputs.forEach(({ key, input }) => show(input, key));
    if (open && isAdmin()) {
      void showRoute();
      routeTimer = window.setInterval(() => (panel.isConnected ? void showRoute() : clearInterval(routeTimer)), 2000); // it can still be settling, or change
    }
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  button.onclick = () => {
    set(panel.hidden);
    button.blur(); // so Enter and Space play again instead of pressing this
  };
  back.onclick = () => set(false);
  // A press beside the sliders goes back too.
  panel.onclick = (event) => event.target === panel && set(false);
  // Arrow keys on a slider must not walk the player.
  panel.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') set(false);
  });
  return {
    button,
    panel,
    get open() {
      return !panel.hidden;
    },
    close: () => set(false),
  };
}
