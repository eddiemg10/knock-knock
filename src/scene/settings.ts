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

/** A small button that opens three sliders. Shown while the mouse is free, so Escape leads here. */
export function settingsPanel(): HTMLDetailsElement {
  const panel = document.createElement('details');
  panel.className = 'cabin-settings';
  panel.append(Object.assign(document.createElement('summary'), { textContent: 'Settings' }));
  const names: Record<keyof Settings, string> = { volume: 'Volume', ambience: 'Wind, fire and clock', sensitivity: 'Look sensitivity' };
  const inputs = (Object.keys(names) as (keyof Settings)[]).map((key) => {
    const [min, max] = LIMITS[key];
    const input = Object.assign(document.createElement('input'), { type: 'range', min: String(min), max: String(max), step: '0.05', value: String(settings[key]) });
    input.name = key;
    input.oninput = () => change(key, Number(input.value));
    const label = document.createElement('label');
    label.append(names[key], input);
    panel.append(label);
    return { key, input };
  });
  panel.addEventListener('toggle', () => inputs.forEach(({ key, input }) => (input.value = String(settings[key]))));
  // Arrow keys on a slider must not walk the player.
  panel.addEventListener('keydown', (event) => event.stopPropagation());
  return panel;
}
