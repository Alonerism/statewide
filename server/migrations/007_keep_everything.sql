-- Work on a repair that turned out not to be fixed, oldest first. The next worker's report used to replace it, with its cost.
alter table repairs add column earlier jsonb not null default '[]';
-- Who lived in the apartment when the repair was sent in. Someone else may live there by the time it is read.
alter table repairs add column tenant text not null default '';

-- Who lived in an apartment before.
create table past_tenants (
  id        bigint generated always as identity primary key,
  unit_id   text not null references units (id),
  name      text not null,
  phone     text not null default '',
  -- The day StateWide learned that they had left. From a file, the day it is about.
  until     date not null
);
create index past_tenants_unit on past_tenants (unit_id);

-- The worker a job link was made for. Once the job goes to someone else, the first worker's link stops.
alter table links add column worker text not null default '';
alter table links add column worker_phone text not null default '';

-- The day a file from Yardi is about, so an older one is noticed.
alter table imports add column as_of date;

-- Why the worker could not finish yet, such as a missing part or nobody home. Empty once that no longer holds.
alter table repairs add column stuck text not null default '';

-- One row for the whole office.
create table office (
  id            text primary key default 'office' check (id = 'office'),
  -- Whom a manager calls when something can't wait. Empty until the office fills it in.
  urgent_phone  text not null default ''
);
insert into office default values;
create trigger log_change after insert or update or delete on office for each row execute function log_change();
