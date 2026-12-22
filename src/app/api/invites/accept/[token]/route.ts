import { z } from 'zod';
import { route } from '@/server/route';
import { ok, parseBody, ApiError } from '@/server/http';
import { rateLimit } from '@/server/rate-limit';
import { db, queryOne, tx } from '@/server/db';
import { sha256, hashCode, verifyHash } from '@/server/crypto';
import { createSession, validatePassword } from '@/server/auth';
import { record } from '@/server/events';

export const dynamic = 'force-dynamic';

async function loadInvite(token: string) {
  const invite = await queryOne<any>(
    `SELECT i.*, w.name AS workspace_name, u.name AS invited_by_name, w.kind AS workspace_kind
     FROM invites i JOIN workspaces w ON w.id = i.workspace_id LEFT JOIN users u ON u.id = i.invited_by
     WHERE i.token_hash = $1`,
    [sha256(token)]
  );
  if (!invite) return { invite: null, valid: false, reason: 'This invitation link is not valid.' };
  if (invite.accepted_at) return { invite, valid: false, reason: 'This invitation was already accepted. Sign in instead.' };
  if (new Date(invite.expires_at).getTime() < Date.now()) return { invite, valid: false, reason: 'This invitation has expired. Ask for a new one.' };
  return { invite, valid: true, reason: null as string | null };
}

export const GET = route(async (_req, params: { token: string }) => {
  const { invite, valid, reason } = await loadInvite(params.token);
  if (!invite) return ok({ valid: false, reason });
  const existing = await queryOne<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [invite.email]);
  return ok({
    valid,
    reason,
    workspace_name: invite.workspace_name,
    email: invite.email,
    role: invite.role,
    invited_by_name: invite.invited_by_name,
    has_account: !!existing,
  });
});

const acceptSchema = z.object({ name: z.string().trim().max(120).optional(), password: z.string().min(1).max(300) });

export const POST = route(async (req, params: { token: string }) => {
  rateLimit(req, 'invite-accept', 15, 300);
  const body = await parseBody(req, acceptSchema);
  const { invite, valid, reason } = await loadInvite(params.token);
  if (!invite || !valid) throw new ApiError(410, reason || 'This invitation is no longer valid.', 'invite_invalid');
  const existing = await queryOne<{ id: string; name: string; password_hash: string }>(`SELECT id, name, password_hash FROM users WHERE email = $1`, [invite.email]);
  let userId: string;
  if (existing) {
    if (!verifyHash(body.password, existing.password_hash)) {
      throw new ApiError(401, 'This email already has an AVEL BRAIN account. Enter that account password to join.', 'bad_credentials');
    }
    userId = existing.id;
  } else {
    const name = (body.name || '').trim();
    if (name.length < 2) throw new ApiError(422, 'Enter your full name.', 'validation_error');
    validatePassword(body.password);
    const hash = await hashCode(body.password);
    const res = await tx(async (t) => {
      const u = await t.query<{ id: string }>(`INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) RETURNING id`, [invite.email, name, hash]);
      return u.rows[0].id;
    });
    userId = res;
  }
  await tx(async (t) => {
    const already = await t.query(`SELECT 1 FROM memberships WHERE workspace_id = $1 AND user_id = $2`, [invite.workspace_id, userId]);
    if (!already.rows.length) {
      await t.query(`INSERT INTO memberships (workspace_id, user_id, role) VALUES ($1,$2,$3)`, [invite.workspace_id, userId, invite.role]);
    }
    await t.query(`UPDATE invites SET accepted_at = now() WHERE id = $1`, [invite.id]);
  });
  await createSession(userId, invite.workspace_id);
  const user = await queryOne<{ name: string }>(`SELECT name FROM users WHERE id = $1`, [userId]);
  await record({ workspaceId: invite.workspace_id, actorType: 'user', actorId: userId, actorName: user?.name ?? null, action: 'member.joined', entityType: 'user', entityId: userId, summary: `${user?.name ?? invite.email} joined the workspace as ${invite.role}` });
  return ok({ ok: true });
});
