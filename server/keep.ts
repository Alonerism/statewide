import { stop } from './app';
import type { Db } from './db';
import { person } from './yardi';

/** Keeps what people saved from being replaced without anyone noticing. */

type Queryable = Pick<Db, 'query'>;

const alike = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * A form sends every field, also the ones its person never touched. `seen` holds what the form started from. A field that
 * is still as it was takes what is saved now. A field that two people changed to different things stops the save.
 * Changes `sent` in place. Without `seen` it does nothing.
 */
export function keepOthers(now: object, sent: object, seen: Record<string, unknown> | undefined, except: string[] = []) {
  if (!seen) return;
  const [saved, wanted] = [now as Record<string, unknown>, sent as Record<string, unknown>];
  for (const field of Object.keys(wanted)) {
    if (except.includes(field) || !(field in seen) || !(field in saved)) continue;
    if (alike(wanted[field], seen[field])) wanted[field] = saved[field];
    else if (!alike(saved[field], seen[field]) && !alike(saved[field], wanted[field])) throw stop(409, 'Not saved, because someone else just changed the same thing. Look at it again.');
  }
}

/** Moves the latest report to the earlier visits and empties it, so the next worker's report replaces nothing. */
export const archiveWork = (tx: Queryable, repairId: string, why: string) => tx.query(
  `update repairs set work_done = '', cost = null, hours = null,
     earlier = earlier || jsonb_build_object('on', coalesce(finished_on, done_on, current_date), 'worker', worker, 'workDone', work_done, 'cost', cost, 'hours', hours, 'why', $2::text)
   where id = $1 and (work_done <> '' or cost is not null or hours is not null)`, [repairId, why]);

/** How many letters have to change to get from one name to the other. */
function letters(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

/** Writes down who lived there, once someone else does or nobody. Correcting a name is not moving out. */
export async function rememberTenant(tx: Queryable, before: { id: string; tenant: string; phone: string }, tenant: string, on: string | null = null) {
  if (!before.tenant || person(before.tenant, tenant) !== 'other' || (tenant && letters(before.tenant.toLowerCase(), tenant.toLowerCase()) <= 2)) return;
  await tx.query('insert into past_tenants (unit_id, name, phone, until) values ($1, $2, $3, coalesce($4::date, current_date))', [before.id, before.tenant, before.phone, on]);
}
