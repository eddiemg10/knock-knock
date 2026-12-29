import { joinRoom } from 'trystero';
import type { Transport } from './transport';

/**
 * WebRTC between the two browsers. Trystero finds the other player through
 * several public Nostr relays at once (signalling only: they see encrypted
 * offers, never game data), then everything goes browser to browser.
 * No account, no server of ours, nothing that can send a bill.
 */
const APP_ID = 'eddiemg10/knock-knock';

/**
 * Optional TURN relay for the minority of network pairs that cannot connect
 * directly. Build-time variable holding a JSON array of RTCIceServer. It ends up
 * in public code, so only ever use a plan that cannot charge money.
 */
const turnConfig = import.meta.env.VITE_TURN ? JSON.parse(import.meta.env.VITE_TURN) : undefined;

/** Tests point this at a relay on localhost. */
const relayUrl = import.meta.env.VITE_RELAY_URL as string | undefined;

export function trysteroTransport(roomCode: string): Transport {
  const room = joinRoom(
    {
      appId: APP_ID,
      identity: 'none', // two tabs on one computer count as two players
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
        });
      }),
    sendStream: (stream, peer) =>
      void room.addStream(stream, { target: peer }).catch((error: unknown) => console.warn('voice failed', error)),
    onStream: (handler) => void room.onPeerStream((stream, { peerId }) => handler(stream, peerId), { replay: true }),
    close: () => void room.leave(),
  };
}
