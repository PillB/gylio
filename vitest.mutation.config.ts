import { defineConfig } from 'vitest/config';
import base from './vitest.config';

/**
 * The tests Stryker runs (stryker.config.json): those of the modules it changes, and only those.
 *
 * Stryker's vitest runner runs test files in worker threads, where assigning process.env.TZ does not change the zone
 * Date uses. Tests that switch zones at run time (src/test/timeZone.ts, WelcomeBackBanner.test.tsx) therefore fail in
 * its first run although they pass under `npm test`, which gives each file its own process. So the date module
 * (src/core/utils/dateKey.ts), whose tests switch zones, is not mutated; the time-zone CI jobs cover it instead.
 * Keep this list in step with `mutate`.
 */
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/features/experiments/{analysis,experiments,readout}.test.ts',
      'src/core/sync/{policy,conflict}.test.ts',
      'src/core/utils/rewardLedger.test.ts',
      'src/features/budget/utils/*.test.ts',
      'src/features/calendar/utils/eventForm.test.ts',
    ],
  },
});
