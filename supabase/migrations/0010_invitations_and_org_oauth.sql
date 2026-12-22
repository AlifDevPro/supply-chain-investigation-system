-- Team invitations and per-organization OAuth apps. Additive: no existing rows are rewritten.

-- An invitation is a single-use link. Only the SHA-256 digest of the token is stored; the link is shown once.
create table invitations (
  tenant_id         text not null references tenants (id),
  id                text not null,
  role              text not null check (role in ('reviewer', 'procurement', 'manager')),
  email             text check (email is null or char_length(email) between 3 and 120),
  token_hash        text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  created_by        text not null,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null,
  accepted_at       timestamptz,
  accepted_user_id  text,
  revoked_at        timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, created_by) references users (tenant_id, id),
  check (expires_at > created_at),
  check (accepted_at is null or revoked_at is null)
);

create unique index invitations_token_hash_uidx on invitations (token_hash);
create index invitations_pending_idx on invitations (tenant_id, created_at desc)
  where accepted_at is null and revoked_at is null;

alter table invitations enable row level security;

-- An organization's own Google or Zoho OAuth app. The client secret is AES-256-GCM ciphertext produced by the
-- application (INTEGRATIONS_ENCRYPTION_KEY), bound to the organization and provider.
create table organization_oauth_clients (
  tenant_id          text not null references tenants (id),
  provider           text not null check (provider in ('gmail', 'zoho_inventory')),
  client_id          text not null check (char_length(client_id) between 10 and 200),
  secret_ciphertext  text not null check (char_length(secret_ciphertext) between 20 and 2000),
  key_version        integer not null default 1 check (key_version >= 1),
  updated_by         text not null,
  updated_at         timestamptz not null default now(),
  primary key (tenant_id, provider),
  foreign key (tenant_id, updated_by) references users (tenant_id, id)
);

alter table organization_oauth_clients enable row level security;

-- Which OAuth app a connection was authorized with, so token refresh keeps using the same one.
alter table integration_connections add column credential_source text not null default 'platform'
  check (credential_source in ('platform', 'organization'));

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on table invitations from %I', role_name);
      execute format('revoke all on table organization_oauth_clients from %I', role_name);
    end if;
  end loop;
end
$$;
