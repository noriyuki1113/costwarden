import { useState } from 'react';

export default function PricingToggle() {
  const [yearly, setYearly] = useState(true);
  return (
    <div>
      <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded border border-rule bg-paper p-1 text-sm font-semibold">
        {[
          { v: false, label: 'Monthly' },
          { v: true, label: 'Yearly' },
        ].map((o) => (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={yearly === o.v}
            onClick={() => setYearly(o.v)}
            className={`rounded px-4 py-1.5 ${yearly === o.v ? 'bg-ink text-sheet' : 'text-ink'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="num mt-6 flex items-baseline gap-2">
        <span className="text-6xl font-extrabold tracking-tight">{yearly ? '$120' : '$15'}</span>
        <span className="text-muted">{yearly ? 'per year' : 'per month'}</span>
      </p>
      <p className="mt-1 text-sm text-muted">{yearly ? '$10 a month, billed yearly. Two months free.' : 'Billed monthly. Cancel any time.'}</p>
    </div>
  );
}
