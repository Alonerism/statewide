-- Files from Yardi, waiting for the office to look at them. They hold tenant details, so the content is wiped once the office
-- has decided, or after 30 days. It is kept here and not in the photo folder, because backups keep those files for good.
create table imports (
  id           text primary key,
  name         text not null,
  received_at  timestamptz not null default now(),
  -- Who brought it: a person, or the name of the office computer that sent it.
  sent_by      text not null,
  -- Fingerprint of the content, so the same file sent every night is only taken once.
  fingerprint  bytea not null,
  content      bytea,
  status       text not null default 'waiting' check (status in ('waiting', 'approved', 'dismissed', 'expired')),
  -- For a report on one building that doesn't have the property code in a column.
  property     text not null default '',
  decided_by   text not null default '',
  decided_at   timestamptz,
  -- How many changes were saved.
  saved        integer not null default 0
);
create index imports_received on imports (received_at);

-- Which column holds what, for each kind of report, known by its row of headings.
create table import_layouts (
  headings  bytea primary key,
  columns   jsonb not null,
  saved_at  timestamptz not null default now()
);

-- Keys for the program on an office computer. A key can send files in and do nothing else.
create table send_keys (
  id          text primary key,
  name        text not null,
  token_hash  bytea not null unique,
  created_by  text not null,
  created_at  timestamptz not null default now(),
  last_used   timestamptz,
  revoked_at  timestamptz
);
