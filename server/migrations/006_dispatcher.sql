-- Someone who picks the workers, and enters with a personal link like a manager does.
alter table users drop constraint users_role_check, drop constraint users_check;
alter table users add constraint users_role_check check (role in ('office', 'manager', 'dispatcher'));
alter table users add constraint users_email_check check (email <> '' or role <> 'office');
-- The page this person starts on.
alter table users add column opens_on text not null default 'home' check (opens_on in ('home', 'check'));
-- The one person who may switch between everyone's views. Only the admin command sets it.
alter table users add column owner boolean not null default false check (not owner or role = 'office');
create unique index users_owner on users (owner) where owner;

create table workers (
  id          text primary key,
  name        text not null,
  phone       text not null default '',
  email       text not null default '',
  removed_at  timestamptz,
  created_at  timestamptz not null default now()
);
create trigger log_change after insert or update or delete on workers for each row execute function log_change();

-- A repair keeps the name and phone it was given, so changing the list of workers never changes old repairs.
alter table repairs add column worker_phone text not null default '';
alter table repairs add column told_on date;

-- A personal link belongs to the first device that opens it. It is kept afterwards, so that device can use it again.
alter table links add column used_at timestamptz;
-- Made on a phone that is already in, for the icon on its home screen, which has a sign-in of its own on an iPhone.
alter table links add column home boolean not null default false;
delete from links where user_id is not null;

-- Nobody wants to send a manager a new link every month, so devices that came in through a link stay in for longer.
alter table sessions add column days integer not null default 30;
alter table sessions add column home boolean not null default false;
