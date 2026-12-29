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
  let stream: MediaStream | null = null;

  const refresh = () => {
    const running = effect !== null && ctx?.state === 'running';
    element.muted = running;
    onEffect(running);
  };
  const unplug = () => {
    source?.disconnect();
    effect?.close();
    source = effect = null;
  };
  const plug = async (voice: MediaStream) => {
    try {
      if (!ctx) {
        ctx = new AudioContext({ latencyHint: 'interactive' });
        ctx.onstatechange = refresh;
        loudness = new GainNode(ctx, { gain: volume });
        loudness.connect(ctx.destination);
      }
      const noise = await loadEffects(ctx);
      if (stream !== voice) return; // replaced or closed while loading
      source = ctx.createMediaStreamSource(voice);
      effect = makeEffect(ctx, EFFECT, STRENGTH, true, noise);
      source.connect(effect.input);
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

  return {
    /** Browsers may refuse sound until the player taps, so call this on every tap as well. */
    play,
    setStream(next: MediaStream | null) {
      // Taken back a moment ago. It comes here again when it has a voice in it.
      if (next && !next.getAudioTracks().length) next = null;
      if (next === stream && next) return play();
      unplug();
      stream = next;
      element.srcObject = next;
      refresh();
      if (next) void plug(next).then(play);
      play();
    },
    setVolume(value: number) {
      volume = value;
      element.volume = value;
      if (loudness) loudness.gain.value = value;
    },
    close() {
      stream = null;
      unplug();
      element.srcObject = null;
      if (ctx) {
        ctx.onstatechange = null;
        void ctx.close();
      }
    },
  };
}
