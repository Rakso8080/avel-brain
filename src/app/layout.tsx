import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AmbientField } from '@/components/AmbientField';

export const metadata: Metadata = {
  title: 'AVEL BRAIN — AI Business Operating System',
  description:
    'AVEL BRAIN connects ideas, business intelligence, AI agents, knowledge, strategy and execution into one self-hosted operating system for your business.',
  applicationName: 'AVEL BRAIN',
  robots: { index: false, follow: false },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true,
    title: 'AVEL BRAIN',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  themeColor: '#04070d',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">
        <AmbientField />
        {children}
      </body>
    </html>
  );
}
