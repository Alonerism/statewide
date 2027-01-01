-- The number and the address that StateWide sends from. There is at most one of each.
create table sending_accounts (
  channel     text primary key check (channel in ('text', 'email')),
  provider    text not null,
  -- What the office may see again, such as the number.
  shown       jsonb not null,
  -- The key or password, locked with a key that is not in this database.
  secret      bytea not null,
  changed_by  text references users (id),
  changed_at  timestamptz not null default now()
);

-- Who got what, and whether it arrived.
create table messages (
  id           text primary key,
  channel      text not null check (channel in ('text', 'email')),
  about        text not null check (about in ('job', 'policy', 'test')),
  repair_id    text references repairs (id),
  -- The insurance warnings in it, so nobody gets the same one twice.
  keys         text[] not null default '{}',
  name         text not null,
  address      text not null,
  -- What it was about, in a few words. The text itself holds a secret link and a tenant's phone, so it is not kept.
  subject      text not null,
  state        text not null default 'sending' check (state in ('sending', 'sent', 'delivered', 'failed')),
  -- Why it failed, in words to show.
  why          text not null default '',
  provider     text not null default '',
  provider_id  text not null default '',
  sent_by      text references users (id),
  created_at   timestamptz not null default now(),
  looked_at    timestamptz not null default now()
);
create index messages_repair on messages (repair_id, created_at desc);
create index messages_recent on messages (created_at desc);
