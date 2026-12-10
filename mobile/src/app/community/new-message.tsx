import { router } from 'expo-router';
import { Search, UserRound } from 'lucide-react-native';
import { useState } from 'react';

import { BackBar, Group, GroupRow, MediaRow, SCREEN_COLUMN } from '@/components/grouped';
import { Avatar, Input, Page, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFriends, useUserSearch } from '@/hooks/community';
import { useOpenThread } from '@/hooks/messages';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';

/** Pick someone to talk to: people you follow, or search by name. */
export default function NewMessageScreen() {
  const friends = useFriends();
  const [search, setSearch] = useState('');
  const results = useUserSearch(search);
  const open = useOpenThread();
  const searching = search.trim().length >= 2;
  // Followers I don't follow back (the others are already under "Seguindo").
  const following = new Set(friends.data?.friends.map((f) => f.user.id));
  const followers = (friends.data?.followers ?? []).filter((f) => !following.has(f.user.id));
  const start = (userId: string) => {
    if (open.isPending) return;
    open.mutate(userId, {
      onSuccess: (t) => router.replace(`/community/chat/${t.id}`),
      onError: (e) => AppAlert.alert('Não foi possível abrir a conversa', errorMessage(e)),
    });
  };
  const row = (u: { id: string; name: string; profile_picture: string | null; level: number }) =>
    <MediaRow key={u.id} leading={<Avatar name={u.name} uri={u.profile_picture} size={40} />} title={u.name}
      caption={open.isPending && open.variables === u.id ? 'Abrindo…' : `Nível ${u.level}`} onPress={() => start(u.id)} accessibilityLabel={`Conversar com ${u.name}`} />;

  return <Page clearBar topBar={<BackBar />} contentStyle={SCREEN_COLUMN}>
    <Text accessibilityRole="header" font="display" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700', textTransform: 'uppercase', paddingHorizontal: Spacing.two }}>Nova mensagem</Text>
    <Input placeholder="Buscar pessoas por nome" accessibilityLabel="Buscar pessoas por nome" value={search} onChangeText={setSearch} maxLength={80} right={<Search size={18} />} />
    {searching && <Group title="Resultados">
      {results.isFetching && <GroupRow icon={Search} title="Buscando…" />}
      {!results.isFetching && results.data?.length === 0 && <GroupRow icon={Search} title="Nenhuma pessoa encontrada" />}
      {results.data?.map(row)}
    </Group>}
    {!searching && (!!friends.data?.friends.length || !followers.length) && <Group title="Seguindo">
      {friends.isLoading && <GroupRow icon={UserRound} title="Carregando…" />}
      {friends.error && <GroupRow icon={UserRound} title="Não foi possível carregar" caption="Toque para tentar novamente" onPress={() => friends.refetch()} />}
      {friends.data?.friends.length === 0 && <GroupRow icon={UserRound} title="Ninguém por aqui ainda" caption="Busque uma pessoa pelo nome acima." />}
      {friends.data?.friends.map(f => row(f.user))}
    </Group>}
    {!searching && !!followers.length && <Group title="Seguidores">
      {followers.map(f => row(f.user))}
    </Group>}
  </Page>;
}
