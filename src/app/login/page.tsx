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
    <main className="relative flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex justify-center">
          <Brand size={38} />
        </div>
        <div className="glass-strong rounded-3xl p-7 sm:p-8">
          <h1 className="font-display text-[24px] font-semibold tracking-tight text-mist-50">Welcome back</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-mist-300">Sign in to your Business Brain and continue where you left off.</p>
          <LoginForm />
        </div>
        <p className="mt-6 text-center text-xs text-mist-500">
          Self-hosted installation · Your data stays on your infrastructure.
        </p>
      </div>
    </main>
  );
}
