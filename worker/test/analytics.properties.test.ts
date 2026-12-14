import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_EVENTS, validateEvents } from '../src/analytics';

// Whatever a browser, a script or an attacker posts: the validator never throws, never stores more than it promises,
// and never lets through what the privacy rule forbids (names and keys are identifiers, values short and primitive).
const anything = fc.anything({ maxDepth: 3 });

describe('validateEvents on arbitrary bodies', () => {
  it('never throws and answers either events or an error', () =>
    fc.assert(
      fc.property(fc.record({ events: anything }), (body) => {
        const result = validateEvents(body as Record<string, unknown>, 1);
        expect('events' in result || 'error' in result).toBe(true);
      }),
    ));

  it('only stores identifiers and short primitive values', () =>
    fc.assert(
      fc.property(
        fc.array(fc.record({ id: anything, name: fc.oneof(fc.string(), fc.constant('task_done')), sessionId: fc.oneof(fc.string(), fc.constant('abc123')), props: fc.oneof(anything, fc.dictionary(fc.constantFrom('note', 'label', 'k1'), fc.string({ minLength: 90, maxLength: 400 }))) }), { maxLength: MAX_EVENTS }),
        (events) => {
          const result = validateEvents({ events }, 1);
          if (!('events' in result)) return;
          for (const stored of result.events) {
            expect(stored.name).toMatch(/^[a-z][a-z0-9_]{1,63}$/);
            expect(stored.sessionId).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
            expect(Object.keys(stored.props).length).toBeLessThanOrEqual(20);
            for (const [key, value] of Object.entries(stored.props)) {
              expect(key).toMatch(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/);
              expect(['string', 'number', 'boolean'], `${key}=${JSON.stringify(value)}`).toContain(typeof value);
              if (typeof value === 'string') expect(value.length).toBeLessThanOrEqual(100);
              if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
            }
          }
        },
      ),
    ));

  it('refuses more than the cap in one request', () =>
    fc.assert(fc.property(fc.integer({ min: MAX_EVENTS + 1, max: MAX_EVENTS + 40 }), (n) => {
      expect(validateEvents({ events: Array.from({ length: n }, () => ({})) }, 1)).toHaveProperty('error');
    })));
});
