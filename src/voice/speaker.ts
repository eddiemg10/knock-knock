import { loadEffects, makeEffect, type EffectId, type Strength, type VoiceEffect } from './effects';

/** Eddie's choice on the test pad (voices.html): Field radio, Light, with the closing "kssht". */
const EFFECT: EffectId = 'military';
const STRENGTH: Strength = 0;

/**
 * Plays the other player's voice through the radio effect. Until the effect is
 * running, or where the browser cannot run it, the plain voice plays instead,
 * so players can always hear each other.
 */
export function createSpeaker(volume: number, onEffect: (running: boolean) => void) {
  // Also needed with the effect: Chrome gives Web Audio only silence for a
  // remote stream that no media element is playing.
  const element = new Audio();
  element.autoplay = true;
  element.volume = volume;

  let ctx: AudioContext | null = null;
  let loudness: GainNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let effect: VoiceEffect | null = null;
  let meter: AnalyserNode | null = null;
  let heard = false;
  let stream: MediaStream | null = null;
  /** The one being played. A stream keeps its identity when a voice is taken back and sent again, but the track is new. */
  let track: MediaStreamTrack | null = null;
  const liveTrack = (from: MediaStream | null) => from?.getAudioTracks().findLast((t) => t.readyState === 'live') ?? null;

  const refresh = () => {
    const running = effect !== null && ctx?.state === 'running';
    element.muted = running;
    onEffect(running);
  };
  const unplug = () => {
    source?.disconnect();
    effect?.close();
    source = effect = meter = null;
    heard = false;
  };
  const plug = async (voice: MediaStreamTrack) => {
    try {
      if (!ctx) {
        ctx = new AudioContext({ latencyHint: 'interactive' });
        ctx.onstatechange = refresh;
        loudness = new GainNode(ctx, { gain: volume });
        loudness.connect(ctx.destination);
      }
      const noise = await loadEffects(ctx);
      if (track !== voice) return; // replaced or closed while loading
      source = ctx.createMediaStreamSource(new MediaStream([voice]));
      effect = makeEffect(ctx, EFFECT, STRENGTH, true, noise);
      source.connect(effect.input);
      meter = ctx.createAnalyser();
      source.connect(meter);
      effect.output.connect(loudness!);
    } catch (error) {
      console.warn('No radio effect; playing the plain voice', error);
      unplug();
    }
    refresh();
  };
  const play = () => {
    if (!stream) return;
    if (element.paused) void element.play().catch(() => undefined);
    // Browsers hold sound back until a tap, and iOS also pauses it after a call or a lock screen.
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
  };

  const setStream = (next: MediaStream | null) => {
    const voice = liveTrack(next);
    if (next && next === stream && voice === track) return play();
    unplug();
    stream?.removeEventListener('addtrack', onTrack);
    stream = next;
    track = voice;
    next?.addEventListener('addtrack', onTrack);
    element.srcObject = next;
    refresh();
    if (voice) void plug(voice).then(play);
    play();
  };
  const onTrack = () => setStream(stream);

  return {
    /** Browsers may refuse sound until the player taps, so call this on every tap as well. */
    play,
    setStream,
    /** True while a voice is playing that has been nothing but silence each time this was asked. */
    isSilent() {
      if (heard || !meter || ctx?.state !== 'running') return false;
      const wave = new Float32Array(meter.fftSize);
      meter.getFloatTimeDomainData(wave);
      heard = wave.some((x) => Math.abs(x) > 0.0001);
      return !heard;
    },
    setVolume(value: number) {
      volume = value;
      element.volume = value;
      if (loudness) loudness.gain.value = value;
    },
    close() {
      stream?.removeEventListener('addtrack', onTrack);
      stream = track = null;
      unplug();
      element.srcObject = null;
      if (ctx) {
        ctx.onstatechange = null;
        void ctx.close();
      }
    },
  };
}
