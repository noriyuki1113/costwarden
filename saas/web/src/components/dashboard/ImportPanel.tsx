import { useRef, useState, type SubmitEvent } from 'react';
import { api, type ImportResult } from '../../lib/api';
import { cents } from '../../lib/format';

function describe(r: ImportResult): string {
  switch (r.status) {
    case 'recorded':
      return `${r.vendorName}: ${cents(r.amountCents, r.currency)} added${r.priceHike && r.diffPercent !== null ? `, price up ${r.diffPercent.toFixed(1)}%` : ''}.`;
    case 'duplicate':
      return `${r.vendorName}: already recorded.`;
    case 'gmail_confirmation_relayed':
      return 'Gmail confirmation sent to your inbox.';
    default:
      return `Skipped: ${r.reason}.`;
  }
}

export default function ImportPanel({ onImported }: { onImported: () => void }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ImportResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setResults(null);
    try {
      const form = new FormData();
      if (text.trim()) form.append('text', text);
      files.forEach((f) => form.append('files', f));
      const res = await api<{ results: ImportResult[] }>('/import', { method: 'POST', body: form });
      setResults(res.results);
      setText('');
      setFiles([]);
      if (fileRef.current) fileRef.current.value = '';
      onImported();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="max-w-2xl">
      <label htmlFor="paste" className="font-semibold">Paste an email</label>
      <p className="text-sm text-muted">Open a receipt, choose “Show original” (Gmail) or select all and copy, then paste it here.</p>
      <textarea id="paste" rows={6} className="field mt-2 font-sans text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder={'From: billing@vercel.com\nSubject: Your receipt from Vercel\n…'} />

      <label htmlFor="eml" className="mt-5 block font-semibold">Or upload .eml files</label>
      <p className="text-sm text-muted">Up to 10 at a time. In Gmail: open the email, ⋮ menu, “Download message”.</p>
      <input id="eml" ref={fileRef} type="file" accept=".eml,message/rfc822" multiple className="mt-2 block text-sm file:mr-3 file:rounded file:border file:border-rule file:bg-sheet file:px-3 file:py-1.5 file:font-semibold" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 10))} />

      <button type="submit" className="btn mt-5" disabled={busy || (!text.trim() && files.length === 0)}>
        {busy ? 'Reading invoices…' : 'Import'}
      </button>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {results && (
        <ul role="status" className="mt-4 space-y-1 border-l-2 border-rule pl-3 text-sm">
          {results.map((r, i) => (
            <li key={i}><span className="text-muted">{r.name}:</span> {describe(r)}</li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-sm text-muted">Same as forwarding: we keep the vendor, amount and dates, and discard the email.</p>
    </form>
  );
}
