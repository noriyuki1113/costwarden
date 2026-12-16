import type { BillingCycle } from '../env';
import { addDays, addMonths, daysBetween } from './dates';

/** Reminders go out exactly this many days before a renewal. */
export const REMINDER_WINDOWS = [14, 3] as const;
export type ReminderWindow = (typeof REMINDER_WINDOWS)[number];

/** The renewal dates the daily cron looks for, keyed by window. */
export function reminderTargetDates(todayIso: string): Record<ReminderWindow, string> {
  return { 14: addDays(todayIso, 14), 3: addDays(todayIso, 3) };
}

/** Returns 14 or 3 when the renewal falls exactly in that window, otherwise null. */
export function matchReminderWindow(todayIso: string, renewalIso: string | null): ReminderWindow | null {
  if (!renewalIso) return null;
  const days = daysBetween(todayIso, renewalIso);
  return (REMINDER_WINDOWS as readonly number[]).includes(days) ? (days as ReminderWindow) : null;
}

/**
 * Monthly plans renew 12 times a year, so a 14-day heads-up every month is noise:
 * they get only the 3-day reminder. Yearly renewals and trials ending get both.
 */
export function shouldSendReminder(cycle: BillingCycle, window: ReminderWindow): boolean {
  if (cycle === 'one_time') return false;
  if (cycle === 'monthly') return window === 3;
  return true;
}

/** Next renewal after a charge on `billedIso`, when the invoice didn't state one. */
export function inferNextRenewal(billedIso: string, cycle: BillingCycle): string | null {
  if (cycle === 'monthly') return addMonths(billedIso, 1);
  if (cycle === 'yearly') return addMonths(billedIso, 12);
  return null;
}

/**
 * When a renewal date has passed with no new invoice forwarded, roll it forward by whole
 * cycles so future reminders keep firing. Returns null when nothing changes.
 */
export function rollForwardRenewal(renewalIso: string, cycle: BillingCycle, todayIso: string): string | null {
  if (cycle !== 'monthly' && cycle !== 'yearly') return null;
  if (daysBetween(todayIso, renewalIso) >= 0) return null;
  const step = cycle === 'monthly' ? 1 : 12;
  let n = 1;
  let next = addMonths(renewalIso, step);
  while (daysBetween(todayIso, next) < 0 && n < 1200) {
    n += 1;
    next = addMonths(renewalIso, step * n); // offset from the anchor so month-end days don't drift
  }
  return next;
}
