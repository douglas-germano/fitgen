import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { imageQueryOptions, type ImagePayload } from '@/hooks/community';
import { api } from '@/lib/api';
import { prepareChatPhoto } from '@/lib/photo';
import { uploadableFile } from '@/lib/upload';
import type { DirectMessage, DirectThread } from '@/types/api';

const M = '/community/messages';
type MessagesPage = { messages: DirectMessage[]; has_more: boolean; other_read_at: string | null };

export const threadsKey = ['dm', 'threads'] as const;
export const unreadKey = ['dm', 'unread'] as const;
export const messagesKey = (id: string) => ['dm', 'messages', id] as const;
export const seenKey = (id: string) => ['dm', 'seen', id] as const;
export const threadKey = (id: string | undefined) => ['dm', 'thread', id] as const;

/** Inbox: direct and club conversations, newest first. */
export const useThreads = () =>
  useQuery({ queryKey: threadsKey, queryFn: () => api<DirectThread[]>(`${M}/threads`), staleTime: 0, refetchInterval: 15_000 });

/** Conversations with unread messages (badge on the Comunidade button). */
export const useUnreadMessages = () =>
  useQuery({ queryKey: unreadKey, queryFn: () => api<{ threads: number }>(`${M}/unread`), refetchInterval: 20_000, select: (d) => d.threads });

export const useThread = (id: string | undefined) =>
  useQuery({ queryKey: threadKey(id), queryFn: () => api<DirectThread>(`${M}/threads/${id}`), enabled: !!id });

/** When the other person last read a direct chat (null in clubs). Filled by every messages poll. */
export const useSeenAt = (id: string | undefined) =>
  useQuery({ queryKey: seenKey(id ?? ''), queryFn: () => null as string | null, enabled: false, initialData: null as string | null });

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
      const page = await api<MessagesPage>(`${M}/threads/${id}/messages${last ? `?after=${encodeURIComponent(last.created_at)}` : ''}`);
      qc.setQueryData(seenKey(id!), page.other_read_at);
      if (!last) return page.messages;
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
    onSuccess: (thread) => qc.setQueryData(threadKey(thread.id), thread),
  });
}

/** Get or create a club's conversation. */
export function useOpenGroupChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (groupId: string) => api<DirectThread>(`/community/groups/${groupId}/chat`),
    onSuccess: (thread) => qc.setQueryData(threadKey(thread.id), thread),
  });
}

let localSeq = 0;
export const newLocalId = () => `local-${Date.now()}-${++localSeq}`;

const replace = (list: DirectMessage[], id: string, next: DirectMessage | null) => {
  const rest = list.filter((m) => m.id !== id && m.id !== next?.id);
  if (!next) return rest;
  return [...rest.filter((m) => !m.pending), next, ...rest.filter((m) => m.pending)];
};

/** Optimistic send: the bubble shows at once and is swapped for the saved message. */
export function useSendMessage(threadId: string, myId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ text, imageUri }: { text: string; imageUri?: string | null; localId: string }) => {
      if (!imageUri) return api<DirectMessage>(`${M}/threads/${threadId}/messages`, { method: 'POST', body: { text } });
      const form = new FormData();
      if (text) form.append('text', text);
      form.append('file', await uploadableFile(await prepareChatPhoto(imageUri)));
      return api<DirectMessage>(`${M}/threads/${threadId}/messages`, { method: 'POST', body: form });
    },
    onMutate: ({ text, imageUri, localId }) => {
      const local: DirectMessage = {
        id: localId, thread_id: threadId, sender_id: myId ?? '', text: text || null, has_image: !!imageUri,
        local_image: imageUri ?? undefined, created_at: new Date().toISOString(), reactions: [], my_reaction: null, pending: true,
      };
      qc.setQueryData<DirectMessage[]>(messagesKey(threadId), (old = []) => [...old, local]);
    },
    onSuccess: (saved, { localId }) => {
      qc.setQueryData<DirectMessage[]>(messagesKey(threadId), (old = []) => replace(old, localId, saved));
      void qc.invalidateQueries({ queryKey: threadsKey });
    },
    onError: (_e, { localId }) => {
      qc.setQueryData<DirectMessage[]>(messagesKey(threadId), (old = []) => old.filter((m) => m.id !== localId));
    },
  });
}

export function useReactMessage(threadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, emoji }: { id: string; emoji: string | null }) =>
      api<DirectMessage>(`${M}/${id}/reaction`, emoji ? { method: 'PUT', body: { emoji } } : { method: 'DELETE' }),
    onSuccess: (saved) => qc.setQueryData<DirectMessage[]>(messagesKey(threadId), (old = []) => old.map((m) => (m.id === saved.id ? saved : m))),
  });
}

export function useDeleteMessage(threadId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`${M}/${id}`, { method: 'DELETE' }),
    onSuccess: (_r, id) => {
      qc.setQueryData<DirectMessage[]>(messagesKey(threadId), (old = []) => old.filter((m) => m.id !== id));
      void qc.invalidateQueries({ queryKey: threadsKey });
    },
  });
}

export const useMessageImage = (id: string, enabled: boolean) =>
  useQuery({ queryKey: ['dm', 'image', id], queryFn: () => api<ImagePayload>(`${M}/${id}/image`), enabled, ...imageQueryOptions });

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
