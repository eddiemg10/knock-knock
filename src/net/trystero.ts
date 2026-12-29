import { joinRoom } from 'trystero';
import { compare, describe, watchedPeerConnection, type Offered } from './diagnose';
import type { Transport } from './transport';

/**
 * WebRTC between the two browsers. Trystero finds the other player through
 * several public Nostr relays at once (signalling only: they see encrypted
 * offers, never game data), then everything goes browser to browser.
 * No account, no server of ours, nothing that can send a bill.
 */
const APP_ID = 'eddiemg10/knock-knock';

/**
 * Optional TURN relay, for pairs of networks that cannot connect directly. It is
 * used only when a direct path fails, and passes on encrypted data it can't read.
 * The login ends up in public code, so anyone could use up its allowance: only
 * ever use a plan with no card and no balance, which has nothing to charge.
 */
const { VITE_TURN_USERNAME: username, VITE_TURN_PASSWORD: credential, VITE_TURN_URLS } = import.meta.env;
const TURN_URLS =
  VITE_TURN_URLS ||
  // Metered's free plan. Port 443 over TLS gets through networks that allow only web traffic.
  'turn:standard.relay.metered.ca:80,turn:standard.relay.metered.ca:80?transport=tcp,turn:standard.relay.metered.ca:443,turns:standard.relay.metered.ca:443?transport=tcp';
const turnConfig = username && credential ? [{ urls: TURN_URLS.split(','), username, credential }] : undefined;

/** Tests point this at a relay on localhost. */
const relayUrl = import.meta.env.VITE_RELAY_URL as string | undefined;

export function trysteroTransport(roomCode: string): Transport {
  /** The latest attempt. Read only when it fails, because addresses keep arriving until then. */
  let attempt: [mine: Offered, theirs: Offered] | undefined;
  const room = joinRoom(
    {
      appId: APP_ID,
      identity: 'none', // two tabs on one computer count as two players
      rtcPolyfill: watchedPeerConnection((mine, theirs) => void (attempt = [mine, theirs])),
      ...(turnConfig && { turnConfig }),
      ...(relayUrl && { relayConfig: { urls: [relayUrl] } }),
    },
    roomCode,
  );
  const channel = room.makeAction('msg');
  return {
    send(message, peer) {
      void Promise.resolve(channel.send(message as never, peer ? { target: peer } : undefined)).catch((error) =>
        console.warn('send failed', error),
      );
    },
    onMessage: (handler) => void channel.onMessage((data: unknown, { peerId }: { peerId: string }) => handler(data, peerId)),
    onJoin: (handler) => void room.onPeerJoin(({ peerId }) => handler(peerId), { replay: true }),
    onLeave: (handler) => void room.onPeerLeave(({ peerId }) => handler(peerId)),
    onError: (handler) =>
      void room.onError((error) => {
        const code = String(error.code);
        handler({
          kind: code === 'relay-failed' ? 'no-relay' : code === 'peer-connect-failed' ? 'no-route' : 'other',
          message: error.message,
          network: attempt && compare(...attempt),
          details: attempt && `${describe(...attempt)}; relay ${turnConfig ? 'set up' : 'not set up'}`,
        });
      }),
    sendStream: (stream, peer) =>
      void room.addStream(stream, { target: peer }).catch((error: unknown) => console.warn('voice failed', error)),
    onStream: (handler) => void room.onPeerStream((stream, { peerId }) => handler(stream, peerId), { replay: true }),
    close: () => room.leave(),
  };
}
