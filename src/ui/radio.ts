import type { Session } from '../core/session';
import { SAY_MAX } from '../core/session';
import type { OpeningState, Role } from '../core/types';
import { openMicrophone } from '../net/microphone';
import { canTalk } from '../puzzles/opening';
import { onTouchChange, usingTouch } from '../scene/touch';
import { onSettings, settings } from '../scene/settings';

const CAPTION_MS = 9000;
const MUTED = 'muted';
const wasMuted = () => {
  try {
    return sessionStorage.getItem(MUTED) === 'true';
  } catch {
    return false;
  }
};
/** A walkie-talkie with a lamp, sound waves that follow your voice, and a bar through it when muted. */
const MIC = `<svg viewBox="0 0 48 48" aria-hidden="true">
  <path class="body" d="M16 14V5.5a1.5 1.5 0 0 1 3 0V14h11a3 3 0 0 1 3 3v24a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V17a3 3 0 0 1 3-3z"/>
  <path class="grille" d="M18 28h10M18 32.5h10M18 37h10"/>
  <circle class="lamp" cx="23" cy="21" r="3.4"/>
  <path class="wave one" d="M37 22a9 9 0 0 1 0 13"/><path class="wave two" d="M41 18a15 15 0 0 1 0 21"/>
  <path class="bar" d="M6 8 42 43"/>
</svg>`;

/**
 * The walkie-talkie. Asks for the microphone when this player opens their tin,
 * and goes live when both tins are open. Anyone can type instead, so a player
 * without a microphone is never stuck.
 */
export function createRadio(root: HTMLElement, session: () => Session | null, solo: boolean, onMuted: (muted: boolean) => void) {
  const panel = Object.assign(document.createElement('div'), { className: 'radio', hidden: true });
  panel.setAttribute('role', 'status');
  const text = document.createElement('span');
  const mute = Object.assign(document.createElement('button'), { type: 'button', className: 'mic', hidden: true });
  mute.innerHTML = MIC; // our own drawing, never anyone's words
  const retry = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Try the microphone again', hidden: true });
  const type = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Type', hidden: true });
  const form = Object.assign(document.createElement('form'), { className: 'radio-say', hidden: true });
  const input = Object.assign(document.createElement('input'), { maxLength: SAY_MAX, placeholder: 'Say something, then Enter', autocomplete: 'off', enterKeyHint: 'send' });
  input.setAttribute('aria-label', 'Say something over the radio');
  form.append(input);
  const captions = Object.assign(document.createElement('div'), { className: 'radio-captions' });
  captions.setAttribute('aria-live', 'polite');
  panel.append(text, mute, type, retry);
  root.append(captions, panel, form);

  const speaker = new Audio();
  speaker.autoplay = true;
  const setVolume = () => void (speaker.volume = settings.volume);
  setVolume();
  const offSettings = onSettings(setVolume);

  let mic: MediaStream | null = null;
  let problem: 'refused' | 'missing' | null = null;
  let asked = false;
  let mine = false;
  let open = false;
  let connected = solo;
  /** Both tins are open and both players are here. */
  let linked = false;
  let voice = false;
  let muted = wasMuted(); // a reload must not switch a microphone back on
  let closed = false;
  let quiet = 0;

  const show = (message: string, briefly = false) => {
    clearTimeout(quiet);
    text.textContent = message;
    if (briefly) quiet = window.setTimeout(() => (text.textContent = ''), CAPTION_MS);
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
    if (solo) return show(linked ? 'Both walkie-talkies work. With two players, your voices start here.' : 'Static. The other tin is still shut.', linked);
    if (asked && !mic && !problem) return show('Your browser is asking to use your microphone, so you can talk over the walkie-talkie.');
    if (!linked) return show('Static. Nobody has picked up the other one yet.');
    if (problem) return show(`${problem === 'refused' ? 'The microphone is blocked.' : 'No microphone found.'} ${usingTouch() ? 'Tap Type to write' : 'Press Enter to type'} instead.`);
    if (muted) return show('');
    show('The walkie-talkies work. Just talk.' + (usingTouch() ? '' : ' M mutes, Enter types.'), true);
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
      const step = () => {
        frame = requestAnimationFrame(step);
        if (mute.hidden) return;
        analyser.getFloatTimeDomainData(wave);
        const now = muted ? 0 : Math.min(1, Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length) * 9);
        level = Math.max(now, level * 0.88);
        mute.style.setProperty('--level', level.toFixed(2));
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
    if (voice && speaker.paused) void speaker.play().catch(() => undefined);
  };
  const caption = (who: string, words: string) => {
    const line = Object.assign(document.createElement('p'), { textContent: `${who}: ${words}` });
    captions.append(line);
    while (captions.children.length > 4) captions.firstChild!.remove();
    setTimeout(() => line.remove(), CAPTION_MS + words.length * 60);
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
      voice = stream !== null;
      speaker.srcObject = stream;
      root.dataset.voice = String(voice);
      play();
    },
    toggleMute,
    heard: (words: string) => caption('Radio', words),
    close() {
      closed = true;
      mic?.getTracks().forEach((track) => track.stop());
      cancelAnimationFrame(frame);
      void meter?.close().catch(() => undefined);
      speaker.srcObject = null;
      offSettings();
      window.removeEventListener('keydown', onKey);
      offTouch();
      window.removeEventListener('pointerdown', play);
      window.removeEventListener('pointerup', play);
    },
  };
}
