import { redirect } from 'next/navigation';
import { setupState } from '@/server/onboarding';
import { getAuth } from '@/server/auth';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const setup = await setupState();
  if (!setup.setup_complete) redirect('/onboarding');
  const auth = await getAuth();
  if (!auth) redirect('/login');
  if (!auth.workspace.settings?.onboarding_done) redirect('/onboarding');
  redirect('/command');
}
