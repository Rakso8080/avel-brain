'use client';

import Link from 'next/link';
import { Lightbulb, Network, GitBranch, Combine } from 'lucide-react';
import { IdeaTree } from '@/components/ideas/IdeaTree';
import { Card, PageHeader } from '@/components/ui';

export default function IdeaAtlasPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Intelligence"
        title="Idea Tree"
        description="A spatial map of your entire idea library. The trunk is your knowledge base, branches are categories, leaves are ideas and lines are real connections between them."
        actions={
          <>
            <Link href="/ideas" className="btn btn-secondary btn-sm">
              <Lightbulb size={14} /> Ideas list
            </Link>
            <Link href="/ideas?new=1" className="btn btn-primary btn-sm">
              New idea
            </Link>
          </>
        }
      />

      <IdeaTree />

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        <Card>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-azure-400/20 bg-azure-500/10 text-azure-300">
            <Network size={16} />
          </span>
          <h3 className="mt-3 font-display text-[14px] font-semibold text-mist-50">Navigate the ecosystem</h3>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-400">Rotate, zoom and click any leaf to inspect the idea, its score and its connections. Use the category chips to filter branches.</p>
        </Card>
        <Card>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-400/10 text-emerald-300">
            <GitBranch size={16} />
          </span>
          <h3 className="mt-3 font-display text-[14px] font-semibold text-mist-50">Connection-aware</h3>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-400">Lines are real links between ideas, created by you or detected through similarity. Duplicates and combination candidates stand out.</p>
        </Card>
        <Card>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-400/20 bg-violet-400/10 text-violet-300">
            <Combine size={16} />
          </span>
          <h3 className="mt-3 font-display text-[14px] font-semibold text-mist-50">Always current</h3>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-mist-400">The tree rebuilds from your live workspace data. New, edited, linked or archived ideas appear automatically. A 2D graph and list view is always available.</p>
        </Card>
      </div>
    </div>
  );
}
