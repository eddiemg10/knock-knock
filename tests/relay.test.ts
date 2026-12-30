import { expect, test } from 'vitest';
import { routeIn } from '../src/net/relay';

const stats = (mine: string, theirs: string, chosen: 'transport' | 'pair') => [
  { id: 'L', type: 'local-candidate', candidateType: mine },
  { id: 'R', type: 'remote-candidate', candidateType: theirs },
  { id: 'spare', type: 'local-candidate', candidateType: 'relay' },
  { id: 'P0', type: 'candidate-pair', localCandidateId: 'spare', remoteCandidateId: 'R' },
  { id: 'P', type: 'candidate-pair', localCandidateId: 'L', remoteCandidateId: 'R', ...(chosen === 'pair' && { selected: true }) },
  ...(chosen === 'transport' ? [{ id: 'T', type: 'transport', selectedCandidatePairId: 'P' }] : []),
];

test('a connection is relayed if either end is on a relay, whichever way the browser names the pair', () => {
  for (const chosen of ['transport', 'pair'] as const) {
    expect(routeIn(stats('host', 'prflx', chosen))).toBe('direct');
    expect(routeIn(stats('relay', 'srflx', chosen))).toBe('relayed');
    expect(routeIn(stats('host', 'relay', chosen))).toBe('relayed');
  }
  expect(routeIn([])).toBe(null);
});
