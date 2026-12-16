import type { BillingCycle } from '../env';
import { daysBetween } from './dates';

export interface KpiSubscription {
  billing_cycle: BillingCycle;
  last_amount_cents: number;
  currency: string;
  next_renewal_date: string | null;
  status: 'active' | 'archived';
}

export interface CurrencyTotals {
  currency: string;
  monthlyCents: number;
  annualCents: number;
}

export interface Kpis {
  /** Sorted by monthly spend, largest first. The first entry is the primary currency. */
  totals: CurrencyTotals[];
  upcomingRenewals30d: number;
  activeCount: number;
}

/** Monthly-equivalent cost of one subscription; one-time charges and free trials don't recur. */
export function monthlyEquivalentCents(cycle: BillingCycle, amountCents: number): number {
  if (cycle === 'monthly') return amountCents;
  if (cycle === 'yearly') return Math.round(amountCents / 12);
  return 0;
}

export function computeKpis(subs: KpiSubscription[], todayIso: string): Kpis {
  const byCurrency = new Map<string, CurrencyTotals>();
  let upcoming = 0;
  let activeCount = 0;
  for (const s of subs) {
    if (s.status !== 'active') continue;
    activeCount += 1;
    const t = byCurrency.get(s.currency) ?? { currency: s.currency, monthlyCents: 0, annualCents: 0 };
    t.monthlyCents += monthlyEquivalentCents(s.billing_cycle, s.last_amount_cents);
    t.annualCents += s.billing_cycle === 'monthly' ? s.last_amount_cents * 12 : s.billing_cycle === 'yearly' ? s.last_amount_cents : 0;
    byCurrency.set(s.currency, t);
    if (s.next_renewal_date && s.billing_cycle !== 'one_time') {
      const d = daysBetween(todayIso, s.next_renewal_date);
      if (d >= 0 && d <= 30) upcoming += 1;
    }
  }
  const totals = [...byCurrency.values()].sort((a, b) => b.monthlyCents - a.monthlyCents);
  return { totals, upcomingRenewals30d: upcoming, activeCount };
}
