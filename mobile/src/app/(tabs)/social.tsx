import { useCommunityRefresh } from '@/hooks/use-community-refresh';
import { router } from 'expo-router';
import { ChevronDown, Flag, MessageCircle, Plus, Search, ShieldCheck, Sparkles, SquarePen, UserPlus, Users, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionMenu, MessagesButton, OTTO_CLEARANCE } from '@/components/action-menu';
import { GroupAvatar } from '@/components/group-photo';
import { CommunityFeed } from '@/components/community-feed';
import { ClubPresenceCard, SuggestedPeople } from '@/components/community-discovery';
import { ChallengeSection, openProfile } from '@/components/community';
import { PhotoStory } from '@/components/editorial';
import { Group, GroupRow, MediaRow, SCREEN_COLUMN } from '@/components/grouped';
import { Avatar, Button, HeaderButton, Page, Row, Segmented, Text, TopBar } from '@/components/ui';
import { tabBarClearance, Spacing } from '@/constants/theme';
import { useUnreadMessages } from '@/hooks/messages';
import { useChallenges, useFriends, useGroups, useJoinGroup, usePublicGroups } from '@/hooks/community';
import { usePremium } from '@/hooks/use-premium';
import { useProfile } from '@/hooks/queries';
import { openPremiumSheet } from '@/lib/premium-sheet';
import { AppAlert } from '@/lib/feedback';
import { errorMessage, isPremiumRequired } from '@/lib/api';
import { discoverClubs } from '@/lib/community';
import { useColors } from '@/providers/theme';

type FeedTab = 'feed' | 'clubs' | 'challenges';
type FeedKind = 'public' | 'home';
const TABS: { value: FeedTab; label: string }[] = [
  { value: 'feed', label: 'Feed' },
  { value: 'clubs', label: 'Clubes' },
  { value: 'challenges', label: 'Desafios' },
];

export default function SocialScreen() {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [tab, setTab] = useState<FeedTab>('feed');
  const [feedKind, setFeedKind] = useState<FeedKind>('public');
  const groups = useGroups();
  const friends = useFriends();
  const publicGroups = usePublicGroups();
  const { refreshing, refresh } = useCommunityRefresh();
  const bottom = tabBarClearance(insets.bottom) + Spacing.five;
  const [actionsOpen, setActionsOpen] = useState(false);
  const me = useProfile();
  const { data: unreadDms } = useUnreadMessages();

  return <View style={{ flex: 1, backgroundColor: Colors.surface }}>
    <Page tab topBar={<TopBar title="Comunidade"
        center={tab === 'feed' ? <FeedPicker value={feedKind} onChange={setFeedKind} /> : undefined}
        leading={<HeaderButton label="Meu perfil na comunidade" hint="Abre seu perfil público" onPress={() => me.data && openProfile(me.data.id)}>
          <Avatar name={me.data?.name} uri={me.data?.profile_picture} size={36} />
        </HeaderButton>}
        action={<HeaderButton icon={Plus} label="Adicionar à comunidade" hint="Abre as ações da comunidade" onPress={() => setActionsOpen(true)} />} />}
      refreshing={refreshing} onRefresh={refresh}
      contentStyle={{ ...SCREEN_COLUMN, paddingBottom: OTTO_CLEARANCE }}>
      <Segmented options={TABS} value={tab} onChange={setTab} />

      {tab === 'feed' && <ClubPresenceCard />}
      {tab === 'feed' && (feedKind === 'home' || friends.data?.friends.length === 0) && <SuggestedPeople />}
      {tab === 'feed' && <CommunityFeed key={feedKind} scope={{ scope: feedKind }} />}
      {tab === 'clubs' && <>
        {groups.isLoading && <View style={{ paddingVertical: 40 }}><Text muted style={{ textAlign: 'center' }}>Carregando seus clubes…</Text></View>}
        {groups.error && <View style={{ paddingVertical: 40, gap: 16 }}><Text muted>{errorMessage(groups.error)}</Text><Button title="Tentar novamente" onPress={() => groups.refetch()} /></View>}
        {!groups.isLoading && !groups.error && !groups.data?.length && !publicGroups.isLoading && !publicGroups.data?.length && <View style={{ minHeight: Math.max(420, height - insets.top - bottom - 200), justifyContent: 'center', alignItems: 'center', paddingVertical: 36, gap: 24 }}>
          <PhotoStory cover="juntos" over="Clubes" title="Melhor em boa companhia" meta="Entre em um clube para dividir a semana e incentivar outras pessoas." style={{ width: '100%', height: 380 }} />
          <Row style={{ gap: 10, width: '100%', maxWidth: 370, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Button title="Entrar com código" size="lg" variant="soft" style={{ flexGrow: 1 }} onPress={() => router.push('/community/join')} />
            <Button title="Criar clube" size="lg" style={{ flexGrow: 1 }} onPress={() => router.push('/community/create-group')} />
          </Row>
        </View>}
        {!!groups.data?.length && <Group title="Seus clubes">
          {groups.data.map(g => <MediaRow key={g.id} leading={<GroupAvatar group={g} size={44} />} title={g.name}
            caption={`${g.official ? 'Oficial · ' : ''}${g.is_public ? 'Público' : 'Privado'} · ${g.member_count} ${g.member_count === 1 ? 'pessoa' : 'pessoas'} · ${g.week_workouts ?? 0} treinos na semana`}
            onPress={() => router.push(`/community/group/${g.id}`)} />)}
          <GroupRow icon={UserPlus} title="Entrar em outro clube" onPress={() => router.push('/community/join')} />
        </Group>}
      <ProClub query={publicGroups} />
      {(!!groups.data?.length || !!publicGroups.data?.length || publicGroups.isLoading || publicGroups.error) && <PublicClubs query={publicGroups} />}
      </>}
      {tab === 'challenges' && <ChallengesList />}
    </Page>
    <MessagesButton unread={unreadDms ?? 0} />
    <ActionMenu visible={actionsOpen} title="O que você quer fazer?" onClose={() => setActionsOpen(false)} items={[
      { key: 'post', icon: SquarePen, tone: 'chip', title: 'Nova publicação', caption: 'Compartilhe um momento com sua turma', onPress: () => router.push('/community/post') },
      { key: 'messages', icon: MessageCircle, title: 'Mensagens', caption: 'Converse em particular com outras pessoas', onPress: () => router.push('/community/messages') },
      { key: 'search', icon: Search, tone: 'volt', title: 'Buscar pessoas', caption: 'Encontre amigos pelo nome e siga', onPress: () => router.push('/community/people') },
      { key: 'create', icon: Users, title: 'Criar clube', caption: 'Reúna sua turma para treinar', onPress: () => router.push('/community/create-group') },
      { key: 'join', icon: UserPlus, title: 'Entrar com código', caption: 'Use o convite de um clube', onPress: () => router.push('/community/join') },
      { key: 'challenge', icon: Flag, title: 'Novo desafio', caption: 'Defina uma meta para seu clube', onPress: () => router.push('/community/create-challenge') },
      { key: 'settings', icon: ShieldCheck, title: 'Privacidade da comunidade', caption: 'Quem vê seus treinos e publicações', onPress: () => router.push('/community/settings') },
    ]} />
  </View>;
}

const FEED_KINDS: { value: FeedKind; icon: LucideIcon; label: string; caption: string }[] = [
  { value: 'public', icon: Sparkles, label: 'Para você', caption: 'Publicações de toda a comunidade' },
  { value: 'home', icon: Users, label: 'Seguindo', caption: 'Só de quem você segue' },
];

/** Header button that opens the choice between "Para você" and "Seguindo". */
function FeedPicker({ value, onChange }: { value: FeedKind; onChange: (v: FeedKind) => void }) {
  const Colors = useColors();
  const [open, setOpen] = useState(false);
  const current = FEED_KINDS.find(k => k.value === value)!;
  return <>
    <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={`Feed: ${current.label}`} accessibilityHint="Escolhe entre Para você e Seguindo" hitSlop={8}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, opacity: pressed ? 0.8 : 1 })}>
      <Text style={{ fontSize: 17, lineHeight: 22, fontWeight: '500' }}>{current.label}</Text>
      <ChevronDown size={16} color={Colors.inkMuted} />
    </Pressable>
    <ActionMenu visible={open} title="O que ver no feed" onClose={() => setOpen(false)} items={FEED_KINDS.map(k => ({
      key: k.value, icon: k.icon, title: k.label, caption: k.caption, selected: k.value === value, onPress: () => onChange(k.value),
    }))} />
  </>;
}

/** The subscribers' club: Premium joins in one tap, everyone else sees what it is and can subscribe. */
function ProClub({ query }: { query: ReturnType<typeof usePublicGroups> }) {
  const Colors = useColors();
  const { isPremium } = usePremium();
  const join = useJoinGroup();
  const pro = query.data?.find(g => g.premium_only);
  if (!pro || pro.my_role) return null;
  const enter = () => isPremium
    ? join.mutate({ group_id: pro.id }, { onSuccess: () => router.push(`/community/group/${pro.id}`), onError: e => { if (!isPremiumRequired(e)) AppAlert.alert('Não foi possível entrar', errorMessage(e)); } })
    : openPremiumSheet('pro_club');
  return <Group title="FitGen Premium">
    <MediaRow leading={<GroupAvatar group={pro} size={44} />} title={pro.name} captionLines={3}
      caption={isPremium ? 'Exclusivo para assinantes · você já pode entrar' : 'Exclusivo para quem assina o FitGen Premium'}
      onPress={join.isPending ? undefined : enter}
      trailing={isPremium
        ? <Button size="sm" title="Entrar" loading={join.isPending} onPress={enter} />
        : <View style={{ paddingHorizontal: Spacing.two, paddingVertical: 3, borderRadius: 8, backgroundColor: Colors.volt }}><Text style={{ fontSize: 12, fontWeight: '700' }} color={Colors.onVolt}>Premium</Text></View>} />
  </Group>;
}

function PublicClubs({ query }: { query: ReturnType<typeof usePublicGroups> }) {
  const [showAll, setShowAll] = useState(false);
  const { forYou, popular } = discoverClubs(query.data ?? []);
  const people = (n: number) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
  if (query.isLoading || query.error || !popular.length) return <Group title="Clubes públicos">
    {query.isLoading && <GroupRow icon={Users} title="Carregando clubes…" />}
    {query.error && <GroupRow icon={Users} title="Não foi possível carregar os clubes" caption="Toque para tentar novamente" onPress={() => query.refetch()} />}
    {query.data?.length === 0 && <GroupRow icon={Users} title="Ainda não há clubes públicos" caption="Crie um e reúna sua turma." onPress={() => router.push('/community/create-group')} />}
  </Group>;
  return <>
    <Group title="Para você">
      {!forYou.length && <GroupRow icon={Sparkles} title="Você já está nos clubes sugeridos" caption="Crie um clube e chame quem você segue." onPress={() => router.push('/community/create-group')} />}
      {forYou.map(g => {
        const followed = g.followed_members ?? 0;
        return <MediaRow key={g.id} leading={<GroupAvatar group={g} size={44} />} title={g.name}
          caption={[g.official ? 'Oficial' : null, followed ? `${followed} ${followed === 1 ? 'pessoa que você segue' : 'pessoas que você segue'}` : people(g.member_count), g.description].filter(Boolean).join(' · ')}
          onPress={() => router.push(`/community/group/${g.id}`)} />;
      })}
    </Group>
    <Group title="Mais clubes" action={popular.length > 5 ? (showAll ? 'Ver menos' : 'Ver todos') : undefined} onAction={() => setShowAll(v => !v)}>
      {(showAll ? popular : popular.slice(0, 5)).map((g) => <MediaRow key={g.id}
        leading={<GroupAvatar group={g} size={44} />}
        title={g.name} caption={`${g.official ? 'Oficial · ' : ''}${people(g.member_count)}${g.my_role ? ' · Você participa' : ''}`}
        onPress={() => router.push(`/community/group/${g.id}`)} />)}
    </Group>
  </>;
}

function ChallengesList() {
  const mine = useChallenges('mine');
  const available = useChallenges('available');
  return <>
    <PhotoStory cover="arlivre" over="Desafios" title="Um motivo a mais para se mover" meta="Uma meta por vez, no seu ritmo." style={{ height: 300 }} />
    <ChallengeSection title="Seus desafios" query={mine} empty="Participe de um desafio abaixo para começar." />
    <ChallengeSection title="Para participar" query={available} empty="Novos desafios aparecerão por aqui. Você também pode criar um para seu clube." />
  </>;
}
