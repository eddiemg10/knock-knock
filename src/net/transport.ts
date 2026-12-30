import type { SameNetwork } from './diagnose';

/** Moves JSON messages between browsers. Knows nothing about the game. */
export interface Transport {
  /** This browser's id, as the others see it. */
  self(): Promise<string>;
  send(message: unknown, peer?: string): void;
  onMessage(handler: (message: unknown, peer: string) => void): void;
  /**
   * A few numbers that are worthless when late: they may be lost or arrive out of order, and are
   * never sent again, so they cannot hold up a message. False if there is no direct line to this peer.
   */
  sendQuick(numbers: Float32Array<ArrayBuffer>, peer: string): boolean;
  onQuick(handler: (numbers: Float32Array, peer: string) => void): void;
  onJoin(handler: (peer: string) => void): void;
  onLeave(handler: (peer: string) => void): void;
  onError(handler: (error: TransportError) => void): void;
  /**
   * Live audio to one peer. Missing where there is no second person, as in solo play.
   * `passedOn` tells them that it is somebody else's voice.
   */
  sendStream?(stream: MediaStream, peer: string, passedOn?: boolean): void;
  stopStream?(stream: MediaStream, peer: string): void;
  onStream?(handler: (stream: MediaStream, peer: string, passedOn: boolean) => void): void;
  /** Resolves once the room can be joined again. */
  close(): void | Promise<void>;
}

export interface TransportError {
  /** no-relay: could not reach any meeting point. no-route: found each other, could not connect. */
  kind: 'no-relay' | 'no-route' | 'other';
  message: string;
  /** no-route only: whether both players seem to be on one network, and a summary for a bug report. */
  network?: SameNetwork;
  details?: string;
}

/** A room inside one page, for solo play and tests. Delivery is async, like the real thing. */
export function loopbackRoom() {
  type End = {
    id: string;
    message: ((m: unknown, p: string) => void)[];
    quick: ((n: Float32Array, p: string) => void)[];
    join: ((p: string) => void)[];
    leave: ((p: string) => void)[];
    stream: ((s: MediaStream, p: string, passedOn: boolean) => void)[];
  };
  const ends = new Map<string, End>();
  /** Runs once both ends have had time to add their handlers, if both are still there. */
  const reach = (from: End, to: string, run: (end: End) => void) =>
    queueMicrotask(() => {
      const end = ends.get(to);
      if (end && ends.get(from.id) === from) run(end);
    });
  return {
    join(id: string): Transport {
      const me: End = { id, message: [], quick: [], join: [], leave: [], stream: [] };
      for (const other of ends.values())
        reach(me, other.id, (end) => {
          for (const h of end.join) h(id);
        });
      ends.set(id, me);
      return {
        self: () => Promise.resolve(id),
        send(message, peer) {
          const copy = JSON.stringify(message);
          for (const to of peer ? [peer] : [...ends.keys()].filter((x) => x !== id)) reach(me, to, (end) => end.message.forEach((h) => h(JSON.parse(copy), id)));
        },
        sendQuick(numbers, peer) {
          const copy = numbers.slice();
          reach(me, peer, (end) => end.quick.forEach((h) => h(copy, id)));
          return ends.has(peer);
        },
        onMessage: (h) => void me.message.push(h),
        onQuick: (h) => void me.quick.push(h),
        onJoin(h) {
          me.join.push(h);
          for (const other of ends.keys()) if (other !== id) reach(me, other, () => h(other));
        },
        onLeave: (h) => void me.leave.push(h),
        onError: () => {},
        sendStream: (stream, peer, passedOn = false) => reach(me, peer, (end) => end.stream.forEach((h) => h(stream, id, passedOn))),
        stopStream() {},
        onStream: (h) => void me.stream.push(h),
        close() {
          if (ends.get(id) !== me) return;
          ends.delete(id);
          for (const end of ends.values()) for (const h of end.leave) h(id);
        },
      };
    },
  };
}

/** Two connected ends in one page. */
export function loopbackPair(): [Transport, Transport] {
  const room = loopbackRoom();
  return [room.join('a'), room.join('b')];
}
