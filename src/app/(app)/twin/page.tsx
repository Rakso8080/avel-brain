'use client';

import Link from 'next/link';
import { Boxes, Scale } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import { BusinessTwin } from '@/components/twin/BusinessTwin';

export default function TwinPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Business Intelligence"
        title="Business Digital Twin"
        description="A live, interactive map of your real workspace: ideas, projects, tasks, documents, agents, opportunities, simulations, decisions, launch projects and compliance items — with the actual links between them."
        actions={
          <>
            <Link href="/decisions" className="btn btn-secondary btn-sm">
              <Scale size={14} /> Decision Room
            </Link>
            <Link href="/launch" className="btn btn-primary btn-sm">
              <Boxes size={14} /> AVEL Launch
            </Link>
          </>
        }
      />
      <BusinessTwin />
    </div>
  );
}
