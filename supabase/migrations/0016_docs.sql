create table docs_publications (
 tenant_id text primary key references tenants(id),
 revision integer not null,
 document jsonb not null,
 updated_by text not null,
 updated_at timestamptz not null default now()
);
alter table docs_publications enable row level security;
revoke all on docs_publications from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname='anon') then
    revoke all on docs_publications from anon;
  end if;
  if exists (select 1 from pg_roles where rolname='authenticated') then
    revoke all on docs_publications from authenticated;
  end if;
end $$;
