-- A photo of the receipt for the material. Only the office sees these.
alter table photos add column receipt boolean not null default false;
