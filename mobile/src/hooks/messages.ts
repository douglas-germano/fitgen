import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';
import type { DirectMessage, DirectThread } from '@/types/api';

const M = '/community/messages';
type MessagesPage = { messages: DirectMessage[]; has_more: boolean };

export const threadsKey = ['dm', 'threads'] as const;
export const unreadKey = ['dm', 'unread'] as const;
export const messagesKey = (id: string) => ['dm', 'messages', id] as const;

/** Inbox, newest conversation first. */
export const useThreads = () =>
  useQuery({ queryKey: threadsKey, queryFn: () => api<DirectThread[]>(`${M}/threads`), staleTime: 0, refetchInterval: 15_000 });

/** Conversations with unread messages (badge on the Comunidade header). */
export const useUnreadMessages = () =>
  useQuery({ queryKey: unreadKey, queryFn: () => api<{ threads: number }>(`${M}/unread`), refetchInterval: 20_000, select: (d) => d.threads });

export const useThread = (id: string | undefined) =>
  useQuery({ queryKey: ['dm', 'thread', id], queryFn: () => api<DirectThread>(`${M}/threads/${id}`), enabled: !!id });

/** Messages oldest first. Each poll only fetches what arrived after the newest one in cache. */
export function useMessages(id: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: messagesKey(id ?? ''),
    enabled: !!id,
    refetchInterval: 4_000,
    queryFn: async () => {
      const old = qc.getQueryData<DirectMessage[]>(messagesKey(id!))?.filter((m) => !m.pending);
      const last = old?.[old.length - 1];
      if (!last) return (await api<MessagesPage>(`${M}/threads/${id}/messages`)).messages;
      const page = await api<MessagesPage>(`${M}/threads/${id}/messages?after=${encodeURIComponent(last.created_at)}`);
      const current = qc.getQueryData<DirectMessage[]>(messagesKey(id!)) ?? [];
      const known = new Set(current.map((m) => m.id));
      const fresh = page.messages.filter((m) => !known.has(m.id));
      return fresh.length ? [...current.filter((m) => !m.pending), ...fresh, ...current.filter((m) => m.pending)] : current;
    },
  });
}

/** Older page before the first loaded message; returns whether there is more. */
export async function loadOlderMessages(qc: ReturnType<typeof useQueryClient>, id: string) {
  const current = qc.getQueryData<DirectMessage[]>(messagesKey(id)) ?? [];
  const first = current.find((m) => !m.pending);
  if (!first) return false;
  const page = await api<MessagesPage>(`${M}/threads/${id}/messages?before=${encodeURIComponent(first.created_at)}`);
  qc.setQueryData<DirectMessage[]>(messagesKey(id), (old = []) => {
    const known = new Set(old.map((m) => m.id));
    return [...page.messages.filter((m) => !known.has(m.id)), ...old];
  });
  return page.has_more;
}

/** Get or create the conversation with a person. */
export function useOpenThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api<DirectThread>(`${M}/threads`, { method: 'POST', body: { user_id: userId } }),
    onSuccess: (thread) => qc.setQueryData(['dm', 'thread', thread.id], thread),
  });
}

let localSeq = 0;

/** Optimistic send: the bubble shows at once and is swapped for the saved message. */
export function useSendMessage(threadId: string, myId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ text }: { text: string; localId: string }) =>
      api<DirectMessage>(`${M}/threads/${threadId}/messages`, { method: 'POST', body: { text } }),
    onMutate: ({ text, localId }) => {
      const local: DirectMessage = { id: localId, thread_id: threadId, sender_id: myId ?? '', text, created_at: new Date().toISOString(), pending: true };
      qc.setQueryData<DirectMessage[]>(messagesKey(threadId), (old = []) => [...old, local]);
    },
    onSuccess: (saved, { localId }) => {
      qc.setQueryData<DirectMessage[]>(messagesKey(threadId), (old = []) => {
        const rest = old.filter((m) => m.id !== localId && m.id !== saved.id);
        const confirmed = rest.filter((m) => !m.pending);
        return [...confirmed, saved, ...rest.filter((m) => m.pending)];
      });
      void qc.invalidateQueries({ queryKey: threadsKey });
    },
    onError: (_e, { localId }) => {
      qc.setQueryData<DirectMessage[]>(messagesKey(threadId), (old = []) => old.filter((m) => m.id !== localId));
    },
  });
}
export const newLocalId = () => `local-${Date.now()}-${++localSeq}`;

export function useMarkRead(threadId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api(`${M}/threads/${threadId}/read`, { method: 'POST' }),
    onSuccess: () => {
      qc.setQueryData<DirectThread[]>(threadsKey, (old) => old?.map((t) => (t.id === threadId ? { ...t, unread: 0 } : t)));
      void qc.invalidateQueries({ queryKey: unreadKey });
    },
  });
}
