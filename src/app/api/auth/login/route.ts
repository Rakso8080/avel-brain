import { z } from 'zod';
import { route } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { verifyCredentials, createSession } from '@/server/auth';
import { queryOne } from '@/server/db';

const schema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1).max(300) });

export const POST = route(async (req) => {
  rateLimit(req, 'login', 20, 300);
  const body = await parseBody(req, schema);
  const user = await verifyCredentials(body.email, body.password);
  if (!user) throw new ApiError(401, 'The email or password is not correct.', 'bad_credentials');
  const ws = await queryOne<{ workspace_id: string }>(`SELECT workspace_id FROM memberships WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1`, [user.id]);
  if (!ws) throw new ApiError(403, 'This account is not a member of any workspace yet. Open your invitation link to join a workspace.', 'no_workspace');
  await createSession(user.id, ws.workspace_id);
  return ok({ ok: true });
});
