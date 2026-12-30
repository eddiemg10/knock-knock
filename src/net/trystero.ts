import { joinRoom } from 'trystero';
import { relayOnly } from '../admin';
import { compare, describe, watchedPeerConnection, type Offered } from './diagnose';
import { relayServers } from './relay';
import type { Transport } from './transport';

/**
 * WebRTC between the two browsers. Trystero finds the other player through
 * several public Nostr relays at once (signalling only: they see encrypted
 * offers, never game data), then everything goes browser to browser.
 * No account, no server of ours, nothing that can send a bill.
 */
const APP_ID = 'eddiemg10/knock-knock';

/** Any number that Trystero's own channel, the first on the connection, will not get. */
const QUICK_ID = 77;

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
      ...(relayServers && { turnConfig: relayServers }),
      ...(relayOnly() && { rtcConfig: { iceTransportPolicy: 'relay' as const } }),
      ...(relayUrl && { relayConfig: { urls: [relayUrl] } }),
    },
    roomCode,
  );
  const channel = room.makeAction('msg');

  // Trystero has only one, reliable, channel. This second one drops what arrives late instead of
  // resending it. Both sides open it under the same number, so nothing has to be negotiated, and it
  // costs nothing until something is sent.
  const quick = new Map<string, RTCDataChannel>();
  const quickHandlers: ((numbers: Float32Array, peer: string) => void)[] = [];
  room.onPeerJoin(
    ({ peerId }) => {
      const connection = room.getPeers()[peerId]?.connection;
      if (!connection) return;
      try {
        const line = connection.createDataChannel('quick', { negotiated: true, id: QUICK_ID, ordered: false, maxRetransmits: 0 });
        line.binaryType = 'arraybuffer';
        line.onmessage = ({ data }) => {
          if (!(data instanceof ArrayBuffer) || data.byteLength % 4 || data.byteLength > 256) return;
          for (const handler of quickHandlers) handler(new Float32Array(data), peerId);
        };
        quick.set(peerId, line);
      } catch (error) {
        console.warn('no quick channel', error); // the game itself does not need it
      }
    },
    { replay: true },
  );
  room.onPeerLeave(({ peerId }) => quick.delete(peerId));

  return {
    self: async () => (await room.getSelf()).peerId,
    sendQuick(numbers, peer) {
      const line = quick.get(peer);
      if (line?.readyState !== 'open') return false;
      // On a line this full, a newer one is on its way soon anyway.
      if (line.bufferedAmount < 2048) line.send(numbers);
      return true;
    },
    onQuick: (handler) => void quickHandlers.push(handler),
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
          details: attempt && `${describe(...attempt)}; relay ${relayServers ? 'set up' : 'not set up'}${relayOnly() ? ' and forced' : ''}`,
        });
      }),
    sendStream: (stream, peer, passedOn = false) =>
      void room.addStream(stream, { target: peer, metadata: { passedOn } }).catch((error: unknown) => console.warn('voice failed', error)),
    stopStream: (stream, peer) => room.removeStream(stream, { target: peer }),
    onStream: (handler) => void room.onPeerStream((stream, { peerId, metadata }) => handler(stream, peerId, (metadata as { passedOn?: unknown } | undefined)?.passedOn === true), { replay: true }),
    close: () => room.leave(),
  };
}
