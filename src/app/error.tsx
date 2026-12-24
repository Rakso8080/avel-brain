'use client';

import { useEffect } from 'react';
import { reportClientError } from '@/lib/reportError';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, { scope: 'page', digest: error.digest });
  }, [error]);
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <p className="font-display text-[18px] font-semibold text-mist-50">Something went wrong on this page</p>
      <p className="mt-2 max-w-md text-[13px] leading-relaxed text-mist-400">
        The error was logged for your workspace administrator. Try again, or return to the Command Center.
      </p>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={() => reset()} className="btn btn-primary btn-sm">
          Try again
        </button>
        <a href="/command" className="btn btn-secondary btn-sm">
          Open Command Center
        </a>
      </div>
    </div>
  );
}
