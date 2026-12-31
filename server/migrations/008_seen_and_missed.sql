-- Who in the office took on an urgent request. Until then every open office screen keeps asking, and the manager sees that nobody has.
alter table repairs add column seen_by text not null default '';
-- Nobody has to be asked about urgent requests from before this existed.
update repairs set seen_by = 'Office' where status <> 'new' or not urgent;

-- When this manager last did not pick up during the weekly calls, so nobody in the office calls twice or forgets them.
alter table users add column missed_at timestamptz;
