import { useState } from 'react';

/** A value with a one-click copy button. */
export default function CopyText({ value, label, className = '' }: { value: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }
  return (
    <div className={`flex items-stretch overflow-hidden rounded border border-rule bg-white ${className}`}>
      <code className="num min-w-0 flex-1 truncate px-3 py-2.5 font-sans text-[15px] font-semibold" title={value}>{value}</code>
      <button type="button" onClick={copy} className="border-l border-rule px-3.5 text-sm font-semibold hover:bg-paper" aria-label={`Copy ${label}`}>
        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );
}
