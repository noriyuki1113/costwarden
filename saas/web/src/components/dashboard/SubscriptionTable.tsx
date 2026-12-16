import { useState } from 'react';
import { api, type Subscription } from '../../lib/api';
import { cents } from '../../lib/format';

const CYCLE: Record<Subscription['billing_cycle'], string> = { monthly: 'Monthly', yearly: 'Yearly', one_time: 'One-time', trial: 'Trial' };
const HIKE_THRESHOLD = 15;

function daysUntil(iso: string): number {
  const today = new Date();
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - t) / 86_400_000);
}

function Renewal({ sub }: { sub: Subscription }) {
  if (!sub.next_renewal_date || sub.billing_cycle === 'one_time') return <span className="text-muted">None</span>;
  const days = daysUntil(sub.next_renewal_date);
  const date = new Date(`${sub.next_renewal_date}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const soon = sub.status === 'active' && days >= 0 && days <= 14;
  return (
    <span>
      <span className={soon ? 'marker font-semibold' : ''}>{date}</span>
      <span className="block text-sm text-muted">{days === 0 ? 'today' : days > 0 ? `in ${days} day${days === 1 ? '' : 's'}` : `${-days} days ago`}</span>
    </span>
  );
}

export default function SubscriptionTable({ subs, onChange }: { subs: Subscription[]; onChange: () => void }) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle(sub: Subscription) {
    setPending(sub.id);
    setError(null);
    try {
      await api(`/subscriptions/${sub.id}/${sub.status === 'active' ? 'archive' : 'restore'}`, { method: 'POST' });
      onChange();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(null);
    }
  }

  return (
    <div>
      {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
      <div className="overflow-x-auto rounded-md border border-rule bg-sheet">
        <table className="num w-full min-w-[44rem] text-left text-[15px]">
          <caption className="sr-only">Your subscriptions</caption>
          <thead className="border-b border-rule text-sm text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">Vendor</th>
              <th scope="col" className="px-4 py-3 font-semibold">Billing</th>
              <th scope="col" className="px-4 py-3 text-right font-semibold">Last charge</th>
              <th scope="col" className="px-4 py-3 font-semibold">Next renewal</th>
              <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dashed divide-rule">
            {subs.map((s) => {
              const hiked = s.last_diff_percent !== null && s.last_diff_percent >= HIKE_THRESHOLD;
              const archived = s.status === 'archived';
              return (
                <tr key={s.id} className={archived ? 'text-muted' : ''}>
                  <td className="px-4 py-3 align-top">
                    <span className="font-semibold">{s.vendor_name}</span>
                    {archived && <span className="ml-2 rounded border border-rule px-1.5 py-0.5 text-xs">Canceled</span>}
                    {s.category && <span className="block text-sm text-muted">{s.category}</span>}
                  </td>
                  <td className="px-4 py-3 align-top">{CYCLE[s.billing_cycle]}</td>
                  <td className="px-4 py-3 text-right align-top">
                    <span className={hiked ? 'marker font-semibold' : ''}>{cents(s.last_amount_cents, s.currency)}</span>
                    {hiked && <span className="block text-sm">up {s.last_diff_percent!.toFixed(1)}%</span>}
                  </td>
                  <td className="px-4 py-3 align-top"><Renewal sub={s} /></td>
                  <td className="px-4 py-3 text-right align-top">
                    <div className="flex justify-end gap-2">
                      {s.cancel_url && !archived && (
                        <a href={s.cancel_url} target="_blank" rel="noopener noreferrer nofollow" className="btn-quiet text-sm">
                          Manage<span className="sr-only"> {s.vendor_name} (opens vendor site)</span>
                        </a>
                      )}
                      <button type="button" className="btn-quiet text-sm" disabled={pending === s.id} onClick={() => toggle(s)}>
                        {archived ? 'Restore' : 'Mark canceled'}<span className="sr-only"> {s.vendor_name}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-muted">Marked canceled? If that vendor bills you again, it comes back here automatically.</p>
    </div>
  );
}
