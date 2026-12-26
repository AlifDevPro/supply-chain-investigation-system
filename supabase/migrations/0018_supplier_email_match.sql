-- Keep supplier contact matching tenant-scoped without retaining plaintext email addresses.
alter table suppliers add column email_hashes text[] not null default '{}';
create index suppliers_email_hashes_gin on suppliers using gin (email_hashes);
