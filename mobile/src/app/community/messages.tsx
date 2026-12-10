import { router } from 'expo-router';
import { MessageCircle, SquarePen } from 'lucide-react-native';
import { View } from 'react-native';

import { GroupAvatar } from '@/components/group-photo';
import { BackBar, Group, GroupRow, MediaRow, SCREEN_COLUMN } from '@/components/grouped';
import { Avatar, Button, EmptyState, HeaderButton, Page, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useThreads } from '@/hooks/messages';
import { useProfile } from '@/hooks/queries';
import { timeAgo } from '@/lib/community';
import { useColors } from '@/providers/theme';
import type { DirectThread } from '@/types/api';

/** "Você: oi", "Ana: 📷 Foto", "oi". */
function preview(t: DirectThread, myId: string | undefined) {
  const last = t.last_message;
  if (!last) return null;
  const body = last.text || '📷 Foto';
  if (last.sender_id === myId) return `Você: ${body}`;
  return t.kind === 'group' && last.sender ? `${last.sender.name.split(' ')[0]}: ${body}` : body;
}

/** Inbox: one row per conversation (people and clubs), newest first, amber dot on unread ones. */
export default function MessagesScreen() {
  const Colors = useColors();
  const threads = useThreads();
  const me = useProfile();
  const startNew = () => router.push('/community/new-message');

  return <Page clearBar topBar={<BackBar><HeaderButton icon={SquarePen} label="Nova mensagem" onPress={startNew} /></BackBar>}
    refreshing={threads.isRefetching} onRefresh={threads.refetch} contentStyle={SCREEN_COLUMN}>
    <Text accessibilityRole="header" font="display" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700', textTransform: 'uppercase', paddingHorizontal: Spacing.two }}>Mensagens</Text>
    {threads.isLoading && <Group><GroupRow icon={MessageCircle} title="Carregando conversas…" /></Group>}
    {threads.error && <Group><GroupRow icon={MessageCircle} title="Não foi possível carregar" caption="Toque para tentar novamente" onPress={() => threads.refetch()} /></Group>}
    {threads.data?.length === 0 && <EmptyState icon={MessageCircle} title="Nenhuma conversa"
      message="Mande uma mensagem para quem você segue, ou abra o chat de um dos seus clubes."
      action={<Button title="Nova mensagem" icon={SquarePen} onPress={startNew} />} />}
    {!!threads.data?.length && <Group>
      {threads.data.map(t => {
        const unread = t.unread > 0;
        const name = t.kind === 'group' ? (t.group?.name ?? 'Clube') : (t.user?.name ?? 'Usuário');
        const text = preview(t, me.data?.id);
        return <MediaRow key={t.id}
          leading={<View>
            {t.kind === 'group' && t.group
              ? <GroupAvatar group={t.group} size={48} />
              : <Avatar name={t.user?.name} uri={t.user?.profile_picture} size={48} />}
            {unread && <View style={{ position: 'absolute', top: 0, right: 0, width: 14, height: 14, borderRadius: 7, backgroundColor: Colors.volt, borderWidth: 2, borderColor: Colors.surfaceSunken }} />}
          </View>}
          title={name}
          caption={text}
          captionLines={1}
          value={timeAgo(t.last_message_at)}
          accessibilityLabel={`${t.kind === 'group' ? 'Clube ' : ''}${name}${unread ? `, ${t.unread} ${t.unread === 1 ? 'mensagem nova' : 'mensagens novas'}` : ''}. ${text ?? ''}`}
          onPress={() => router.push(`/community/chat/${t.id}`)} />;
      })}
    </Group>}
  </Page>;
}
