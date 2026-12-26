-- Existing immutable runs retain their original findings.
alter table investigation_runs add column decision_brief jsonb
  check (decision_brief is null or jsonb_typeof(decision_brief) = 'object');
