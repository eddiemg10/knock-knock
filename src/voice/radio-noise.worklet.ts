/**
 * Everything a radio adds around a voice: hiss while someone is talking, and a
 * short burst when they stop. It listens to the voice but outputs only the
 * noise, so it can never cut off a word.
 */
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: unknown): void;

export interface NoiseOptions {
  /** Peak levels, 0 to 1. */
  hiss: number;
  /** Low engine-like noise. */
  rumble: number;
  crackle: number;
  /** The burst when someone stops talking; 0 for none. */
  tail: number;
}

/** Quiet needed before the talking counts as over, so pauses between words stay smooth. */
const HANG = 0.6;
const TAIL = 0.13;
/** Speech shorter than this, such as "mm", gets no burst. */
const MIN_SPEECH = 0.5;
/** At most one burst in this time, so quick back-and-forth does not turn into clicking. */
const TAIL_EVERY = 3;

class RadioNoise extends AudioWorkletProcessor {
  private readonly o: NoiseOptions;
  private level = 0;
  private floor = 0.002;
  private open = false;
  private quietFor = 0;
  private spokenFor = 0;
  private sinceTail = TAIL_EVERY;
  private tailLeft = 0;
  private fade = 0;
  private brown = 0;
  private spark = 0;

  constructor(options: { processorOptions: NoiseOptions }) {
    super();
    this.o = options.processorOptions;
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const voice = inputs[0]?.[0];
    const out = outputs[0]![0]!;
    const seconds = out.length / sampleRate;
    let power = 0;
    if (voice) for (const sample of voice) power += sample * sample;
    const now = Math.sqrt(power / out.length);
    this.level += (now - this.level) * (1 - Math.exp(-seconds / (now > this.level ? 0.01 : 0.08)));
    // Follow the room's own background noise: down quickly, up slowly.
    this.floor += (this.level - this.floor) * (1 - Math.exp(-seconds / (this.level < this.floor ? 0.2 : 8)));
    const threshold = Math.min(0.03, Math.max(0.006, this.floor * 2.5));

    this.sinceTail += seconds;
    if (this.level > threshold) {
      this.open = true;
      this.quietFor = 0;
      this.spokenFor += seconds;
    } else if (this.open && (this.quietFor += seconds) > HANG) {
      this.open = false;
      if (this.spokenFor > MIN_SPEECH && this.sinceTail > TAIL_EVERY) {
        this.tailLeft = TAIL;
        this.sinceTail = 0;
      }
      this.spokenFor = 0;
    }

    const { hiss, rumble, crackle, tail } = this.o;
    const step = 1 / (0.05 * sampleRate);
    for (let i = 0; i < out.length; i++) {
      this.fade = Math.min(1, Math.max(0, this.fade + (this.open ? step : -step)));
      const white = Math.random() * 2 - 1;
      this.brown = this.brown * 0.985 + white * 0.12;
      if (crackle && Math.random() < 7 / sampleRate) this.spark = Math.random() * 2 - 1;
      this.spark *= 0.97;
      let sample = this.fade * (white * hiss + this.brown * rumble + this.spark * crackle);
      if (this.tailLeft > 0) {
        this.tailLeft -= 1 / sampleRate;
        // Full, then a quick drop at the end: the "kssht" of a squelch closing.
        sample += white * tail * Math.min(1, Math.max(0, this.tailLeft) / 0.02);
      }
      out[i] = sample;
    }
    return true;
  }
}

registerProcessor('radio-noise', RadioNoise);
