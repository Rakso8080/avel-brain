import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { Brand } from '@/components/Brand';
import { ACCESS_COOKIE, hasAccessCookie } from '@/server/access';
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
  const jar = await cookies();
  if (hasAccessCookie(jar.get(ACCESS_COOKIE)?.value)) redirect(nextPath);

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
          <div className="page-eyebrow">Protected installation</div>
          <h1 className="font-display text-[30px] font-semibold leading-[1.05] tracking-[-0.035em] text-mist-50">Enter the access code.</h1>
          <p className="mt-2 text-sm leading-relaxed text-mist-300">
            This AVEL BRAIN installation is protected. Enter the access code one time to open it. This browser will
            remember you for one year.
          </p>
          <AccessForm next={nextPath} />
        </div>
        <p className="mt-6 text-center font-mono text-[9.5px] uppercase tracking-[0.18em] text-mist-500">
          Self-hosted installation · Your data stays on your infrastructure
        </p>
      </div>
    </main>
  );
}
