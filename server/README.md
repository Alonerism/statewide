# The StateWide server

One Node process that serves the site and saves its data. It needs Node 22.12 or newer, Postgres 16 or newer, and a
folder for photos and policy papers. It works on Linux and Windows, and uses no other service.

## Set it up

For a rented Ubuntu server, `deploy/setup.sh` does all of this. See [deploy/README.md](../deploy/README.md). By hand:

1. Make a database and a user that owns it. The user needs no special rights.
   ```sql
   create role statewide login password 'choose-a-password';
   create database statewide owner statewide;
   ```
2. Copy `.env.example` to `.env` and fill it in. `.env` must never be committed, because this repository is public.
3. Build and start. The tables are made and updated by themselves at each start.
   ```sh
   npm ci
   npm run build
   npm start
   ```
4. Add the first person in the office. This prints a link for choosing a password, which works once, for 7 days. The office
   adds everyone else from inside the app. The same command makes a new link if everyone in the office is locked out.
   ```sh
   npm run admin -- owner "Full Name" name@example.com
   ```

Put an HTTPS proxy in front before anyone uses it over the internet, and set `PUBLIC_URL` and `BEHIND_PROXY` to match.
`GET /api/health` answers `{"ok":true}` while the app and its database work.

Only `dist`, `dist-server` and `.env` are needed on the server itself, with the photo folder.

## Try it with made-up data

`npm run admin -- sample` fills an empty database with made-up buildings. While changing the screens, run
`npm run dev:server` and `npm run dev:live` side by side, and open http://localhost:8080.

## Who can do what

| | Office | Building manager |
|---|---|---|
| Buildings, apartments, repairs | All | Only in their own buildings, without tenants, rent, leases, costs or office notes on the building |
| Insurance, dates, people | Everything | Nothing |
| Send a request, add notes and photos, answer "Is it fixed?" | Yes | Yes, until the office closes the repair |
| Assign, report work as finished, send back, close, delete | Yes | No |

A **dispatcher** picks the workers. They see only repairs that the office passed on, with the tenant's name and phone, and no
rent, leases, insurance or office notes. They choose the worker, keep the list of workers, and can report finished work.

The **owner** is one person in the office who can look at StateWide as anyone else. They then have exactly that person's rights,
and changes are saved under the owner's own name. Only this command makes someone the owner, and others in the office can't
edit that account:

```sh
npm run admin -- owner "Full Name" name@example.com
```

The server checks this on every request, in `app.ts` and `data.ts`. The screens are not trusted to do it.

## Links without a password

Anyone who holds one of these links can use it, so each opens as little as possible. Only a fingerprint is stored. The secret
sits after the `#`, which browsers don't send to the server or write in its logs.

- **A personal link** opens the page of one manager or dispatcher, on the first device that opens it and nowhere else. Opening
  takes a tap, so a preview in a messaging app doesn't use it up. Unused, it ends after 7 days. A new link takes the place of
  the old phone once it is opened, and turning the links off signs out their devices at once. A phone that is in can make one
  more link for the icon on its home screen, which doesn't share the browser's sign-in on an iPhone. It never opens an office
  account.
- **A job link** opens one repair for the worker: the place, the problem and its photos, but no tenant, phone or rent. It takes
  photos and a report of the work, materials and hours, which still waits for the office. It stops after 60 days, when the
  job goes to another worker, when the office closes the repair, or when the office turns it off.

## Good to know

- **History:** the `changes` table keeps every change to a record, with who made it and what it said before.
- **Two people at once:** forms send what they started from (`was`). The server keeps what someone else changed meanwhile, and
  refuses only when both changed the same field. See `keep.ts`.
- **Weak signal:** changes wait on the device (`src/data/outbox.ts`) and are sent when it is back, also after the page was
  closed. Forms pick the ids, so sending something again never adds it twice.
- **Work done again:** sending a repair back moves the report to `earlier`, with its cost. `costOf()` adds them up.
- **Moving out:** the last tenant goes to `past_tenants`, and a repair keeps who lived there when it was sent in.
- **Rent rolls:** a report older than the last saved one gets a warning, and apartments that were changed by hand after the day
  of the report start unticked.
- **Deleting:** repairs, policies and apartments are hidden, not erased.
- **Files:** Postgres holds only a file's name and details. The file is in `FILES_DIR`, and only opens through the app for
  people who may see it. `files.ts` has the few calls that another kind of storage would need to offer.
- **Yardi codes:** `yardi_code` on buildings and apartments keeps the match, even after the office renames one.
- **One process:** failed sign-ins are counted in memory. Running several copies at once would need that moved to Postgres.

## Ask Claude

The button at the bottom right of the office's pages. StateWide answers simple requests by itself, in the browser. Anything else goes to `POST /api/helper`, and from there to Claude, if there is a key.

- Set `ANTHROPIC_API_KEY` in `.env` on the server, never in the code or the browser. Without it the button still opens things, but only for simple requests. `CLAUDE_MODEL` picks another model.
- Make the key in the [Claude Console](https://platform.claude.com) and set a monthly spending limit there. A Claude chat login can't be used here.
- Only people with an office login can ask. Each person can ask 60 times in 15 minutes, and the whole office 500 times a day.
- Claude gets what was typed, the names of buildings, managers and workers, and the repairs, apartments and policies it looks up for the answer. Tenants' full names, any phone numbers and the reasons for marks on apartments are hidden first. Photos are never sent. A first name alone, or another private detail in a repair's text or in the question, is not.
- Claude can open a page or fill in a new repair. It can't save anything: a person looks it over and presses Save.

## Texts and emails

The office connects a number and an address under Messages. Texts go through Quo or Twilio, and emails through Google or any
other SMTP server. The details are tried out first. Until something is connected, people send from their own phones.

- **Keys** are locked with `sending.key`, which StateWide makes in the folder that holds `FILES_DIR`. It is not in the backups, so after moving to a new server the office connects again.
- **Jobs** go to the worker when someone presses the button. If a text turns out not to have arrived, the job goes back to "not sent".
- **Insurance warnings** go out between 8 am and 6 pm in the server's time zone (`TZ`), to the people on the Insurance page. Each one goes once to each address, and is tried up to three times.
- **What is kept:** who got what, when, and whether it arrived. The text itself is not, because it holds the job's link.
- **Limits:** 300 messages a day, and 12 a day for one job.
- StateWide asks the service whether a text arrived, so nothing outside has to reach this server. A bounced email lands in the inbox of the address it was sent from.
- `PRACTICE_SENDING=1` offers a service that sends nothing, for a test copy.

## Files from Yardi

The office adds a rent roll, unit list or property list as `.xlsx` or `.csv`. A property list has no apartments, so it only adds
buildings. The first time a kind of report comes in, someone checks which
column holds what. After that, files with the same headings go straight to a list of new, changed and missing apartments. Only
the changes that the office ticks are saved. Nothing is deleted, and repairs, photos, notes and insurance are never touched.

Names are compared without order, commas or capitals. A tenant's phone and lease are only cleared when someone else has moved in.

A file holds tenant details, so its content is wiped once the office decides, or after 30 days. Until then it is in the
database, and so in the database backups.

An office computer can send files by itself with a key from the office's screen. The key can't read anything. Sending the same
file again does nothing.

A key can be made automatic, which is off at first. Ordinary changes to tenants, phones, rent and leases are then saved without
anyone ticking them. The whole file still waits for the office when it has a new building or apartment, columns nobody has
checked, or many apartments missing, emptied, changed or unreadable at once. `doubts` in `yardi.ts` has the exact limits.

```sh
curl --fail -X POST "$PUBLIC_URL/api/incoming?name=rentroll.csv" -H 'x-statewide: 1' \
  -H "Authorization: Bearer $KEY" --data-binary @rentroll.csv
```

## Back up and restore

One command saves the database and the files. Run it every night, and copy the folder to another place, because a backup on
the same computer is lost along with it. It keeps the last 30 databases and every file.

```sh
npm run admin -- backup /var/backups/statewide
```

To restore, stop StateWide, then load both into an empty database and an empty folder:

```sh
pg_restore --no-owner --exit-on-error --dbname="$DATABASE_URL" /var/backups/statewide/statewide-2027-01-31.dump
cp -r /var/backups/statewide/files/. "$FILES_DIR"
```

## Tests

The server tests make their own database and drop it afterwards. They are skipped without an address:

```sh
TEST_DATABASE_URL=postgres://user:password@localhost:5432/postgres npm test
```
