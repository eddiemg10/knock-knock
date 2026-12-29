import type { SameNetwork } from './diagnose';

/** Moves JSON messages between browsers. Knows nothing about the game. */
export interface Transport {
  send(message: unknown, peer?: string): void;
  onMessage(handler: (message: unknown, peer: string) => void): void;
  onJoin(handler: (peer: string) => void): void;
  onLeave(handler: (peer: string) => void): void;
  onError(handler: (error: TransportError) => void): void;
  /** Live audio to one peer. Missing where there is no second person, as in solo play. */
  sendStream?(stream: MediaStream, peer: string): void;
  onStream?(handler: (stream: MediaStream, peer: string) => void): void;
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

/** Two connected ends in one page, for solo play and tests. Delivery is async, like the real thing. */
export function loopbackPair(): [Transport, Transport] {
  const make = (id: string) => {
    const handlers = { message: [] as ((m: unknown, p: string) => void)[], join: [] as ((p: string) => void)[], leave: [] as ((p: string) => void)[] };
    return { id, handlers, open: true };
  };
  const a = make('a');
  const b = make('b');
  const wire = (self: typeof a, other: typeof a): Transport => ({
    send(message) {
      const copy = JSON.stringify(message);
      queueMicrotask(() => {
        if (self.open && other.open) for (const h of other.handlers.message) h(JSON.parse(copy), self.id);
      });
    },
    onMessage: (h) => void self.handlers.message.push(h),
    onJoin: (h) => {
      self.handlers.join.push(h);
      queueMicrotask(() => self.open && other.open && h(other.id));
    },
    onLeave: (h) => void self.handlers.leave.push(h),
    onError: () => {},
    close() {
      if (!self.open) return;
      self.open = false;
      for (const h of other.handlers.leave) h(self.id);
    },
  });
  return [wire(a, b), wire(b, a)];
}
