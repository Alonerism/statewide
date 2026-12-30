-- StateWide's tables. Plain Postgres 14 or newer: no extensions and no superuser rights needed.
-- Ids are made by the app, so a request saved twice on a bad connection is stored once.

create table buildings (
  id          text primary key,
  code        text not null default '',
  -- The property code in Yardi, for matching a later import.
  yardi_code  text unique,
  name        text not null,
  address     text not null default '',
  notes       text not null default '',
  color       integer not null default 0,
  created_at  timestamptz not null default now()
);

create table units (
  id             text primary key,
  building_id    text not null references buildings (id),
  label          text not null,
  yardi_code     text,
  tenant         text not null default '',
  phone          text not null default '',
  notes          text not null default '',
  rent           numeric(10, 2) check (rent >= 0),
  lease_ends_on  date,
  -- Taken off the building, but kept because old records may point here.
  removed_at     timestamptz,
  created_at     timestamptz not null default now(),
  unique (building_id, label),
  unique (building_id, yardi_code),
  unique (building_id, id)
);

create table users (
  id             text primary key,
  name           text not null,
  email          text not null,
  role           text not null check (role in ('office', 'manager')),
  -- Empty until the person opens their link and picks a password.
  password_hash  text,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);
create unique index users_email on users (lower(email));

create table user_buildings (
  user_id      text not null references users (id) on delete cascade,
  building_id  text not null references buildings (id) on delete cascade,
  primary key (user_id, building_id)
);

-- Only fingerprints of the secrets are stored, so a copy of the database can't be used to sign in.
create table sessions (
  token_hash  bytea primary key,
  user_id     text not null references users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);
create index sessions_user on sessions (user_id);

create table password_links (
  token_hash  bytea primary key,
  user_id     text not null unique references users (id) on delete cascade,
  expires_at  timestamptz not null
);

create sequence repair_number start 1001;

create table repairs (
  id              text primary key,
  number          integer not null unique default nextval('repair_number'),
  building_id     text not null references buildings (id),
  -- Empty means the whole building. The pair below keeps a repair and its apartment in the same building.
  unit_id         text,
  title           text not null,
  details         text not null default '',
  urgent          boolean not null default false,
  status          text not null default 'new' check (status in ('new', 'scheduled', 'review', 'done')),
  worker          text not null default '',
  scheduled_on    date,
  reported_on     date not null,
  done_on         date,
  work_done       text not null default '',
  -- Why the office did not accept the work yet. Empty again once it is sent for review.
  sent_back       text not null default '',
  cost            numeric(12, 2) check (cost >= 0),
  reported_by     text not null default '',
  reported_by_id  text references users (id),
  approved_by     text not null default '',
  approved_by_id  text references users (id),
  created_at      timestamptz not null default now(),
  -- Deleted repairs and policies are hidden, not erased.
  deleted_at      timestamptz,
  foreign key (building_id, unit_id) references units (building_id, id),
  check ((status = 'done') = (done_on is not null))
);
create index repairs_building on repairs (building_id, reported_on);
create index repairs_unit on repairs (unit_id);

create table notes (
  id          text primary key,
  repair_id   text not null references repairs (id),
  written_on  date not null,
  text        text not null,
  written_by  text not null default '',
  user_id     text references users (id),
  created_at  timestamptz not null default now()
);
create index notes_repair on notes (repair_id);

-- The picture itself is in the photo folder, under file_key.
create table photos (
  id            text primary key,
  repair_id     text not null references repairs (id),
  taken_on      date not null,
  after         boolean not null default false,
  file_key      text not null unique,
  content_type  text not null,
  bytes         integer not null,
  user_id       text references users (id),
  created_at    timestamptz not null default now()
);
create index photos_repair on photos (repair_id);

create table policies (
  id             text primary key,
  building_id    text not null references buildings (id),
  kind           text not null,
  company        text not null,
  policy_number  text not null default '',
  contact        text not null default '',
  premium        numeric(12, 2) check (premium >= 0),
  coverage_limit numeric(14, 2) check (coverage_limit >= 0),
  deductible     numeric(14, 2) check (deductible >= 0),
  starts_on      date not null,
  ends_on        date not null,
  renewed_by_id  text references policies (id),
  renewal_started_on date,
  closed_on      date,
  notes          text not null default '',
  created_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  check (ends_on >= starts_on),
  check (renewed_by_id <> id)
);
create index policies_building on policies (building_id);

create table policy_files (
  id            text primary key,
  policy_id     text not null references policies (id),
  name          text not null,
  added_on      date not null,
  file_key      text not null unique,
  content_type  text not null,
  bytes         integer not null,
  user_id       text references users (id),
  created_at    timestamptz not null default now(),
  removed_at    timestamptz
);
create index policy_files_policy on policy_files (policy_id);

create table reminders (
  id            text primary key,
  building_id   text not null references buildings (id),
  title         text not null,
  due_on        date not null,
  every_months  integer check (every_months > 0),
  done_on       date[] not null default '{}',
  closed        boolean not null default false,
  created_at    timestamptz not null default now()
);
create index reminders_building on reminders (building_id);

-- Every change to a record, with who made it and what it said before. A past tenant or a deleted
-- policy can be read back from here.
create table changes (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  user_id    text,
  record     text not null,
  record_id  text not null,
  action     text not null,
  before     jsonb,
  after      jsonb
);
create index changes_record on changes (record, record_id);

create function log_change() returns trigger language plpgsql as $$
declare
  old_row jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - 'password_hash' end;
  new_row jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - 'password_hash' end;
begin
  if tg_op = 'UPDATE' and old_row = new_row then
    return null;
  end if;
  insert into changes (user_id, record, record_id, action, before, after)
  values (nullif(current_setting('statewide.user_id', true), ''), tg_table_name,
          coalesce(new_row, old_row) ->> 'id', lower(tg_op), old_row, new_row);
  return null;
end $$;

create trigger log_change after insert or update or delete on buildings for each row execute function log_change();
create trigger log_change after insert or update or delete on units for each row execute function log_change();
create trigger log_change after insert or update or delete on users for each row execute function log_change();
create trigger log_change after insert or update or delete on repairs for each row execute function log_change();
create trigger log_change after insert or update or delete on notes for each row execute function log_change();
create trigger log_change after insert or update or delete on photos for each row execute function log_change();
create trigger log_change after insert or update or delete on policies for each row execute function log_change();
create trigger log_change after insert or update or delete on policy_files for each row execute function log_change();
create trigger log_change after insert or update or delete on reminders for each row execute function log_change();
