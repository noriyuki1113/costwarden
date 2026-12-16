import type { SubscriptionStatus } from '../env';

/** Whether the account may use paid features (ingestion and alerts). */
export function isEntitled(user: { subscription_status: SubscriptionStatus; trial_ends_at: string | null }, now = new Date()): boolean {
  if (user.subscription_status === 'active') return true;
  if (user.subscription_status === 'trialing') {
    return !user.trial_ends_at || new Date(user.trial_ends_at).getTime() > now.getTime();
  }
  return false;
}
