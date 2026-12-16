import { useState } from 'react';
import CopyText from '../CopyText';

export const GMAIL_QUERY = 'invoice OR receipt OR billing OR "renewal"';

export default function SetupGuide({ address }: { address: string }) {
  const [provider, setProvider] = useState<'gmail' | 'outlook'>('gmail');
  return (
    <div>
      <p className="font-semibold">Your billing address</p>
      <CopyText value={address} label="forwarding address" className="mt-2 max-w-md" />

      <div role="tablist" aria-label="Email provider" className="mt-6 flex gap-1 border-b border-rule">
        {(['gmail', 'outlook'] as const).map((p) => (
          <button
            key={p}
            role="tab"
            type="button"
            aria-selected={provider === p}
            onClick={() => setProvider(p)}
            className={`-mb-px border-b-2 px-3 py-2 font-semibold ${provider === p ? 'border-ink' : 'border-transparent text-muted'}`}
          >
            {p === 'gmail' ? 'Gmail' : 'Outlook'}
          </button>
        ))}
      </div>

      {provider === 'gmail' ? (
        <ol className="mt-5 max-w-2xl list-decimal space-y-4 pl-5 leading-relaxed marker:font-semibold">
          <li>
            In Gmail, open <span className="font-semibold">Settings → See all settings → Forwarding and POP/IMAP</span>, choose <span className="font-semibold">Add a forwarding address</span> and paste your billing address.
            <span className="mt-1 block text-sm text-muted">Gmail emails that address a confirmation. We send it straight to your inbox. Click the link in it.</span>
          </li>
          <li>
            In the Gmail search bar, paste this query and press Enter:
            <CopyText value={GMAIL_QUERY} label="Gmail search query" className="mt-2 max-w-md" />
          </li>
          <li>
            Open the search options (the sliders icon), choose <span className="font-semibold">Create filter</span>, tick <span className="font-semibold">Forward it to</span> and pick your billing address. Save.
          </li>
        </ol>
      ) : (
        <ol className="mt-5 max-w-2xl list-decimal space-y-4 pl-5 leading-relaxed marker:font-semibold">
          <li>In Outlook, open <span className="font-semibold">Settings → Mail → Rules → Add new rule</span>.</li>
          <li>
            Condition: <span className="font-semibold">Subject or body includes</span> <code className="font-semibold">invoice</code>, <code className="font-semibold">receipt</code>, <code className="font-semibold">billing</code>, <code className="font-semibold">renewal</code>.
          </li>
          <li>Action: <span className="font-semibold">Forward to</span> your billing address. Save. No confirmation step needed.</li>
        </ol>
      )}
    </div>
  );
}
