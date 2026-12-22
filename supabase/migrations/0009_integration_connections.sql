-- Per-organization OAuth connections (Gmail, Zoho Inventory). Read-only access to the provider.
-- Tokens are stored only as AES-256-GCM ciphertext produced by the application (INTEGRATIONS_ENCRYPTION_KEY);
-- the database never sees plaintext tokens. Disconnecting erases the ciphertext and keeps the row for audit.

create table integration_connections (
  tenant_id          text not null references tenants (id),
  id                 text not null,
  provider           text not null check (provider in ('gmail', 'zoho_inventory')),
  account_label      text not null check (char_length(account_label) between 1 and 200),
  status             text not null check (status in ('active', 'error', 'revoked')),
  scopes             text[] not null default '{}',
  region             text check (region is null or region in ('com', 'eu', 'in', 'com.au', 'jp', 'ca', 'sa', 'uk')),
  settings           jsonb not null default '{}'::jsonb
                       check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 2048),
  token_ciphertext   text,
  key_version        integer not null default 1 check (key_version >= 1),
  token_expires_at   timestamptz,
  sync_cursor        text check (sync_cursor is null or char_length(sync_cursor) <= 200),
  last_sync_at       timestamptz,
  last_error_class   text check (last_error_class is null or last_error_class in (
    'validation_error', 'source_unavailable', 'timeout', 'authorization_denied', 'internal_error')),
  created_by         text not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  revoked_at         timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id),
  check (status <> 'revoked' or token_ciphertext is null)
);

-- One live connection per provider account in an organization. Revoked rows stay for history.
create unique index integration_connections_account_uidx
  on integration_connections (tenant_id, provider, account_label) where status <> 'revoked';
create index integration_connections_active_idx on integration_connections (status, provider) where status = 'active';

alter table integration_connections enable row level security;

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on table integration_connections from %I', role_name);
    end if;
  end loop;
end
$$;

-- Connector runs now also cover OAuth connections. Earlier connector ids stay valid for historical rows.
alter table connector_runs drop constraint connector_runs_connector_id_check;
alter table connector_runs add constraint connector_runs_connector_id_check
  check (connector_id in ('mailbox', 'erp_po', 'carrier', 'gmail', 'zoho_inventory'));
alter table connector_runs add column connection_id text;

-- Provenance for business records written by a connected source (null for seed data).
alter table suppliers add column source_system text check (source_system is null or char_length(source_system) <= 40);
alter table materials add column source_system text check (source_system is null or char_length(source_system) <= 40);
alter table locations add column source_system text check (source_system is null or char_length(source_system) <= 40);
alter table purchase_orders add column source_system text check (source_system is null or char_length(source_system) <= 40);
alter table purchase_order_lines add column source_system text check (source_system is null or char_length(source_system) <= 40);
alter table inventory_balances add column source_system text check (source_system is null or char_length(source_system) <= 40);
