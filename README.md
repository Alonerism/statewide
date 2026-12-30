# StateWide

One place for the office of a company that manages apartment buildings.

- **Buildings:** each building is drawn with a window for every apartment, lit when a repair is open.
- **History:** repairs, insurance and checks for a building year by year, and for each apartment on its own page.
- **Insurance and dates:** alerts 60 days before a policy ends and 30 days before an inspection or other date.
- **Managers:** building managers report a problem from their phone in three steps, with photos. The office assigns it,
  and nothing is closed until the office approves the finished work.
- **Repairs:** open work orders by urgency, with worker, visit date, notes, and what was fixed there before.

## Status

This version runs on made-up data kept in the browser (`src/data/sample.ts`). There is no sign-in or shared
database yet, so don't enter real tenant details. All saving goes through `src/data/store.ts`, which the
database will replace.

## Run it

```sh
npm install
npm run dev            # http://localhost:8080
npm test
npm run build
npm run build:preview  # the whole app in one HTML file, in dist-single/
```
