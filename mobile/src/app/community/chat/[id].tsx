import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ArrowUp, Ban, ChevronLeft, Copy, Flag, ImagePlus, MoreHorizontal, Trash2, UserRound, Users, X } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionMenu } from '@/components/action-menu';
import { openProfile } from '@/components/community';
import { GroupAvatar } from '@/components/group-photo';
import { Avatar, HeaderButton, QueryError, Row, Text } from '@/components/ui';
import { fontFor, Radius, Spacing } from '@/constants/theme';
import { imageUri, useBlockUser, useReport } from '@/hooks/community';
import {
  loadOlderMessages, newLocalId, useDeleteMessage, useMarkRead, useMessageImage, useMessages, useReactMessage, useSeenAt, useSendMessage, useThread,
} from '@/hooks/messages';
import { useProfile } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import { useColors } from '@/providers/theme';
import type { DirectMessage } from '@/types/api';

const ANCHOR = { minIndexForVisible: 0 };
const GAP_FOR_TIME = 15 * 60 * 1000;
const PAGE = 50;
const EMOJIS = ['❤️', '😂', '👏', '🔥', '💪', '👍'];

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

/** Photo inside a bubble: the local file while sending, then the signed URL. Tap opens it full screen. */
function MessagePhoto({ message, onOpen }: { message: DirectMessage; onOpen: (uri: string) => void }) {
  const Colors = useColors();
  const remote = useMessageImage(message.id, message.has_image && !message.pending && !message.local_image);
  const uri = message.local_image ?? imageUri(remote.data);
  return <Pressable onPress={() => uri && onOpen(uri)} disabled={!uri} accessibilityRole="imagebutton" accessibilityLabel="Foto. Toque para ampliar">
    {uri
      ? <Image source={{ uri }} contentFit="cover" style={{ width: 220, height: 260, borderRadius: Radius.md, backgroundColor: Colors.surfaceChip }} />
      : <View style={{ width: 220, height: 260, borderRadius: Radius.md, backgroundColor: Colors.surfaceChip, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={Colors.inkMuted} /></View>}
  </Pressable>;
}

/** Private or club conversation: polling every few seconds, optimistic sending, photos and reactions. */
export default function ChatScreen() {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const thread = useThread(id);
  const messages = useMessages(id);
  const seenAt = useSeenAt(id).data;
  const me = useProfile();
  const myId = me.data?.id;
  const send = useSendMessage(id, myId);
  const markRead = useMarkRead(id);
  const react = useReactMessage(id);
  const remove = useDeleteMessage(id);
  const report = useReport();
  const block = useBlockUser();
  const [input, setInput] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [selected, setSelected] = useState<DirectMessage | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const listRef = useRef<FlatList<DirectMessage>>(null);

  const t = thread.data;
  const isGroup = t?.kind === 'group';
  const other = t?.user ?? null;
  const list = messages.data ?? [];
  if (hasMore === null && messages.isSuccess) setHasMore(list.length >= PAGE);
  const lastFromOther = [...list].reverse().find((m) => m.sender_id !== myId && !m.pending)?.id;

  // Read receipt whenever a new message from someone else shows up while the chat is open.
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

  const canSend = t?.can_send !== false;
  const ready = (!!input.trim() || !!photo) && canSend && !!myId;
  const error = (e: unknown) => AppAlert.alert('Não foi possível concluir', errorMessage(e));

  const submit = () => {
    const text = input.trim();
    if (!ready) return;
    const image = photo;
    setInput(''); setPhoto(null);
    send.mutate({ text, imageUri: image, localId: newLocalId() }, {
      onError: (e) => { setInput((draft) => draft || text); setPhoto((p) => p ?? image); AppAlert.alert('Mensagem não enviada', errorMessage(e)); },
    });
  };

  const pickPhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { AppAlert.alert('Galeria bloqueada', 'Autorize o acesso nos ajustes do aparelho para enviar fotos.'); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible });
      if (!result.canceled && result.assets[0]) setPhoto(result.assets[0].uri);
    } catch (e) { AppAlert.alert('Não foi possível abrir a galeria', errorMessage(e)); }
  };

  const older = async () => {
    if (!hasMore || loadingOlder || !id) return;
    setLoadingOlder(true);
    try { setHasMore(await loadOlderMessages(qc, id)); } catch { /* try again on next scroll */ } finally { setLoadingOlder(false); }
  };

  const toggleBlock = () => other && AppAlert.alert('Bloquear pessoa?', 'A conversa some para vocês dois e ninguém poderá mandar novas mensagens.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Bloquear', style: 'destructive', onPress: () => block.mutate({ userId: other.id, block: true }, { onSuccess: () => router.back(), onError: error }) },
  ]);

  if (thread.error) return <QueryError title="Conversa" back error={thread.error} onRetry={thread.refetch} />;

  const reversed = [...list].reverse();
  const lastMine = list.filter((m) => m.sender_id === myId && !m.pending).at(-1);
  const seen = !isGroup && !!lastMine && !!seenAt && seenAt >= lastMine.created_at;
  const title = isGroup ? (t?.group?.name ?? 'Clube') : (other?.name ?? ' ');

  return (
    <View style={{ flex: 1, backgroundColor: Colors.surface, paddingTop: insets.top + Spacing.three }}>
      <Row style={{ paddingHorizontal: Spacing.five, paddingBottom: Spacing.three, gap: Spacing.three, alignItems: 'center', borderBottomWidth: 1, borderBottomColor: Colors.line }}>
        <HeaderButton icon={ChevronLeft} label="Voltar" onPress={() => router.canGoBack() ? router.back() : router.replace('/community/messages')} />
        <Pressable onPress={() => isGroup ? t?.group && router.push(`/community/group/${t.group.id}`) : other && openProfile(other.id)} disabled={!t}
          accessibilityRole="button" accessibilityLabel={isGroup ? `Abrir clube ${title}` : `Ver perfil de ${title}`}
          style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, opacity: pressed ? 0.7 : 1 })}>
          {isGroup && t?.group ? <GroupAvatar group={t.group} size={38} /> : <Avatar name={other?.name} uri={other?.profile_picture} size={38} />}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 16, fontWeight: '700' }} numberOfLines={1}>{title}</Text>
            {t && <Text muted style={{ fontSize: 12 }} numberOfLines={1}>
              {isGroup ? `Chat do clube · ${t.group?.member_count ?? 0} ${t.group?.member_count === 1 ? 'pessoa' : 'pessoas'}` : `Nível ${other?.level ?? 1} · ver perfil`}
            </Text>}
          </View>
        </Pressable>
        {t && <HeaderButton icon={MoreHorizontal} label="Mais opções" onPress={() => setMenuOpen(true)} />}
      </Row>

      <KeyboardAvoidingView style={{ flex: 1, minHeight: 0 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={-insets.bottom}>
        {messages.isLoading ? <ActivityIndicator style={{ flex: 1 }} color={Colors.inkMuted} /> : !list.length ? (
          // Outside the inverted list: Android flips inverted content on both axes.
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, paddingHorizontal: Spacing.five }}>
            {isGroup && t?.group ? <GroupAvatar group={t.group} size={72} /> : <Avatar name={other?.name} uri={other?.profile_picture} size={72} />}
            <Text muted style={{ textAlign: 'center', fontSize: 14, maxWidth: 280 }}>
              {isGroup ? `Comece a conversa do clube ${title}. Todos os membros veem as mensagens.` : other ? `Comece a conversa com ${other.name.split(' ')[0]}.` : 'Comece a conversa.'}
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
              const startsRun = showTime || !prev || prev.sender_id !== item.sender_id;
              const joinsNext = next && next.sender_id === item.sender_id && new Date(next.created_at).getTime() - new Date(item.created_at).getTime() <= GAP_FOR_TIME;
              const showSender = isGroup && !mine && startsRun;
              return <View style={{ gap: 4, marginTop: showTime ? Spacing.three : startsRun ? Spacing.two : 0 }}>
                {showTime && <Text muted style={{ textAlign: 'center', fontSize: 12, marginBottom: Spacing.two }}>{stamp(item.created_at)}</Text>}
                <View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', alignItems: 'flex-end', gap: Spacing.two }}>
                  {isGroup && !mine && (joinsNext ? <View style={{ width: 28 }} /> : <Pressable onPress={() => item.sender && openProfile(item.sender.id)}><Avatar name={item.sender?.name} uri={item.sender?.profile_picture} size={28} /></Pressable>)}
                  <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start', gap: 4 }}>
                    {showSender && <Text muted style={{ fontSize: 12, fontWeight: '600', marginLeft: 4 }}>{item.sender?.name.split(' ')[0]}</Text>}
                    <Pressable onLongPress={() => !item.pending && setSelected(item)} delayLongPress={300}
                      accessibilityHint="Toque e segure para reagir ou ver opções"
                      style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: 4, opacity: item.pending ? 0.6 : 1 }}>
                      {item.has_image && <MessagePhoto message={item} onOpen={setViewer} />}
                      {!!item.text && <View style={{
                        paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20,
                        borderBottomRightRadius: mine && !joinsNext ? 6 : 20, borderBottomLeftRadius: !mine && !joinsNext ? 6 : 20,
                        backgroundColor: mine ? Colors.volt : Colors.surfaceSunken, borderWidth: mine ? 0 : 1, borderColor: Colors.line,
                      }}>
                        <Text selectable color={mine ? Colors.onVolt : Colors.ink} style={{ fontSize: 15, lineHeight: 21 }}>{item.text}</Text>
                      </View>}
                    </Pressable>
                    {item.reactions.length > 0 && <Pressable onPress={() => setSelected(item)} accessibilityRole="button"
                      accessibilityLabel={`Reações: ${item.reactions.map((r) => `${r.emoji} ${r.count}`).join(', ')}`}
                      style={{ flexDirection: 'row', gap: 4, marginTop: -8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.full, backgroundColor: Colors.surfaceChip, borderWidth: 1, borderColor: Colors.surface }}>
                      {item.reactions.map((r) => <Text key={r.emoji} style={{ fontSize: 13 }}>{r.emoji}{r.count > 1 ? ` ${r.count}` : ''}</Text>)}
                    </Pressable>}
                    {mine && seen && item.id === lastMine?.id && <Text muted style={{ fontSize: 11, marginRight: 4 }}>Visto</Text>}
                  </View>
                </View>
              </View>;
            }}
          />
        )}
        <View style={{ paddingHorizontal: Spacing.five, paddingTop: Spacing.three, paddingBottom: Spacing.three + insets.bottom, borderTopWidth: 1, borderTopColor: Colors.line, backgroundColor: Colors.surface, gap: Spacing.two }}>
          {photo && <View style={{ alignSelf: 'flex-start' }}>
            <Image source={{ uri: photo }} contentFit="cover" style={{ width: 72, height: 72, borderRadius: Radius.sm }} />
            <Pressable onPress={() => setPhoto(null)} accessibilityRole="button" accessibilityLabel="Remover foto" hitSlop={8}
              style={{ position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.ink }}>
              <X size={13} color={Colors.surface} strokeWidth={3} />
            </Pressable>
          </View>}
          {canSend ? <Row style={{ gap: Spacing.two, alignItems: 'flex-end' }}>
            <Pressable onPress={pickPhoto} accessibilityRole="button" accessibilityLabel="Enviar foto" hitSlop={6}
              style={{ width: 40, height: 40, marginBottom: 2, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.surfaceSunken, borderWidth: 1, borderColor: Colors.lineStrong }}>
              <ImagePlus size={18} color={Colors.ink} />
            </Pressable>
            <TextInput value={input} onChangeText={setInput} placeholder="Mensagem…" placeholderTextColor={Colors.inkMuted}
              selectionColor={Colors.volt} cursorColor={Colors.volt} multiline maxLength={2000} accessibilityLabel={`Mensagem para ${title}`}
              style={{ flex: 1, minHeight: 44, maxHeight: 120, backgroundColor: Colors.surfaceSunken, borderWidth: 1, borderColor: Colors.lineStrong, color: Colors.ink, borderRadius: 22, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontSize: 15, fontFamily: fontFor(400) }} />
            <Pressable onPress={submit} disabled={!ready} accessibilityRole="button" accessibilityLabel="Enviar mensagem"
              style={{ width: 40, height: 40, marginBottom: 2, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: ready ? Colors.volt : Colors.surfaceSunken, borderWidth: ready ? 0 : 1, borderColor: Colors.lineStrong }}>
              <ArrowUp size={16} strokeWidth={3} color={ready ? Colors.onVolt : Colors.inkMuted} />
            </Pressable>
          </Row> : <Text muted style={{ textAlign: 'center', fontSize: 13, paddingVertical: Spacing.two }}>Não é possível responder a esta conversa.</Text>}
        </View>
      </KeyboardAvoidingView>

      {/* Long press: reactions on top, then copy / delete (mine) / report (others). */}
      <Modal visible={!!selected} transparent animationType="fade" onRequestClose={() => setSelected(null)} statusBarTranslucent>
        <Pressable style={{ flex: 1, backgroundColor: '#000a', justifyContent: 'center', alignItems: 'center', padding: Spacing.five }} onPress={() => setSelected(null)} accessibilityLabel="Fechar">
          {selected && <View style={{ width: Math.min(width - Spacing.five * 2, 360), gap: Spacing.three }}>
            <Row style={{ justifyContent: 'space-between', padding: Spacing.two, borderRadius: Radius.full, backgroundColor: Colors.surfaceSunken, borderWidth: 1, borderColor: Colors.lineStrong }}>
              {EMOJIS.map((emoji) => {
                const on = selected.my_reaction === emoji;
                return <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={on ? `Remover reação ${emoji}` : `Reagir com ${emoji}`}
                  onPress={() => { react.mutate({ id: selected.id, emoji: on ? null : emoji }, { onError: error }); setSelected(null); }}
                  style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? Colors.voltSoft : 'transparent' }}>
                  <Text style={{ fontSize: 24 }}>{emoji}</Text>
                </Pressable>;
              })}
            </Row>
            <View style={{ borderRadius: Radius.md, backgroundColor: Colors.surfaceSunken, borderWidth: 1, borderColor: Colors.lineStrong, overflow: 'hidden' }}>
              {!!selected.text && <MenuRow icon={Copy} title="Copiar" onPress={() => { void Clipboard.setStringAsync(selected.text ?? ''); setSelected(null); }} />}
              {selected.sender_id === myId
                ? <MenuRow icon={Trash2} title="Apagar para todos" danger onPress={() => {
                  const target = selected; setSelected(null);
                  AppAlert.alert('Apagar mensagem?', 'Ela some para todos na conversa.', [
                    { text: 'Cancelar', style: 'cancel' },
                    { text: 'Apagar', style: 'destructive', onPress: () => remove.mutate(target.id, { onError: error }) },
                  ]);
                }} />
                : <MenuRow icon={Flag} title="Denunciar mensagem" danger onPress={() => {
                  const target = selected; setSelected(null);
                  report.mutate({ target_type: 'message', target_id: target.id }, { onSuccess: () => AppAlert.alert('Denúncia enviada', 'Nossa equipe vai analisar. Você também pode bloquear a pessoa.'), onError: error });
                }} />}
            </View>
          </View>}
        </Pressable>
      </Modal>

      {/* Full-screen photo. */}
      <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)} statusBarTranslucent>
        <Pressable style={{ flex: 1, backgroundColor: '#000' }} onPress={() => setViewer(null)} accessibilityLabel="Fechar foto">
          {viewer && <Image source={{ uri: viewer }} contentFit="contain" style={{ flex: 1 }} />}
        </Pressable>
      </Modal>

      {t && <ActionMenu visible={menuOpen} title={title} onClose={() => setMenuOpen(false)} items={isGroup ? [
        { key: 'club', icon: Users, title: 'Abrir clube', caption: 'Membros, ranking e desafios', onPress: () => t.group && router.push(`/community/group/${t.group.id}`) },
      ] : [
        { key: 'profile', icon: UserRound, title: 'Ver perfil', onPress: () => other && openProfile(other.id) },
        { key: 'report', icon: Flag, title: 'Denunciar perfil', caption: 'Avise a equipe sobre assédio ou conteúdo impróprio', onPress: () => other && report.mutate({ target_type: 'user', target_id: other.id }, { onSuccess: () => AppAlert.alert('Denúncia enviada'), onError: error }) },
        { key: 'block', icon: Ban, title: 'Bloquear pessoa', caption: 'A conversa some e ninguém manda novas mensagens', onPress: toggleBlock },
      ]} />}
    </View>
  );
}

function MenuRow({ icon: Icon, title, danger, onPress }: { icon: typeof Copy; title: string; danger?: boolean; onPress: () => void }) {
  const Colors = useColors();
  return <Pressable onPress={onPress} accessibilityRole="button"
    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingHorizontal: Spacing.four, minHeight: 52, backgroundColor: pressed ? Colors.surfaceChip : 'transparent' })}>
    <Icon size={18} color={danger ? Colors.danger : Colors.ink} />
    <Text style={{ fontSize: 15, fontWeight: '500' }} color={danger ? Colors.danger : Colors.ink}>{title}</Text>
  </Pressable>;
}
