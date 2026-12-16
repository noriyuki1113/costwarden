export type BillingCycle = 'monthly' | 'yearly' | 'one_time' | 'trial';

export interface Me {
  email: string;
  forwardingAddress: string;
  subscriptionStatus: 'trialing' | 'active' | 'canceled' | 'past_due';
  trialEndsAt: string | null;
  entitled: boolean;
  slackWebhookHint: string | null;
  hasBillingAccount: boolean;
}

export interface Subscription {
  id: string;
  vendor_name: string;
  category: string | null;
  billing_cycle: BillingCycle;
  last_amount_cents: number;
  currency: string;
  next_renewal_date: string | null;
  cancel_url: string | null;
  status: 'active' | 'archived';
  updated_at: string;
  last_diff_percent: number | null;
}

export interface Kpis {
  totals: { currency: string; monthlyCents: number; annualCents: number }[];
  upcomingRenewals30d: number;
  activeCount: number;
}

export type ImportResult =
  | { name: string; status: 'gmail_confirmation_relayed' }
  | { name: string; status: 'ignored'; reason: string }
  | { name: string; status: 'duplicate'; vendorName: string }
  | { name: string; status: 'recorded'; vendorName: string; amountCents: number; currency: string; diffPercent: number | null; priceHike: boolean };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const res = await fetch(`/api${path}`, {
    credentials: 'same-origin',
    ...rest,
    headers: json !== undefined ? { 'content-type': 'application/json', ...rest.headers } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status}).`, res.status);
  return data;
}
