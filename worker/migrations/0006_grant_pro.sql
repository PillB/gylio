-- A grant can also give Pro while it lasts, after PyArcana's gift and tester grants (workers/billing/src/grants.mjs).
-- pro = 1: the person it names has Pro until the grant ends or is revoked. pro = 0: sign-in only, as before.
ALTER TABLE access_grants ADD COLUMN pro INTEGER NOT NULL DEFAULT 0;

-- PyArcana's idempotency key: the console sends one per grant it means to make, so a double click or a retry after a
-- dropped connection makes one grant, not two. NULL for grants made before this column, and for callers without one.
ALTER TABLE access_grants ADD COLUMN requestId TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_access_request ON access_grants (createdBy, requestId) WHERE requestId IS NOT NULL;
