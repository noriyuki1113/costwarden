import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Env, UserRow } from '../env';
import { randomSecret, sha256Hex } from '../lib/crypto';

export const SESSION_COOKIE = 'cw_session';
export const SESSION_DAYS = 30;

export type AppEnv = { Bindings: Env; Variables: { user: UserRow } };

const secureCookie = (env: Env) => env.APP_URL.startsWith('https://');

export async function startSession(c: Context<AppEnv>, userId: string): Promise<void> {
  const secret = randomSecret();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await c.env.DB.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, await sha256Hex(secret), expiresAt.toISOString())
    .run();
  // Value is HMAC-signed (Web Crypto) by Hono; the DB only ever sees its SHA-256 hash.
  await setSignedCookie(c, SESSION_COOKIE, secret, c.env.SESSION_SECRET, {
    httpOnly: true,
    secure: secureCookie(c.env),
    sameSite: 'Lax',
    path: '/',
    expires: expiresAt,
  });
}

export async function endSession(c: Context<AppEnv>): Promise<void> {
  const secret = await getSignedCookie(c, c.env.SESSION_SECRET, SESSION_COOKIE);
  if (secret) await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(secret)).run();
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: secureCookie(c.env) });
}

export async function currentUser(c: Context<AppEnv>): Promise<UserRow | null> {
  const secret = await getSignedCookie(c, c.env.SESSION_SECRET, SESSION_COOKIE);
  if (!secret) return null;
  return c.env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`,
  ).bind(await sha256Hex(secret), new Date().toISOString()).first<UserRow>();
}

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await currentUser(c);
  if (!user) return c.json({ error: 'Sign in to continue.' }, 401);
  c.set('user', user);
  await next();
};
