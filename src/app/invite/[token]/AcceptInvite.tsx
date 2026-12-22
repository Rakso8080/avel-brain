'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowRight, Building2, Eye, EyeOff, Mail } from 'lucide-react';
import { api, ApiClientError, errorMessage } from '@/lib/client';
import { ROLE_LABELS, type Role } from '@/lib/types';
import { Button, Field, InfoNote, Input, Skeleton } from '@/components/ui';

interface InviteInfo {
  valid: boolean;
  reason: string | null;
  workspace_name?: string;
  email?: string;
  role?: Role;
  invited_by_name?: string | null;
  has_account?: boolean;
}

export function AcceptInvite({ token }: { token: string }) {
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<InviteInfo>(`/api/invites/accept/${encodeURIComponent(token)}`)
      .then(setInfo)
      .catch((err) => setError(errorMessage(err)));
  }, [token]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await api(`/api/invites/accept/${encodeURIComponent(token)}`, { body: { name: info?.has_account ? undefined : name, password } });
      window.location.assign('/command');
    } catch (err) {
      if (err instanceof ApiClientError) setError(errorMessage(err));
      else setError(errorMessage(err));
      setBusy(false);
    }
  }

  if (error && !info) {
    return (
      <div className="glass-strong rounded-3xl p-7">
        <h1 className="font-display text-[22px] font-semibold tracking-tight text-mist-50">Invitation unavailable</h1>
        <p className="mt-2 text-sm leading-relaxed text-mist-300">{error}</p>
        <Link href="/login" className="btn btn-primary mt-6 w-full">
          Go to sign in <ArrowRight size={14} />
        </Link>
      </div>
    );
  }

  if (!info) {
    return (
      <div className="glass-strong space-y-3 rounded-3xl p-7">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    );
  }

  if (!info.valid) {
    return (
      <div className="glass-strong rounded-3xl p-7">
        <h1 className="font-display text-[22px] font-semibold tracking-tight text-mist-50">This invitation link cannot be used</h1>
        <p className="mt-2 text-sm leading-relaxed text-mist-300">{info.reason || 'The invitation is not valid.'}</p>
        <div className="mt-6 flex flex-col gap-2">
          <Link href="/login" className="btn btn-primary w-full">
            Sign in instead <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="glass-strong rounded-3xl p-7 sm:p-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-azure-400/25 bg-azure-500/10 text-azure-200">
          <Building2 size={20} />
        </span>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-azure-300/80">Workspace invitation</p>
          <h1 className="font-display text-[22px] font-semibold tracking-tight text-mist-50">Join {info.workspace_name}</h1>
        </div>
      </div>
      <p className="mt-4 text-sm leading-relaxed text-mist-300">
        {info.invited_by_name ? (
          <>
            <span className="font-medium text-mist-100">{info.invited_by_name}</span> invited you to join as{' '}
          </>
        ) : (
          'You have been invited to join as '
        )}
        <span className="font-medium text-azure-200">{ROLE_LABELS[info.role as Role] ?? info.role}</span>.
      </p>
      <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/[0.06] bg-black/20 px-3 py-2 text-[13px] text-mist-200">
        <Mail size={14} className="text-mist-400" /> {info.email}
      </div>

      <form onSubmit={submit} className="mt-5 space-y-4">
        {error ? <InfoNote tone="red">{error}</InfoNote> : null}
        {info.has_account ? (
          <InfoNote tone="blue">This email already has an AVEL BRAIN account. Enter your existing password to join this workspace.</InfoNote>
        ) : (
          <Field label="Your full name" htmlFor="inv-name">
            <Input id="inv-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Morgan" autoComplete="name" autoFocus />
          </Field>
        )}
        <Field
          label={info.has_account ? 'Account password' : 'Create a password'}
          htmlFor="inv-pass"
          hint={info.has_account ? undefined : 'At least 10 characters. Your account is created on this self-hosted installation only.'}
        >
          <div className="relative">
            <Input
              id="inv-pass"
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={info.has_account ? 'Your password' : 'Choose a strong password'}
              autoComplete={info.has_account ? 'current-password' : 'new-password'}
              className="pr-11"
              autoFocus={!!info.has_account}
            />
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-mist-400 hover:bg-white/8 hover:text-mist-100" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy} icon={busy ? undefined : ArrowRight}>
          {busy ? 'Joining workspace…' : info.has_account ? 'Join workspace' : 'Create account & join'}
        </Button>
      </form>
    </div>
  );
}
