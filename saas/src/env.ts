export interface Env {
  DB: D1Database;
  APP_URL: string;
  FORWARDING_DOMAIN: string;
  MAIL_FROM: string;
  SESSION_SECRET: string;
  LLM_API_URL: string;
  LLM_API_KEY: string;
  LLM_MODEL: string;
  RESEND_API_KEY?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_MONTHLY?: string;
  STRIPE_PRICE_YEARLY?: string;
}

export type SubscriptionStatus = 'trialing' | 'active' | 'canceled' | 'past_due';
export type BillingCycle = 'monthly' | 'yearly' | 'one_time' | 'trial';

export interface UserRow {
  id: string;
  email: string;
  forwarding_token: string;
  slack_webhook_url: string | null;
  stripe_customer_id: string | null;
  subscription_status: SubscriptionStatus;
  trial_ends_at: string | null;
  created_at: string;
}

export interface SubscriptionRow {
  id: string;
  user_id: string;
  vendor_name: string;
  vendor_key: string;
  category: string | null;
  billing_cycle: BillingCycle;
  last_amount_cents: number;
  currency: string;
  next_renewal_date: string | null;
  cancel_url: string | null;
  status: 'active' | 'archived';
  updated_at: string;
}
