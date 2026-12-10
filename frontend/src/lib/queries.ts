import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useAuth } from './auth';

export interface PendingAction { kind: string; count: number; label: string; link: string }
export interface Dashboard {
  myIdeasByStatus: { status: string; count: number }[];
  recentIdeas: { id: string; referenceCode: string; title: string; status: string; latestOverallScore: number | null; needsClarification: boolean; updatedAt: string; reportStatus: string | null; aiConfidence: string | null; openSuggestions: number }[];
  pendingActions: PendingAction[];
  recentActivity: { ideaId: string; referenceCode: string; title: string; from: string | null; to: string; at: string; by: string | null }[];
  unreadNotifications: number;
  note: string;
}

export function useDashboard() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['dashboard', user?.id], queryFn: () => api.get<Dashboard>('/dashboard/me'), enabled: !!user, refetchInterval: 60_000 });
}

export function useUnreadCount() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['notifications', 'unread'], queryFn: () => api.get<{ count: number }>('/notifications/unread-count'), enabled: !!user, refetchInterval: 30_000 });
}

export function useDemoMode() {
  return useQuery({ queryKey: ['demo-accounts'], queryFn: () => api.get<{ email: string; fullName: string; department: string; roles: string[] }[]>('/auth/demo-accounts').catch(() => null), staleTime: Infinity, retry: false });
}

export interface Department { id: string; code: string; name: string }
export function useDepartments() {
  return useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/departments'), staleTime: 300_000 });
}

export interface Category { id: string; code: string; name: string; description: string }
export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: () => api.get<Category[]>('/categories'), staleTime: 300_000 });
}
