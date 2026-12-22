-- Live data and organizations. Every self-service sign-up creates its own organization (tenant).
-- data_mode may now be 'live' (connected sources and platform output) or 'synthetic' (seed and test data).
-- Additive: no rows are rewritten and no existing data is deleted.

do $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
      from pg_constraint c
      join pg_namespace n on n.oid = c.connamespace
     where n.nspname = current_schema()
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) like '%data_mode%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I check (data_mode in (''live'', ''synthetic''))', r.tbl, r.conname);
  end loop;

  for r in
    select table_name
      from information_schema.columns
     where table_schema = current_schema() and column_name = 'data_mode'
  loop
    execute format('alter table %I alter column data_mode set default ''live''', r.table_name);
  end loop;
end
$$;

-- Organization profile on the tenant row.
alter table tenants add column slug text;
alter table tenants add column created_by_email text;
alter table tenants add constraint tenants_name_len check (char_length(name) between 1 and 120);
alter table tenants add constraint tenants_slug_shape check (slug is null or slug ~ '^[a-z0-9][a-z0-9-]{1,62}$');
create unique index tenants_slug_uidx on tenants (slug) where slug is not null;

-- A person signs in without choosing an organization, so an email (and a Google subject) maps to one account.
create unique index users_email_global_uidx on users (email);
create unique index users_google_sub_global_uidx on users (google_sub) where google_sub is not null;

-- Server-to-server keys (ingest API, MCP). Only a SHA-256 digest is stored; the tenant comes from the key row.
create table api_keys (
  tenant_id     text not null references tenants (id),
  id            text not null,
  kind          text not null check (kind in ('ingest', 'mcp')),
  label         text not null check (char_length(label) between 1 and 80),
  key_digest    text not null check (key_digest ~ '^[0-9a-f]{64}$'),
  created_by    text not null,
  created_at    timestamptz not null default now(),
  revoked_at    timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id)
);

create unique index api_keys_digest_uidx on api_keys (key_digest);

alter table api_keys enable row level security;

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on table api_keys from %I', role_name);
    end if;
  end loop;
end
$$;
