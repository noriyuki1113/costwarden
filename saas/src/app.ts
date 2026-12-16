import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { api } from './routes/api';
import { auth } from './routes/auth';
import type { AppEnv } from './routes/session';
import { stripeWebhook } from './routes/stripe-webhook';

export const app = new Hono<AppEnv>().basePath('/api');

// Stripe posts server-to-server; it is authenticated by signature, not by Origin.
app.route('/stripe/webhook', stripeWebhook);

// Same-origin only for form/multipart posts. JSON posts can't be sent cross-site without CORS,
// which this API never grants. (wrangler dev rewrites Origin to the route host, hence both.)
app.use('*', (c, next) =>
  csrf({ origin: (origin) => origin === new URL(c.env.APP_URL).origin || origin === new URL(c.req.url).origin })(c, next),
);

app.get('/health', (c) => c.json({ ok: true }));
app.route('/auth', auth);
app.route('/', api);

app.notFound((c) => c.json({ error: 'Not found' }, 404));
app.onError((err, c) => {
  if (err instanceof HTTPException) return err.getResponse();
  console.error(err);
  return c.json({ error: 'Something went wrong on our side. Try again.' }, 500);
});
