import { store } from './ui/page';

/**
 * Typed where a room code or a name goes, this brings out the testing tools and "Just watch", for
 * this tab only. Not a secret, since anyone can read this file: it only keeps them out of the way
 * of people who came to play.
 */
const PASSWORD = 'spy101';
const KEY = 'admin';
let unlocked = store.get<boolean>(KEY) === true;

export const isAdmin = () => unlocked;

/** Unlocks on the password. Says whether this text was it. */
export function tryPassword(text: string) {
  if (text.trim().toLowerCase() !== PASSWORD) return false;
  unlocked = true;
  store.set(KEY, true);
  return true;
}

/** A testing switch in the address, such as `?skip`. For everyone else it is as if it were not there. */
export const adminParam = (name: string) => (unlocked ? new URLSearchParams(location.search).get(name) : null);

const RELAY_KEY = 'relay-only';
/** This tab connects through the TURN relay and nothing else, to test it without a difficult network. */
export const relayOnly = () => unlocked && store.get<boolean>(RELAY_KEY) === true;
export const setRelayOnly = (on: boolean) => store.set(RELAY_KEY, on);
