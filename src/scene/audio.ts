import type * as THREE from 'three';

/**
 * The cabin's sound: one-shots, loops and a small shared room.
 * Files, levels and loop points come from sfx/manifest.json (built by art/sound/build.py).
 * Sound is never essential: a missing file or an absent WebAudio is silently ignored.
 */
interface SoundEntry {
  files: string[];
  gain: number;
  loop: boolean;
  loopStart?: number;
  loopEnd?: number;
}

export interface PlayOptions {
  /** World position. Without one the sound is not spatialised (ambience, hover, music). */
  position?: THREE.Vector3;
  /** Multiplies the level from the manifest. */
  gain?: number;
  /** Playback rate; a slight random variation is added unless the sound is musical. */
  rate?: number;
}

export interface LoopOptions {
  position?: THREE.Vector3;
  gain?: number;
  /** Seconds. */
  fade?: number;
}

interface Voice {
  source: AudioBufferSourceNode;
  level: GainNode;
  panner: PannerNode | null;
  nodes: AudioNode[];
}

interface Loop {
  id: string;
  options: LoopOptions;
  /** Null until its file has loaded. */
  voice: Voice | null;
}

const REVERB_SEND = 0.1;
const PITCH_VARIATION = 0.03;
/** Pitched to match the radio tune, so never detuned. */
const FIXED_PITCH = new Set(['solved']);
/** Files with a one-off run-up before the loop (the kettle warming) are played from the top. */
const INTRO_SECONDS = 1;

/** Decoded audio is shared, so two scenes on a page decode it once. */
const decoded = new Map<string, Promise<AudioBuffer | null>>();

export class CabinAudio {
  private readonly base: string;
  private readonly ctx: AudioContext | null;
  private readonly master: GainNode | null = null;
  private readonly send: GainNode | null = null;
  private manifest: Record<string, SoundEntry> = {};
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly lastVariant = new Map<string, number>();
  private readonly loops = new Map<string, Loop>();
  private readonly voices = new Set<Voice>();
  private loading: Promise<void> | null = null;
  private awake = false;
  private active = true;
  private volume = 1;
  private disposed = false;

  /** @param assetBase URL of the folder that contains `sfx/`, such as `/assets`. */
  constructor(assetBase: string) {
    this.base = `${assetBase.replace(/\/+$/, '')}/sfx/`;
    this.ctx = createContext();
    if (!this.ctx) return;
    const ctx = this.ctx;

    // A safety net for coinciding hits; ordinary levels stay below it.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 14;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.15;
    limiter.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.connect(limiter);

    this.send = ctx.createGain();
    this.send.gain.value = REVERB_SEND;
    const room = ctx.createConvolver();
    room.buffer = roomImpulse(ctx);
    this.send.connect(room).connect(this.master);
  }

  /** Fetch and decode everything but `never`. Never rejects. Loops asked for earlier start as it finishes. */
  load(never: readonly string[] = []): Promise<void> {
    this.loading ??= this.loadAll(never);
    return this.loading;
  }

  /** Call from a click, tap or key press: browsers keep audio silent until then. */
  resume(): void {
    if (!this.ctx || this.disposed) return;
    this.awake = true;
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  setListener(position: THREE.Vector3, forward: THREE.Vector3): void {
    if (!this.ctx || this.disposed) return;
    const l = this.ctx.listener;
    // Looking straight up or down leaves no usable heading: keep the last one.
    const heading = Math.hypot(forward.x, forward.z) > 1e-3;
    if (l.positionX) {
      l.positionX.value = position.x;
      l.positionY.value = position.y;
      l.positionZ.value = position.z;
      if (!heading) return;
      l.forwardX.value = forward.x;
      l.forwardY.value = forward.y;
      l.forwardZ.value = forward.z;
    } else {
      // Firefox and older Safari
      l.setPosition(position.x, position.y, position.z);
      if (heading) l.setOrientation(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  play(id: string, options: PlayOptions = {}): void {
    // Before the first gesture time stands still, and everything would sound at once on waking.
    if (!this.ctx || this.disposed || !this.awake) return;
    const entry = this.manifest[id];
    const buffer = entry && this.pickVariant(id, entry);
    if (!entry || !buffer) return;
    const voice = this.createVoice(buffer, options.position);
    const vary = FIXED_PITCH.has(id) ? 0 : (Math.random() * 2 - 1) * PITCH_VARIATION;
    voice.source.playbackRate.value = (options.rate ?? 1) * (1 + vary);
    voice.level.gain.value = entry.gain * (options.gain ?? 1);
    voice.source.start();
  }

  /**
   * Start a loop under a name of your choosing. Calling again with the same key and id
   * only moves it or changes its gain; with another id it crossfades.
   */
  startLoop(key: string, id: string, options: LoopOptions = {}): void {
    if (!this.ctx || this.disposed) return;
    const current = this.loops.get(key);
    if (current && current.id === id) {
      current.options = { ...current.options, ...options };
      const { voice } = current;
      const entry = this.manifest[id];
      if (voice && entry) {
        this.ramp(voice.level.gain, entry.gain * (current.options.gain ?? 1), options.fade ?? 0.2);
        if (voice.panner && options.position) place(voice.panner, options.position);
      }
      return;
    }
    if (current) this.stopLoop(key, { fade: options.fade });
    const loop: Loop = { id, options: { ...options }, voice: null };
    this.loops.set(key, loop);
    this.beginLoop(loop);
  }

  stopLoop(key: string, options: { fade?: number | undefined } = {}): void {
    const loop = this.loops.get(key);
    this.loops.delete(key);
    if (!this.ctx || !loop?.voice) return;
    const fade = options.fade ?? 0.3;
    this.ramp(loop.voice.level.gain, 0, fade);
    loop.voice.source.stop(this.ctx.currentTime + fade + 0.05);
  }

  /** Fade the whole scene in or out, for when two of them share a page. */
  setActive(active: boolean): void {
    this.active = active;
    this.applyVolume();
  }

  /** Overall level, 0 to 1. Squared, because loudness is heard that way. */
  setVolume(volume: number): void {
    this.volume = volume * volume;
    this.applyVolume();
  }

  private applyVolume(): void {
    if (this.master && !this.disposed) this.ramp(this.master.gain, this.active ? this.volume : 0, 0.25);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loops.clear();
    for (const voice of [...this.voices]) {
      voice.source.onended = null;
      voice.source.stop();
      this.release(voice);
    }
    this.buffers.clear();
    void this.ctx?.close().catch(() => undefined);
  }

  // ---------------------------------------------------------------- internals

  private async loadAll(never: readonly string[]): Promise<void> {
    const { ctx } = this;
    if (!ctx) return;
    try {
      const response = await fetch(`${this.base}manifest.json`);
      if (!response.ok) return;
      this.manifest = (await response.json()) as Record<string, SoundEntry>;
    } catch {
      return;
    }
    await Promise.all(
      Object.entries(this.manifest).flatMap(([id, entry]) =>
        (never.includes(id) ? [] : entry.files).map(async (file) => {
          const buffer = await fetchBuffer(ctx, this.base + file);
          if (!buffer || this.disposed) return;
          this.buffers.set(file, buffer);
          for (const loop of this.loops.values()) if (loop.id === id) this.beginLoop(loop);
        }),
      ),
    );
  }

  private pickVariant(id: string, entry: SoundEntry): AudioBuffer | undefined {
    const ready = entry.files.flatMap((file) => this.buffers.get(file) ?? []);
    const last = this.lastVariant.get(id) ?? -1;
    let index = Math.floor(Math.random() * ready.length);
    if (index === last && ready.length > 1) {
      index = (index + 1 + Math.floor(Math.random() * (ready.length - 1))) % ready.length;
    }
    this.lastVariant.set(id, index);
    return ready[index];
  }

  private beginLoop(loop: Loop): void {
    const entry = this.manifest[loop.id];
    const file = entry?.files[0];
    const buffer = file === undefined ? undefined : this.buffers.get(file);
    if (loop.voice || !entry || !buffer) return;
    const voice = this.createVoice(buffer, loop.options.position);
    const start = entry.loopStart ?? 0;
    voice.source.loop = true;
    voice.source.loopStart = start;
    voice.source.loopEnd = entry.loopEnd ?? buffer.duration;
    voice.level.gain.value = 0;
    voice.source.start(0, start > INTRO_SECONDS ? 0 : start);
    this.ramp(voice.level.gain, entry.gain * (loop.options.gain ?? 1), loop.options.fade ?? 0.3);
    loop.voice = voice;
  }

  private createVoice(buffer: AudioBuffer, position: THREE.Vector3 | undefined): Voice {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const level = ctx.createGain();
    source.connect(level);
    let panner: PannerNode | null = null;
    if (position) {
      // In a room this small sound falls off less than outdoors, and never vanishes.
      panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.2;
      panner.rolloffFactor = 0.8;
      panner.maxDistance = 12;
      place(panner, position);
      level.connect(panner).connect(this.master!);
      // Sent before the panner: a room's echo is about as loud wherever you stand.
      level.connect(this.send!);
    } else {
      level.connect(this.master!);
    }
    const voice: Voice = { source, level, panner, nodes: panner ? [source, level, panner] : [source, level] };
    source.onended = () => this.release(voice);
    this.voices.add(voice);
    return voice;
  }

  private release(voice: Voice): void {
    for (const node of voice.nodes) node.disconnect();
    this.voices.delete(voice);
  }

  /** Linear ramp from wherever the parameter is now. */
  private ramp(param: AudioParam, to: number, seconds: number): void {
    const now = this.ctx!.currentTime;
    const from = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(from, now);
    param.linearRampToValueAtTime(to, now + Math.max(0.01, seconds));
  }
}

function createContext(): AudioContext | null {
  try {
    return new AudioContext({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
}

function place(panner: PannerNode, p: THREE.Vector3): void {
  panner.positionX.value = p.x;
  panner.positionY.value = p.y;
  panner.positionZ.value = p.z;
}

function fetchBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
  let pending = decoded.get(url);
  if (!pending) {
    pending = (async () => {
      try {
        const response = await fetch(url);
        if (response.ok) return await ctx.decodeAudioData(await response.arrayBuffer());
      } catch {
        // fall through: play without this file
      }
      decoded.delete(url);
      return null;
    })();
    decoded.set(url, pending);
  }
  return pending;
}

/** A furnished timber room: short, dark and slightly different in each ear. */
function roomImpulse(ctx: AudioContext): AudioBuffer {
  const seconds = 0.38;
  const length = Math.floor(seconds * ctx.sampleRate);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / ctx.sampleRate;
      // Highs die first, as in curtains and rugs.
      const damping = 0.55 - 0.4 * (t / seconds);
      smooth += damping * ((Math.random() * 2 - 1) - smooth);
      data[i] = smooth * Math.min(1, t / 0.006) * Math.exp((-6.9 * t) / seconds);
    }
  }
  return impulse;
}
