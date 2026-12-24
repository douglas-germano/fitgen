import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { openProfile } from '@/components/community';
import { GroupAvatar } from '@/components/group-photo';
import { GroupTitle } from '@/components/grouped';
import { Avatar, Button, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useFollowUser, useGroups, useSuggestedUsers } from '@/hooks/community';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import { useColors } from '@/providers/theme';

/** Horizontal cards of people to follow (club mates first, then active posters). Hidden when there is nobody. */
export function SuggestedPeople({ title = 'Sugestões para seguir' }: { title?: string }) {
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
          style={({ pressed }) => ({ width: 148, alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two, opacity: pressed ? 0.5 : 1 })}>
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

/**
 * "3 pessoas do Turma treinaram hoje": presence in my clubs, not a position in a ranking.
 * Picks the club with the most people training today, then the most workouts this week.
 */
export function ClubPresenceCard() {
  const Colors = useColors();
  const groups = useGroups();
  const clubs = (groups.data ?? []).filter((g) => g.member_count > 1)
    .sort((a, b) => (b.trained_today ?? 0) - (a.trained_today ?? 0) || (b.week_workouts ?? 0) - (a.week_workouts ?? 0));
  const g = clubs[0];
  if (!g) return null;
  const today = g.trained_today ?? 0;
  const week = g.week_workouts ?? 0;
  const line = today
    ? `${today} ${today === 1 ? 'pessoa' : 'pessoas'} do ${g.name} ${today === 1 ? 'treinou' : 'treinaram'} hoje`
    : week ? `O ${g.name} fez ${week} ${week === 1 ? 'treino' : 'treinos'} esta semana` : `O ${g.name} está esperando você`;
  const caption = today ? 'Treine junto com a sua turma' : week ? 'Cada treino seu conta para o clube' : 'Seja a primeira pessoa a treinar hoje';
  return <Pressable onPress={() => router.push(`/community/group/${g.id}`)} accessibilityRole="button"
    accessibilityLabel={`${line}. ${caption}. Abrir o clube`}
    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.four,
      borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.line, opacity: pressed ? 0.5 : 1 })}>
    <GroupAvatar group={g} size={44} />
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
      <Text style={{ fontSize: 18, lineHeight: 24, fontWeight: '300' }} numberOfLines={2}>{line}</Text>
      <Text muted style={{ fontSize: 13 }} numberOfLines={1}>{caption}</Text>
    </View>
    <ChevronRight size={18} color={Colors.inkMuted} strokeWidth={1.4} />
  </Pressable>;
}
