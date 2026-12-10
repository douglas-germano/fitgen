import { QueryError, Chips, Page, PageSkeleton, ProgressBar, Row, Text, TopBar } from '@/components/ui';
import { MetricRow, Panel } from '@/components/cinematic';
import { useColors } from '@/providers/theme';
import { Droplets, Flame, LayoutGrid, Lock, Trophy, Utensils, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Group, GroupRow, GroupTitle, SCREEN_COLUMN } from '@/components/grouped';
import { Radius, Spacing } from '@/constants/theme';
import { useAchievements, useGamificationProgress, useStreaks } from '@/hooks/queries';
import { formatDayMonth, formatInt } from '@/lib/workout';
import type { Achievement } from '@/types/api';

type Filter = 'all' | 'workout' | 'nutrition' | 'hydration';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'workout', label: 'Treino' },
  { value: 'nutrition', label: 'Dieta' },
  { value: 'hydration', label: 'Hidratação' },
];

const ICONS: Record<Filter | 'other', LucideIcon> = {
  all: Trophy,
  workout: Flame,
  nutrition: Utensils,
  hydration: Droplets,
  other: LayoutGrid,
};

function categoryOf(a: Achievement): Filter | 'other' {
  const c = (a.category || '').toLowerCase();
  if (c.includes('hidrat') || c.includes('hydra') || c.includes('water')) return 'hydration';
  if (c.includes('diet') || c.includes('nutri') || c.includes('meal')) return 'nutrition';
  if (c.includes('work') || c.includes('trein') || c.includes('streak') || c.includes('consist')) return 'workout';
  return 'other';
}

export default function AchievementsScreen() {
  const Colors = useColors();
  const achievements = useAchievements();
  const progress = useGamificationProgress();
  const streaks = useStreaks();
  const [filter, setFilter] = useState<Filter>('all');

  if (achievements.isLoading || progress.isLoading) return <PageSkeleton title="Conquistas" back tab={false} />;

  if (achievements.error || progress.error) return <QueryError title="Conquistas" back error={achievements.error ?? progress.error} onRetry={() => { achievements.refetch(); progress.refetch(); }} />;

  const p = progress.data;
  const streak = streaks.data?.workout_streak ?? 0;
  const all = achievements.data ?? [];
  const list = all.filter((a) => filter === 'all' || categoryOf(a) === filter);
  const unlocked = list
    .filter((a) => a.unlocked)
    .sort((a, b) => (b.unlocked_at ?? '').localeCompare(a.unlocked_at ?? ''));
  const locked = list.filter((a) => !a.unlocked);

  const totalUnlocked = all.filter((a) => a.unlocked).length;
  const badge = (a: Achievement) => {
    const Icon = a.unlocked ? ICONS[categoryOf(a)] : Lock;
    return (
      <View key={a.id} accessible accessibilityLabel={`${a.name}. ${a.description}. ${a.unlocked ? 'Desbloqueada' : 'Bloqueada'}`}
        style={{ width: '48.5%', minHeight: 170, gap: Spacing.two, padding: Spacing.four, borderRadius: Radius.md, borderCurve: 'continuous', borderWidth: 1,
          borderColor: a.unlocked ? `${Colors.volt}80` : Colors.line, backgroundColor: Colors.surfaceSunken }}>
        <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: a.unlocked ? Colors.volt : Colors.surface, borderWidth: a.unlocked ? 0 : 1, borderColor: Colors.lineStrong }}>
          <Icon size={20} color={a.unlocked ? Colors.onVolt : Colors.inkMuted} />
        </View>
        <Text font="display" color={a.unlocked ? Colors.ink : Colors.inkMuted} style={{ fontSize: 16, lineHeight: 21, fontWeight: '600' }} numberOfLines={2}>{a.name}</Text>
        <Text muted style={{ fontSize: 11, lineHeight: 15 }} numberOfLines={3}>{a.description}</Text>
        <View style={{ flex: 1 }} />
        {a.unlocked && a.unlocked_at ? (
          <Text color={Colors.volt} style={{ fontSize: 10, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' }}>{formatDayMonth(a.unlocked_at, false)}</Text>
        ) : !a.unlocked && a.xp_reward ? (
          <Text muted style={{ fontSize: 10, fontWeight: '600', letterSpacing: 1.2 }}>+{a.xp_reward} XP</Text>
        ) : null}
      </View>
    );
  };
  const grid = (title: string, items: Achievement[]) => (
    <View style={{ gap: Spacing.three }}>
      <GroupTitle title={title} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 }}>{items.map(badge)}</View>
    </View>
  );

  return (
    <Page
      tab={false}
      topBar={<TopBar title="Conquistas" back />}
      contentStyle={SCREEN_COLUMN}
      refreshing={achievements.isRefetching}
      onRefresh={() => {
        achievements.refetch();
        progress.refetch();
        streaks.refetch();
      }}>
      <Panel>
        <Row style={{ alignItems: 'baseline', gap: 6 }}>
          <Text font="display" style={{ fontSize: 44, lineHeight: 52, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{totalUnlocked}</Text>
          <Text font="display" muted style={{ flex: 1, fontSize: 20, fontWeight: '500' }}>/ {all.length}</Text>
          <Trophy size={26} color={Colors.volt} />
        </Row>
        <Text muted style={{ fontSize: 12 }}>conquistas desbloqueadas</Text>
        <ProgressBar value={all.length ? (totalUnlocked / all.length) * 100 : 0} />
      </Panel>

      <MetricRow items={[
        { value: String(p?.level ?? 1), label: 'Nível' },
        { value: formatInt(p?.xp ?? 0), unit: 'XP', label: `Próximo em ${formatInt(p?.next_level_xp ?? 100)}` },
        { value: String(streak), unit: streak === 1 ? 'dia' : 'dias', label: 'Sequência' },
      ]} />

      <Chips options={FILTERS} value={filter} onChange={setFilter} />

      {list.length === 0 && (
        <Group>
          <GroupRow icon={Trophy} title="Nenhuma conquista nesta categoria" />
        </Group>
      )}
      {unlocked.length > 0 && grid('Conquistadas', unlocked)}
      {locked.length > 0 && grid('A conquistar', locked)}
    </Page>
  );
}
