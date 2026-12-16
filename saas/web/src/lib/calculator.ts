/** "Zombie SaaS & price-hike loss" model. Every number is visible to the visitor; nothing leaves the browser. */
export interface CalculatorInput {
  /** Monthly-billed tools */
  monthlyCount: number;
  monthlyAvg: number;
  /** Share of monthly tools nobody uses anymore, 0–100 */
  unusedPercent: number;
  /** Annual plans */
  annualCount: number;
  annualAvg: number;
  /** Share of annual renewals you'd have cancelled or downgraded with a reminder, 0–100 */
  annualRegretPercent: number;
  /** Share of vendors that raise prices in a year, 0–100 */
  hikeSharePercent: number;
  /** Average size of a price increase, 0–100 */
  hikeSizePercent: number;
}

export interface CalculatorResult {
  zombie: number;
  surpriseRenewals: number;
  priceHikes: number;
  total: number;
  yearlySpend: number;
  /** CostWarden yearly plan */
  costwardenYearly: number;
}

export const DEFAULT_INPUT: CalculatorInput = {
  monthlyCount: 12,
  monthlyAvg: 24,
  unusedPercent: 20,
  annualCount: 3,
  annualAvg: 240,
  annualRegretPercent: 33,
  hikeSharePercent: 25,
  hikeSizePercent: 20,
};

const clamp = (n: number, lo: number, hi: number) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo);
const round2 = (n: number) => Math.round(n * 100) / 100;

export function calculateLoss(raw: CalculatorInput): CalculatorResult {
  const i = {
    monthlyCount: clamp(raw.monthlyCount, 0, 500),
    monthlyAvg: clamp(raw.monthlyAvg, 0, 100_000),
    unusedPercent: clamp(raw.unusedPercent, 0, 100),
    annualCount: clamp(raw.annualCount, 0, 500),
    annualAvg: clamp(raw.annualAvg, 0, 1_000_000),
    annualRegretPercent: clamp(raw.annualRegretPercent, 0, 100),
    hikeSharePercent: clamp(raw.hikeSharePercent, 0, 100),
    hikeSizePercent: clamp(raw.hikeSizePercent, 0, 500),
  };
  const monthlyYearly = i.monthlyCount * i.monthlyAvg * 12;
  const annualYearly = i.annualCount * i.annualAvg;
  const yearlySpend = monthlyYearly + annualYearly;

  const zombie = monthlyYearly * (i.unusedPercent / 100);
  const surpriseRenewals = annualYearly * (i.annualRegretPercent / 100);
  // Hikes hit the tools you still pay for. On average a hike lands mid-year, so half a year of it is felt.
  const priceHikes = (yearlySpend - zombie) * (i.hikeSharePercent / 100) * (i.hikeSizePercent / 100) * 0.5;

  return {
    zombie: round2(zombie),
    surpriseRenewals: round2(surpriseRenewals),
    priceHikes: round2(priceHikes),
    total: round2(zombie + surpriseRenewals + priceHikes),
    yearlySpend: round2(yearlySpend),
    costwardenYearly: 120,
  };
}
