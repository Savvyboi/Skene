-- Ensure non-superuser role exists and current_user (e.g. Neon neondb_owner) can SET LOCAL ROLE skene_app
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'skene_app') THEN
    CREATE ROLE skene_app NOLOGIN NOBYPASSRLS;
  END IF;
  EXECUTE format('GRANT skene_app TO %I', current_user);
END
$$;

GRANT USAGE ON SCHEMA public TO skene_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO skene_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO skene_app;

-- Enable and force Row-Level Security on all theatre-owned tables.
-- Tenant isolation is enforced on skene_app (used inside withTenantDb), while app_owner_policy
-- allows the connection owner (postgres / neondb_owner) to perform public storefront reads & seeding.
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'venues',
    'venue_seats',
    'productions',
    'performances',
    'group_reservations',
    'performance_seats',
    'catering_items',
    'season_pass_products',
    'patron_season_passes',
    'patrons',
    'orders',
    'order_items',
    'tickets',
    'payment_transactions',
    'email_campaigns',
    'post_show_surveys',
    'survey_responses',
    'donor_opportunities'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON %I', tbl);
    EXECUTE format('DROP POLICY IF EXISTS app_owner_policy ON %I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_isolation_policy ON %I FOR ALL TO skene_app USING (theatre_id = NULLIF(current_setting(''app.current_theatre_id'', true), '''')::uuid) WITH CHECK (theatre_id = NULLIF(current_setting(''app.current_theatre_id'', true), '''')::uuid)',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY app_owner_policy ON %I FOR ALL TO %I USING (true) WITH CHECK (true)',
      tbl,
      current_user
    );
  END LOOP;
END
$$;
