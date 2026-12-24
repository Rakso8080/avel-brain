'use client';

import Link from 'next/link';
import { Activity, ArrowUpRight, FolderKanban, Lightbulb, Radar, Rocket, Scale, type LucideIcon } from 'lucide-react';
import clsx from 'clsx';
import { Card } from '@/components/ui';

interface JourneyCounts {
  opportunities?: number;
  ideas?: number;
  ideas_validated?: number;
  ideas_building?: number;
  projects_active?: number;
  tasks_open?: number;
  simulations?: number;
}

interface JourneyCardProps {
  counts: JourneyCounts | null;
  aiConfigured: boolean;
}

interface Step {
  key: string;
  title: string;
  detail: string;
  href: string;
  icon: LucideIcon;
}

function currentStep(counts: JourneyCounts): number {
  if ((counts.opportunities ?? 0) === 0) return 1;
  if ((counts.ideas ?? 0) === 0) return 2;
  if ((counts.ideas_validated ?? 0) + (counts.ideas_building ?? 0) === 0) return 2;
  if ((counts.projects_active ?? 0) === 0) return 4;
  return 6;
}

export function JourneyCard({ counts, aiConfigured }: JourneyCardProps) {
  const active = counts ? (aiConfigured ? currentStep(counts) : 1) : 0;

  const steps: Step[] = counts
    ? [
        {
          key: 'research',
          title: 'Research',
          detail: `${counts.opportunities ?? 0} opportunit${(counts.opportunities ?? 0) === 1 ? 'y' : 'ies'} found`,
          href: '/discover',
          icon: Radar,
        },
        {
          key: 'ideas',
          title: 'Shape ideas',
          detail: `${counts.ideas ?? 0} idea${(counts.ideas ?? 0) === 1 ? '' : 's'} · ${(counts.ideas_validated ?? 0) + (counts.ideas_building ?? 0)} validated`,
          href: '/ideas',
          icon: Lightbulb,
        },
        {
          key: 'decide',
          title: 'Decide',
          detail: 'Frame options, record the choice',
          href: '/decisions',
          icon: Scale,
        },
        {
          key: 'build',
          title: 'Build',
          detail: `${counts.projects_active ?? 0} active · ${counts.tasks_open ?? 0} open task${(counts.tasks_open ?? 0) === 1 ? '' : 's'}`,
          href: '/projects',
          icon: FolderKanban,
        },
        {
          key: 'launch',
          title: 'Launch',
          detail: 'Stages, documents, compliance',
          href: '/launch',
          icon: Rocket,
        },
        {
          key: 'measure',
          title: 'Measure',
          detail: `${counts.simulations ?? 0} simulation${(counts.simulations ?? 0) === 1 ? '' : 's'} saved`,
          href: '/analytics',
          icon: Activity,
        },
      ]
    : [];

  return (
    <Card className="ops-panel mb-4" padded={false}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-white/[0.06] px-4 py-3">
        <h2 className="font-display text-[13.5px] font-semibold tracking-[-0.004em] text-mist-50">Your path from research to business</h2>
        <p className="text-[11px] text-mist-500">Start with research, shape an idea, then build and measure.</p>
      </div>
      {!counts ? (
        <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-[76px] animate-pulse rounded-[4px] border border-white/[0.06] bg-white/[0.02]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-6">
          {steps.map((step, i) => {
            const isActive = active === i + 1;
            const Icon = step.icon;
            return (
              <Link
                key={step.key}
                href={step.href}
                aria-current={isActive ? 'step' : undefined}
                className={clsx(
                  'group relative flex min-h-[76px] flex-col gap-1.5 rounded-[4px] border px-3 py-2.5 transition',
                  isActive
                    ? 'border-azure-400/45 bg-azure-500/[0.08] shadow-[0_0_0_1px_rgba(56,189,248,0.12),0_0_18px_rgba(56,189,248,0.10)]'
                    : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]'
                )}
              >
                <span className="flex items-center justify-between gap-2">
                  <span
                    className={clsx(
                      'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-semibold tabular-nums',
                      isActive ? 'border-azure-400/60 bg-azure-500/20 text-azure-100' : 'border-white/10 text-mist-500'
                    )}
                  >
                    {i + 1}
                  </span>
                  <Icon size={13} className={isActive ? 'text-azure-200' : 'text-mist-500'} />
                </span>
                <span className="min-w-0">
                  <span className="flex items-center gap-1 text-[12.5px] font-medium leading-tight text-mist-50">
                    {step.title}
                    <ArrowUpRight size={11} className="shrink-0 text-mist-600 transition group-hover:text-azure-300" />
                  </span>
                  <span className="mt-0.5 block text-[10.5px] leading-snug text-mist-400">{step.detail}</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </Card>
  );
}
