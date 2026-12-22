'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, KeyRound } from 'lucide-react';
import { api, errorMessage } from '@/lib/client';
import { Button, Field, InfoNote, Input } from '@/components/ui';

export function AccessForm({ next }: { next: string }) {
  const [code, setCode] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await api('/api/access', { body: { code } });
      window.location.assign(next || '/');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
      {error ? <InfoNote tone="red">{error}</InfoNote> : null}
      <Field label="Access code" htmlFor="access-code">
        <div className="relative">
          <Input
            id="access-code"
            type={show ? 'text' : 'password'}
            autoComplete="off"
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Paste your access code"
            className="pr-11"
            autoFocus
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? 'Hide access code' : 'Show access code'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-mist-400 transition hover:bg-white/8 hover:text-mist-100"
          >
            {show ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </div>
      </Field>
      <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-2 w-full" icon={busy ? undefined : ArrowRight}>
        {busy ? 'Checking code…' : 'Continue'}
      </Button>
      <p className="flex items-start gap-2 pt-1 text-xs leading-relaxed text-mist-400">
        <KeyRound size={13} className="mt-0.5 shrink-0" />
        You only enter the code once. If you do not have it, ask the person who installed this server.
      </p>
    </form>
  );
}
