-- What each person reads StateWide in. Empty until they pick one, and their device then decides.
alter table users add column language text not null default '' check (language in ('', 'en', 'es'));
