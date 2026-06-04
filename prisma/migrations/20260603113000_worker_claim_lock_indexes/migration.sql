CREATE INDEX IF NOT EXISTS "outbox_events_status_locked_at_idx"
ON "outbox_events" ("status", "locked_at");

CREATE INDEX IF NOT EXISTS "inbox_events_status_locked_at_idx"
ON "inbox_events" ("status", "locked_at");

CREATE INDEX IF NOT EXISTS "inbox_events_status_next_attempt_at_updated_at_created_at_idx"
ON "inbox_events" ("status", "next_attempt_at", "updated_at", "created_at");
