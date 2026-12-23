import { redirect } from 'next/navigation';
import { getAuth } from '@/server/auth';
import { setupState } from '@/server/onboarding';
import { Brand } from '@/components/Brand';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Sign in — AVEL BRAIN' };

export default async function LoginPage() {
  const setup = await setupState();
  if (!setup.setup_complete) redirect('/onboarding');
  const auth = await getAuth();
  if (auth && auth.workspace.settings?.onboarding_done) redirect('/command');
  if (auth) redirect('/onboarding');

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[760px] w-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.045]" />
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[1080px] w-[1080px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.03]" />
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(80,170,255,0.14),transparent_66%)] blur-2xl" />
      <div className="relative w-full max-w-[430px]">
        <div className="mb-8 flex flex-col items-center gap-3">
          <Brand size={38} />
          <p className="font-mono text-[9.5px] uppercase tracking-[0.28em] text-mist-500">Private intelligence gateway</p>
        </div>
        <div className="glass-strong auth-shell rounded-[28px] p-7 sm:p-8">
          <div className="page-eyebrow">Secure entry</div>
          <h1 className="font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.035em] text-mist-50">Welcome back.</h1>
          <p className="mt-2 text-sm leading-relaxed text-mist-300">Sign in to your Business Brain and continue where you left off.</p>
          <LoginForm />
        </div>
        <p className="mt-6 text-center font-mono text-[9.5px] uppercase tracking-[0.18em] text-mist-500">
          Self-hosted installation · Your data stays on your infrastructure
        </p>
      </div>
    </main>
  );
}
