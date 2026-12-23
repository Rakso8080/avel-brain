import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { ACCESS_COOKIE, hasAccessCookie } from '@/server/access';
import { getAuth } from '@/server/auth';
import { setupState } from '@/server/onboarding';
import { AppShell } from '@/components/AppShell';
import type { Me } from '@/components/AuthProvider';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Defence in depth: the middleware also checks the access cookie for these pages.
  const jar = await cookies();
  if (!hasAccessCookie(jar.get(ACCESS_COOKIE)?.value)) redirect('/access');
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
