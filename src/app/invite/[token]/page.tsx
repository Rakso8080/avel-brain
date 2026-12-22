import { Brand } from '@/components/Brand';
import { AcceptInvite } from './AcceptInvite';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Workspace invitation — AVEL BRAIN' };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-[460px]">
        <div className="mb-8 flex justify-center">
          <Brand size={38} />
        </div>
        <AcceptInvite token={token} />
        <p className="mt-6 text-center text-xs text-mist-500">Self-hosted installation · Your data stays on the workspace&apos;s infrastructure.</p>
      </div>
    </main>
  );
}
