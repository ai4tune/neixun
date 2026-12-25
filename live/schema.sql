-- Run as the service's database owner, in a dedicated database.
create schema if not exists classroom;
revoke all on schema classroom from public;
create table if not exists classroom.state (
  k text primary key, v jsonb not null, expires bigint
);
create index if not exists state_expiry on classroom.state(expires) where expires is not null;
alter table classroom.state enable row level security;
revoke all on classroom.state from public;
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated','service_role'] loop
    if exists(select from pg_roles where rolname=r) then
      execute format('revoke all on schema classroom from %I',r);
      execute format('revoke all on classroom.state from %I',r);
    end if;
  end loop;
end $$;
