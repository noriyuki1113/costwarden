import { describe, expect, it } from 'vitest';
import { calculateLoss, DEFAULT_INPUT } from './calculator';

describe('loss calculator', () => {
  it('computes each loss bucket from visible inputs', () => {
    const r = calculateLoss(DEFAULT_INPUT);
    // 12 * 24 * 12 = 3456 monthly-billed per year; 3 * 240 = 720 annual
    expect(r.yearlySpend).toBe(4176);
    expect(r.zombie).toBe(691.2); // 20% of 3456
    expect(r.surpriseRenewals).toBe(237.6); // 33% of 720
    expect(r.priceHikes).toBe(87.12); // (4176 - 691.2) * .25 * .2 * .5
    expect(r.total).toBe(1015.92);
  });

  it('clamps nonsense input', () => {
    const r = calculateLoss({ ...DEFAULT_INPUT, unusedPercent: 400, monthlyCount: -3, annualCount: Number.NaN });
    expect(r.zombie).toBe(0);
    expect(r.surpriseRenewals).toBe(0);
    expect(r.total).toBeGreaterThanOrEqual(0);
  });
});
