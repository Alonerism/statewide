# StateWide

One place for the office of a company that manages apartment buildings.

- **Buildings:** each building is drawn with a window for every apartment, lit when a repair is open.
- **History:** repairs, insurance and checks for a building year by year, and for each apartment on its own page.
- **Insurance and dates:** alerts 60 days before a policy ends and 30 days before an inspection or other date.
- **Managers:** building managers report a problem from their phone in three steps, with photos. The office
  passes it on with a ready text, the worker reports back on one page without signing in, and once a week the office goes
  through the finished jobs with each manager and closes them.
- **Repairs:** open work orders by urgency, with worker, visit date, notes, and what was fixed there before.

## Two ways to run

- **For real:** `npm run build` makes a site that saves to its own server and a Postgres database, with sign-in for the
  office and for building managers. [server/README.md](server/README.md) has the setup, the permissions and the backups.
- **Sample:** `npm run dev` and `npm run build:preview` use made-up data kept in the browser (`src/data/sample.ts`), with
  no sign-in. Don't enter real tenant details there. The bar at the top switches between everybody's views. On a computer,
  everyone but the office is shown inside a phone, since that is all they use (`src/ui/PhoneView.tsx`).

The screens read and change everything through `src/data/store.ts`, and don't know which of the two they are in.

This repository is public. Passwords, staff email addresses and tenant details don't belong in it.

```sh
npm install
npm run dev            # the sample, at http://localhost:8080
npm test               # see server/README.md for the server tests
npm run build
npm run build:preview  # the sample in one HTML file, in dist-single/
VITE_DISPATCHER_NAME="First name" npm run build:preview  # the same, with a real name for a private preview. Also works for npm run dev
```
