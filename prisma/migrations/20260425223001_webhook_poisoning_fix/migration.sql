DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'i'
      AND n.nspname = 'public'
      AND c.relname = 'inbox_events_partner_provider_provider_event_id_key'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'i'
      AND n.nspname = 'public'
      AND c.relname = 'inbox_events_partner_id_provider_provider_event_id_key'
  ) THEN
    ALTER INDEX "inbox_events_partner_provider_provider_event_id_key"
      RENAME TO "inbox_events_partner_id_provider_provider_event_id_key";
  END IF;
END $$;
