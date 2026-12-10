import { router } from 'expo-router';
import { MessageCircle, SquarePen } from 'lucide-react-native';
import { View } from 'react-native';

import { BackBar, Group, GroupRow, MediaRow, SCREEN_COLUMN } from '@/components/grouped';
import { Avatar, Button, EmptyState, HeaderButton, Page, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useThreads } from '@/hooks/messages';
import { useProfile } from '@/hooks/queries';
import { timeAgo } from '@/lib/community';
import { useColors } from '@/providers/theme';

/** Inbox: one row per conversation, newest first, amber dot on unread ones. */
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
      message="Mande uma mensagem para quem você segue ou para alguém do seu clube."
      action={<Button title="Nova mensagem" icon={SquarePen} onPress={startNew} />} />}
    {!!threads.data?.length && <Group>
      {threads.data.map(t => {
        const last = t.last_message;
        const mine = last?.sender_id === me.data?.id;
        const unread = t.unread > 0;
        return <MediaRow key={t.id}
          leading={<View>
            <Avatar name={t.user.name} uri={t.user.profile_picture} size={48} />
            {unread && <View style={{ position: 'absolute', top: 0, right: 0, width: 14, height: 14, borderRadius: 7, backgroundColor: Colors.volt, borderWidth: 2, borderColor: Colors.surfaceSunken }} />}
          </View>}
          title={t.user.name}
          caption={last ? `${mine ? 'Você: ' : ''}${last.text}` : null}
          captionLines={1}
          value={timeAgo(t.last_message_at)}
          accessibilityLabel={`${t.user.name}${unread ? `, ${t.unread} ${t.unread === 1 ? 'mensagem nova' : 'mensagens novas'}` : ''}. ${last?.text ?? ''}`}
          onPress={() => router.push(`/community/chat/${t.id}`)} />;
      })}
    </Group>}
  </Page>;
}
