import { trackRoute } from './relay';

/**
 * Works out why two browsers that found each other could not connect, from the
 * addresses they offered. Both sides' public addresses pass through here anyway;
 * nothing is stored or sent, and only the verdict is shown.
 */
export type SameNetwork = 'same' | 'different' | 'unknown';

export interface Offered {
  /** Public addresses, as `4:<address>` or `6:<first 64 bits>`: one home shares either. */
  public: Set<string>;
  /** Candidate types seen: host, srflx (found by STUN), relay (from TURN), prflx. */
  types: Set<string>;
  /** Local addresses hidden behind a random `.local` name, which some routers don't pass on. */
  hidden: boolean;
}
export const nothingOffered = (): Offered => ({ public: new Set(), types: new Set(), hidden: false });

function publicKey(address: string): string | null {
  if (address.includes(':')) {
    const [head = '', tail] = address.toLowerCase().split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const all = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
    if (!/^[23]/.test(all[0] ?? '') || all[0]!.length !== 4) return null; // only 2000::/3 is public
    return `6:${all.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '')).join(':')}`;
  }
  const [a = NaN, b = NaN, , d] = address.split('.').map(Number);
  if (d === undefined) return null;
  const local = a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b < 128);
  return local ? null : `4:${address}`;
}

/** Reads one `candidate:` line, or a whole SDP with several. */
export function note(offered: Offered, text: string) {
  for (const [, address, type] of text.matchAll(/candidate:\S+ \d+ \S+ \d+ (\S+) \d+ typ (\w+)/g)) {
    offered.types.add(type!);
    if (address!.endsWith('.local')) offered.hidden = true;
    // A relay's address says nothing about where the player is.
    const key = type === 'relay' ? null : publicKey(address!);
    if (key) offered.public.add(key);
  }
}

export function compare(mine: Offered, theirs: Offered): SameNetwork {
  if ([...mine.public].some((key) => theirs.public.has(key))) return 'same';
  const families = (o: Offered) => new Set([...o.public].map((key) => key[0]));
  const both = [...families(mine)].some((family) => families(theirs).has(family));
  return both ? 'different' : 'unknown'; // an IPv4 and an IPv6 address can't be compared
}

/** Short, with no addresses in it, so it is safe to paste into a chat. */
export function describe(mine: Offered, theirs: Offered): string {
  const side = (o: Offered) => ([...o.types].sort().join('+') || 'nothing') + (o.hidden ? ' (local address hidden)' : '');
  return `network ${compare(mine, theirs)}; you offered ${side(mine)}; they offered ${side(theirs)}`;
}

/**
 * An RTCPeerConnection that keeps a note of what each side offered. `onOffered` runs once per
 * connection, when the other side first offers something; both objects keep filling after that.
 */
export function watchedPeerConnection(onOffered: (mine: Offered, theirs: Offered) => void): typeof RTCPeerConnection {
  return class extends RTCPeerConnection {
    #mine = nothingOffered();
    #theirs = nothingOffered();
    constructor(config?: RTCConfiguration) {
      super(config);
      trackRoute(this);
      this.addEventListener('icecandidate', ({ candidate }) => candidate && note(this.#mine, candidate.candidate));
    }
    #heard(text: string | undefined) {
      const first = !this.#theirs.types.size;
      if (text) note(this.#theirs, text);
      if (first && this.#theirs.types.size) onOffered(this.#mine, this.#theirs);
    }
    override setRemoteDescription(description: RTCSessionDescriptionInit) {
      this.#heard(description.sdp);
      return super.setRemoteDescription(description);
    }
    override addIceCandidate(candidate?: RTCIceCandidateInit | null) {
      this.#heard(candidate?.candidate);
      return super.addIceCandidate(candidate);
    }
  } as typeof RTCPeerConnection;
}
