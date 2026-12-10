import { QueryError, Page, PageSkeleton, Text, TopBar } from '@/components/ui';
import { router } from 'expo-router';
import { CalendarDays } from 'lucide-react-native';
import { View } from 'react-native';

import { coverForText, MetricRow, PlanRow } from '@/components/cinematic';
import { Group, GroupRow, SCREEN_COLUMN } from '@/components/grouped';
import { Radius, Spacing } from '@/constants/theme';
import { useWorkoutHistory } from '@/hooks/queries';
import { distanceLabel } from '@/lib/outdoor';
import { formatDayMonth, isSameDay, WEEKDAY_LONG } from '@/lib/workout';
import { useColors } from '@/providers/theme';
import type { ExerciseSessionSummary } from '@/types/api';

const DAY = 86400_000;
const minutesOf = (seconds: number) => Math.max(1, Math.round(seconds / 60));

/** Monday 00:00 of the week a date falls in. */
function weekStart(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}

function weekTitle(start: Date) {
  const current = weekStart(new Date());
  if (start.getTime() === current.getTime()) return 'Esta semana';
  if (start.getTime() === current.getTime() - 7 * DAY) return 'Semana passada';
  return `Semana de ${formatDayMonth(start, false)}`;
}

function relativeDay(d: Date) {
  const now = new Date();
  if (isSameDay(d, now)) return 'Hoje';
  if (isSameDay(d, new Date(now.getTime() - DAY))) return 'Ontem';
  return WEEKDAY_LONG[d.getDay()];
}

/** Workout history in the iPhone layout: this month's numbers, then sessions grouped by week as photo rows. */
export default function WorkoutHistoryScreen() {
  const Colors = useColors();
  const { data = [], isLoading, refetch, isRefetching, error } = useWorkoutHistory();

  if (isLoading) return <PageSkeleton title="Histórico" back tab={false} />;
  if (error) return <QueryError title="Histórico" back error={error} onRetry={refetch} />;

  const sessions = [...data].sort((a, b) => b.started_at.localeCompare(a.started_at));
  const now = new Date();
  const month = sessions.filter((s) => { const d = new Date(s.started_at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); });

  const weeks = new Map<number, ExerciseSessionSummary[]>();
  for (const s of sessions) {
    const key = weekStart(new Date(s.started_at)).getTime();
    weeks.set(key, [...(weeks.get(key) ?? []), s]);
  }

  return (
    <Page tab={false} topBar={<TopBar title="Histórico" back />} contentStyle={SCREEN_COLUMN} refreshing={isRefetching} onRefresh={refetch}>
      {sessions.length === 0 ? (
        <Group>
          <GroupRow icon={CalendarDays} title="Nenhum treino registrado ainda" caption="Os treinos que você concluir aparecem aqui." />
        </Group>
      ) : (
        <MetricRow items={[
          { value: String(month.length), label: 'Treinos no mês' },
          { value: String(Math.round(month.reduce((sum, s) => sum + s.duration_seconds, 0) / 60)), unit: 'min', label: 'Tempo no mês' },
          { value: String(sessions.length), label: 'No total' },
        ]} />
      )}

      {[...weeks.entries()].map(([start, list]) => {
        const minutes = list.reduce((sum, s) => sum + minutesOf(s.duration_seconds), 0);
        return (
          <View key={start} style={{ gap: Spacing.three }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', paddingHorizontal: Spacing.two }}>
              <Text font="display" accessibilityRole="header" style={{ flex: 1, fontSize: 18, lineHeight: 24, fontWeight: '600' }}>{weekTitle(new Date(start))}</Text>
              <Text muted style={{ fontSize: 12, fontWeight: '500' }}>{list.length} {list.length === 1 ? 'treino' : 'treinos'} · {minutes} min</Text>
            </View>
            {list.map((s) => {
              const d = new Date(s.started_at);
              const details = [
                `${relativeDay(d)} · ${formatDayMonth(d, false)}`,
                s.outdoor_type ? distanceLabel(s.distance_meters ?? 0) : null,
                `${minutesOf(s.duration_seconds)} min`,
                s.calories ? `${Math.round(s.calories)} kcal` : null,
                s.from_health ? s.source : null,
              ].filter(Boolean).join(' · ');
              return (
                <View key={s.id} style={{ padding: Spacing.three, borderRadius: Radius.md, borderCurve: 'continuous', borderWidth: 1, borderColor: Colors.line, backgroundColor: Colors.surfaceSunken }}>
                  <PlanRow title={s.workout_name} subtitle={details} cover={s.outdoor_type ? 'cardio' : coverForText(s.workout_name)}
                    onPress={s.outdoor_type ? () => router.push({ pathname: '/outdoor/[id]', params: { id: s.id } }) : s.from_health ? undefined : () => router.push({ pathname: '/workout/session/[id]', params: { id: s.id } })} />
                </View>
              );
            })}
          </View>
        );
      })}
    </Page>
  );
}
