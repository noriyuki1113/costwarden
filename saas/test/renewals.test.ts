import { describe, expect, it } from 'vitest';
import { addMonths, daysBetween } from '../src/lib/dates';
import { inferNextRenewal, matchReminderWindow, reminderTargetDates, rollForwardRenewal, shouldSendReminder } from '../src/lib/renewals';

describe('cron renewal date matching', () => {
  const today = '2026-12-16';

  it('targets exactly 14 and 3 days ahead', () => {
    expect(reminderTargetDates(today)).toEqual({ 14: '2026-12-30', 3: '2026-12-19' });
  });

  it('crosses month and year boundaries', () => {
    expect(reminderTargetDates('2026-12-25')).toEqual({ 14: '2027-01-08', 3: '2026-12-28' });
    expect(reminderTargetDates('2028-02-20')).toEqual({ 14: '2028-03-05', 3: '2028-02-23' }); // leap year
  });

  it('matches renewals exactly 14 or 3 days out', () => {
    expect(matchReminderWindow(today, '2026-12-30')).toBe(14);
    expect(matchReminderWindow(today, '2026-12-19')).toBe(3);
  });

  it('does not match neighbouring days', () => {
    for (const d of ['2026-12-29', '2026-12-31', '2026-12-18', '2026-12-20', '2026-12-16', '2026-12-13']) {
      expect(matchReminderWindow(today, d)).toBeNull();
    }
  });

  it('handles missing renewal dates', () => {
    expect(matchReminderWindow(today, null)).toBeNull();
  });

  it('is not affected by DST (dates are UTC calendar days)', () => {
    expect(matchReminderWindow('2027-03-01', '2027-03-15')).toBe(14); // spans US DST start
    expect(matchReminderWindow('2027-10-28', '2027-10-31')).toBe(3); // spans EU DST end
  });

  it('sends both reminders for yearly renewals and trials, only 3-day for monthly', () => {
    expect(shouldSendReminder('yearly', 14)).toBe(true);
    expect(shouldSendReminder('yearly', 3)).toBe(true);
    expect(shouldSendReminder('trial', 14)).toBe(true);
    expect(shouldSendReminder('monthly', 14)).toBe(false);
    expect(shouldSendReminder('monthly', 3)).toBe(true);
    expect(shouldSendReminder('one_time', 3)).toBe(false);
  });
});

describe('renewal date inference', () => {
  it('adds one cycle when the invoice gives no renewal date', () => {
    expect(inferNextRenewal('2026-12-16', 'monthly')).toBe('2027-01-16');
    expect(inferNextRenewal('2026-12-16', 'yearly')).toBe('2027-12-16');
    expect(inferNextRenewal('2026-12-16', 'one_time')).toBeNull();
  });

  it('clamps month ends', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
  });

  it('rolls stale renewal dates forward without drifting', () => {
    expect(rollForwardRenewal('2026-10-31', 'monthly', '2026-12-16')).toBe('2026-12-31');
    expect(rollForwardRenewal('2025-03-01', 'yearly', '2026-12-16')).toBe('2027-03-01');
    expect(rollForwardRenewal('2026-12-20', 'monthly', '2026-12-16')).toBeNull(); // still in the future
    expect(rollForwardRenewal('2026-12-01', 'one_time', '2026-12-16')).toBeNull();
  });

  it('daysBetween counts calendar days', () => {
    expect(daysBetween('2026-12-16', '2027-01-01')).toBe(16);
    expect(daysBetween('2026-12-16', '2026-12-10')).toBe(-6);
  });
});
