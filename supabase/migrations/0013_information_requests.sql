-- Information requests: questions the platform asks its own team when a disruption report cannot be verified
-- (no purchase order, an order or material not found in the records, an unknown supplier, a missing quantity,
-- tentative wording). Questions come from rules (info-gaps.v1); AI may only reword them. Additive only.

create table information_requests (
  tenant_id         text not null references tenants (id),
  id                text not null,
  case_id           text,
  signal_id         text,
  status            text not null check (status in ('open', 'answered', 'closed')),
  questions         jsonb not null check (
    jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 6 and pg_column_size(questions) <= 8192),
  rule_version      text not null check (char_length(rule_version) <= 40),
  phrased_by        text not null check (phrased_by in ('rules', 'ollama', 'openai')),
  model             text check (model is null or char_length(model) <= 100),
  answer            jsonb check (answer is null or (jsonb_typeof(answer) = 'object' and pg_column_size(answer) <= 4096)),
  answered_by       text,
  answered_by_name  text check (answered_by_name is null or char_length(answered_by_name) <= 120),
  answered_at       timestamptz,
  answer_signal_id  text,
  result_case_id    text,
  closed_reason     text check (closed_reason is null or closed_reason in ('no_longer_needed', 'superseded')),
  created_at        timestamptz not null,
  updated_at        timestamptz not null,
  primary key (tenant_id, id),
  foreign key (tenant_id, case_id) references cases (tenant_id, id),
  foreign key (tenant_id, signal_id) references signals (tenant_id, id),
  foreign key (tenant_id, answered_by) references users (tenant_id, id),
  foreign key (tenant_id, answer_signal_id) references signals (tenant_id, id),
  foreign key (tenant_id, result_case_id) references cases (tenant_id, id),
  -- A request is about an open case, or about a held signal that has no case yet.
  check (num_nonnulls(case_id, signal_id) = 1),
  check ((status = 'answered') = (answer is not null and answered_by is not null and answered_at is not null)),
  check ((status = 'closed') = (closed_reason is not null))
);

-- At most one open request per target.
create unique index information_requests_open_case_idx on information_requests (tenant_id, case_id)
  where status = 'open' and case_id is not null;
create unique index information_requests_open_signal_idx on information_requests (tenant_id, signal_id)
  where status = 'open' and signal_id is not null;
create index information_requests_tenant_idx on information_requests (tenant_id, status, created_at desc);

alter table information_requests enable row level security;

-- A team answer is stored as a signal and linked to the case it answers.
alter table case_signals drop constraint case_signals_link_reason_check;
alter table case_signals add constraint case_signals_link_reason_check
  check (link_reason in ('origin', 'related_reference', 'operator_opened', 'information_answer'));

do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = role_name) then
      execute format('revoke all on table information_requests from %I', role_name);
    end if;
  end loop;
end
$$;
