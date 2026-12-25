import { createExecutionContext, SELF, waitOnExecutionContext } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { importJWK, SignJWT } from 'jose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';
import { SyncEngine, type Auth } from '../../src/core/sync/engine';
import { MemoryStorage } from '../../src/core/sync/memoryStorage';
import { FakeApplier, FakeTime, last } from '../../src/core/sync/testHarness';
import { createFetchTransport } from '../../src/core/sync/transport';
import type { Transport } from '../../src/core/sync/types';

// The sync engine from the app, talking to the real Worker code (in the Workers runtime, with a real D1
// database), not to a stand-in. This is where "does the app recover from a 503" is checked for real:
// the 503s, headers and conflict answers below are produced by worker/src/index.ts.

const e = env as unknown as { TEST_PRIVATE_JWK: string; DB: D1Database };
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const signToken = async (sub: string, exp = '5m') =>
  new SignJWT({ azp: 'https://app.test' })
    .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
    .setSubject(sub)
    .setIssuer('https://clerk.test')
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(await importJWK(JSON.parse(e.TEST_PRIVATE_JWK), 'RS256'));

const envWithHolder = (value: string) => Object.create(env, { HOLDER_NAME: { value, enumerable: true } });

type Device = ReturnType<typeof device>;

/** One phone or laptop: its own storage and engine, the production transport, a hand-moved clock. */
const device = (
  sub: string,
  options: { time?: FakeTime; random?: () => number; tokenFor?: () => Promise<string>; viaFetch?: (req: Request) => Promise<Response>; wrap?: (t: Transport) => Transport } = {},
) => {
  const time = options.time ?? new FakeTime();
  const storage = new MemoryStorage();
  const applier = new FakeApplier();
  const sent: { method: string; path: string; status?: number }[] = [];
  const viaFetch = options.viaFetch ?? ((req: Request) => SELF.fetch(req));
  const fetchFn = (async (url: string, init: RequestInit) => {
    const res = await viaFetch(new Request(url, init));
    sent.push({ method: init.method ?? 'GET', path: new URL(url).pathname + new URL(url).search, status: res.status });
    return res;
  }) as unknown as typeof fetch;
  const base = createFetchTransport('https://api.test', fetchFn);
  const engine = new SyncEngine({
    storage,
    applier,
    transport: options.wrap ? options.wrap(base) : base,
    getAuth: async () => ({ token: await (options.tokenFor ?? (() => signToken(sub)))(), userId: sub }) as Auth,
    clock: { now: time.now, random: options.random ?? (() => 0.5) },
    timers: { set: time.set, clear: time.clear },
  });
  time.busy.push(() => engine.isRunning());
  return { time, storage, applier, engine, sent };
};

const change = (d: Device, entity: string, id: string, data: Record<string, unknown>, at?: number) =>
  d.engine.recordChange({ entity, id, op: 'put', data, localUpdatedAt: at ?? d.time.now() });

const seedUsage = (reads: number, writes = 0, requests = 0) =>
  e.DB.prepare(
    'INSERT INTO usage_day (day, reads, writes, requests) VALUES (?, ?, ?, ?) ON CONFLICT (day) DO UPDATE SET reads = excluded.reads, writes = excluded.writes, requests = excluded.requests',
  )
    .bind(new Date().toISOString().slice(0, 10), reads, writes, requests)
    .run();
const resetUsage = () => e.DB.exec('DELETE FROM usage_day');

// A failed test must not leave the Worker in shed mode for the tests after it.
afterEach(resetUsage);

const debt = { name: 'Visa', balance: 500, annualRate: 20, minPayment: 25, dueDay: 15 };

describe('the app syncing with the real Worker', () => {
  it('two devices of one person end up with the same data, for every kind of record', async () => {
    const time = new FakeTime();
    const phone = device('sync_person_1', { time });
    const laptop = device('sync_person_1', { time });
    await change(phone, 'tasks', 't1', { title: 'Call the bank', status: 'pending', subtasks: [{ label: 'find number', done: false }] });
    await change(phone, 'events', 'e1', { title: 'Dentist', startDate: '2026-11-02T10:00:00Z', endDate: '2026-11-02T11:00:00Z' });
    await change(phone, 'budgets', 'b1', { month: '2026-11', income: [{ name: 'Pay', amount: 1000 }], categories: [] });
    await change(phone, 'transactions', 'x1', { budgetMonth: '2026-11', amount: 12.5, categoryName: 'Food', isNeed: true, date: '2026-11-01T00:00:00Z' });
    await change(phone, 'debts', 'd1', debt);
    await time.advance(5 * SECOND);
    expect(phone.engine.snapshot()).toMatchObject({ pending: 0, refused: 0, state: { kind: 'idle' } });

    laptop.engine.kick('manual');
    await time.advance(5 * SECOND);
    const got = Object.fromEntries(laptop.applier.records.map((r) => [`${r.entity}:${r.id}`, r.data]));
    expect(Object.keys(got).sort()).toEqual(['budgets:b1', 'debts:d1', 'events:e1', 'tasks:t1', 'transactions:x1']);
    expect(got['debts:d1']).toMatchObject(debt);
    expect(got['tasks:t1']).toMatchObject({ title: 'Call the bank' });
  });

  it('twenty quick edits cost the Worker one request and a handful of rows', async () => {
    await resetUsage();
    const d = device('sync_person_2');
    for (let i = 0; i < 20; i += 1) {
      await change(d, 'tasks', 'edit', { title: `draft ${i}` });
      await d.time.advance(200);
    }
    await d.time.advance(5 * SECOND);
    expect(d.sent.filter((r) => r.method === 'PUT')).toHaveLength(1);
    const row = await e.DB.prepare('SELECT writes FROM usage_day').first<{ writes: number }>();
    expect(row!.writes).toBeLessThanOrEqual(5);
  });
});

describe('a 503 from the real Worker', () => {
  it('SYNC_PAUSED: waits on the server clock, keeps working locally, and catches up after recovery', async () => {
    await seedUsage(4_600_000);
    const d = device('shed_person_1');
    await change(d, 'tasks', 'a', { title: 'saved while paused' });
    await d.time.advance(5 * SECOND);

    const state = d.engine.snapshot().state;
    expect(state).toMatchObject({ kind: 'waiting', reason: 'paused' });
    const retryAt = (state as { retryAt: number }).retryAt;
    expect(retryAt - d.time.now()).toBeGreaterThanOrEqual(SECOND * 60);
    expect(retryAt - d.time.now()).toBeLessThanOrEqual(65 * MINUTE);
    expect(d.sent.map((r) => r.status)).toEqual([503]);

    for (let i = 0; i < 3; i += 1) {
      await change(d, 'tasks', `more${i}`, { title: `note ${i}` });
      await d.time.advance(5 * SECOND);
    }
    for (let i = 0; i < 10; i += 1) {
      await change(d, 'tasks', 'a', { title: `saved while paused, edit ${i}` });
      await d.time.advance(5 * SECOND);
    }
    expect(d.sent).toHaveLength(1);
    expect(d.engine.snapshot().pending).toBe(4);

    await resetUsage();
    await d.time.advance(retryAt - d.time.now() + 1);
    await d.time.advance(10 * SECOND);
    expect(d.engine.snapshot()).toMatchObject({ pending: 0, state: { kind: 'idle' } });
    const stored = await e.DB.prepare("SELECT COUNT(*) AS n FROM records r JOIN identities i ON i.userId = r.userId WHERE i.subject = 'shed_person_1'").first<{ n: number }>();
    expect(stored!.n).toBe(4);
  });

  it('a person pausing for a whole day costs about one request an hour, and a pull at the end shows nothing was lost', async () => {
    // The Worker answers "come back at 00:00 UTC, at most an hour from now" from its own clock, so near midnight it
    // rightly asks for sooner returns. Pin that clock to midday so the count below does not depend on when this runs.
    vi.useFakeTimers({ now: Date.UTC(2026, 9, 27, 12, 0, 0), toFake: ['Date'] });
    try {
      await seedUsage(4_600_000);
      await pauseForAWholeDay();
    } finally {
      vi.useRealTimers();
    }
  });

  async function pauseForAWholeDay() {
    const d = device('shed_person_2');
    await change(d, 'tasks', 'a', { title: 'x' });
    for (let hour = 0; hour < 24; hour += 1) {
      await d.time.advance(MINUTE * 60);
      await change(d, 'tasks', 'a', { title: `edit ${hour}` });
    }
    expect(d.sent.length).toBeLessThanOrEqual(30);
    expect(d.engine.snapshot().pending).toBe(1);
    await resetUsage();
    await d.time.advance(70 * MINUTE);
    expect(d.engine.snapshot().pending).toBe(0);
  }

  it('the warning level (70 percent) makes the app send less often but still send', async () => {
    await seedUsage(3_600_000);
    const d = device('warn_person');
    await change(d, 'tasks', 'a', { title: 'x' });
    await d.time.advance(5 * SECOND);
    expect(d.engine.snapshot()).toMatchObject({ economy: true, pending: 0 });
    const sentBefore = d.sent.length;
    await change(d, 'tasks', 'b', { title: 'y' });
    await d.time.advance(10 * SECOND);
    expect(d.sent.length).toBe(sentBefore);
    await d.time.advance(40 * SECOND);
    expect(d.engine.snapshot().pending).toBe(0);
  });

  it('SIGNUP_CLOSED: says so, keeps the data on the device, and tries again only hours later', async () => {
    const closed = async (req: Request) => {
      const ctx = createExecutionContext();
      const res = await worker.fetch(req, envWithHolder(''), ctx);
      await waitOnExecutionContext(ctx);
      return res;
    };
    const d = device('closed_person', { viaFetch: closed });
    await change(d, 'tasks', 'a', { title: 'x' });
    await d.time.advance(5 * SECOND);
    expect(d.engine.snapshot().state.kind).toBe('closed');
    expect(d.engine.snapshot().pending).toBe(1);
    await d.time.advance(5 * 60 * MINUTE);
    expect(d.sent).toHaveLength(1);
  });
});

describe('the network lying to the app', () => {
  it('a response lost after the Worker stored the change is retried and does not duplicate or conflict', async () => {
    let lose = true;
    const d = device('lost_person', {
      wrap: (base) => async (request) => {
        const response = await base(request);
        if (lose && request.method === 'PUT') {
          lose = false;
          throw new TypeError('Failed to fetch');
        }
        return response;
      },
    });
    await change(d, 'debts', 'd1', debt);
    await d.time.advance(5 * SECOND);
    expect(d.engine.snapshot().state).toMatchObject({ kind: 'waiting', reason: 'offline' });
    await d.time.advance(20 * MINUTE);
    expect(d.engine.snapshot()).toMatchObject({ pending: 0, refused: 0 });
    const row = await e.DB.prepare("SELECT r.version FROM records r JOIN identities i ON i.userId = r.userId WHERE i.subject = 'lost_person' AND r.id = 'd1'").first<{ version: number }>();
    expect(row!.version).toBe(1);
  });

  it('an expired sign-in token is replaced once and the change goes through', async () => {
    let calls = 0;
    const d = device('expired_person', { tokenFor: () => signToken('expired_person', calls++ === 0 ? '-1m' : '5m') });
    await change(d, 'tasks', 'a', { title: 'x' });
    await d.time.advance(5 * SECOND);
    expect(d.sent.map((r) => r.status).slice(0, 2)).toEqual([401, 201]);
    expect(d.engine.snapshot()).toMatchObject({ pending: 0, state: { kind: 'idle' } });
  });
});

describe('refusals and conflicts from the real Worker', () => {
  it('an invalid change is refused and kept; other changes still go; fixing it sends it', async () => {
    const d = device('refuse_person');
    await change(d, 'events', 'bad', { title: 'Backwards', startDate: '2026-11-02T11:00:00Z', endDate: '2026-11-02T10:00:00Z' });
    await change(d, 'tasks', 'good', { title: 'Fine' });
    await d.time.advance(5 * SECOND);
    expect(d.engine.snapshot()).toMatchObject({ pending: 0, refused: 1 });
    const refused = (await d.storage.listOutbox())[0];
    expect(refused.rejected?.code).toBe('VALIDATION_ERROR');
    await change(d, 'events', 'bad', { title: 'Fixed', startDate: '2026-11-02T10:00:00Z', endDate: '2026-11-02T11:00:00Z' });
    await d.time.advance(5 * SECOND);
    expect(d.engine.snapshot()).toMatchObject({ pending: 0, refused: 0 });
  });

  it('the per-person record limit refuses the extra record and keeps it on the device', async () => {
    const d = device('quota_person');
    for (let i = 0; i < 7; i += 1) await change(d, 'tasks', `q${i}`, { title: `t${i}` }, d.time.now() + i);
    await d.time.advance(5 * SECOND);
    expect(d.engine.snapshot()).toMatchObject({ pending: 0, refused: 2 });
    expect((await d.storage.listOutbox()).map((x) => x.rejected?.code)).toEqual(['QUOTA_EXCEEDED', 'QUOTA_EXCEEDED']);
  });

  it('the later of two edits wins, the earlier is kept for the person', async () => {
    const time = new FakeTime();
    const phone = device('conflict_person', { time });
    const laptop = device('conflict_person', { time });
    await change(phone, 'tasks', 'c1', { title: 'original' });
    await time.advance(5 * SECOND);
    laptop.engine.kick('manual');
    await time.advance(5 * SECOND);

    const early = time.now();
    await time.advance(MINUTE);
    await change(phone, 'tasks', 'c1', { title: 'phone, later' });
    await time.advance(5 * SECOND);
    await laptop.engine.recordChange({ entity: 'tasks', id: 'c1', op: 'put', data: { title: 'laptop, earlier' }, localUpdatedAt: early });
    await time.advance(5 * SECOND);

    expect(laptop.engine.snapshot()).toMatchObject({ pending: 0, kept: 1 });
    expect((await laptop.storage.listKept())[0].data).toEqual({ title: 'laptop, earlier' });
    expect(last(laptop.applier.records).data).toEqual({ title: 'phone, later' });
  });

  it('the real Worker refuses a stale queued delete and the engine retains the newer edit', async () => {
    const time = new FakeTime();
    const phone = device('stale_delete_person', { time });
    const laptop = device('stale_delete_person', { time });
    await change(phone, 'tasks', 'keep', { title: 'original' });
    await time.advance(5 * SECOND);
    laptop.engine.kick('manual');
    await time.advance(5 * SECOND);
    const early = time.now() - 60 * MINUTE;
    await change(phone, 'tasks', 'keep', { title: 'newer edit' });
    await time.advance(5 * SECOND);
    await laptop.engine.recordChange({ entity: 'tasks', id: 'keep', op: 'delete', data: null, localUpdatedAt: early });
    await time.advance(5 * SECOND);
    expect(laptop.sent.filter(r => r.method === 'DELETE')).toEqual([
      { method: 'DELETE', path: `/api/tasks/keep?baseVersion=1&editedAt=${early}`, status: 409 }
    ]);
    expect(last(laptop.applier.records).data).toMatchObject({ title: 'newer edit' });
    expect(laptop.engine.snapshot()).toMatchObject({ pending: 0, refused: 0 });
  });

  it('an edit made here survives a delete made on another device', async () => {
    const time = new FakeTime();
    const phone = device('resurrect_person', { time });
    const laptop = device('resurrect_person', { time });
    await change(phone, 'tasks', 'r1', { title: 'original' });
    await time.advance(5 * SECOND);
    laptop.engine.kick('manual');
    await time.advance(5 * SECOND);

    await phone.engine.recordChange({ entity: 'tasks', id: 'r1', op: 'delete', data: null, localUpdatedAt: time.now() });
    await time.advance(5 * SECOND);
    await change(laptop, 'tasks', 'r1', { title: 'edited after it was deleted elsewhere' });
    await time.advance(5 * SECOND);

    const row = await e.DB.prepare("SELECT r.deleted, r.data FROM records r JOIN identities i ON i.userId = r.userId WHERE i.subject = 'resurrect_person' AND r.id = 'r1'").first<{ deleted: number; data: string }>();
    expect(row!.deleted).toBe(0);
    expect(JSON.parse(row!.data)).toMatchObject({ title: 'edited after it was deleted elsewhere' });
    expect(laptop.engine.snapshot()).toMatchObject({ pending: 0, refused: 0 });
  });

  it('a record created and deleted before it ever left the device never reaches the Worker', async () => {
    const d = device('ghost_person');
    d.engine.setOnline(false);
    await change(d, 'tasks', 'oops', { title: 'typo' });
    await d.engine.recordChange({ entity: 'tasks', id: 'oops', op: 'delete', data: null, localUpdatedAt: d.time.now() });
    d.engine.setOnline(true);
    await d.time.advance(10 * SECOND);
    expect(d.sent.filter((r) => r.method !== 'GET')).toEqual([]);
  });
});

describe('which edit wins does not depend on which device reaches the Worker first', () => {
  for (const order of [[0, 1], [1, 0]]) {
    it(`two offline edits of one new record, devices sync ${order[0] === 0 ? 'earlier edit first' : 'later edit first'}: the later edit wins`, async () => {
      const time = new FakeTime();
      const sub = `edit_time_${order.join('')}`;
      const devices = [device(sub, { time }), device(sub, { time })];
      devices.forEach((d) => d.engine.setOnline(false));
      const base = time.now();
      await devices[0].engine.recordChange({ entity: 'tasks', id: 'a', op: 'put', data: { title: 'early' }, localUpdatedAt: base + 1000 });
      await devices[1].engine.recordChange({ entity: 'tasks', id: 'a', op: 'put', data: { title: 'late' }, localUpdatedAt: base + 9000 });
      await time.advance(HOUR); // both stayed offline for an hour, so arrival is long after both edits
      for (const i of order) {
        devices[i].engine.setOnline(true);
        await time.advance(10 * SECOND);
      }
      for (let r = 0; r < 2; r += 1) {
        devices.forEach((d) => d.engine.kick('manual'));
        await time.advance(10 * SECOND);
      }
      const row = await e.DB.prepare('SELECT r.data, r.editedAt FROM records r JOIN identities i ON i.userId = r.userId WHERE i.subject = ?').bind(sub).first<{ data: string; editedAt: number }>();
      expect(JSON.parse(row!.data)).toEqual({ title: 'late' });
      expect(row!.editedAt).toBe(base + 9000);
      const kept = (await Promise.all(devices.map((d) => d.storage.listKept()))).flat().map((k) => (k.data as { title: string }).title);
      // Arriving second, the earlier edit is a conflict loser and is kept for the person. Arriving first, it was saved
      // normally and then replaced by a later edit, as any edit is.
      expect(kept).toEqual(order[0] === 1 ? ['early'] : []);
    });
  }
});

describe('an equal-content edit made later still counts as the newest edit', () => {
  it('A at 1, B at 2, A at 3 arriving as 1, 3, 2 ends as A (review finding)', async () => {
    const time = new FakeTime();
    const sub = 'equal_content_person';
    const devices = [device(sub, { time }), device(sub, { time }), device(sub, { time })];
    devices.forEach((d) => d.engine.setOnline(false));
    const base = time.now();
    const edits: Array<[number, string, number]> = [[0, 'A', 1000], [1, 'B', 2000], [2, 'A', 3000]];
    for (const [i, title, at] of edits) await devices[i].engine.recordChange({ entity: 'tasks', id: 'x', op: 'put', data: { title }, localUpdatedAt: base + at });
    await time.advance(HOUR);
    for (const i of [0, 2, 1]) {
      devices[i].engine.setOnline(true);
      await time.advance(10 * SECOND);
    }
    for (let r = 0; r < 3; r += 1) {
      devices.forEach((d) => d.engine.kick('manual'));
      await time.advance(10 * SECOND);
    }
    const row = await e.DB.prepare('SELECT r.data, r.editedAt FROM records r JOIN identities i ON i.userId = r.userId WHERE i.subject = ?').bind(sub).first<{ data: string; editedAt: number }>();
    expect(JSON.parse(row!.data)).toEqual({ title: 'A' });
    expect(row!.editedAt).toBe(base + 3000);
  });
});

describe('separation from other people, seen from the client', () => {
  it('another person on another device never receives this one’s data', async () => {
    const time = new FakeTime();
    const a = device('person_a_sync', { time });
    const b = device('person_b_sync', { time });
    await change(a, 'debts', 'secret', debt);
    await time.advance(5 * SECOND);
    b.engine.kick('manual');
    await time.advance(5 * SECOND);
    expect(b.applier.records).toEqual([]);
  });
});

// Loss check, end to end. The same edits arriving in a different order can leave a different winner on the Worker
// (the Worker used to decide by arrival, see the ledger entry of 2026-12-25; it now compares edit times). Checked here:
// the newest edit of every record is on the Worker and never lost, and nothing is left pending or refused.
describe('the newest edit is never silently lost, whatever the order of arrival', () => {
  type Op = { device: number; id: string; at: number; title: string };

  const script = (seed: number): Op[] => {
    let s = seed >>> 0;
    const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const ids = ['a', 'b', 'c', 'd'];
    return Array.from({ length: 14 }, (_, i) => ({ device: Math.floor(next() * 3), id: ids[Math.floor(next() * ids.length)], at: i * 1000, title: `edit ${i}` }));
  };

  const run = async (sub: string, ops: Op[], online: 'all along' | 'in order' | 'reversed') => {
    const time = new FakeTime();
    const start = time.now();
    const devices = [device(sub, { time }), device(sub, { time }), device(sub, { time })];
    if (online !== 'all along') devices.forEach((d) => d.engine.setOnline(false));
    for (const op of ops) {
      await devices[op.device].engine.recordChange({ entity: 'tasks', id: op.id, op: 'put', data: { title: op.title }, localUpdatedAt: start + op.at });
      if (online === 'all along') {
        await time.advance(1000);
        devices.forEach((x) => x.engine.kick('manual'));
      }
    }
    if (online !== 'all along') {
      for (const i of online === 'in order' ? [0, 1, 2] : [2, 1, 0]) {
        devices[i].engine.setOnline(true);
        await time.advance(10 * SECOND);
      }
    }
    for (let round = 0; round < 3; round += 1) {
      devices.forEach((x) => x.engine.kick('manual'));
      await time.advance(10 * SECOND);
    }
    const rows = await e.DB.prepare('SELECT r.id, r.data FROM records r JOIN identities i ON i.userId = r.userId WHERE i.subject = ? AND r.deleted = 0').bind(sub).all<{ id: string; data: string }>();
    const server = new Map(rows.results.map((r) => [r.id, (JSON.parse(r.data) as { title: string }).title]));
    const kept = new Set<string>();
    for (const d of devices) for (const k of await d.storage.listKept()) kept.add(`${k.id}:${(k.data as { title: string }).title}`);
    return { server, kept, snapshots: devices.map((d) => d.engine.snapshot()) };
  };

  for (const seed of [1, 2, 3, 4, 5]) {
    for (const online of ['all along', 'in order', 'reversed'] as const) {
      it(`script ${seed}, devices online ${online}: nothing pending or refused, newest edit of each record held or kept`, async () => {
        const ops = script(seed);
        const r = await run(`loss_${seed}_${online.replace(/ /g, '_')}`, ops, online);
        r.snapshots.forEach((s) => expect(s).toMatchObject({ pending: 0, refused: 0 }));
        for (const id of new Set(ops.map((o) => o.id))) {
          const newest = ops.filter((o) => o.id === id).sort((a, b) => b.at - a.at)[0];
          const safe = r.server.get(id) === newest.title || r.kept.has(`${id}:${newest.title}`);
          expect(safe, `record ${id}: newest edit "${newest.title}" is neither on the Worker ("${r.server.get(id)}") nor kept`).toBe(true);
          expect(r.server.get(id), `record ${id}: the newest edit should be the one on the Worker, whatever the order of arrival`).toBe(newest.title);
        }
      });
    }
  }
});
