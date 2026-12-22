'use client';

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { api } from '@/lib/client';
import type { Role, WorkspaceSettings } from '@/lib/types';

export interface Me {
  user: { id: string; email: string; name: string };
  workspace: {
    id: string;
    name: string;
    kind: string;
    language: string;
    timezone: string;
    currency: string;
    settings: WorkspaceSettings;
  };
  role: Role;
  workspaces: { id: string; name: string; kind: string; role: Role }[];
}

interface AuthApi {
  me: Me;
  refresh: () => Promise<Me | null>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
}

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ initial, children }: { initial: Me; children: ReactNode }) {
  const [me, setMe] = useState<Me>(initial);

  const refresh = useCallback(async (): Promise<Me | null> => {
    try {
      const res = await api<Me>('/api/auth/me');
      setMe(res);
      return res;
    } catch {
      return null;
    }
  }, []);

  const switchWorkspace = useCallback(async (workspaceId: string) => {
    await api('/api/auth/switch-workspace', { body: { workspace_id: workspaceId } });
    const res = await api<Me>('/api/auth/me');
    setMe(res);
    window.location.assign('/command');
  }, []);

  const value = useMemo<AuthApi>(() => ({ me, refresh, switchWorkspace }), [me, refresh, switchWorkspace]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi & { canWrite: boolean; canManage: boolean } {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  const rank = { viewer: 0, editor: 1, admin: 2, owner: 3 }[ctx.me.role] ?? 0;
  return { ...ctx, canWrite: rank >= 1, canManage: rank >= 2 };
}
