/**
 * A saved value that is valid JSON but the wrong shape left the whole app blank, on every screen, until the site's
 * data was cleared by hand.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { Events, track } from '../core/analytics';
import { readMeta } from '../features/recurring/recurringMeta';
import { backupsFor, BACKUP_KEY } from '../features/account/accountSync';

const DAMAGED = ['null', '{}', '"x"', '123', '[null]', '{"a":null}', '{'];

describe('damaged saved data', () => {
  beforeEach(() => localStorage.clear());

  it.each(DAMAGED)('an event is still recorded when the queue holds %s', (value) => {
    localStorage.setItem('analytics:queue', value);
    expect(() => track(Events.WIN_CARD_SHOWN, {})).not.toThrow();
    expect(JSON.parse(localStorage.getItem('analytics:queue') ?? '[]')).toHaveLength(1);
  });

  it.each(DAMAGED)('recurring details read as empty from %s', (value) => {
    localStorage.setItem('gylio:recurringMeta', value);
    expect(Object.values(readMeta()).every(Boolean)).toBe(true);
  });

  it.each(DAMAGED)('there is no earlier copy to restore in %s', (value) => {
    localStorage.setItem(BACKUP_KEY, value);
    expect(backupsFor(localStorage, 'user_a')).toEqual([]);
  });
});
