import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { Brand } from '@/components/Brand';
import { ACCESS_COOKIE, accessGateEnabled, hasAccessCookie } from '@/server/access';
import { AccessForm } from './AccessForm';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Access code — AVEL BRAIN',
  robots: { index: false, follow: false },
};

function safeNext(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/access')) return '/';
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return '/';
  return raw;
}

export default async function AccessPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const sp = await searchParams;
  const nextPath = safeNext(sp.next);
  if (!accessGateEnabled()) redirect(nextPath);
  const jar = await cookies();
  if (hasAccessCookie(jar.get(ACCESS_COOKIE)?.value)) redirect(nextPath);

  return (
    <main className="relative flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-[420px]">
        <div className="mb-8 flex justify-center">
          <Brand size={38} />
        </div>
        <div className="glass-strong rounded-3xl p-7 sm:p-8">
          <h1 className="font-display text-[24px] font-semibold tracking-tight text-mist-50">Enter the access code</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-mist-300">
            This AVEL BRAIN installation is protected. Enter the access code one time to open it. This browser will
            remember you for one year.
          </p>
          <AccessForm next={nextPath} />
        </div>
        <p className="mt-6 text-center text-xs text-mist-500">
          Self-hosted installation · Your data stays on your infrastructure.
        </p>
      </div>
    </main>
  );
}
