import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { Role, User } from '../src/data/types';
import { transaction, type Db } from './db';

const SESSION_DAYS = 30;
const LINK_DAYS = 7;
export const PASSWORD_MIN = 10;

export const fingerprint = (token: string) => createHash('sha256').update(token).digest();
const newToken = () => randomBytes(32).toString('hex');

const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const derive = (password: string, salt: Buffer) =>
  new Promise<Buffer>((ok, fail) => scrypt(password.normalize('NFKC'), salt, 32, COST, (e, key) => (e ? fail(e) : ok(key))));

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt1$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}

async function matches(password: string, stored: string): Promise<boolean> {
  const [, salt, key] = stored.split('$');
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'base64')), Buffer.from(key, 'base64'));
}

// Checked when the email is unknown, so the answer takes as long and gives nothing away.
const decoy = hashPassword(newToken());

const USER = `u.id, u.name, u.email, u.phone, u.role, u.active, u.owner, u.opens_on as "opensOn", u.language,
  array(select building_id from user_buildings b where b.user_id = u.id order by 1) as buildings`;

interface UserRow { id: string; name: string; email: string; phone: string; role: Role; active: boolean; owner: boolean; opensOn: 'home' | 'check'; language: User['language']; buildings: string[] }
const toUser = (r: UserRow): User => ({ id: r.id, name: r.name, email: r.email, phone: r.phone, role: r.role, active: r.active, owner: r.owner, opensOn: r.opensOn, language: r.language, buildingIds: r.buildings });

export async function listUsers(db: Pick<Db, 'query'>, id?: string): Promise<User[]> {
  const { rows } = await db.query(`select ${USER} from users u where $1::text is null or u.id = $1 order by u.name`, [id ?? null]);
  return rows.map(toUser);
}

export async function startSession(db: Pick<Db, 'query'>, userId: string, days = SESSION_DAYS, home = false): Promise<string> {
  const token = newToken();
  await db.query('delete from sessions where expires_at < now()');
  await db.query('insert into sessions (token_hash, user_id, days, home, expires_at) values ($1, $2, $3, $4, now() + make_interval(days => $3))', [fingerprint(token), userId, days, home]);
  return token;
}

/** Returns a session token, or null when the email or password is wrong. */
export async function signIn(db: Db, email: string, password: string): Promise<string | null> {
  const { rows } = await db.query('select id, password_hash from users where lower(email) = lower($1) and active', [email.trim()]);
  const good = await matches(password, rows[0]?.password_hash ?? (await decoy));
  return good && rows[0]?.password_hash ? startSession(db, rows[0].id) : null;
}

/** `renew` is how many days the browser should keep its cookie from now, once a day. Zero means it is fresh enough. */
export async function sessionFor(db: Db, token: string): Promise<{ user: User; renew: number } | null> {
  const { rows } = await db.query(
    `select ${USER}, s.days, s.expires_at < now() + make_interval(days => s.days - 1) as aging
     from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now() and u.active`,
    [fingerprint(token)],
  );
  if (!rows[0]) return null;
  if (rows[0].aging) await db.query('update sessions set expires_at = now() + make_interval(days => days) where token_hash = $1', [fingerprint(token)]);
  return { user: toUser(rows[0]), renew: rows[0].aging ? rows[0].days : 0 };
}

export const signOut = (db: Db, token: string) => db.query('delete from sessions where token_hash = $1', [fingerprint(token)]);

/** A one-time secret for choosing a password. A newer one replaces it. */
export async function createPasswordLink(db: Pick<Db, 'query'>, userId: string): Promise<string> {
  const token = newToken();
  await db.query(
    `insert into password_links (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))
     on conflict (user_id) do update set token_hash = excluded.token_hash, expires_at = excluded.expires_at`,
    [fingerprint(token), userId, LINK_DAYS],
  );
  return token;
}

/** Uses up the link, sets the password, signs out other devices and signs this one in. Null when the link is no longer good. */
export async function choosePassword(db: Db, linkToken: string, password: string): Promise<string | null> {
  const hash = await hashPassword(password);
  return transaction(db, null, async (tx) => {
    const { rows } = await tx.query(
      `delete from password_links l using users u where l.token_hash = $1 and l.expires_at > now() and u.id = l.user_id and u.active returning u.id`,
      [fingerprint(linkToken)],
    );
    if (!rows[0]) return null;
    await tx.query('update users set password_hash = $2 where id = $1', [rows[0].id, hash]);
    await tx.query('delete from sessions where user_id = $1', [rows[0].id]);
    return startSession(tx, rows[0].id);
  });
}

/** Counts failed tries in memory. Enough for one server process. */
export class Limiter {
  private hits = new Map<string, { count: number; until: number }>();
  constructor(private max: number, private windowMs = 15 * 60_000) {}
  blocked(key: string): boolean {
    const h = this.hits.get(key);
    return !!h && h.until > Date.now() && h.count >= this.max;
  }
  fail(key: string) {
    const now = Date.now();
    if (this.hits.size > 10_000) for (const [k, h] of this.hits) if (h.until <= now) this.hits.delete(k);
    const h = this.hits.get(key);
    if (h && h.until > now) h.count++;
    else this.hits.set(key, { count: 1, until: now + this.windowMs });
  }
  clear(key: string) {
    this.hits.delete(key);
  }
}
