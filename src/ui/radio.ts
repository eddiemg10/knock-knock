import type { Session } from '../core/session';
import { SAY_MAX } from '../core/session';
import type { OpeningState, Role } from '../core/types';
import { openMicrophone } from '../net/microphone';
import { canTalk } from '../puzzles/opening';
import { onTouchChange, usingTouch } from '../scene/touch';
import { onSettings, settings } from '../scene/settings';

const CAPTION_MS = 9000;

/**
 * The walkie-talkie. Asks for the microphone when this player opens their tin,
 * and goes live when both tins are open. Anyone can type instead, so a player
 * without a microphone is never stuck.
 */
export function createRadio(root: HTMLElement, session: () => Session | null, solo: boolean) {
  const panel = Object.assign(document.createElement('div'), { className: 'radio', hidden: true });
  panel.setAttribute('role', 'status');
  const text = document.createElement('span');
  const mute = Object.assign(document.createElement('button'), { type: 'button', hidden: true });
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
  let muted = false;
  let closed = false;
  let quiet = 0;

  const show = (message: string, briefly = false) => {
    clearTimeout(quiet);
    text.textContent = message;
    if (briefly) quiet = window.setTimeout(() => (text.textContent = ''), CAPTION_MS);
  };
  const draw = () => {
    panel.hidden = !mine;
    mute.hidden = !mic || !linked;
    mute.textContent = `Microphone ${muted ? 'off' : 'on'}${usingTouch() ? '' : ' (M)'}`;
    type.hidden = !linked || solo || !usingTouch();
    retry.hidden = !problem;
    if (!mine) return;
    if (solo) return show(linked ? 'Both walkie-talkies work. With two players, your voices start here.' : 'Static. The other tin is still shut.', linked);
    if (asked && !mic && !problem) return show('Your browser is asking to use your microphone, so you can talk over the walkie-talkie.');
    if (open && !connected) return show('Static. The other player is not connected.');
    if (!linked) return show('Static. Nobody has picked up the other one yet.');
    if (problem) return show(`${problem === 'refused' ? 'The microphone is blocked.' : 'No microphone found.'} ${usingTouch() ? 'Tap Type to write' : 'Press Enter to type'} instead.`);
    show('The walkie-talkies work. Just talk.' + (usingTouch() ? '' : ' Enter types instead.'), true);
  };
  const ask = async () => {
    asked = true;
    problem = null;
    draw();
    const result = await openMicrophone();
    if (typeof result === 'string') problem = result;
    else if (closed) result.getTracks().forEach((track) => track.stop());
    else mic = result;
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
    connect();
    draw();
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

  const play = () => void (voice && speaker.paused && speaker.play().catch(() => undefined));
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
    heard: (words: string) => caption('Radio', words),
    close() {
      closed = true;
      mic?.getTracks().forEach((track) => track.stop());
      speaker.srcObject = null;
      offSettings();
      window.removeEventListener('keydown', onKey);
      offTouch();
      window.removeEventListener('pointerdown', play);
      window.removeEventListener('pointerup', play);
    },
  };
}
