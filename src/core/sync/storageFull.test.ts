/**
 * A device whose storage lets sync down. First, storage that is full. The app database used to swallow the failed write and keep the row in memory, so
 * sync noted it as stored; after the next reload the row was gone and sync read that as the person deleting it,
 * and deleted it from the account and every other device. Runs the real app database, bridge and engine.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Bridge } from './bridge';
import { SyncEngine } from './engine';
import { MemoryStorage } from './memoryStorage';
import { FakeServer, FakeTime } from './testHarness';

const SECOND = 1000;
const KEY = 'gylio_sqlite';

/** One page load of the device: the database is read afresh from storage; what sync remembers carries over. */
const open = async (storage: MemoryStorage, server: FakeServer, time: FakeTime) => {
  vi.resetModules();
  const shim = await import('../device/localDatabase');
  const { createSqlStore: makeStore } = await import('./localStore');
  const store = makeStore(shim.openDatabase('test') as never);
  let engine: SyncEngine | null = null;
  const bridge = new Bridge({ store, storage, record: (c) => (engine as SyncEngine).recordChanges(c), restartPull: () => (engine as SyncEngine).restartPull(), announce: () => undefined, now: time.now });
  engine = new SyncEngine({
    storage,
    applier: bridge,
    transport: (request) => server.transport(request),
    getAuth: async () => ({ token: server.validToken, userId: 'user_a' }),
    clock: { now: time.now, random: () => 0.5 },
    timers: { set: time.set, clear: time.clear },
    beforePass: async () => {
      await bridge.scan();
    },
  });
  time.busy.push(() => engine!.isRunning());
  return { engine, store };
};

const fillStorage = () => {
  const real = Storage.prototype.setItem;
  return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
    if (key === KEY) throw new DOMException('full', 'QuotaExceededError');
    real.call(this, key, value);
  });
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('sync on a device whose storage is full', () => {
  it('never deletes from the account what it failed to save, and saves it once there is room', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const time = new FakeTime();
    const server = new FakeServer(time);
    const storage = new MemoryStorage();
    server.otherDeviceSets('tasks', 'from-phone', { title: 'Written on the phone', status: 'pending', subtasks: [] });

    const full = fillStorage();
    const first = await open(storage, server, time);
    await first.engine.start();
    await time.advance(10 * SECOND);
    full.mockRestore();
    first.engine.stop();

    // Reload: there is room again.
    const second = await open(storage, server, time);
    await second.engine.start();
    await time.advance(30 * SECOND);
    expect(server.requests((r) => r.method === 'DELETE')).toHaveLength(0);
    expect(server.records.get('tasks:from-phone')?.deleted).toBeFalsy();
    expect((await second.store.list('tasks')).map((row) => row.title)).toEqual(['Written on the phone']);
  });

  it('does not delete a task added while full, and takes the account\'s changes without a reload once there is room', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const server = new FakeServer(new FakeTime());
    const time = (server as unknown as { time: FakeTime }).time;
    const storage = new MemoryStorage();
    const first = await open(storage, server, time);
    await first.engine.start();
    await time.advance(10 * SECOND);

    const full = fillStorage();
    await first.store.apply([{ kind: 'insert', table: 'tasks', values: { title: 'Typed while full', status: 'pending', subtasks: '[]' } }]);
    server.otherDeviceSets('tasks', 'from-phone', { title: 'Written on the phone', status: 'pending', subtasks: [] });
    first.engine.kick('manual');
    await time.advance(30 * SECOND);
    expect(server.requests((r) => r.method === 'PUT' || r.method === 'DELETE')).toHaveLength(0);

    full.mockRestore();
    await time.advance(20 * 60 * SECOND);
    expect((await first.store.list('tasks')).map((row) => row.title).sort()).toEqual(['Typed while full', 'Written on the phone']);
    expect(server.requests((r) => r.method === 'DELETE')).toHaveLength(0);
    expect(server.requests((r) => r.method === 'PUT')).toHaveLength(1);
  });

  it.each([
    ['removed', () => localStorage.removeItem(KEY)],
    ['damaged', () => localStorage.setItem(KEY, '{broken')],
  ])('fetches a few rows again, not deletes them, when the database itself was %s', async (_what, lose) => {
    const time = new FakeTime();
    const server = new FakeServer(time);
    const storage = new MemoryStorage();
    server.otherDeviceSets('tasks', 'only-one', { title: 'Keep me', status: 'pending', subtasks: [] });
    const first = await open(storage, server, time);
    await first.engine.start();
    await time.advance(10 * SECOND);
    first.engine.stop();

    lose();
    const second = await open(storage, server, time);
    await second.engine.start();
    await time.advance(30 * SECOND);
    expect(server.requests((r) => r.method === 'DELETE')).toHaveLength(0);
    expect((await second.store.list('tasks')).map((row) => row.title)).toEqual(['Keep me']);
  });
});
