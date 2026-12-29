/**
 * The smallest Nostr relay (NIP-01) that can introduce two players on localhost.
 * Like public relays it checks event ids and does not store ephemeral events
 * (kinds 20000-29999, which is all the game sends). It does not check signatures.
 */
import { createHash } from 'node:crypto';
import { WebSocketServer } from 'ws';

const isEphemeral = (kind) => kind >= 20000 && kind < 30000;

const eventId = (e) =>
  createHash('sha256')
    .update(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content]))
    .digest('hex');

function matches(filter, event) {
  if (filter.ids && !filter.ids.includes(event.id)) return false;
  if (filter.authors && !filter.authors.includes(event.pubkey)) return false;
  if (filter.kinds && !filter.kinds.includes(event.kind)) return false;
  if (filter.since !== undefined && event.created_at < filter.since) return false;
  if (filter.until !== undefined && event.created_at > filter.until) return false;
  return Object.entries(filter).every(
    ([key, wanted]) => !key.startsWith('#') || event.tags.some(([name, value]) => name === key.slice(1) && wanted.includes(value)),
  );
}

/** Port 0 picks a free one. */
export async function startRelay(port = 0) {
  const server = new WebSocketServer({ host: '127.0.0.1', port });
  await new Promise((resolve, reject) => server.once('listening', resolve).once('error', reject));
  const stored = [];
  const stats = { events: 0, rejected: 0 };

  server.on('connection', (socket) => {
    socket.subs = new Map();
    const reply = (...message) => socket.send(JSON.stringify(message));

    socket.on('message', (data) => {
      let type, args;
      try {
        [type, ...args] = JSON.parse(data);
      } catch {
        return reply('NOTICE', 'error: not a JSON array');
      }
      if (type === 'REQ') {
        const [id, ...filters] = args;
        socket.subs.set(id, filters);
        for (const event of stored) if (filters.some((f) => matches(f, event))) reply('EVENT', id, event);
        reply('EOSE', id);
      } else if (type === 'CLOSE') {
        socket.subs.delete(args[0]);
      } else if (type === 'EVENT') {
        const [event] = args;
        if (!event || !Array.isArray(event.tags) || eventId(event) !== event.id) {
          stats.rejected++;
          return reply('OK', event?.id ?? '', false, 'invalid: event id does not match');
        }
        stats.events++;
        if (!isEphemeral(event.kind)) stored.push(event);
        reply('OK', event.id, true, '');
        for (const client of server.clients) {
          if (client.readyState !== client.OPEN) continue;
          for (const [id, filters] of client.subs ?? [])
            if (filters.some((f) => matches(f, event))) client.send(JSON.stringify(['EVENT', id, event]));
        }
      } else reply('NOTICE', `error: unknown message type ${type}`);
    });
  });

  return {
    url: `ws://127.0.0.1:${server.address().port}`,
    stats,
    close() {
      for (const client of server.clients) client.terminate();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
