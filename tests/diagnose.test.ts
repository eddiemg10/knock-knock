import { expect, test } from 'vitest';
import { compare, describe, note, nothingOffered } from '../src/net/diagnose';

const line = (address: string, type: string) => `candidate:1 1 udp 2113937151 ${address} 50000 typ ${type} generation 0`;
const offered = (...candidates: [string, string][]) => {
  const all = nothingOffered();
  for (const [address, type] of candidates) note(all, line(address, type));
  return all;
};

test('one public address means one network', () => {
  const mine = offered(['3f1c.local', 'host'], ['203.0.113.7', 'srflx']);
  expect(compare(mine, offered(['203.0.113.7', 'srflx']))).toBe('same');
  expect(compare(mine, offered(['198.51.100.2', 'srflx']))).toBe('different');
});

test('devices in one home share the first half of an IPv6 address', () => {
  const mine = offered(['2001:db8:0:12:aaaa::1', 'host']);
  expect(compare(mine, offered(['2001:0db8:0000:0012:bbbb:1:2:3', 'srflx']))).toBe('same');
  expect(compare(mine, offered(['2001:db8:0:13::1', 'srflx']))).toBe('different');
});

test('private, carrier and relay addresses prove nothing', () => {
  const mine = offered(['192.168.1.5', 'host'], ['100.70.1.1', 'host'], ['fe80::1', 'host'], ['203.0.113.7', 'srflx']);
  expect(compare(mine, offered(['192.168.1.5', 'host'], ['100.70.1.1', 'host'], ['fe80::1', 'host']))).toBe('unknown');
  expect(compare(mine, offered(['203.0.113.7', 'relay']))).toBe('unknown');
  expect(compare(mine, offered(['2001:db8::1', 'srflx']))).toBe('unknown');
});

test('reads candidates out of a whole SDP, and the summary holds no addresses', () => {
  const all = nothingOffered();
  note(all, `v=0\r\na=${line('ab-12.local', 'host')}\r\na=${line('203.0.113.7', 'srflx')}\r\n`);
  expect([...all.types]).toEqual(['host', 'srflx']);
  expect(all.hidden).toBe(true);
  expect(describe(all, all)).not.toMatch(/203|local\b.*\.local/);
});
