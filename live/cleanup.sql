-- Schedule hourly under the database owner. Expired keys are unreadable even before deletion.
delete from classroom.state where expires <= floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
