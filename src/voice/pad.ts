import './pad.css';
import { isAdmin } from '../admin';
import { openMicrophone } from '../net/microphone';
import { EFFECTS, STRENGTHS, loadEffects, makeEffect, type EffectId, type Strength, type VoiceEffect } from './effects';
import { loopback } from './loopback';

// A testing page: without the password, the way in is the start page.
if (isAdmin()) document.body.hidden = false;
else location.replace('./');

/**
 * A page for choosing how voices sound over the walkie-talkies. It is separate
 * from the game: it records a clip and loops it through the same effect code and
 * the same kind of WebRTC audio stream that the game would use.
 */
const MAX_SECONDS = 15;
/** Silence between repeats, long enough to hear the sound of the radio closing. */
const GAP_SECONDS = 1.6;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const recordButton = $<HTMLButtonElement>('record');
const playButton = $<HTMLButtonElement>('play');
const clicks = $<HTMLInputElement>('clicks');
const say = (text: string) => void ($('status').textContent = text);

let voice: EffectId | 'clean' = 'walkie';
let strength: Strength = 1;

let ctx: AudioContext | null = null;
let mic: MediaStream | null = null;
let recorder: MediaRecorder | null = null;
let stopTimer = 0;
let clip: AudioBuffer | null = null;
let playing: { clip: AudioBufferSourceNode; voice: AudioNode; close(): void } | null = null;
let effect: VoiceEffect | null = null;
let noise = false;
let busy = false;

function options(root: HTMLElement, name: string, list: { value: string; label: string; about?: string }[], start: string, pick: (value: string) => void) {
  for (const { value, label, about } of list) {
    const row = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name, value, checked: value === start });
    input.onchange = () => {
      pick(value);
      changed();
    };
    row.append(input, label);
    if (about) row.append(Object.assign(document.createElement('small'), { textContent: about }));
    root.append(row);
  }
}
options(
  $('effects'),
  'voice',
  [
    { value: 'clean', label: 'Plain call', about: 'No effect, to compare with' },
    ...Object.entries(EFFECTS).map(([value, { name, about }]) => ({ value, label: name, about })),
  ],
  voice,
  (value) => (voice = value as typeof voice),
);
options($('strength'), 'strength', STRENGTHS.map((label, i) => ({ value: String(i), label })), String(strength), (value) => (strength = Number(value) as Strength));
clicks.onchange = () => changed();

function changed() {
  $<HTMLFieldSetElement>('strength').disabled = clicks.disabled = !clip || voice === 'clean';
  const choice = $('choice');
  choice.hidden = !clip;
  choice.textContent =
    voice === 'clean' ? 'Your pick: Plain call' : `Your pick: ${EFFECTS[voice].name}, ${STRENGTHS[strength]!.toLowerCase()}, kssht ${clicks.checked ? 'on' : 'off'}`;
  if (playing) connectEffect();
  else if (clip) void play();
}

/** Swaps the effect while the clip keeps playing, with a short crossfade. */
function connectEffect() {
  if (!ctx || !playing) return;
  const now = ctx.currentTime;
  const old = effect;
  if (old) {
    old.output.gain.setValueAtTime(1, now);
    old.output.gain.linearRampToValueAtTime(0, now + 0.04);
    setTimeout(() => old.close(), 120);
  }
  if (voice === 'clean') {
    const plain = ctx.createGain();
    effect = { input: plain, output: plain, close: () => plain.disconnect() };
  } else {
    effect = makeEffect(ctx, voice, strength, clicks.checked, noise);
  }
  effect.output.gain.setValueAtTime(0, now);
  effect.output.gain.linearRampToValueAtTime(1, now + 0.04);
  playing.voice.connect(effect.input);
  effect.output.connect(ctx.destination);
}

async function play() {
  if (!ctx || !clip || playing || busy) return;
  busy = true;
  try {
    await ctx.resume();
    noise = await loadEffects(ctx);
    const source = new AudioBufferSourceNode(ctx, { buffer: clip, loop: true });
    source.start();
    const path = await loopback(ctx, source);
    playing = { clip: source, voice: path.voice, close: path.close };
    $('path').textContent =
      (path.live ? 'Playing over a WebRTC connection inside this page, like the game.' : 'The WebRTC test connection gave no sound here, so this plays directly. Please tell Claude.') +
      (noise ? '' : ' Hiss and clicks are not available in this browser.') +
      ' The microphone stays open, as in the game. Nothing leaves this device.';
    connectEffect();
    playButton.textContent = 'Stop';
    say('Pick a voice below. It changes while you listen.');
  } finally {
    busy = false;
  }
}

function stop() {
  effect?.close();
  effect = null;
  playing?.clip.stop();
  playing?.close();
  playing = null;
  playButton.textContent = 'Play';
}
playButton.onclick = () => {
  if (playing) {
    stop();
    say('Stopped.');
  } else void play();
};

recordButton.onclick = async () => {
  if (recorder?.state === 'recording') return recorder.stop();
  if (busy) return;
  busy = true;
  try {
    stop();
    if (!mic?.getAudioTracks().some((track) => track.readyState === 'live')) {
      say('Your browser is asking to use the microphone.');
      const result = await openMicrophone();
      if (typeof result === 'string') {
        return say(result === 'refused' ? 'The microphone is blocked. Allow it for this site in the browser’s settings, then try again.' : 'No microphone found.');
      }
      mic = result;
    }
    // Made after the microphone opens: iOS changes the audio hardware's settings at that point.
    ctx ??= new AudioContext({ latencyHint: 'interactive' });
    void ctx.resume();
    const parts: Blob[] = [];
    recorder = new MediaRecorder(mic);
    recorder.ondataavailable = ({ data }) => void parts.push(data);
    recorder.onstop = () => void recorded(new Blob(parts, { type: recorder!.mimeType }));
    recorder.start();
    stopTimer = window.setTimeout(() => recorder?.state === 'recording' && recorder.stop(), MAX_SECONDS * 1000);
    recordButton.textContent = 'Stop recording';
    recordButton.classList.add('on');
    playButton.disabled = true;
    say('Recording. Read the line above, then press Stop.');
  } catch (error) {
    console.error(error);
    say('Recording did not start in this browser. Please tell Claude which browser and device this is.');
  } finally {
    busy = false;
  }
};

async function recorded(blob: Blob) {
  clearTimeout(stopTimer);
  recordButton.textContent = 'Record again';
  recordButton.classList.remove('on', 'main');
  try {
    const sound = await ctx!.decodeAudioData(await blob.arrayBuffer());
    clip = ctx!.createBuffer(1, sound.length + Math.round(GAP_SECONDS * sound.sampleRate), sound.sampleRate);
    clip.copyToChannel(sound.getChannelData(0), 0);
  } catch (error) {
    console.error(error);
    playButton.disabled = !clip;
    return say('That recording could not be read. Please try again.');
  }
  playButton.disabled = false;
  $<HTMLFieldSetElement>('effects').disabled = false;
  changed(); // starts playing
}

window.addEventListener('pagehide', () => mic?.getTracks().forEach((track) => track.stop()));
