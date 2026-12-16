import type { Env, UserRow } from '../env';
import { generateForwardingToken, isForwardingToken } from '../lib/crypto';

export const TRIAL_DAYS = 14;

export async function findOrCreateUser(env: Env, email: string): Promise<UserRow> {
  const existing = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>();
  if (existing) return existing;
  const trialEndsAt = new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString();
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = crypto.randomUUID();
    const token = generateForwardingToken();
    try {
      await env.DB.prepare('INSERT INTO users (id, email, forwarding_token, subscription_status, trial_ends_at) VALUES (?, ?, ?, ?, ?)')
        .bind(id, email, token, 'trialing', trialEndsAt)
        .run();
      return (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>())!;
    } catch (err) {
      const raced = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>();
      if (raced) return raced;
      if (!String(err).includes('UNIQUE')) throw err; // token collision -> retry with a new token
    }
  }
  throw new Error('Could not allocate a forwarding address');
}

/** Resolves the recipient `{token}@bills.costwarden.com` (plus-addressing tolerated) to a user. */
export async function findUserByRecipient(env: Env, recipient: string): Promise<UserRow | null> {
  const [local, domain] = recipient.toLowerCase().trim().split('@');
  if (!local || domain !== env.FORWARDING_DOMAIN.toLowerCase()) return null;
  const token = local.split('+')[0];
  if (!isForwardingToken(token)) return null;
  return env.DB.prepare('SELECT * FROM users WHERE forwarding_token = ?').bind(token).first<UserRow>();
}
