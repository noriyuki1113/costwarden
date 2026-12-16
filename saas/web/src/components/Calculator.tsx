import { useId, useMemo, useState } from 'react';
import { calculateLoss, DEFAULT_INPUT, type CalculatorInput } from '../lib/calculator';
import { money } from '../lib/format';

type Key = keyof CalculatorInput;

function Field(props: { label: string; hint?: string; value: number; onChange: (n: number) => void; prefix?: string; suffix?: string; step?: number; max?: number }) {
  const id = useId();
  return (
    <div className="grid grid-cols-[1fr_8.5rem] items-center gap-4 border-t border-rule py-3 first:border-t-0">
      <label htmlFor={id} className="text-[15px] leading-snug">
        {props.label}
        {props.hint && <span className="block text-sm text-muted">{props.hint}</span>}
      </label>
      <div className="flex items-center rounded border border-rule bg-white focus-within:border-ink focus-within:outline focus-within:outline-3 focus-within:outline-marker">
        {props.prefix && <span className="pl-3 text-muted">{props.prefix}</span>}
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          max={props.max}
          step={props.step ?? 1}
          value={Number.isFinite(props.value) ? props.value : ''}
          onChange={(e) => props.onChange(e.target.value === '' ? 0 : Number(e.target.value))}
          className="num w-full min-w-0 bg-transparent px-3 py-2 text-right outline-none"
        />
        {props.suffix && <span className="pr-3 text-muted">{props.suffix}</span>}
      </div>
    </div>
  );
}

export default function Calculator() {
  const [input, setInput] = useState<CalculatorInput>(DEFAULT_INPUT);
  const set = (k: Key) => (n: number) => setInput((prev) => ({ ...prev, [k]: n }));
  const r = useMemo(() => calculateLoss(input), [input]);
  const ratio = r.total > 0 ? Math.round(r.total / r.costwardenYearly) : 0;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-14">
      <form className="space-y-8" onSubmit={(e) => e.preventDefault()} aria-label="Your subscriptions">
        <fieldset>
          <legend className="mb-1 text-lg font-semibold">Monthly tools</legend>
          <Field label="How many tools bill you monthly?" value={input.monthlyCount} onChange={set('monthlyCount')} max={500} />
          <Field label="Average monthly price" prefix="$" value={input.monthlyAvg} onChange={set('monthlyAvg')} step={0.5} />
          <Field label="Share nobody really uses" hint="Seats for people who left, side-project hosting, the tool you tried once." suffix="%" value={input.unusedPercent} onChange={set('unusedPercent')} max={100} />
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-lg font-semibold">Annual plans</legend>
          <Field label="How many renew once a year?" value={input.annualCount} onChange={set('annualCount')} max={500} />
          <Field label="Average annual price" prefix="$" value={input.annualAvg} onChange={set('annualAvg')} step={1} />
          <Field label="Renewals you'd cancel with a heads-up" suffix="%" value={input.annualRegretPercent} onChange={set('annualRegretPercent')} max={100} />
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-lg font-semibold">Price increases</legend>
          <Field label="Vendors that raise prices each year" suffix="%" value={input.hikeSharePercent} onChange={set('hikeSharePercent')} max={100} />
          <Field label="Typical increase" suffix="%" value={input.hikeSizePercent} onChange={set('hikeSizePercent')} max={500} />
        </fieldset>
      </form>

      <div className="lg:sticky lg:top-8 lg:self-start">
        <div className="rounded-md border border-rule bg-sheet p-6 shadow-[0_1px_0_#c9d6ce,0_12px_32px_-18px_rgba(31,42,46,.35)]" aria-live="polite">
          <p className="text-sm text-muted">Estimated yearly leak</p>
          <p className="num mt-1 text-5xl font-extrabold tracking-tight">{money(r.total, 'USD', 0)}</p>
          <p className="num mt-1 text-sm text-muted">of {money(r.yearlySpend, 'USD', 0)} you spend on software a year</p>

          <dl className="num mt-6 divide-y divide-dashed divide-rule border-y border-dashed border-rule text-[15px]">
            <div className="flex justify-between gap-4 py-2.5"><dt>Unused monthly tools</dt><dd>{money(r.zombie, 'USD', 0)}</dd></div>
            <div className="flex justify-between gap-4 py-2.5"><dt>Annual renewals you missed</dt><dd>{money(r.surpriseRenewals, 'USD', 0)}</dd></div>
            <div className="flex justify-between gap-4 py-2.5"><dt>Price increases nobody noticed</dt><dd>{money(r.priceHikes, 'USD', 0)}</dd></div>
          </dl>

          <p className="mt-5 text-[15px] leading-relaxed">
            {ratio >= 2 ? (
              <>That's about <span className="marker num font-semibold">{ratio}×</span> what CostWarden costs per year ($120).</>
            ) : (
              <>Your stack is tight. CostWarden costs $120 a year, so it pays off once it catches one renewal or price hike.</>
            )}
          </p>
          <a href="/app" className="btn mt-5 w-full">Start 14-day free trial</a>
        </div>
        <p className="mt-3 text-sm text-muted">Calculated in your browser. Nothing you type here is sent anywhere.</p>
      </div>
    </div>
  );
}
