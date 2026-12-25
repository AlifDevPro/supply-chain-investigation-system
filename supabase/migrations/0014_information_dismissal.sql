-- A team member can mark a held message's information request as not supply-related. The request closes with
-- reason 'dismissed' and a review decision is recorded against the signal. Additive: existing rows satisfy it.

alter table information_requests drop constraint information_requests_closed_reason_check;
alter table information_requests add constraint information_requests_closed_reason_check
  check (closed_reason is null or closed_reason in ('no_longer_needed', 'superseded', 'dismissed'));
