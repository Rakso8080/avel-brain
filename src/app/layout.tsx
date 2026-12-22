import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'AVEL BRAIN — AI Business Operating System',
  description:
    'AVEL BRAIN connects ideas, business intelligence, AI agents, knowledge, strategy and execution into one self-hosted operating system for your business.',
  applicationName: 'AVEL BRAIN',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#05070b',
  width: 'device-width',
  initialScale: 1,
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

function AmbientField() {
  return (
    /* Ambient light field */
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[#05070b]" />
      <div className="absolute -top-[28rem] left-1/2 h-[56rem] w-[80rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(59,139,255,0.22),transparent)] blur-2xl" />
      <div className="absolute -top-40 right-[-10rem] h-[36rem] w-[36rem] rounded-full bg-[radial-gradient(closest-side,rgba(127,227,255,0.10),transparent)] blur-2xl" />
      <div className="absolute bottom-[-18rem] left-[-10rem] h-[40rem] w-[40rem] rounded-full bg-[radial-gradient(closest-side,rgba(124,58,237,0.10),transparent)] blur-3xl" />
      <div className="absolute inset-0 bg-grid opacity-70" />
    </div>
  );
}
