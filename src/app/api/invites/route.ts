import { z } from 'zod';
import { authed } from '@/server/route';
import { ok, parseBody, ApiError, badRequest } from '@/server/http';
import { db, query, queryOne } from '@/server/db';
import { randomToken, sha256 } from '@/server/crypto';
import { record } from '@/server/events';
import { getSmtpIntegration, sendEmailViaIntegration } from '@/server/research/search';

export const dynamic = 'force-dynamic';

const createSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  role: z.enum(['admin', 'editor', 'viewer']).default('editor'),
});

function appOrigin(req: Request): string {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const h = req.headers;
  const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'http';
  const host = h.get('x-forwarded-host') || h.get('host');
  return `${proto}://${host}`;
}

export const GET = authed(
  async (_req, auth) => {
    const invites = await query<any>(
      `SELECT i.id, i.email, i.role, i.expires_at, i.accepted_at, i.created_at, u.name AS invited_by_name
       FROM invites i LEFT JOIN users u ON u.id = i.invited_by
       WHERE i.workspace_id = $1 ORDER BY i.created_at DESC LIMIT 50`,
      [auth.workspace.id]
    );
    return ok({ invites });
  },
  { role: 'admin' }
);

export const POST = authed(
  async (req, auth) => {
    if (auth.workspace.kind !== 'team') {
      throw new ApiError(422, 'Invites are only available in team workspaces. Switch the workspace type in Settings → Workspace first.', 'personal_workspace');
    }
    const body = await parseBody(req, createSchema);
    if (auth.role !== 'owner' && body.role === 'admin') throw badRequest('Only the workspace owner can invite administrators.');
    const existingMember = await queryOne(
      `SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND u.email = $2`,
      [auth.workspace.id, body.email]
    );
    if (existingMember) throw new ApiError(409, 'That person is already a member of this workspace.', 'already_member');
    const d = await db();
    await d.query(`DELETE FROM invites WHERE workspace_id = $1 AND email = $2 AND accepted_at IS NULL`, [auth.workspace.id, body.email]);
    const token = randomToken(24);
    const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    const res = await d.query<any>(
      `INSERT INTO invites (workspace_id, email, role, token_hash, invited_by, expires_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, email, role, expires_at, created_at`,
      [auth.workspace.id, body.email, body.role, sha256(token), auth.user.id, expires]
    );
    const inviteUrl = `${appOrigin(req)}/invite/${token}`;
    let emailed = false;
    let emailError: string | null = null;
    const smtp = await getSmtpIntegration(auth.workspace.id);
    if (smtp) {
      try {
        await sendEmailViaIntegration(auth.workspace.id, {
          to: body.email,
          subject: `You are invited to ${auth.workspace.name} on AVEL BRAIN`,
          text: `${auth.user.name} invited you to join the workspace "${auth.workspace.name}" on AVEL BRAIN as ${body.role}.\n\nOpen this link within 7 days to accept:\n${inviteUrl}\n\nIf you did not expect this invitation, you can ignore this email.`,
        });
        emailed = true;
      } catch (err) {
        emailError = err instanceof ApiError ? err.message : 'Sending the invitation email failed.';
      }
    }
    await record({ workspaceId: auth.workspace.id, actorId: auth.user.id, actorName: auth.user.name, action: 'invite.created', entityType: 'invite', entityId: res.rows[0].id, summary: `Invited ${body.email} as ${body.role}${emailed ? ' (email sent)' : ''}` });
    return ok({ invite: res.rows[0], invite_url: inviteUrl, emailed, email_error: emailError }, 201);
  },
  { role: 'admin' }
);
