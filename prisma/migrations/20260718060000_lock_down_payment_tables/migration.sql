-- All point-payment access goes through authenticated Server Actions using the
-- server database role. The Supabase Data API roles must not bypass those
-- checks by reading or mutating the tables directly.
DO $$
DECLARE
  role_name TEXT;
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'store_products',
    'payment_qr_tokens',
    'payment_code_rate_limits',
    'point_purchases',
    'point_ledger_entries'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'REVOKE ALL PRIVILEGES ON TABLE %I FROM PUBLIC',
      table_name
    );

    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated']
    LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format(
          'REVOKE ALL PRIVILEGES ON TABLE %I FROM %I',
          table_name,
          role_name
        );
      END IF;
    END LOOP;
  END LOOP;
END
$$;
