import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, uuidParam, forbidden } from '@/server/http';
import { getVisibleMemory, purgeMemory, setMemoryFlags } from '@/server/brain/memory';

const schema = z.object({ action: z.enum(['archive', 'unarchive', 'delete', 'restore', 'purge']) });

export const POST = authed(
  async (req, auth, params: { id: string }) => {
    const id = uuidParam(params.id, 'Memory');
    const { action } = await parseBody(req, schema);
    if (action === 'purge') {
      const mem = await getVisibleMemory(auth.workspace.id, auth.user.id, id, { includeDeleted: true, includeArchived: true });
      if (mem && mem.owner_id !== auth.user.id && auth.role !== 'owner' && auth.role !== 'admin') {
        throw forbidden('Only the creator of a memory or a workspace administrator can permanently delete it.');
      }
      await purgeMemory(auth.workspace.id, auth.user.id, id);
      return ok({ ok: true, purged: true });
    }
    if (action === 'archive') return ok({ memory: await setMemoryFlags(auth.workspace.id, auth.user.id, id, { archived: true }) });
    if (action === 'unarchive') return ok({ memory: await setMemoryFlags(auth.workspace.id, auth.user.id, id, { archived: false }) });
    if (action === 'delete') return ok({ memory: await setMemoryFlags(auth.workspace.id, auth.user.id, id, { deleted: true }) });
    return ok({ memory: await setMemoryFlags(auth.workspace.id, auth.user.id, id, { deleted: false }) });
  },
  { role: 'editor' }
);
