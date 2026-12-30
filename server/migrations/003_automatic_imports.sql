-- With this on, ordinary changes in files from this sender are saved without anyone ticking them.
alter table send_keys add column automatic boolean not null default false;
-- Why an automatic file was left for the office after all.
alter table imports add column held text not null default '';
