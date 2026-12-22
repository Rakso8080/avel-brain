import { redirect } from 'next/navigation';
import { getAuth } from '@/server/auth';
import { setupState } from '@/server/onboarding';
import { OnboardingWizard } from './OnboardingWizard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Welcome — AVEL BRAIN' };

export default async function OnboardingPage() {
  const setup = await setupState();
  const auth = setup.setup_complete ? await getAuth() : null;
  if (auth && auth.workspace.settings?.onboarding_done) redirect('/command');
  if (setup.setup_complete && !auth) redirect('/login');
  return (
    <OnboardingWizard
      mode={setup.setup_complete ? 'continue' : 'first'}
      workspace={auth ? { name: auth.workspace.name, language: auth.workspace.language, timezone: auth.workspace.timezone, currency: auth.workspace.currency } : null}
      ownerName={auth?.user.name ?? ''}
    />
  );
}
