-- What the office says a repair is about. Empty means the app guesses from the title.
-- The ids are RepairType in src/data/types.ts.
alter table repairs add column type text not null default ''
  check (type in ('', 'water', 'heat', 'power', 'appliance', 'door', 'shell', 'other'));
