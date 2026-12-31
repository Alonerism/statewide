-- What the office can say about an apartment, each with its own color. Office only.
create table mark_kinds (
  id          text primary key,
  name        text not null check (name <> ''),
  -- A place in the list of colors in src/lib/marks.ts.
  color       integer not null check (color between 0 and 99),
  created_at  timestamptz not null default now(),
  removed_at  timestamptz
);
insert into mark_kinds (id, name, color, created_at) values
  ('problem', 'Problematic', 0, now()), ('late', 'Late on rent', 1, now() + interval '1 ms'), ('watch', 'Keep an eye on', 2, now() + interval '2 ms'),
  ('moving', 'Moving out', 3, now() + interval '3 ms'), ('renovate', 'Needs renovation', 4, now() + interval '4 ms');

-- A mark that was taken off stays here, with who did it and when.
create table unit_marks (
  id          text primary key,
  unit_id     text not null references units (id),
  kind_id     text not null references mark_kinds (id),
  reason      text not null check (reason <> ''),
  marked_by   text not null,
  marked_on   date not null,
  -- Who lived there then, so it is clear when a mark is about someone who left.
  tenant      text not null default '',
  created_at  timestamptz not null default now(),
  removed_at  timestamptz,
  removed_by  text not null default ''
);
create index unit_marks_unit on unit_marks (unit_id);

create trigger log_change after insert or update or delete on mark_kinds for each row execute function log_change();
create trigger log_change after insert or update or delete on unit_marks for each row execute function log_change();
