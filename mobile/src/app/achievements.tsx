import { Droplets, Flame, Leaf, Utensils, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { MetricRow } from '@/components/cinematic';
import { PlainList, PlainRow } from '@/components/editorial';
import { GroupTitle, SCREEN_COLUMN } from '@/components/grouped';
import { Chips, LargeTitle, Page, PageSkeleton, QueryError, Text, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAchievements, useStreaks } from '@/hooks/queries';
import { formatDayMonth } from '@/lib/workout';
import type { Achievement } from '@/types/api';

type Filter = 'all' | 'workout' | 'nutrition' | 'hydration';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'workout', label: 'Movimento' },
  { value: 'nutrition', label: 'Nutrição' },
  { value: 'hydration', label: 'Água' },
];

const ICONS: Record<Exclude<Filter, 'all'> | 'other', LucideIcon> = { workout: Flame, nutrition: Utensils, hydration: Droplets, other: Leaf };

function categoryOf(a: Achievement): keyof typeof ICONS {
  const c = (a.category || '').toLowerCase();
  if (c.includes('hidrat') || c.includes('hydra') || c.includes('water')) return 'hydration';
  if (c.includes('diet') || c.includes('nutri') || c.includes('meal')) return 'nutrition';
  if (c.includes('work') || c.includes('trein') || c.includes('streak') || c.includes('consist')) return 'workout';
  return 'other';
}

/** What the person has already done, by date, and what may come next. No points, levels or locks. */
export default function AchievementsScreen() {
  const achievements = useAchievements();
  const streaks = useStreaks();
  const [filter, setFilter] = useState<Filter>('all');

  if (achievements.isLoading) return <PageSkeleton title="Conquistas" back tab={false} />;
  if (achievements.error) return <QueryError title="Conquistas" back error={achievements.error} onRetry={achievements.refetch} />;

  const streak = streaks.data?.workout_streak ?? 0;
  const all = achievements.data ?? [];
  const list = all.filter((a) => filter === 'all' || categoryOf(a) === filter);
  const reached = list.filter((a) => a.unlocked).sort((a, b) => (b.unlocked_at ?? '').localeCompare(a.unlocked_at ?? ''));
  const next = list.filter((a) => !a.unlocked);
  const total = all.filter((a) => a.unlocked).length;
  const section = (title: string, items: Achievement[]) => items.length ? (
    <View style={{ gap: Spacing.three }}>
      <GroupTitle title={title} />
      <PlainList>
        {items.map((a) => (
          <PlainRow key={a.id} icon={a.unlocked ? ICONS[categoryOf(a)] : undefined} title={a.name} caption={a.description}
            value={a.unlocked && a.unlocked_at ? formatDayMonth(a.unlocked_at, false) : undefined} />
        ))}
      </PlainList>
    </View>
  ) : null;

  return (
    <Page tab={false} topBar={<TopBar back />} contentStyle={SCREEN_COLUMN} refreshing={achievements.isRefetching}
      onRefresh={() => { achievements.refetch(); streaks.refetch(); }}>
      <LargeTitle title="Conquistas" />
      <MetricRow items={[
        { value: String(total), label: total === 1 ? 'Conquista' : 'Conquistas' },
        { value: String(streak), unit: streak === 1 ? 'dia' : 'dias', label: 'Em sequência' },
      ]} />
      <Chips options={FILTERS} value={filter} onChange={setFilter} />
      {list.length ? null : <Text muted>Nada por aqui ainda.</Text>}
      {section('O que você já fez', reached)}
      {section('O que vem a seguir', next)}
    </Page>
  );
}
