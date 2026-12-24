import { router } from 'expo-router';
import { BadgeCheck, CalendarDays, Droplets, Dumbbell, Flame, Trophy, Users, Utensils } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { HeaderCard, Tile, TileRow } from '@/components/grouped';
import { Dialog, ListItem, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAchievements, useWorkoutHistory } from '@/hooks/queries';
import { distanceLabel } from '@/lib/outdoor';
import { profileWeek } from '@/lib/profile-week';
import { useColors } from '@/providers/theme';
import type { Achievement } from '@/types/api';

const dateWithMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });

/** Medal finishes, newest first: from black to white. */
type MedalFinish = { light: string; dark: string; rim: string; ink: string };
const MEDALS: MedalFinish[] = [
  { light: '#111111', dark: '#000000', rim: '#4d4d4d', ink: '#ffffff' },
  { light: '#3d3d3d', dark: '#262626', rim: '#707070', ink: '#ffffff' },
  { light: '#7a7a7a', dark: '#5c5c5c', rim: '#a3a3a3', ink: '#ffffff' },
  { light: '#c7c7c7', dark: '#a3a3a3', rim: '#e5e5e5', ink: '#000000' },
  { light: '#f7f7f7', dark: '#c7c7c7', rim: '#dedede', ink: '#000000' },
];

export function activeTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours ? `${hours}h${remainder ? ` ${remainder}min` : ''}` : `${minutes} min`;
}

function AchievementGlyph({ category, color }: { category: string; color: string }) {
  const props = { size: 22, color, strokeWidth: 2.4 };
  if (/streak|consist/i.test(category)) return <Flame {...props} />;
  if (/work|trein/i.test(category)) return <Dumbbell {...props} />;
  if (/hydr|hidrat/i.test(category)) return <Droplets {...props} />;
  if (/nutri|diet/i.test(category)) return <Utensils {...props} />;
  return <Trophy {...props} />;
}

// ---------- Shortcut tiles ----------

export function ProfileTiles({ planTitle, planCaption }: { planTitle: string; planCaption: string }) {
  const history = useWorkoutHistory();
  const [weekOpen, setWeekOpen] = useState(false);
  const { days, sessions, seconds } = profileWeek(history.data ?? [], new Date());
  const range = `${dateWithMonth.format(days[0].date)} a ${dateWithMonth.format(days[6].date)}`;
  const weekCaption = history.data === undefined
    ? (history.error ? 'Indisponível' : 'Carregando…')
    : sessions.length ? `${sessions.length} ${sessions.length === 1 ? 'treino' : 'treinos'} · ${activeTime(seconds)}` : 'Nenhum treino ainda';

  return (
    <>
      <TileRow>
        <Tile icon={CalendarDays} title="Sua semana" caption={weekCaption} onPress={() => setWeekOpen(true)} />
        <Tile icon={Users} title="Comunidade" caption="Pessoas e grupos" onPress={() => router.push('/(tabs)/social')} />
        <Tile icon={BadgeCheck} title={planTitle} caption={planCaption} onPress={() => router.push('/paywall')} />
      </TileRow>
      {weekOpen && (
        <Dialog visible title="Sua semana" description={range} onClose={() => setWeekOpen(false)}>
          {sessions.length ? sessions.map((session) => (
            <ListItem key={session.id} icon={Dumbbell} title={session.workout_name}
              caption={`${dateWithMonth.format(new Date(session.started_at))} · ${activeTime(session.duration_seconds)}${session.outdoor_type && session.distance_meters != null ? ` · ${distanceLabel(session.distance_meters)}` : ''}`} />
          )) : <Text muted>Nenhum treino registrado nesta semana.</Text>}
        </Dialog>
      )}
    </>
  );
}

// ---------- Medals ----------

export function ProfileMedals() {
  const colors = useColors();
  const achievements = useAchievements();
  const [selected, setSelected] = useState<Achievement | null>(null);
  const unlocked = (achievements.data ?? [])
    .filter((item) => item.unlocked)
    .sort((a, b) => (b.unlocked_at ?? '').localeCompare(a.unlocked_at ?? ''));

  return (
    <HeaderCard title="Minhas medalhas" value={achievements.data ? String(unlocked.length) : null} onPress={() => router.push('/achievements')}>
      {unlocked.length ? (
        <View style={styles.medalRow}>
          {unlocked.slice(0, MEDALS.length).map((item, i) => (
            <Medal key={item.id} achievement={item} finish={MEDALS[i]} onPress={() => setSelected(item)} />
          ))}
          {Array.from({ length: Math.max(0, MEDALS.length - unlocked.length) }, (_, i) => (
            <View key={`empty-${i}`} style={[styles.medal, styles.medalEmpty, { borderColor: colors.line }]} />
          ))}
        </View>
      ) : (
        <Text muted style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.four }}>
          {achievements.error ? 'Não foi possível carregar suas medalhas.' : achievements.data ? 'Sua primeira medalha chega com o primeiro treino.' : 'Carregando suas medalhas…'}
        </Text>
      )}
      {selected && (
        <Dialog visible title={selected.name} onClose={() => setSelected(null)}>
          <Text muted>{selected.description}</Text>
        </Dialog>
      )}
    </HeaderCard>
  );
}

function Medal({ achievement, finish, onPress }: { achievement: Achievement; finish: MedalFinish; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={achievement.name} onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
      <View style={[styles.medal, { backgroundColor: finish.light, borderColor: finish.dark, transform: [{ rotate: '45deg' }] }]}>
        <View style={[styles.medalInner, { borderColor: finish.rim }]} />
        <View style={{ transform: [{ rotate: '-45deg' }] }}>
          <AchievementGlyph category={achievement.category} color={finish.ink} />
        </View>
      </View>
    </Pressable>
  );
}

export { Group as ProfileGroup, GroupRow as ProfileRow } from '@/components/grouped';

const styles = StyleSheet.create({
  medalRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.five, paddingTop: Spacing.two, paddingBottom: Spacing.five,
  },
  medal: {
    width: 40, height: 40, borderRadius: 11, borderWidth: 2.5, margin: 8, overflow: 'hidden',
    alignItems: 'center', justifyContent: 'center',
  },
  medalInner: { position: 'absolute', top: 3, left: 3, right: 3, bottom: 3, borderRadius: 7, borderWidth: 1.5 },
  medalEmpty: { borderStyle: 'dashed', transform: [{ rotate: '45deg' }] },
});
