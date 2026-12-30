import type { Session } from '../core/session';
import { SAY_MAX } from '../core/session';
import type { OpeningState, Role } from '../core/types';
import { openMicrophone } from '../net/microphone';
import { canTalk } from '../puzzles/opening';
import { onTouchChange, usingTouch } from '../scene/touch';
import { onSettings, settings } from '../scene/settings';
import { createSpeaker } from '../voice/speaker';
import { glow, leave, whisper } from './glow';

const CAPTION_MS = 9000;
const MUTED = 'muted';
const wasMuted = () => {
  try {
    return sessionStorage.getItem(MUTED) === 'true';
  } catch {
    return false;
  }
};
/** A walkie-talkie with sound waves that follow your voice, and a bar through it when muted. */
const MIC = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M6.5 7V2.8M5.5 7h7A1.5 1.5 0 0 1 14 8.5v11.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 4 20V8.5A1.5 1.5 0 0 1 5.5 7zM7 15h4M7 18h4"/>
  <circle cx="9" cy="11" r="1.3" fill="currentColor"/>
  <path class="wave one" d="M17 11.5a4 4 0 0 1 0 5"/><path class="wave two" d="M19.5 9a8 8 0 0 1 0 10"/>
  <path class="bar" pathLength="1" d="M2.5 3.5 20 21.5"/>
</svg>`;
const KEYBOARD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h17v11h-17zM7 10h.01M10.3 10h.01M13.7 10h.01M17 10h.01M8.5 14h7"/></svg>';

/**
 * The walkie-talkie. Asks for the microphone when this player opens their tin,
 * and goes live when both tins are open. Anyone can type instead, so a player
 * without a microphone is never stuck.
 */
export function createRadio(root: HTMLElement, hud: HTMLElement, session: () => Session | null, solo: boolean, onMuted: (muted: boolean) => void) {
  const line = whisper('radio');
  const panel = line.root;
  panel.hidden = true;
  panel.setAttribute('role', 'status');
  const mute = Object.assign(document.createElement('button'), { type: 'button', className: 'mic', hidden: true });
  mute.innerHTML = MIC; // our own drawing, never anyone's words
  const retry = Object.assign(document.createElement('button'), { type: 'button', className: 'act', textContent: 'Try the microphone again', hidden: true });
  const type = Object.assign(document.createElement('button'), { type: 'button', className: 'type', hidden: true });
  type.innerHTML = KEYBOARD;
  type.setAttribute('aria-label', 'Type');
  const form = Object.assign(document.createElement('form'), { className: 'radio-say', hidden: true });
  const input = Object.assign(document.createElement('input'), { className: 'line', maxLength: SAY_MAX, placeholder: 'Say something', autocomplete: 'off', enterKeyHint: 'send' });
  input.setAttribute('aria-label', 'Say something over the radio');
  form.append(input);
  const captions = Object.assign(document.createElement('div'), { className: 'radio-captions' });
  captions.setAttribute('aria-live', 'polite');
  panel.append(retry);
  hud.append(mute, type);
  root.append(captions, panel, form);

  const speaker = createSpeaker(settings.volume, (running) => void (root.dataset.voiceEffect = String(running)));
  const offSettings = onSettings(() => speaker.setVolume(settings.volume));

  let mic: MediaStream | null = null;
  let problem: 'refused' | 'missing' | null = null;
  let asked = false;
  let mine = false;
  let open = false;
  let connected = solo;
  /** Both tins are open and both players are here. */
  let linked = false;
  let muted = wasMuted(); // a reload must not switch a microphone back on
  let closed = false;
  let quiet = 0;

  const show = (message: string, briefly = false) => {
    clearTimeout(quiet);
    line.set(message);
    if (briefly) quiet = window.setTimeout(() => line.set(''), CAPTION_MS);
  };
  const draw = () => {
    panel.hidden = !mine || !connected; // the status bar already says the other player is missing
    mute.hidden = !mic || !linked;
    mute.classList.toggle('muted', muted);
    mute.setAttribute('aria-pressed', String(muted));
    mute.setAttribute('aria-label', muted ? 'Microphone off. Turn on' : 'Microphone on. Turn off');
    mute.title = usingTouch() ? '' : 'M';
    type.hidden = !linked || solo || !usingTouch();
    retry.hidden = !problem;
    if (!mine) return;
    if (solo) return show(linked ? 'Both walkie-talkies work. With two players, your voices start here.' : 'Static. The other tin is still shut.', true);
    if (asked && !mic && !problem) return show('Your browser is asking to use your microphone, so you can talk over the walkie-talkie.');
    if (!linked) return show('Static. Nobody has picked up the other one yet.', true);
    if (problem) return show(`${problem === 'refused' ? 'The microphone is blocked.' : 'No microphone found.'} ${usingTouch() ? 'Tap the keyboard to write' : 'Press [Enter] to type'} instead.`);
    if (muted) return show('');
    show('The walkie-talkies work. Just talk.' + (usingTouch() ? '' : ' [M] mutes, [Enter] types.'), true);
  };
  const ask = async () => {
    asked = true;
    problem = null;
    draw();
    const result = await openMicrophone();
    if (typeof result === 'string') problem = result;
    else if (closed) result.getTracks().forEach((track) => track.stop());
    else {
      mic = result;
      listen(result);
      onMuted(muted);
    }
    connect();
    draw();
  };
  /** Nothing leaves this browser until both tins are open. */
  const connect = () => {
    if (!mic || !linked) return;
    for (const track of mic.getAudioTracks()) track.enabled = !muted;
    session()?.setVoice(mic);
  };
  const toggleMute = () => {
    if (!mic || !linked) return;
    muted = !muted;
    try {
      sessionStorage.setItem(MUTED, String(muted));
    } catch {
      /* it just won't outlive a reload */
    }
    connect();
    draw();
    onMuted(muted);
  };

  // How loud this player is, so the button shows that the microphone really hears them.
  let meter: AudioContext | null = null;
  let frame = 0;
  const listen = (stream: MediaStream) => {
    try {
      meter = new AudioContext();
      const analyser = meter.createAnalyser();
      analyser.fftSize = 512;
      meter.createMediaStreamSource(stream).connect(analyser);
      const wave = new Float32Array(analyser.fftSize);
      let level = 0;
      let shown = '';
      const step = () => {
        frame = requestAnimationFrame(step);
        if (mute.hidden) return;
        analyser.getFloatTimeDomainData(wave);
        const now = muted ? 0 : Math.min(1, Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length) * 9);
        level = Math.max(now, level * 0.88);
        const text = level.toFixed(2);
        if (text !== shown) mute.style.setProperty('--level', (shown = text));
      };
      step();
    } catch {
      /* the lamp still shows on and off */
    }
  };
  mute.onclick = () => {
    toggleMute();
    mute.blur(); // so Enter types again instead of pressing this
  };
  type.onclick = () => {
    form.hidden = false;
    input.focus();
  };
  const offTouch = onTouchChange(draw);
  retry.onclick = () => void ask();

  const play = () => {
    if (meter?.state === 'suspended') void meter.resume().catch(() => undefined);
    speaker.play();
  };
  const caption = (who: string, words: string) => {
    const said = glow(document.createElement('p'), `${who}: ${words}`, { keys: false });
    said.classList.add('shaded');
    captions.append(said);
    while (captions.children.length > 4) captions.firstChild!.remove();
    setTimeout(() => leave(said), CAPTION_MS + words.length * 60);
  };
  const closeForm = () => {
    input.value = '';
    form.hidden = true;
    root.querySelector('canvas')?.focus();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    const sent = session()?.say(input.value);
    if (sent) caption('You', sent);
    else if (input.value.trim()) caption('Not sent', 'the other player is not connected');
    closeForm();
  };
  input.onblur = () => {
    form.hidden = true;
    window.scrollTo(0, 0); // iOS leaves the page where its keyboard pushed it
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.target === input) {
      if (event.key === 'Escape') closeForm();
      return;
    }
    if (event.target instanceof HTMLInputElement || !linked || solo || event.repeat) return;
    if (event.key.toLowerCase() === 'm') toggleMute();
    // Enter also closes a note that is being read; leave that alone.
    else if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement) && !root.querySelector('.cabin.reading')) {
      event.preventDefault();
      form.hidden = false;
      input.focus();
    }
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerdown', play);
  window.addEventListener('pointerup', play); // on a touch screen, only lifting counts as asking for sound

  return {
    apply(state: OpeningState, role: Role) {
      const nowMine = state.open[role];
      const nowOpen = canTalk(state);
      if (nowMine === mine && nowOpen === open) return;
      mine = nowMine;
      open = nowOpen;
      linked = open && connected;
      if (mine && !asked && !solo) {
        if (document.pointerLockElement) document.exitPointerLock(); // the browser's prompt needs the mouse
        void ask();
      }
      connect();
      draw();
    },
    setConnected(now: boolean) {
      if (now === connected || solo) return;
      connected = now;
      linked = open && connected;
      connect();
      draw();
    },
    setVoice(stream: MediaStream | null) {
      speaker.setStream(stream);
      root.dataset.voice = String(stream !== null);
    },
    toggleMute,
    heard: (words: string) => caption('Radio', words),
    close() {
      closed = true;
      mic?.getTracks().forEach((track) => track.stop());
      cancelAnimationFrame(frame);
      void meter?.close().catch(() => undefined);
      speaker.close();
      offSettings();
      window.removeEventListener('keydown', onKey);
      offTouch();
      window.removeEventListener('pointerdown', play);
      window.removeEventListener('pointerup', play);
    },
  };
}
