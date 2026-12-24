'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import clsx from 'clsx';
import { NeuralBrainPanel } from '@/components/neural/NeuralBrainPanel';
import { BrainMap } from '@/components/brain/BrainMap';
import { MemoriesPanel } from '@/components/brain/MemoriesPanel';
import { ChatPanel } from '@/components/ChatPanel';
import { Card, PageHeader, SkeletonPage } from '@/components/ui';

function BrainPageInner() {
  const sp = useSearchParams();
  const q = sp.get('q');
  const c = sp.get('c');
  const memId = sp.get('id');
  const [surface, setSurface] = useState<'neural' | 'map'>('neural');

  // The Brain map and the memory panel use query params for deep links.
  const openMemory = (id: string) => {
    window.history.replaceState(null, '', `/brain?tab=memories&id=${id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  return (
    <div>
      <PageHeader
        eyebrow="Central Business Brain"
        title="AI Brain"
        description="Ask questions grounded in your workspace, watch the living neural core think in real time, and inspect what the Brain knows."
      />

      <div className="mb-3 inline-flex items-center gap-0.5 rounded-md border border-white/[0.07] bg-[#040910]/70 p-0.5">
        <button
          type="button"
          onClick={() => setSurface('neural')}
          className={clsx('rounded-[4px] px-2.5 py-1 text-[10.5px] font-medium transition', surface === 'neural' ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-100')}
        >
          Neural core
        </button>
        <button
          type="button"
          onClick={() => setSurface('map')}
          className={clsx('rounded-[4px] px-2.5 py-1 text-[10.5px] font-medium transition', surface === 'map' ? 'bg-azure-500/20 text-azure-100' : 'text-mist-400 hover:text-mist-100')}
        >
          Memory map
        </button>
      </div>

      {surface === 'neural' ? (
        <div className="mb-6">
          <NeuralBrainPanel variant="page" />
        </div>
      ) : (
        <BrainMap className="mb-6" onOpenMemory={openMemory} />
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card padded={false} className="flex h-[700px] min-h-0 flex-col overflow-hidden rounded-3xl">
          <ChatPanel key={c || 'new'} initialConversationId={c} initialPrompt={q} className="h-full" />
        </Card>
        <Card padded={false} className="flex h-[700px] min-h-0 flex-col overflow-hidden rounded-3xl p-4">
          <MemoriesPanel initialMemoryId={memId} className="h-full" />
        </Card>
      </div>
    </div>
  );
}

export default function BrainPage() {
  return (
    <Suspense fallback={<SkeletonPage />}>
      <BrainPageInner />
    </Suspense>
  );
}
