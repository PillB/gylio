import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decide } from './conflict';
import type { OutboxEntry, RemoteRecord } from './types';

const time = fc.integer({ min: 0, max: 2_000_000_000_000 });
const op = fc.constantFrom<'put' | 'delete'>('put', 'delete');

const localArb = fc.record({ op, localUpdatedAt: time }).map(
  ({ op: o, localUpdatedAt }): OutboxEntry => ({
    key: 'tasks:a', entity: 'tasks', id: 'a', op: o, data: o === 'put' ? { title: 'x' } : null, rev: 1, localUpdatedAt,
  }),
);
const remoteArb = fc.record({ updatedAt: time, deleted: fc.boolean() }).map(
  ({ updatedAt, deleted }): RemoteRecord => ({
    entity: 'tasks', id: 'a', updatedAt, version: 1, seq: 1, deleted, ...(deleted ? {} : { data: { title: 'y' } }),
  }),
);
const label = (l: OutboxEntry, r: RemoteRecord | null) => `local ${l.op}@${l.localUpdatedAt}, remote ${r ? `${r.deleted ? 'deleted' : 'live'}@${r.updatedAt}` : 'absent'}`;

// These pin the promise in conflict.ts: a person's edit is never thrown away silently, whatever the two clocks say.
describe('sync conflict rule', () => {
  it('an edit made here survives a delete made elsewhere', () =>
    fc.assert(fc.property(localArb.filter((l) => l.op === 'put'), remoteArb.filter((r) => r.deleted), (l, r) => {
      expect(decide(l, r), label(l, r)).toEqual({ action: 'keep-local' });
    })));

  it('a losing edit is always kept for the person, a losing delete has nothing to keep', () =>
    fc.assert(fc.property(localArb, remoteArb, (l, r) => {
      const d = decide(l, r);
      if (d.action === 'take-remote') expect(d.keepLoser, label(l, r)).toBe(l.op === 'put');
    })));

  it('the later change wins and a tie goes to this device', () =>
    fc.assert(fc.property(localArb, remoteArb.filter((r) => !r.deleted), (l, r) => {
      const expected = l.localUpdatedAt >= r.updatedAt ? 'keep-local' : 'take-remote';
      expect(decide(l, r).action, label(l, r)).toBe(expected);
    })));

  it('a tie on the clock goes to this device', () =>
    fc.assert(fc.property(localArb, (l) => {
      const r: RemoteRecord = { entity: 'tasks', id: 'a', updatedAt: l.localUpdatedAt, version: 1, seq: 1, deleted: false, data: {} };
      expect(decide(l, r).action, label(l, r)).toBe('keep-local');
    })));

  it('a record the server no longer has is recreated from an edit and stays gone after a delete', () =>
    fc.assert(fc.property(localArb, (l) => {
      expect(decide(l, null).action, label(l, null)).toBe(l.op === 'put' ? 'recreate' : 'both-gone');
    })));

  it('two deletes end as gone, whatever the clocks say', () =>
    fc.assert(fc.property(localArb.filter((l) => l.op === 'delete'), remoteArb.filter((r) => r.deleted), (l, r) => {
      expect(decide(l, r).action, label(l, r)).toBe('both-gone');
    })));
});
