import type { Data } from '../src/data/types';
import { transaction, type Db } from './db';

/** Copies made-up data into an empty database. Drawings that stand in for photos are left out. */
export async function loadSample(db: Db, d: Data) {
  await transaction(db, null, async (tx) => {
    const { rows } = await tx.query('select 1 from buildings limit 1');
    if (rows[0]) throw new Error('This database already has buildings, so the sample was not added.');
    for (const b of d.buildings)
      await tx.query('insert into buildings (id, code, name, address, notes, color) values ($1, $2, $3, $4, $5, $6)', [b.id, b.code, b.name, b.address, b.notes, b.color]);
    for (const m of d.managers) {
      await tx.query("insert into users (id, name, email, phone, role) values ($1, $2, $3, $4, 'manager')", [m.id, m.name, `${m.name.split(' ')[0].toLowerCase()}@example.com`, m.phone ?? '']);
      await tx.query('insert into user_buildings (user_id, building_id) select $1, unnest($2::text[])', [m.id, m.buildingIds]);
    }
    for (const p of d.dispatchers ?? []) await tx.query("insert into users (id, name, email, phone, role) values ($1, $2, '', $3, 'dispatcher')", [p.id, p.name, p.phone ?? '']);
    for (const w of d.workers ?? []) await tx.query('insert into workers (id, name, phone, email) values ($1, $2, $3, $4)', [w.id, w.name, w.phone, w.email]);
    for (const u of d.units)
      await tx.query('insert into units (id, building_id, label, tenant, phone, notes, rent, lease_ends_on) values ($1, $2, $3, $4, $5, $6, $7, $8)',
        [u.id, u.buildingId, u.label, u.tenant, u.phone, u.notes, u.rent, u.leaseEndsOn]);
    for (const u of d.units)
      for (const m of u.marks ?? [])
        await tx.query('insert into unit_marks (id, unit_id, kind_id, reason, marked_by, marked_on, tenant) values ($1, $2, $3, $4, $5, $6, $7)', [m.id, u.id, m.kindId, m.reason, m.by, m.on, m.tenant]);
    for (const r of d.repairs) {
      await tx.query(
        `insert into repairs (id, number, building_id, unit_id, title, details, urgent, status, worker, scheduled_on, reported_on, done_on, work_done, cost, reported_by, approved_by, sent_back, hours, finished_on, manager_says, worker_phone, told_on, earlier)
         values ($1, nextval('repair_number'), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)`,
        [r.id, r.buildingId, r.unitId, r.title, r.details, r.urgent, r.status, r.worker, r.scheduledOn, r.reportedOn, r.doneOn, r.workDone, r.cost, r.reportedBy, r.approvedBy, r.sentBack, r.hours, r.finishedOn, r.managerSays ?? '', r.workerPhone ?? '', r.toldOn, JSON.stringify(r.earlier ?? [])]);
      for (const n of r.notes)
        await tx.query('insert into notes (id, repair_id, written_on, text, written_by) values ($1, $2, $3, $4, $5)', [n.id, r.id, n.on, n.text, n.by]);
    }
    // Newest first, so the policy that a renewal points to is already there.
    for (const p of [...d.policies].sort((a, b) => b.startsOn.localeCompare(a.startsOn)))
      await tx.query(
        `insert into policies (id, building_id, kind, company, policy_number, contact, premium, coverage_limit, deductible, starts_on, ends_on, renewed_by_id, renewal_started_on, closed_on, notes, insured, lender, covers, caveats)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
        [p.id, p.buildingId, p.kind, p.company, p.policyNumber, p.contact, p.premium, p.limit, p.deductible, p.startsOn, p.endsOn, p.renewedById, p.renewalStartedOn, p.closedOn, p.notes, p.insured ?? '', p.lender ?? '', JSON.stringify(p.covers ?? []), JSON.stringify(p.caveats ?? [])]);
    for (const r of d.reminders)
      await tx.query('insert into reminders (id, building_id, title, due_on, every_months, done_on, closed) values ($1, $2, $3, $4, $5, $6, $7)',
        [r.id, r.buildingId, r.title, r.dueOn, r.everyMonths, r.doneOn, r.closed]);
  });
}
