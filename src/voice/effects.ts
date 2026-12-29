import type { NoiseOptions } from './radio-noise.worklet';
import noiseUrl from './radio-noise.worklet.ts?worker&url';

/** Light, medium, strong. */
export type Strength = 0 | 1 | 2;
export const STRENGTHS = ['Light', 'Medium', 'Strong'] as const;

/** A setting at Light and at Strong; Medium is halfway. */
type Range = readonly [light: number, strong: number];

interface Recipe {
  name: string;
  about: string;
  /** What is left of the voice, in Hz. */
  low: Range;
  high: Range;
  /** The small speaker's own ring: frequency in Hz, boost in dB, narrowness. */
  ring: { at: number; boost: Range; q: number };
  /** How hard the voice is pushed into distortion. */
  drive: Range;
  /** Uneven distortion, which sounds warmer and older. */
  bias: number;
  hiss: Range;
  rumble: Range;
  crackle: Range;
  tail: number;
  /** Evens out loudness, so every choice compares fairly. Set by measuring three speakers. */
  level: readonly [number, number, number];
}

export const EFFECTS = {
  headset: {
    name: 'Airplane headset',
    about: 'Close and clear, with a soft engine rumble under the voice',
    low: [180, 320], high: [5200, 3600], ring: { at: 2400, boost: [3, 6], q: 0.9 },
    drive: [1.2, 3], bias: 0, hiss: [0.004, 0.012], rumble: [0.03, 0.08], crackle: [0, 0], tail: 0.05,
    level: [0.68, 0.38, 0.27],
  },
  walkie: {
    name: 'Walkie-talkie',
    about: 'The classic: narrow, a little crunchy, light hiss',
    low: [280, 450], high: [3900, 3000], ring: { at: 1700, boost: [4, 7], q: 1 },
    drive: [2, 8], bias: 0.1, hiss: [0.008, 0.028], rumble: [0, 0], crackle: [0, 0.03], tail: 0.16,
    level: [0.45, 0.21, 0.17],
  },
  toy: {
    name: 'Toy walkie-talkie',
    about: 'Small and tinny, like the kids’ set you would find in a tin',
    low: [450, 700], high: [3600, 2900], ring: { at: 1250, boost: [7, 12], q: 2.2 },
    drive: [2.5, 7], bias: 0.2, hiss: [0.008, 0.02], rumble: [0, 0], crackle: [0.02, 0.06], tail: 0.18,
    level: [0.43, 0.27, 0.21],
  },
  old: {
    name: 'Old cabin radio',
    about: 'Warm and worn, with a few crackles',
    low: [160, 260], high: [3600, 2500], ring: { at: 750, boost: [3, 6], q: 0.8 },
    drive: [2, 6], bias: 0.35, hiss: [0.006, 0.018], rumble: [0.01, 0.02], crackle: [0.08, 0.22], tail: 0.08,
    level: [0.62, 0.33, 0.25],
  },
  military: {
    name: 'Field radio',
    about: 'The roughest: hard crunch, with a soft “kssht” at the end',
    low: [350, 520], high: [3500, 2700], ring: { at: 2000, boost: [5, 8], q: 1.2 },
    drive: [5, 14], bias: 0.15, hiss: [0.015, 0.045], rumble: [0, 0], crackle: [0.02, 0.05], tail: 0.12,
    level: [0.22, 0.16, 0.14],
  },
} satisfies Record<string, Recipe>;

export type EffectId = keyof typeof EFFECTS;

export interface VoiceEffect {
  input: AudioNode;
  output: GainNode;
  close(): void;
}

const ready = new WeakMap<BaseAudioContext, Promise<boolean>>();

/** Call once per audio context before makeEffect. False means the effects work, but without hiss and clicks. */
export function loadEffects(ctx: BaseAudioContext): Promise<boolean> {
  let loading = ready.get(ctx);
  if (!loading) {
    loading = (async () => {
      try {
        await ctx.audioWorklet.addModule(noiseUrl);
        return true;
      } catch {
        return false;
      }
    })();
    ready.set(ctx, loading);
  }
  return loading;
}

/** Builds one effect. Connect a voice to `input` and `output` to the speakers. `noise` is what loadEffects returned. */
export function makeEffect(ctx: BaseAudioContext, id: EffectId, strength: Strength, clicks: boolean, noise: boolean): VoiceEffect {
  const recipe: Recipe = EFFECTS[id];
  const at = ([light, strong]: Range) => light + (strong - light) * (strength / 2);
  const input = ctx.createGain();
  const output = ctx.createGain();
  const nodes: AudioNode[] = [input, output];
  const chain = (from: AudioNode, ...rest: AudioNode[]) => {
    for (const node of rest) {
      from.connect(node);
      nodes.push(node);
      from = node;
    }
    return from;
  };
  const filter = (type: BiquadFilterType, frequency: number, Q = Math.SQRT1_2, gain = 0) =>
    new BiquadFilterNode(ctx, { type, frequency, Q, gain });

  const { ring } = recipe;
  const shaped = chain(
    input,
    filter('highpass', at(recipe.low)),
    filter('highpass', at(recipe.low)),
    filter('peaking', ring.at, ring.q, at(ring.boost)),
    new DynamicsCompressorNode(ctx, { threshold: -30, knee: 10, ratio: 6, attack: 0.004, release: 0.12 }),
    new WaveShaperNode(ctx, { curve: crunch(at(recipe.drive), recipe.bias), oversample: '4x' }),
    filter('highpass', 120), // uneven distortion leaves a constant offset
    filter('lowpass', at(recipe.high)),
    filter('lowpass', at(recipe.high)),
    new GainNode(ctx, { gain: recipe.level[strength] }),
  );
  shaped.connect(output);

  if (noise) {
    const processorOptions: NoiseOptions = {
      hiss: at(recipe.hiss),
      rumble: at(recipe.rumble),
      crackle: at(recipe.crackle),
      tail: clicks ? recipe.tail : 0,
    };
    const source = new AudioWorkletNode(ctx, 'radio-noise', {
      channelCount: 1,
      channelCountMode: 'explicit',
      outputChannelCount: [1],
      processorOptions,
    });
    chain(input, source, filter('highpass', 70), filter('lowpass', at(recipe.high))).connect(output);
  }
  return {
    input,
    output,
    close: () => nodes.forEach((node) => node.disconnect()),
  };
}

function crunch(drive: number, bias: number): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(2049);
  const rest = Math.tanh(bias);
  for (let i = 0; i < curve.length; i++) {
    const x = i / 1024 - 1;
    curve[i] = (Math.tanh(x * drive + bias) - rest) / (1 + rest);
  }
  return curve;
}
