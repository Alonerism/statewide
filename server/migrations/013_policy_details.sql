-- What the office reads off the paper of a policy.
alter table policies
  add column insured text not null default '',
  add column lender  text not null default '',
  -- [{"name": "Building", "amount": 4200000, "covered": true}]
  add column covers  jsonb not null default '[]';

-- How often the office wants to hear about insurance, and who gets it. There is one row.
create table insurance_updates (
  id      text primary key default 'office' check (id = 'office'),
  every   text not null check (every in ('week', 'month', 'needed')),
  before  integer[] not null,
  -- [{"id": "...", "name": "...", "email": "...", "phone": "...", "by": "email"}]
  people  jsonb not null
);
create trigger log_change after insert or update or delete on insurance_updates for each row execute function log_change();
