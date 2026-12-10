import { router } from 'expo-router';
import { ChevronRight, Trophy } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { openProfile } from '@/components/community';
import { GroupAvatar } from '@/components/group-photo';
import { GroupTitle } from '@/components/grouped';
import { Avatar, Button, Text } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useFollowUser, useGroups, useSuggestedUsers } from '@/hooks/community';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import { useColors } from '@/providers/theme';

/** Horizontal cards of people to follow (club mates first, then active posters). Hidden when there is nobody. */
export function SuggestedPeople({ title = 'Sugestões para seguir' }: { title?: string }) {
  const Colors = useColors();
  const query = useSuggestedUsers();
  const follow = useFollowUser();
  const [requested, setRequested] = useState<Set<string>>(new Set());
  const people = query.data ?? [];
  if (!people.length) return null;
  return <View style={{ gap: Spacing.three }}>
    <GroupTitle title={title} action="Buscar" onAction={() => router.push('/community/people')} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.three, paddingRight: Spacing.two }}>
      {people.map((p) => {
        const sent = requested.has(p.id);
        return <Pressable key={p.id} onPress={() => openProfile(p.id)} accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.reason}`}
          style={({ pressed }) => ({ width: 148, alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.line, backgroundColor: pressed ? Colors.surfaceChip : Colors.surfaceSunken })}>
          <Avatar name={p.name} uri={p.profile_picture} size={56} />
          <View style={{ alignItems: 'center', gap: 2, alignSelf: 'stretch' }}>
            <Text style={{ fontSize: 14, fontWeight: '700', textAlign: 'center' }} numberOfLines={1}>{p.name}</Text>
            <Text muted style={{ fontSize: 11, lineHeight: 14, textAlign: 'center', minHeight: 28 }} numberOfLines={2}>{p.reason}</Text>
          </View>
          <Button size="sm" title={sent ? 'Solicitado' : 'Seguir'} variant={sent ? 'soft' : 'primary'} disabled={sent} style={{ alignSelf: 'stretch' }}
            loading={follow.isPending && follow.variables?.id === p.id}
            onPress={() => follow.mutate({ id: p.id, follow: true }, {
              onSuccess: () => setRequested((s) => new Set(s).add(p.id)),
              onError: (e) => AppAlert.alert('Não foi possível seguir', errorMessage(e)),
            })} />
        </Pressable>;
      })}
    </ScrollView>
  </View>;
}

const ordinal = (n: number) => `${n}º`;

/** "Você está em 2º no Turma esta semana": the best position among my clubs with other people. */
export function WeeklyRankCard() {
  const Colors = useColors();
  const groups = useGroups();
  const ranked = (groups.data ?? []).filter((g) => g.my_rank && g.member_count > 1).sort((a, b) => (a.my_rank ?? 99) - (b.my_rank ?? 99));
  const g = ranked[0];
  if (!g?.my_rank) return null;
  const first = g.my_rank === 1;
  return <Pressable onPress={() => router.push(`/community/group/${g.id}/members`)} accessibilityRole="button"
    accessibilityLabel={`Você está em ${ordinal(g.my_rank)} lugar no clube ${g.name} esta semana. Ver ranking`}
    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.four, borderRadius: Radius.md, borderWidth: 1,
      borderColor: first ? Colors.volt : Colors.line, backgroundColor: pressed ? Colors.surfaceChip : Colors.surfaceSunken })}>
    <View>
      <GroupAvatar group={g} size={44} />
      <View style={{ position: 'absolute', right: -6, bottom: -6, minWidth: 26, height: 26, paddingHorizontal: 4, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.volt, borderWidth: 2, borderColor: Colors.surfaceSunken }}>
        <Text style={{ fontSize: 11, fontWeight: '800' }} color={Colors.onVolt}>{ordinal(g.my_rank)}</Text>
      </View>
    </View>
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Text style={{ fontSize: 15, fontWeight: '700' }} numberOfLines={1}>
        {first ? `Você lidera o ${g.name}!` : `Você está em ${ordinal(g.my_rank)} no ${g.name}`}
      </Text>
      <Text muted style={{ fontSize: 12 }} numberOfLines={1}>
        Ranking da semana · {g.week_workouts ?? 0} {g.week_workouts === 1 ? 'treino' : 'treinos'} no clube
      </Text>
    </View>
    {first ? <Trophy size={20} color={Colors.volt} /> : <ChevronRight size={18} color={Colors.inkMuted} />}
  </Pressable>;
}
