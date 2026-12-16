import { Hono } from 'hono';
import { randomSecret, sha256Hex } from '../lib/crypto';
import { sendEmail } from '../lib/notify';
import { escapeHtml, magicLinkEmail } from '../lib/templates';
import { findOrCreateUser } from '../services/users';
import { endSession, startSession, type AppEnv } from './session';

const MAGIC_LINK_MINUTES = 15;
const MAX_LINKS_PER_WINDOW = 5;
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;

export const auth = new Hono<AppEnv>();

auth.post('/request', async (c) => {
  const body = await c.req.json<{ email?: unknown }>().catch(() => ({ email: undefined }));
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email) || email.length > 254) return c.json({ error: 'Enter a valid email address.' }, 400);

  const since = new Date(Date.now() - MAGIC_LINK_MINUTES * 60_000).toISOString();
  const recent = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM magic_links WHERE email = ? AND created_at > ?').bind(email, since).first<{ n: number }>();
  if ((recent?.n ?? 0) >= MAX_LINKS_PER_WINDOW) return c.json({ error: 'Too many sign-in links requested. Try again in 15 minutes.' }, 429);

  const token = randomSecret();
  await c.env.DB.prepare('INSERT INTO magic_links (token_hash, email, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256Hex(token), email, new Date(Date.now() + MAGIC_LINK_MINUTES * 60_000).toISOString())
    .run();
  const link = `${c.env.APP_URL}/api/auth/verify?token=${encodeURIComponent(token)}`;
  const sent = await sendEmail(c.env, magicLinkEmail(email, link));
  if (!sent) return c.json({ error: 'We could not send the email. Try again in a minute.' }, 502);
  return c.json({ ok: true });
});

/**
 * GET shows a one-button page instead of signing in directly, so link scanners in mail
 * clients that prefetch URLs can't burn the single-use token.
 */
auth.get('/verify', (c) => {
  const token = c.req.query('token') ?? '';
  return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Sign in · CostWarden</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef3ef;color:#1f2a2e;font:16px/1.5 system-ui,sans-serif}
form{background:#fff;border:1px solid #c9d6ce;border-radius:6px;padding:32px;max-width:340px}
button{font:inherit;font-weight:600;background:#1f2a2e;color:#fff;border:0;border-radius:4px;padding:12px 20px;cursor:pointer;width:100%}
button:focus-visible{outline:3px solid #ffe45c;outline-offset:2px}</style></head>
<body><form method="post" action="/api/auth/verify"><p style="margin-top:0">Finish signing in to CostWarden.</p>
<input type="hidden" name="token" value="${escapeHtml(token)}"><button type="submit">Sign in</button></form></body></html>`);
});

auth.post('/verify', async (c) => {
  const form = await c.req.parseBody();
  const token = typeof form.token === 'string' ? form.token : '';
  const fail = () => c.redirect('/app?login=expired', 303);
  if (!token) return fail();

  const now = new Date().toISOString();
  // Atomically claim the token: only one request can flip used_at.
  const claimed = await c.env.DB.prepare(
    'UPDATE magic_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING email',
  ).bind(now, await sha256Hex(token), now).first<{ email: string }>();
  if (!claimed) return fail();

  const user = await findOrCreateUser(c.env, claimed.email);
  await startSession(c, user.id);
  return c.redirect('/app', 303);
});

auth.post('/logout', async (c) => {
  await endSession(c);
  return c.json({ ok: true });
});
