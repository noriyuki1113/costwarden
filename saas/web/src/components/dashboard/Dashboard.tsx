import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type Kpis, type Me, type Subscription } from '../../lib/api';
import { cents } from '../../lib/format';
import ImportPanel from './ImportPanel';
import Login from './Login';
import { BillingSettings, SlackSettings } from './Settings';
import SetupGuide from './SetupGuide';
import SubscriptionTable from './SubscriptionTable';

type State = { kind: 'loading' } | { kind: 'signed_out' } | { kind: 'error'; message: string } | { kind: 'ready'; me: Me; subs: Subscription[]; kpis: Kpis };

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} aria-labelledby={`${id ?? title}-h`} className="border-t border-rule pt-8">
      <h2 id={`${id ?? title}-h`} className="text-2xl font-extrabold tracking-tight">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-l-2 border-ink pl-4">
      <p className="text-sm text-muted">{label}</p>
      <p className="num mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{value}</p>
      {note && <p className="mt-1 text-sm text-muted">{note}</p>}
    </div>
  );
}

export default function Dashboard() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();

  const load = useCallback(async () => {
    try {
      const [me, data] = await Promise.all([api<Me>('/me'), api<{ subscriptions: Subscription[]; kpis: Kpis }>('/subscriptions')]);
      setState({ kind: 'ready', me, subs: data.subscriptions, kpis: data.kpis });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setState({ kind: 'signed_out' });
      else setState({ kind: 'error', message: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (state.kind === 'loading') return <p className="p-8 text-muted" role="status">Loading your dashboard…</p>;
  if (state.kind === 'signed_out') return <Login expired={params.get('login') === 'expired'} />;
  if (state.kind === 'error') {
    return (
      <div className="p-8" role="alert">
        <p>{state.message}</p>
        <button type="button" className="btn mt-4" onClick={load}>Try again</button>
      </div>
    );
  }

  const { me, subs, kpis } = state;
  const primary = kpis.totals[0];
  const others = kpis.totals.slice(1);
  const hasSubs = subs.length > 0;
  const billingNote = params.get('billing');

  async function signOut() {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setState({ kind: 'signed_out' });
  }

  return (
    <div className="mx-auto max-w-6xl px-5 pb-24 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-4 py-5">
        <a href="/" className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
          <img src="/favicon.svg" alt="" width={26} height={26} />CostWarden
        </a>
        <div className="flex items-center gap-4 text-sm">
          <span className="hidden text-muted sm:inline">{me.email}</span>
          <button type="button" onClick={signOut} className="btn-quiet">Sign out</button>
        </div>
      </header>

      {billingNote === 'success' && <p role="status" className="mb-6 rounded border border-saved bg-sheet px-4 py-3 text-saved">Thanks! Your plan is set up. It can take a few seconds to show here.</p>}
      {!me.entitled && (
        <p role="alert" className="mb-6 rounded border border-ink bg-marker/60 px-4 py-3">
          Alerts and email processing are paused. <a href="#settings" className="font-semibold underline">Choose a plan</a> to turn them back on.
        </p>
      )}

      <div className="grid gap-8 py-6 sm:grid-cols-3">
        <Stat label="Estimated monthly spend" value={primary ? cents(primary.monthlyCents, primary.currency) : '$0.00'} note={others.length ? `plus ${others.map((o) => cents(o.monthlyCents, o.currency)).join(', ')}` : 'Yearly plans counted at 1/12'} />
        <Stat label="Annualized spend" value={primary ? cents(primary.annualCents, primary.currency) : '$0.00'} note={others.length ? `plus ${others.map((o) => cents(o.annualCents, o.currency)).join(', ')}` : undefined} />
        <Stat label="Renewals in the next 30 days" value={String(kpis.upcomingRenewals30d)} note={`${kpis.activeCount} active subscription${kpis.activeCount === 1 ? '' : 's'}`} />
      </div>

      <div className="space-y-12 pt-4">
        {!hasSubs && (
          <Section title="Set up forwarding" id="setup">
            <p className="mb-6 max-w-2xl leading-relaxed text-muted">Your dashboard fills in as billing emails arrive. Forward future invoices with one filter, then import a few past ones so you have data today.</p>
            <SetupGuide address={me.forwardingAddress} />
          </Section>
        )}

        {hasSubs && (
          <Section title="Subscriptions" id="subscriptions">
            <SubscriptionTable subs={subs} onChange={load} />
          </Section>
        )}

        <Section title={hasSubs ? 'Import more invoices' : 'Import past invoices'} id="import">
          <ImportPanel onImported={load} />
        </Section>

        {hasSubs && (
          <Section title="Forwarding setup" id="setup">
            <details>
              <summary className="cursor-pointer font-semibold">Show your address and the Gmail / Outlook steps</summary>
              <div className="mt-5"><SetupGuide address={me.forwardingAddress} /></div>
            </details>
          </Section>
        )}

        <Section title="Settings" id="settings">
          <div className="grid gap-10 md:grid-cols-2">
            <SlackSettings me={me} onSaved={load} />
            <BillingSettings me={me} />
          </div>
        </Section>
      </div>
    </div>
  );
}
