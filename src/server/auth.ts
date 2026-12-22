import { cookies, headers } from 'next/headers';
import { db, query, queryOne } from './db';
import { randomToken, sha256, verifyHash, hashCode } from './crypto';
import { ApiError, forbidden, unauthorized } from './http';
import { roleRank, type Role, type WorkspaceSettings } from '@/lib/types';

export const SESSION_COOKIE = 'avel_session';
const SESSION_DAYS = 30;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface AuthWorkspace {
  id: string;
  name: string;
  kind: string;
  language: string;
  timezone: string;
  currency: string;
  settings: WorkspaceSettings;
}

export interface WorkspaceChoice {
  id: string;
  name: string;
  kind: string;
  role: Role;
}

export interface AuthContext {
  user: AuthUser;
  workspace: AuthWorkspace;
  role: Role;
  workspaces: WorkspaceChoice[];
  sessionId: string;
}

function cookieSecure(): boolean {
  if (process.env.COOKIE_SECURE === 'false') return false;
  const appUrl = process.env.APP_URL || '';
  if (appUrl.startsWith('https://')) return true;
  return false;
}

async function requestIsHttps(): Promise<boolean> {
  try {
    const h = await headers();
    const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim();
    return proto === 'https';
  } catch {
    return false;
  }
}

export async function createSession(userId: string, workspaceId: string | null): Promise<string> {
  const token = randomToken(32);
  const d = await db();
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await d.query(
    `INSERT INTO sessions (token_hash, user_id, workspace_id, expires_at) VALUES ($1,$2,$3,$4)`,
    [sha256(token), userId, workspaceId, expires.toISOString()]
  );
  const jar = await cookies();
  const secure = cookieSecure() || (await requestIsHttps());
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_DAYS * 24 * 3600,
  });
  return token;
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const d = await db();
    await d.query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(token)]);
  }
  jar.delete(SESSION_COOKIE);
}

export async function setActiveWorkspace(sessionId: string, workspaceId: string): Promise<void> {
  const d = await db();
  await d.query(`UPDATE sessions SET workspace_id = $1 WHERE id = $2`, [workspaceId, sessionId]);
}

export async function getAuth(): Promise<AuthContext | null> {
  let token: string | undefined;
  try {
    const jar = await cookies();
    token = jar.get(SESSION_COOKIE)?.value;
  } catch {
    return null;
  }
  if (!token) return null;
  const sess = await queryOne<{ id: string; user_id: string; workspace_id: string | null; expires_at: string }>(
    `SELECT id, user_id, workspace_id, expires_at FROM sessions WHERE token_hash = $1`,
    [sha256(token)]
  );
  if (!sess) return null;
  if (new Date(sess.expires_at).getTime() < Date.now()) {
    await query(`DELETE FROM sessions WHERE id = $1`, [sess.id]);
    return null;
  }
  const user = await queryOne<AuthUser>(`SELECT id, email, name FROM users WHERE id = $1`, [sess.user_id]);
  if (!user) return null;
  const memberships = await query<WorkspaceChoice>(
    `SELECT w.id, w.name, w.kind, m.role
     FROM memberships m JOIN workspaces w ON w.id = m.workspace_id
     WHERE m.user_id = $1 ORDER BY m.created_at ASC`,
    [user.id]
  );
  if (memberships.length === 0) return null;
  const active = memberships.find((m) => m.id === sess.workspace_id) ?? memberships[0];
  const ws = await queryOne<{
    id: string;
    name: string;
    kind: string;
    language: string;
    timezone: string;
    currency: string;
    settings: WorkspaceSettings;
  }>(`SELECT id, name, kind, language, timezone, currency, settings FROM workspaces WHERE id = $1`, [active.id]);
  if (!ws) return null;
  return {
    user,
    workspace: { ...ws, settings: ws.settings ?? {} },
    role: active.role,
    workspaces: memberships,
    sessionId: sess.id,
  };
}

export async function requireAuth(): Promise<AuthContext> {
  const auth = await getAuth();
  if (!auth) throw unauthorized();
  return auth;
}

export function hasRole(auth: AuthContext, min: Role): boolean {
  return roleRank(auth.role) >= roleRank(min);
}

export function requireMinRole(auth: AuthContext, min: Role): void {
  if (!hasRole(auth, min)) {
    throw forbidden(
      min === 'editor'
        ? 'Your role is read-only. Ask a workspace administrator for editor access.'
        : 'Only workspace owners and administrators can do this.'
    );
  }
}

export async function verifyCredentials(email: string, password: string): Promise<AuthUser | null> {
  const row = await queryOne<{ id: string; email: string; name: string; password_hash: string }>(
    `SELECT id, email, name, password_hash FROM users WHERE email = $1`,
    [email.trim().toLowerCase()]
  );
  if (!row) return null;
  if (!verifyHash(password, row.password_hash)) return null;
  return { id: row.id, email: row.email, name: row.name };
}

export async function hashPassword(password: string): Promise<string> {
  return hashCode(password);
}

export function validatePassword(password: string): void {
  if (typeof password !== 'string' || password.length < 10) {
    throw new ApiError(422, 'Use a password with at least 10 characters.', 'weak_password');
  }
  if (password.length > 200) throw new ApiError(422, 'That password is too long.', 'weak_password');
}
