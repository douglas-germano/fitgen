import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowUp, ChevronLeft } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openProfile } from '@/components/community';
import { Avatar, HeaderButton, QueryError, Row, Text } from '@/components/ui';
import { fontFor, Spacing } from '@/constants/theme';
import { loadOlderMessages, newLocalId, useMarkRead, useMessages, useSendMessage, useThread } from '@/hooks/messages';
import { useProfile } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import { useColors } from '@/providers/theme';
import type { DirectMessage } from '@/types/api';

const ANCHOR = { minIndexForVisible: 0 };
const GAP_FOR_TIME = 15 * 60 * 1000;
const PAGE = 50;

/** "14:32", "Ontem 14:32", "12 nov 14:32". */
function stamp(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return time;
  if (d.toDateString() === yesterday.toDateString()) return `Ontem ${time}`;
  return `${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '')} ${time}`;
}

/** Private conversation with one person: polling every few seconds, optimistic sending. */
export default function ChatScreen() {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const thread = useThread(id);
  const messages = useMessages(id);
  const me = useProfile();
  const myId = me.data?.id;
  const send = useSendMessage(id, myId);
  const markRead = useMarkRead(id);
  const [input, setInput] = useState('');
  const [hasMore, setHasMore] = useState<boolean | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const listRef = useRef<FlatList<DirectMessage>>(null);

  const list = messages.data ?? [];
  if (hasMore === null && messages.isSuccess) setHasMore(list.length >= PAGE);
  const lastFromOther = [...list].reverse().find((m) => m.sender_id !== myId && !m.pending)?.id;

  // Read receipt whenever a new message from the other person shows up while the chat is open.
  const markedRef = useRef<string | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    if (!lastFromOther || markedRef.current === lastFromOther) return;
    markedRef.current = lastFromOther;
    markRead.mutate();
  }, [lastFromOther, markRead]));

  const latestId = list[list.length - 1]?.id;
  useEffect(() => {
    if (!latestId) return;
    const frame = requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
    return () => cancelAnimationFrame(frame);
  }, [latestId]);

  const other = thread.data?.user;
  const canSend = thread.data?.can_send !== false;
  const ready = !!input.trim() && canSend && !!myId;

  const submit = () => {
    const text = input.trim();
    if (!text || !ready) return;
    setInput('');
    send.mutate({ text, localId: newLocalId() }, {
      onError: (e) => { setInput((draft) => draft || text); AppAlert.alert('Mensagem não enviada', errorMessage(e)); },
    });
  };

  const older = async () => {
    if (!hasMore || loadingOlder || !id) return;
    setLoadingOlder(true);
    try { setHasMore(await loadOlderMessages(qc, id)); } catch { /* try again on next scroll */ } finally { setLoadingOlder(false); }
  };

  if (thread.error) return <QueryError title="Conversa" back error={thread.error} onRetry={thread.refetch} />;

  const reversed = [...list].reverse();

  return (
    <View style={{ flex: 1, backgroundColor: Colors.surface, paddingTop: insets.top + Spacing.three }}>
      <Row style={{ paddingHorizontal: Spacing.five, paddingBottom: Spacing.three, gap: Spacing.three, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: Colors.line }}>
        <HeaderButton icon={ChevronLeft} label="Voltar" onPress={() => router.canGoBack() ? router.back() : router.replace('/community/messages')} />
        <Pressable onPress={() => other && openProfile(other.id)} disabled={!other} accessibilityRole="button" accessibilityLabel={other ? `Ver perfil de ${other.name}` : undefined}
          style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, opacity: pressed ? 0.7 : 1 })}>
          <Avatar name={other?.name} uri={other?.profile_picture} size={38} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 16, fontWeight: '700' }} numberOfLines={1}>{other?.name ?? ' '}</Text>
            {other && <Text muted style={{ fontSize: 12 }}>Nível {other.level} · ver perfil</Text>}
          </View>
        </Pressable>
      </Row>

      <KeyboardAvoidingView style={{ flex: 1, minHeight: 0 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={-insets.bottom}>
        {messages.isLoading ? <ActivityIndicator style={{ flex: 1 }} color={Colors.inkMuted} /> : !list.length ? (
          // Outside the inverted list: Android flips inverted content on both axes.
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, paddingHorizontal: Spacing.five }}>
            <Avatar name={other?.name} uri={other?.profile_picture} size={72} />
            <Text muted style={{ textAlign: 'center', fontSize: 14, maxWidth: 260 }}>
              {other ? `Comece a conversa com ${other.name.split(' ')[0]}.` : 'Comece a conversa.'}
            </Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            style={{ flex: 1, minHeight: 0 }}
            inverted
            data={reversed}
            keyExtractor={(m) => m.id}
            maintainVisibleContentPosition={ANCHOR}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            onEndReached={older}
            onEndReachedThreshold={0.3}
            contentContainerStyle={{ paddingHorizontal: Spacing.five, paddingVertical: Spacing.four, gap: 4, flexGrow: 1 }}
            ListFooterComponent={loadingOlder ? <ActivityIndicator style={{ paddingVertical: Spacing.three }} color={Colors.inkMuted} /> : undefined}
            renderItem={({ item, index }) => {
              const mine = item.sender_id === myId;
              // reversed: index + 1 is the previous (older) message.
              const prev = reversed[index + 1];
              const next = reversed[index - 1];
              const showTime = !prev || new Date(item.created_at).getTime() - new Date(prev.created_at).getTime() > GAP_FOR_TIME;
              const joinsNext = next && next.sender_id === item.sender_id && new Date(next.created_at).getTime() - new Date(item.created_at).getTime() <= GAP_FOR_TIME;
              return <View style={{ gap: 4, marginTop: showTime ? Spacing.three : prev && prev.sender_id !== item.sender_id ? Spacing.two : 0 }}>
                {showTime && <Text muted style={{ textAlign: 'center', fontSize: 12, marginBottom: Spacing.two }}>{stamp(item.created_at)}</Text>}
                <View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
                  <View style={{
                    maxWidth: '80%', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20,
                    borderBottomRightRadius: mine && !joinsNext ? 6 : 20, borderBottomLeftRadius: !mine && !joinsNext ? 6 : 20,
                    backgroundColor: mine ? Colors.volt : Colors.surfaceSunken, borderWidth: mine ? 0 : 1, borderColor: Colors.line,
                    opacity: item.pending ? 0.6 : 1,
                  }}>
                    <Text selectable color={mine ? Colors.onVolt : Colors.ink} style={{ fontSize: 15, lineHeight: 21 }}>{item.text}</Text>
                  </View>
                </View>
              </View>;
            }}
          />
        )}
        <View style={{ paddingHorizontal: Spacing.five, paddingTop: Spacing.three, paddingBottom: Spacing.three + insets.bottom, borderTopWidth: 1, borderTopColor: Colors.line, backgroundColor: Colors.surface }}>
          {canSend ? <Row style={{ gap: Spacing.two, alignItems: 'flex-end' }}>
            <TextInput value={input} onChangeText={setInput} placeholder="Mensagem…" placeholderTextColor={Colors.inkMuted}
              selectionColor={Colors.volt} cursorColor={Colors.volt} multiline maxLength={2000} accessibilityLabel={other ? `Mensagem para ${other.name}` : 'Mensagem'}
              style={{ flex: 1, minHeight: 44, maxHeight: 120, backgroundColor: Colors.surfaceSunken, borderWidth: 1, borderColor: Colors.lineStrong, color: Colors.ink, borderRadius: 22, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontSize: 15, fontFamily: fontFor(400) }} />
            <Pressable onPress={submit} disabled={!ready} accessibilityRole="button" accessibilityLabel="Enviar mensagem"
              style={{ width: 40, height: 40, marginBottom: 2, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: ready ? Colors.volt : Colors.surfaceSunken, borderWidth: ready ? 0 : 1, borderColor: Colors.lineStrong }}>
              <ArrowUp size={16} strokeWidth={3} color={ready ? Colors.onVolt : Colors.inkMuted} />
            </Pressable>
          </Row> : <Text muted style={{ textAlign: 'center', fontSize: 13, paddingVertical: Spacing.two }}>Não é possível responder a esta conversa.</Text>}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
