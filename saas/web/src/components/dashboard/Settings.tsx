import { useState, type SubmitEvent } from 'react';
import { api, type Me } from '../../lib/api';

export function SlackSettings({ me, onSaved }: { me: Me; onSaved: () => void }) {
  const [url, setUrl] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const save = (e: SubmitEvent) => {
    e.preventDefault();
    run(async () => {
      await api('/settings/slack', { method: 'PUT', json: { url } });
      setUrl('');
      onSaved();
      return 'Slack webhook saved.';
    });
  };

  return (
    <form onSubmit={save}>
      <h3 className="text-lg font-semibold">Slack alerts</h3>
      <p className="mt-1 text-sm leading-relaxed text-muted">
        {me.slackWebhookHint ? <>Connected (webhook ending <span className="font-semibold text-ink">{me.slackWebhookHint}</span>). Paste a new URL to replace it.</> : <>Create an incoming webhook in Slack and paste its URL. Alerts also go to {me.email}.</>}
      </p>
      <label htmlFor="slack" className="sr-only">Slack webhook URL</label>
      <input id="slack" type="url" className="field mt-3" placeholder="https://hooks.slack.com/services/…" value={url} onChange={(e) => setUrl(e.target.value)} />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" className="btn" disabled={busy || !url.trim()}>Save webhook</button>
        {me.slackWebhookHint && (
          <>
            <button type="button" className="btn-quiet" disabled={busy} onClick={() => run(async () => { await api('/settings/slack/test', { method: 'POST' }); return 'Test message sent. Check Slack.'; })}>Send test</button>
            <button type="button" className="btn-quiet" disabled={busy} onClick={() => run(async () => { await api('/settings/slack', { method: 'PUT', json: { url: null } }); onSaved(); return 'Slack disconnected.'; })}>Disconnect</button>
          </>
        )}
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${msg.ok ? 'text-saved' : 'text-danger'}`}>{msg.text}</p>}
    </form>
  );
}

export function BillingSettings({ me }: { me: Me }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go(path: string, json?: unknown) {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api<{ url: string }>(path, { method: 'POST', json: json ?? {} });
      window.location.assign(url);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const trialDays = me.trialEndsAt ? Math.max(0, Math.ceil((new Date(me.trialEndsAt).getTime() - Date.now()) / 86_400_000)) : 0;
  const status =
    me.subscriptionStatus === 'active' ? 'Your plan is active.'
    : me.subscriptionStatus === 'past_due' ? 'Your last payment failed. Update your card to keep alerts running.'
    : me.subscriptionStatus === 'canceled' ? 'Your plan is canceled. Alerts are paused.'
    : trialDays > 0 ? `Free trial: ${trialDays} day${trialDays === 1 ? '' : 's'} left.`
    : 'Your free trial has ended. Alerts are paused.';

  return (
    <div>
      <h3 className="text-lg font-semibold">Plan</h3>
      <p className="mt-1 text-sm text-muted">{status}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {me.hasBillingAccount && (
          <button type="button" className="btn-quiet" disabled={busy} onClick={() => go('/billing/portal')}>Manage billing</button>
        )}
        {me.subscriptionStatus !== 'active' && (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => go('/billing/checkout', { plan: 'yearly' })}>Subscribe yearly, $120</button>
            <button type="button" className="btn-quiet" disabled={busy} onClick={() => go('/billing/checkout', { plan: 'monthly' })}>Monthly, $15</button>
          </>
        )}
      </div>
      {me.subscriptionStatus === 'trialing' && trialDays > 2 && <p className="mt-2 text-sm text-muted">You won't be charged until your trial ends.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
