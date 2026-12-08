import { describe, expect, it, vi } from 'vitest';
import { ERROR_CAP, describeError, reportErrors, roundVital } from './health';

describe('describeError', () => {
  it('keeps the class and the place, never the message', () => {
    const error = new TypeError('cannot read email of pablo@example.com');
    const out = describeError({ error, filename: 'https://gylio.app/assets/index-AbC123.js?x=1', lineno: 42 });
    expect(out).toEqual({ kind: 'TypeError', where: 'index-AbC123.js:42' });
    expect(JSON.stringify(out)).not.toContain('pablo');
  });

  it('falls back to Error for an odd class name and to "promise" for a rejection', () => {
    class $weird extends Error {}
    const error = Object.assign(new Error('x'), { name: 'bad name!' });
    expect(describeError({ error, filename: 'a.js', lineno: 1 }).kind).toBe('Error');
    expect(describeError({ reason: new $weird('x') })).toEqual({ kind: 'Error', where: 'promise' });
    expect(describeError({ reason: 'a string' })).toEqual({ kind: 'Error', where: 'promise' });
  });

  it('copes with a script error that hides its source', () => {
    expect(describeError({ filename: '', lineno: undefined })).toEqual({ kind: 'Error', where: 'unknown:0' });
  });
});

describe('roundVital', () => {
  it('keeps CLS to three decimals and the timings whole', () => {
    expect(roundVital('CLS', 0.123456)).toBe(0.123);
    expect(roundVital('LCP', 2345.67)).toBe(2346);
  });
});

describe('reportErrors', () => {
  const fire = (target: EventTarget, type: string, init: Record<string, unknown>) => target.dispatchEvent(Object.assign(new Event(type), init));

  it('sends each distinct place once and stops at the cap, so a loop cannot flood the queue', () => {
    const target = new EventTarget();
    const send = vi.fn();
    reportErrors(target as unknown as Window, send);
    for (let i = 0; i < 50; i += 1) fire(target, 'error', { error: new RangeError('x'), filename: 'a.js', lineno: 7 });
    expect(send).toHaveBeenCalledTimes(1);
    for (let line = 0; line < 20; line += 1) fire(target, 'error', { error: new Error('x'), filename: 'b.js', lineno: line });
    expect(send, `sent ${send.mock.calls.length}, cap ${ERROR_CAP}`).toHaveBeenCalledTimes(ERROR_CAP);
    expect(send).toHaveBeenCalledWith('client_error', { kind: 'RangeError', where: 'a.js:7' });
  });

  it('stops listening when cleaned up', () => {
    const target = new EventTarget();
    const send = vi.fn();
    reportErrors(target as unknown as Window, send)();
    fire(target, 'error', { error: new Error('x'), filename: 'a.js', lineno: 1 });
    expect(send).not.toHaveBeenCalled();
  });
});
