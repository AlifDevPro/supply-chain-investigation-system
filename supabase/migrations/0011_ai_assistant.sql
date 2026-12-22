-- Ask AI assistant: a per-organization opt-in and an audit record of each question. Additive only.

-- No organization data is sent to the remote model unless enabled is true for that organization.
create table organization_ai_settings (
  tenant_id   text primary key references tenants (id),
  enabled     boolean not null default false,
  updated_by  text not null,
  updated_at  timestamptz not null default now(),
  foreign key (tenant_id, updated_by) references users (tenant_id, id)
);

alter table organization_ai_settings enable row level security;

-- One row per question. `result` holds the validated answer shown to the user (capped by the application);
-- provider keys and raw model output are never stored.
create table ai_queries (
  tenant_id      text not null references tenants (id),
  id             text not null,
  user_id        text not null,
  question       text not null check (char_length(question) between 1 and 500),
  status         text not null check (status in ('answered', 'failed')),
  failure_code   text check (failure_code is null or char_length(failure_code) <= 60),
  result         jsonb,
  tool_names     jsonb not null default '[]'::jsonb check (jsonb_typeof(tool_names) = 'array'),
  provider       text not null check (char_length(provider) <= 40),
  model          text not null check (char_length(model) <= 100),
  input_tokens   integer check (input_tokens is null or input_tokens >= 0),
  output_tokens  integer check (output_tokens is null or output_tokens >= 0),
  duration_ms    integer not null check (duration_ms >= 0),
  created_at     timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, user_id) references users (tenant_id, id),
  check ((status = 'answered') = (result is not null)),
  check (pg_column_size(result) is null or pg_column_size(result) <= 65536)
);

create index ai_queries_user_idx on ai_queries (tenant_id, user_id, created_at desc);
create index ai_queries_tenant_idx on ai_queries (tenant_id, created_at desc);

alter table ai_queries enable row level security;

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on table organization_ai_settings from %I', role_name);
      execute format('revoke all on table ai_queries from %I', role_name);
    end if;
  end loop;
end
$$;
