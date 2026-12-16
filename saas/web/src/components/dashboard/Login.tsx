import { useState, type SubmitEvent } from 'react';
import { api } from '../../lib/api';

export default function Login({ expired }: { expired: boolean }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(expired ? 'That sign-in link has expired or was already used. Request a new one.' : null);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    setError(null);
    setState('sending');
    try {
      await api('/auth/request', { method: 'POST', json: { email } });
      setState('sent');
    } catch (err) {
      setError((err as Error).message);
      setState('idle');
    }
  }

  return (
    <main className="mx-auto flex min-h-[80vh] max-w-md flex-col justify-center px-5">
      <a href="/" className="mb-10 flex items-center gap-2.5 text-lg font-extrabold tracking-tight">
        <img src="/favicon.svg" alt="" width={26} height={26} />CostWarden
      </a>
      {state === 'sent' ? (
        <div role="status">
          <h1 className="text-3xl font-extrabold tracking-tight">Check your inbox</h1>
          <p className="mt-3 leading-relaxed text-muted">
            We sent a sign-in link to <span className="font-semibold text-ink">{email}</span>. It works once and expires in 15 minutes.
          </p>
          <button type="button" className="mt-6 font-semibold underline underline-offset-4" onClick={() => setState('idle')}>Use a different email</button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <h1 className="text-3xl font-extrabold tracking-tight">Sign in or start your trial</h1>
          <p className="mt-3 leading-relaxed text-muted">No password. We email you a link. New accounts get 14 days free, no card needed.</p>
          <label htmlFor="email" className="mt-8 block font-semibold">Email</label>
          <input id="email" type="email" autoComplete="email" required className="field mt-2" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@studio.dev" aria-describedby={error ? 'login-error' : undefined} />
          {error && <p id="login-error" role="alert" className="mt-2 text-sm text-danger">{error}</p>}
          <button type="submit" className="btn mt-5 w-full" disabled={state === 'sending' || !email}>
            {state === 'sending' ? 'Sending link…' : 'Email me a sign-in link'}
          </button>
        </form>
      )}
    </main>
  );
}
