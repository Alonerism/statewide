-- The fine print worth knowing, one sentence each: ["No cover for theft after 60 days empty."]
alter table policies add column caveats jsonb not null default '[]';

-- The office only wants warnings before a policy ends, nothing on a fixed day.
alter table insurance_updates drop column every;
