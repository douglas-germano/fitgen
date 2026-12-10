import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { coverForText, Hero, MetricRow, Panel, SetLine } from '@/components/cinematic';
import { BackBar, SCREEN_COLUMN } from '@/components/grouped';
import { Page, PageSkeleton, QueryError, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { formatDayMonth, formatDecimal, formatInt, isSameDay, WEEKDAY_LONG } from '@/lib/workout';
import { useColors } from '@/providers/theme';

type SessionDetail = {
  workout_name?: string;
  started_at?: string | null;
  duration_seconds?: number;
  calories?: number | null;
  total_sets?: number;
  total_volume_kg?: number;
  exercises?: { exercise_id: string; name: string; sets: { set_number: number; reps: number; weight_kg: number | null }[] }[];
};

function relativeDay(d: Date) {
  const now = new Date();
  if (isSameDay(d, now)) return 'Hoje';
  if (isSameDay(d, new Date(now.getTime() - 86400_000))) return 'Ontem';
  return WEEKDAY_LONG[d.getDay()];
}

/** A past workout with its sets (iPhone `SessionDetailView`). */
export default function SessionDetailScreen() {
  const Colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['session-detail', id], queryFn: () => api<SessionDetail>(`/exercises/sessions/${id}`), enabled: !!id });
  if (query.isLoading) return <PageSkeleton title="Treino" back tab={false} />;
  if (query.error || !query.data) return <QueryError title="Treino" back error={query.error} onRetry={query.refetch} />;
  const d = query.data;
  const name = d.workout_name || 'Treino';
  const exercises = d.exercises ?? [];
  const date = d.started_at ? new Date(d.started_at) : null;
  const volume = d.total_volume_kg ?? 0;
  return (
    <Page tab={false} topBar={<BackBar />}
      hero={<Hero cover={coverForText(`${name} ${exercises.map((e) => e.name).join(' ')}`)} badge="Concluído" live={false} height={240} />}
      contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five }}>
      <View style={{ gap: 4 }}>
        <Text variant="display" accessibilityRole="header" style={{ fontSize: 40, lineHeight: 44 }} numberOfLines={2} adjustsFontSizeToFit>{name}</Text>
        {date && (
          <Text font="display" color={Colors.volt} style={{ fontSize: 17, lineHeight: 22, fontWeight: '500' }}>
            {relativeDay(date)} · {formatDayMonth(date, false)}{d.calories ? ` · ${formatInt(d.calories)} kcal` : ''}
          </Text>
        )}
      </View>
      <MetricRow items={[
        { value: String(Math.max(1, Math.round((d.duration_seconds ?? 0) / 60))), unit: 'min', label: 'Tempo' },
        { value: String(d.total_sets ?? 0), label: 'Séries' },
        { value: volume > 0 ? formatInt(volume) : '—', unit: volume > 0 ? 'kg' : undefined, label: 'Volume' },
      ]} />
      {exercises.length === 0 && <Panel><Text muted>Nenhuma série registrada neste treino.</Text></Panel>}
      {exercises.map((ex) => (
        <Panel key={ex.exercise_id}>
          <Text font="display" style={{ fontSize: 17, lineHeight: 22, fontWeight: '600' }}>{ex.name}</Text>
          {ex.sets.map((set) => (
            <SetLine key={set.set_number} label={`Série ${set.set_number}`}
              value={set.weight_kg && set.weight_kg > 0 ? `${formatDecimal(set.weight_kg)} kg × ${set.reps}` : `${set.reps} reps`} />
          ))}
        </Panel>
      ))}
    </Page>
  );
}
