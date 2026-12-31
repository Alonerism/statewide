-- What the worker reports besides the work itself. "cost" is what the materials cost.
alter table repairs add column hours numeric(6, 2) check (hours >= 0);
alter table repairs add column finished_on date;
-- What the building's manager says about finished work, for the office's weekly check.
alter table repairs add column manager_says text not null default '' check (manager_says in ('', 'yes', 'no'));

alter table users add column phone text not null default '';
-- A manager with a personal link doesn't need an email.
drop index users_email;
create unique index users_email on users (lower(email)) where email <> '';
alter table users add check (email <> '' or role = 'manager');

-- Links that work without a password: a manager's own page, or one repair for the worker who does it.
-- Only fingerprints are stored, so a link can't be shown again. The office makes another one instead.
create table links (
  token_hash  bytea primary key,
  user_id     text references users (id) on delete cascade,
  repair_id   text references repairs (id) on delete cascade,
  created_by  text references users (id),
  created_at  timestamptz not null default now(),
  -- Empty means until the office turns it off.
  expires_at  timestamptz,
  last_used   timestamptz,
  check ((user_id is null) <> (repair_id is null))
);
create index links_user on links (user_id);
create index links_repair on links (repair_id);
