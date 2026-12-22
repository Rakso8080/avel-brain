'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { BrainMap } from '@/components/brain/BrainMap';
import { MemoriesPanel } from '@/components/brain/MemoriesPanel';
import { ChatPanel } from '@/components/ChatPanel';
import { Card, PageHeader, SkeletonPage } from '@/components/ui';

function BrainPageInner() {
  const sp = useSearchParams();
  const q = sp.get('q');
  const c = sp.get('c');
  const memId = sp.get('id');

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
        description="Ask questions grounded in your workspace, inspect what the Brain knows, and watch real memory activity on the Dreaming Brain."
      />

      <BrainMap className="mb-6" onOpenMemory={openMemory} />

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
