import { finished } from '../core/hints';
import { poseTrack } from '../core/pose';
import { spectatorSession, type Newcomer, type SpectatorEvents, type Status } from '../core/session';
import { ROLES, otherRole, type Role } from '../core/types';
import type { Transport } from '../net/transport';
import { createScene } from '../scene';
import type { Scene } from '../scene/api';
import { fullButton, toggleFull } from '../scene/fullscreen';
import { onSettings, settings, settingsPanel } from '../scene/settings';
import { onTouchChange, usingTouch } from '../scene/touch';
import { createSpeaker } from '../voice/speaker';
import { glow, leave, whisper } from './glow';
import { act, el, notice } from './page';

const ROOM: Record<Role, string> = { living: 'The living room', kitchen: 'The kitchen' };
const HELP_MS = 7000;

/**
 * The spectator's screen: both rooms through the players' own eyes, with both voices. Side by side
 * with a mouse; one at a time with fingers, where two rooms would be too small and too heavy.
 */
export function mountSpectator(parent: HTMLElement, onStatus: (status: Status) => void) {
  const views = el('div', { className: 'views' });
  const hud = el('div', { className: 'hud' });
  const help = whisper('cabin-help');
  const game = el('div', { className: 'game watching' }, views, hud, help.root);
  const say = notice(game);
  parent.append(game);

  const explain = (text: string) => {
    help.set(text);
    setTimeout(() => help.text === text && help.set(''), HELP_MS);
  };
  const box = settingsPanel({ watching: true });
  const full = fullButton(() => explain('To fill the screen on this phone, use Share, then “Add to Home Screen”.'));
  hud.append(el('div', { className: 'corner' }, full.button, box.button));
  game.append(box.panel);

  /** The one room on screen, or null for both. */
  let focus: Role | null = null;
  let playing = false;

  const makeView = (role: Role) => {
    const stage = el('div', { className: 'stage' });
    const name = el('p', { className: 'view-name' });
    const empty = el('p', { className: 'view-empty', hidden: true }, 'Nobody is here yet');
    const captions = el('div', { className: 'radio-captions' });
    const root = el('div', { className: 'view' }, stage, empty, name, captions);
    root.dataset.role = role;
    root.onclick = () => choose(usingTouch() ? otherRole(role) : focus === role ? null : role);
    views.append(root);
    const speaker = createSpeaker(settings.volume, () => undefined);
    return { root, stage, name, empty, captions, speaker, track: poseTrack(), scene: null as Scene | null };
  };
  const view: Record<Role, ReturnType<typeof makeView>> = { living: makeView('living'), kitchen: makeView('kitchen') };

  const draw = () => {
    if (usingTouch()) focus ??= 'living';
    views.dataset.focus = focus ?? 'both';
    for (const role of ROLES) view[role].scene?.show?.(focus === null || focus === role);
  };
  const choose = (next: Role | null) => {
    if (!playing) return;
    focus = next;
    help.set('');
    draw();
  };
  const offTouch = onTouchChange(draw);
  const offSettings = onSettings(() => ROLES.forEach((role) => view[role].speaker.setVolume(settings.volume)));
  // Browsers hold sound back until the page is touched.
  const wake = () => ROLES.forEach((role) => view[role].speaker.play());
  const onKey = (event: KeyboardEvent) => {
    wake();
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
    if (event.key === '1' || event.key === '2') {
      const role = event.key === '1' ? 'living' : 'kitchen';
      choose(focus === role ? null : role);
    } else if (event.key.toLowerCase() === 'f') void toggleFull();
    else if (event.key === 'Escape') box.close();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('pointerup', wake);
  draw();

  const messages: Partial<Record<Status, () => void>> = {
    waiting: () => say('Looking for the game'),
    asking: () => say("Waiting for them to let you in. They may be busy, so give them a moment."),
    'partner-left': () => say("The player who made the room lost connection. You'll be back as soon as they are."),
    watched: () => say('Someone is already watching this game.', act('Ask again', () => location.reload())),
    declined: () => say("They'd rather not have anyone watching right now.", act('Ask again', () => location.reload())),
    version: () => say('You and the players have different versions of the game. All of you, please reload.'),
  };

  let won = false;
  let called: Partial<Record<Role, string>> = {};
  const lost: Partial<Record<Role, boolean>> = {};
  const label = (role: Role) => {
    const who = called[role] ? `${ROOM[role]}, ${called[role]}` : ROOM[role];
    glow(view[role].name, lost[role] ? `${who}. Their voice isn't reaching you. Reloading this page may help.` : who, { keys: false });
  };
  const events: SpectatorEvents = {
    onStatus(status) {
      onStatus(status);
      const before = playing;
      playing = status === 'playing';
      if (!playing) return messages[status]?.();
      say();
      if (!before) explain(usingTouch() ? 'Tap to see the other room.' : 'Click a room to make it bigger, or press [1] or [2].');
    },
    onState(state, initial) {
      for (const role of ROLES) {
        const v = view[role];
        v.scene ??= createScene(v.stage, { role, onIntent: () => undefined, watching: { pose: () => v.track.at(performance.now()) } });
        v.scene.applyState(state, { initial });
      }
      if (initial) draw();
      else if (finished(state) && !won) explain('They did it. Happy birthday.');
      won = finished(state);
    },
    onCast(here, names) {
      called = names;
      for (const role of ROLES) {
        label(role);
        view[role].empty.hidden = here[role];
      }
    },
    onPose: (role, at, pose) => view[role].track.push(at, pose, performance.now()),
    onArm: (arm) => ROLES.forEach((role) => view[role].scene?.setArm?.(arm)),
    onSeen: (role, seen) => view[role].scene?.setSeen?.(seen),
    onVoice(role, stream) {
      view[role].speaker.setStream(stream);
      view[role].root.dataset.voice = String(stream !== null);
    },
    onVoiceLost(role, is) {
      lost[role] = is;
      label(role);
    },
    isSilent: (role) => view[role].speaker.isSilent(),
    onSaid(role, text) {
      const said = glow(el('p', { className: 'shaded' }), text, { keys: false });
      view[role].captions.append(said);
      setTimeout(() => leave(said), 9000 + text.length * 60);
    },
  };

  let session: { close(): void | Promise<void> } | null = null;
  window.addEventListener('pagehide', () => {
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('pointerup', wake);
    offTouch();
    offSettings();
    for (const role of ROLES) view[role].speaker.close();
    void session?.close();
  });
  return {
    say,
    disconnect: () => session?.close(),
    join: (transport: Transport, me: Newcomer) => void (session = spectatorSession(transport, me, events)),
  };
}
