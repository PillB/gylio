/**
 * Longest text each form accepts. The same numbers as the Worker's record schema (worker/src/schemas.ts): a longer
 * value saves on the device but the server refuses it for good, so it never reaches the person's other devices.
 * The feedback numbers are where the Worker cuts a report off (worker/src/feedback.ts).
 * `fieldLimits.test.tsx` fails when either side changes without the other.
 */
export const FIELD_LIMITS = {
  title: 300,
  eventDescription: 2000,
  location: 200,
  name: 200,
  note: 500,
  intention: 500,
} as const;

export const FEEDBACK_LIMITS = {
  title: 140,
  description: 4000,
  stepsToReproduce: 4000,
  expected: 1000,
  actual: 1000,
} as const;
