'use client';

import { useEffect } from 'react';
import { reportClientError } from '@/lib/reportError';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, { scope: 'global', digest: error.digest });
  }, [error]);
  return (
    <html lang="en">
      <body style={{ background: '#04070d', color: '#e6edf7', fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0 }}>
        <div style={{ maxWidth: 420, padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 18, fontWeight: 600 }}>AVEL BRAIN hit an unexpected error</h1>
          <p style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5, color: '#9aa8bd' }}>
            The error was logged. Reload the app to continue.
          </p>
          <button type="button" onClick={() => reset()} style={{ marginTop: 16, padding: '8px 14px', borderRadius: 8, border: '1px solid #2a3a52', background: '#122033', color: '#e6edf7', cursor: 'pointer' }}>
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
