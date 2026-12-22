import { redirect } from 'next/navigation';
import { getAuth } from '@/server/auth';
import { setupState } from '@/server/onboarding';
import { AppShell } from '@/components/AppShell';
import type { Me } from '@/components/AuthProvider';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const setup = await setupState();
  if (!setup.setup_complete) redirect('/onboarding');
  const auth = await getAuth();
  if (!auth) redirect('/login');
  if (!auth.workspace.settings?.onboarding_done) redirect('/onboarding');
  const initial: Me = {
    user: auth.user,
    workspace: auth.workspace,
    role: auth.role,
    workspaces: auth.workspaces,
  };
  return <AppShell initial={initial}>{children}</AppShell>;
}
