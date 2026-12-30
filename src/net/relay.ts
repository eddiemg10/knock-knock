/**
 * Optional TURN relay, for pairs of networks that cannot connect directly. It is
 * used only when a direct path fails, and passes on encrypted data it can't read.
 * The login ends up in public code, so anyone could use up its allowance: only
 * ever use a plan with no card and no balance, which has nothing to charge.
 */
const { VITE_TURN_USERNAME: username, VITE_TURN_PASSWORD: credential, VITE_TURN_URLS } = import.meta.env;
const TURN_URLS: string =
  VITE_TURN_URLS ||
  // Metered. A trial account is told to use `global`; its free plan gets only `standard`. The browser uses
  // whichever answers. Port 443 over TLS gets through networks that allow only web traffic.
  ['global', 'standard'].flatMap((region) => [`turn:${region}.relay.metered.ca:80`, `turns:${region}.relay.metered.ca:443?transport=tcp`]).join();
export const relayServers = username && credential ? [{ urls: TURN_URLS.split(','), username, credential }] : undefined;

export type Verdict = 'works' | 'not set up' | 'refused' | 'no answer';

/** Asks the relay for an address, as a real connection would. Needs no second player. */
export async function tryRelay(timeout = 12_000): Promise<Verdict> {
  if (!relayServers) return 'not set up';
  const connection = new RTCPeerConnection({ iceServers: relayServers, iceTransportPolicy: 'relay' });
  let refused = false;
  try {
    return await new Promise<Verdict>((resolve, reject) => {
      const failed = () => resolve(refused ? 'refused' : 'no answer');
      setTimeout(failed, timeout);
      connection.onicecandidate = ({ candidate }) => {
        if (candidate?.candidate.includes(' typ relay')) resolve('works');
      };
      // 701 means it could not be reached. Any other number is the relay's own answer, such as 401 for a wrong login.
      connection.onicecandidateerror = ({ errorCode }) => void (refused ||= errorCode >= 400 && errorCode < 700);
      connection.onicegatheringstatechange = () => connection.iceGatheringState === 'complete' && failed();
      connection.createDataChannel('try');
      connection.setLocalDescription().catch(reject);
    });
  } finally {
    connection.close();
  }
}

export type Route = 'direct' | 'relayed';
const connected = new Set<RTCPeerConnection>();

/** Remembers a connection from the moment it works, for `routes`. */
export function trackRoute(connection: RTCPeerConnection) {
  connection.addEventListener('connectionstatechange', () => connection.connectionState === 'connected' && connected.add(connection));
}

/** Which pair of addresses a connection uses: relayed if either end is on a relay. */
export function routeIn(stats: Iterable<Record<string, unknown>>): Route | null {
  const all = new Map([...stats].map((entry) => [entry.id, entry]));
  const transport = [...all.values()].find((entry) => entry.type === 'transport' && entry.selectedCandidatePairId);
  // Firefox has no `selectedCandidatePairId`, but marks the pair itself.
  const pair = transport ? all.get(transport.selectedCandidatePairId) : [...all.values()].find((entry) => entry.type === 'candidate-pair' && entry.selected);
  if (!pair) return null;
  return [pair.localCandidateId, pair.remoteCandidateId].some((id) => all.get(id)?.candidateType === 'relay') ? 'relayed' : 'direct';
}

/** How this page is connected to each of the others right now. */
export async function routes(): Promise<Route[]> {
  for (const connection of connected) if (connection.connectionState === 'closed') connected.delete(connection);
  const working = [...connected].filter((connection) => connection.connectionState === 'connected');
  const found = await Promise.all(working.map(async (connection) => routeIn((await connection.getStats()).values())));
  return found.filter((route) => route !== null);
}
