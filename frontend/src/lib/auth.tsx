import { useQueryClient } from '@tanstack/react-query';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, session, tryRestoreSession } from './api';

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  jobTitle: string | null;
  department: { id: string; code: string; name: string };
  roles: string[];
  permissions: string[];
}

interface AuthState {
  user: SessionUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (...perms: string[]) => boolean;
  hasRole: (...roles: string[]) => boolean;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    session.onLost(() => {
      setUser(null);
      qc.clear();
    });
    tryRestoreSession()
      .then(async (ok) => (ok ? setUser(await api.get<SessionUser>('/auth/me')) : null))
      .catch(() => null)
      .finally(() => setReady(true));
  }, [qc]);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api.post<{ accessToken: string; user: SessionUser }>('/auth/login', { email, password });
    session.set(r.accessToken);
    qc.clear();
    setUser(r.user);
  }, [qc]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout').catch(() => undefined);
    session.set(null);
    qc.clear();
    setUser(null);
  }, [qc]);

  const value = useMemo<AuthState>(() => ({
    user, ready, login, logout,
    // UI hints only: every permission is enforced again by the backend.
    can: (...perms) => !!user && perms.every((p) => user.permissions.includes(p)),
    hasRole: (...roles) => !!user && roles.some((r) => user.roles.includes(r)),
  }), [user, ready, login, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
