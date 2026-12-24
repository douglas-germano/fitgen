import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Bell, CheckCheck, ChevronLeft, Flame, Heart, LayoutGrid, Settings, Users, Utensils, type LucideIcon } from 'lucide-react-native';
import { ScreenHeader } from '@/components/cinematic';
import { Group, GroupRow } from '@/components/grouped';
import { Button, HeaderButton, Page, PageSkeleton, QueryError, Row, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFriends, useRespondFriendRequest } from '@/hooks/community';
import { useMarkNotificationRead, useNotifications } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { communityNotificationPath } from '@/lib/community';
import { AppAlert } from '@/lib/feedback';
import type { AppNotification } from '@/types/api';
import { useColors } from '@/providers/theme';

const ICONS: Record<string, LucideIcon> = { achievement: Flame, hydration: Heart, workout: LayoutGrid, nutrition: Utensils, social: Users };
export default function NotificationsScreen() {
  const query = useNotifications(); const requests = useFriends(); const respond = useRespondFriendRequest();
  const markRead = useMarkNotificationRead(); const [markingAll, setMarkingAll] = useState(false);
  const error = (e: unknown) => AppAlert.alert('Não foi possível concluir', errorMessage(e));
  if (query.isLoading) return <PageSkeleton title="Notificações" back />;
  if (query.error) return <QueryError title="Notificações" back error={query.error} onRetry={query.refetch} />;
  const data = query.data ?? [];
  const list = [...data].sort((a, b) => b.created_at.localeCompare(a.created_at));
  // iPhone: two sections, "Hoje" and "Anteriores".
  const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();
  const groups = [
    { label: 'Hoje', items: list.filter(n => isToday(n.created_at)) },
    { label: 'Anteriores', items: list.filter(n => !isToday(n.created_at)) },
  ].filter(g => g.items.length);
  const unread = data.filter(n => !n.is_read);
  const refresh = () => { void query.refetch(); void requests.refetch(); };
  const markAll = async () => {
    setMarkingAll(true);
    try { await Promise.all(unread.map(n => markRead.mutateAsync(n.id))); } catch (e) { error(e); }
    finally { setMarkingAll(false); }
  };
  return <Page clearBar topBar={
    <Row style={{ width: '100%', maxWidth: 480, alignSelf: 'center', justifyContent: 'space-between' }}>
      <HeaderButton icon={ChevronLeft} label="Voltar" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
      <Row style={{ gap: Spacing.two }}>
        {unread.length > 0 && <HeaderButton icon={CheckCheck} label="Marcar todas como lidas" onPress={markingAll ? undefined : markAll} />}
        <HeaderButton icon={Settings} label="Configurações de notificações" onPress={() => router.push('/otto-notifications')} />
      </Row>
    </Row>
  } refreshing={query.isRefetching} onRefresh={refresh}
    contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: Spacing.four }}>
    <ScreenHeader title="Notificações" />
    {requests.error && <Group>
      <GroupRow icon={Users} title="Não foi possível carregar as solicitações" caption="Toque para tentar novamente" onPress={() => requests.refetch()} />
    </Group>}
    {list.length === 0 && <Group>
      <GroupRow icon={Bell} title="Nenhuma notificação por enquanto" caption="Avisos sobre metas, conquistas e a comunidade aparecem aqui." />
    </Group>}
    {groups.map(g => <Group key={g.label} title={g.label}>
      {g.items.map(n => {
        const request = requests.data?.received.find(r => r.id === n.link_id);
        const isRequest = n.link_type === 'community_follow_request' || n.link_type === 'community_friends';
        const busy = respond.isPending;
        const path = isRequest ? (request ? `/community/user/${request.user.id}` : null) : communityNotificationPath(n.link_type, n.link_id);
        const open = () => {
          if (!n.is_read) markRead.mutate(n.id, { onError: error });
          if (path) router.push(path as `/community/activity/${string}`);
        };
        const time = new Date(n.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        return <View key={n.id}>
          <NotificationRow notification={n} time={time} onPress={path || !n.is_read ? open : undefined} />
          {isRequest && request && <Row style={{ gap: Spacing.two, paddingLeft: 56, paddingRight: Spacing.four, paddingBottom: Spacing.three }}>
            <Button size="sm" title="Aceitar" style={{ flex: 1 }} loading={busy && respond.variables?.id === request.id && respond.variables.accept} disabled={busy} onPress={() => respond.mutate({ id: request.id, accept: true }, { onError: error })} />
            <Button size="sm" title="Recusar" variant="soft" style={{ flex: 1 }} disabled={busy} onPress={() => respond.mutate({ id: request.id, accept: false }, { onError: error })} />
          </Row>}
          {isRequest && !request && !requests.error && <Text muted style={{ fontSize: 12, paddingLeft: 56, paddingBottom: Spacing.three }}>{requests.isLoading ? 'Carregando solicitação…' : 'Solicitação encerrada.'}</Text>}
        </View>;
      })}
    </Group>)}
  </Page>;
}

/** iPhone notification row: outlined icon, title, message, time and an ink unread dot. */
function NotificationRow({ notification: n, time, onPress }: { notification: AppNotification; time: string; onPress?: () => void }) {
  const Colors = useColors();
  const Icon = ICONS[n.type] ?? Bell;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${n.is_read ? '' : 'Não lida. '}${n.title}. ${n.message}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, paddingVertical: Spacing.four, paddingHorizontal: Spacing.four, backgroundColor: pressed ? Colors.surfaceChip : 'transparent' })}>
      <View style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: Colors.lineStrong, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={16} color={Colors.volt} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ fontSize: 16, lineHeight: 22 }}>{n.title}</Text>
        {!!n.message && <Text muted style={{ fontSize: 14, lineHeight: 20 }}>{n.message}</Text>}
        <Text muted style={{ fontSize: 12 }}>{time}</Text>
      </View>
      {!n.is_read && <View style={{ width: 9, height: 9, borderRadius: 5, marginTop: 6, backgroundColor: Colors.volt }} />}
    </Pressable>
  );
}
