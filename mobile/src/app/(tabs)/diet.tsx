import { AppAlert } from '@/lib/feedback';
import { QueryError, Button, HeaderButton, Page, PageSkeleton, ProgressBar, Row, Text, TopBar, LargeTitle } from '@/components/ui';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Camera, CirclePlus, History, Plus, ShoppingBasket, Utensils } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { BUBBLE_CLEARANCE, OttoBubble } from '@/components/action-menu';

import { MetricRow, Panel, WeekChart } from '@/components/cinematic';
import { PhotoAction, PhotoStory } from '@/components/editorial';
import { Group, GroupRow, GroupTitle, HeaderCard, SCREEN_COLUMN } from '@/components/grouped';
import { MEAL_ICONS, MEAL_TYPES, MealLogger } from '@/components/meal-logger';
import { Columns } from '@/components/columns';
import { Spacing } from '@/constants/theme';
import {
  useDailyNutrition,
  useDietPlan,
  useHydration,
  useLogWater,
} from '@/hooks/queries';
import { api, errorMessage } from '@/lib/api';
import { formatInt, formatLiters } from '@/lib/workout';
import { useColors } from '@/providers/theme';
import type { LoggedMeal, MealType } from '@/types/api';



/** "07:30" from the meal timestamp. */
function mealTime(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Today's calories, % of the goal, Mon–Sun bars and the week's average (iPhone "CaloriesCard"). */
function CaloriesPanel({ calories, goal, hasGoal }: { calories: number; goal: number; hasGoal: boolean }) {
  const Colors = useColors();
  const [start] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  });
  const week = useQuery({
    queryKey: ['nutrition-history', 'week', dayKey(start)],
    queryFn: () => api<{ data: { date: string; calories: number }[] }>(`/nutrition/history?period=dia&start_date=${dayKey(start)}`),
  });
  const today = dayKey(new Date());
  const days = Array.from({ length: 7 }, (_, i) => dayKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
  const byDay = new Map((week.data?.data ?? []).map((r) => [r.date.slice(0, 10), r.calories]));
  const values = days.map((key) => (key === today ? calories : key > today ? 0 : byDay.get(key) ?? 0));
  const logged = days.filter((key) => key <= today).map((key, i) => values[i]).filter((v) => v > 0);

  return (
    // Same order as Progresso: the number, its label, the week, then the line that closes the block.
    <Panel style={{ borderTopWidth: 0, paddingTop: 0, paddingBottom: Spacing.five, borderBottomWidth: 1, borderBottomColor: Colors.line }}>
      <View style={{ gap: Spacing.one }}>
        <Row style={{ alignItems: 'baseline', gap: 4 }}>
          <Text font="display" style={{ fontSize: 40, lineHeight: 48, fontVariant: ['tabular-nums'] }}>{formatInt(calories)}</Text>
          <Text font="display" muted style={{ fontSize: 15, fontWeight: '500' }}>kcal</Text>
        </Row>
        <Text muted style={{ fontSize: 12 }}>Energia de hoje</Text>
      </View>
      <View style={{ paddingTop: Spacing.two, gap: Spacing.three }}>
        <WeekChart values={values} selected={days.indexOf(today)} height={90} />
        <View style={{ gap: Spacing.one }}>
          {/* Over the goal is shown neutrally, never in alarm red. */}
          {hasGoal && <Text style={{ fontSize: 13 }} color={Colors.inkBody}>
            {calories <= goal ? `Ainda cabem cerca de ${formatInt(goal - calories)} kcal no seu dia` : 'Um pouco além do planejado. Amanhã é outro dia.'}
          </Text>}
          {!hasGoal && <Text muted style={{ fontSize: 12 }}>Com peso, altura e idade no perfil, ou um plano do Otto, você ganha uma referência de energia para o dia.</Text>}
          {logged.length > 0 && <Text muted style={{ fontSize: 11, fontWeight: '500' }}>Média da semana: {formatInt(logged.reduce((a, b) => a + b, 0) / logged.length)} kcal</Text>}
        </View>
      </View>
    </Panel>
  );
}

/** Water: progress against the goal and quick adds (iPhone "WaterCard"). */
function WaterCard() {
  const colors = useColors();
  const water = useHydration();
  const log = useLogWater();
  const total = water.data?.total_intake_ml ?? 0;
  const goal = water.data?.daily_goal_ml;
  return (
    <HeaderCard title="Água" value={goal ? `${formatLiters(total, false)} de ${formatLiters(goal)}` : formatLiters(total)} onPress={() => router.push('/hydration')}>
      <View style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.four, gap: Spacing.three }}>
        <ProgressBar value={goal ? (total / goal) * 100 : 0} trackColor={colors.voltSoft} />
        <Row style={{ gap: Spacing.two }}>
          {[200, 300, 500].map((ml) => (
            <Button key={ml} size="sm" variant="soft" title={`+${ml} ml`} style={{ flex: 1, borderRadius: 999 }} disabled={log.isPending}
              onPress={() => log.mutate(ml, {
                onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
                onError: (e) => AppAlert.alert('Não foi possível registrar a água', errorMessage(e)),
              })} />
          ))}
        </Row>
      </View>
    </HeaderCard>
  );
}

export default function DietScreen() {
  const daily = useDailyNutrition();
  const plan = useDietPlan();
  const [loggerOpen, setLoggerOpen] = useState(false);
  const [editing, setEditing] = useState<LoggedMeal | null>(null);

  if (daily.isLoading || plan.isLoading) return <PageSkeleton title="Nutrição" />;

  if (daily.error || plan.error) return <QueryError title="Nutrição" tab error={daily.error ?? plan.error} onRetry={() => { daily.refetch(); plan.refetch(); }} />;

  const totals = daily.data?.totals ?? {};
  const t = plan.data?.macro_targets;
  const target = plan.data?.calories || (t ? t.protein * 4 + t.carbs * 4 + t.fats * 9 : 0) || 2000;
  const calories = Math.round(totals.calories ?? 0);
  const meals = [...(daily.data?.meals ?? [])].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''));


  return (
    <View style={{ flex: 1 }}>
    <Page
      tab
      spread
      topBar={<TopBar action={<HeaderButton icon={Plus} label="Registrar refeição" onPress={() => setLoggerOpen(true)} />} />}
      // Room for the Otto bubble so it never covers the last meal.
      contentStyle={{ ...SCREEN_COLUMN, gap: 40, paddingBottom: BUBBLE_CLEARANCE }}
      refreshing={daily.isRefetching}
      onRefresh={() => {
        daily.refetch();
        plan.refetch();
      }}>
      <LargeTitle title="Nutrição" inBar />
      <Columns gap={40} left={<>
      {/* Nothing logged yet: an invitation instead of a board of zeros. The numbers come with the first meal. */}
      {!meals.length ? (
        <PhotoStory cover="cafe" titleSize={30} style={{ height: 400 }} over="Hoje" title="O que você comeu?" meta="Tire uma foto do prato ou escreva" onPress={() => setLoggerOpen(true)}>
          <PhotoAction icon={Camera} title="Registrar refeição" onPress={() => setLoggerOpen(true)} />
        </PhotoStory>
      ) : null}
      <PhotoStory cover="mesa" titleSize={26} style={{ height: 260 }} over={plan.data ? 'Para esta semana' : 'Do seu jeito'}
        title={plan.data ? 'Seu cardápio' : 'Um cardápio para a sua rotina'} meta={plan.data ? 'Refeições montadas pelo Otto' : 'O Otto monta com o que você gosta de comer'}
        onPress={() => router.push(plan.data ? '/diet-plan' : '/diet-preferences')} />
      {meals.length ? (
      <Group title="O que você comeu hoje">
        {[...meals.map((meal) => {
          const type = MEAL_TYPES.find((m) => m.value === meal.meal_type);
          const time = mealTime(meal.created_at);
          return (
            <GroupRow key={meal.id} icon={MEAL_ICONS[meal.meal_type as MealType]?.icon ?? Utensils}
              title={meal.name}
              caption={[type?.label, time].filter(Boolean).join(' · ')}
              value={`${Math.round(meal.calories)} kcal`}
              onPress={() => setEditing(meal)} />
          );
        }), <GroupRow key="add" icon={CirclePlus} title="Adicionar refeição" chevron={false} onPress={() => setLoggerOpen(true)} />]}
      </Group>
      ) : null}
      </>} right={<>
      {/* Food first, numbers after: the day's balance sits under what was eaten, never above it. */}
      {meals.length ? (
      <View style={{ gap: Spacing.four }}>
        <GroupTitle title="Equilíbrio do dia" />
        <CaloriesPanel calories={calories} goal={target} hasGoal={!!(plan.data?.calories || t)} />
        <GroupTitle title="Do que foi feito o seu prato" />
        <MetricRow items={[
          { value: formatInt(totals.protein ?? 0), unit: 'g', label: 'Proteína', note: t ? `de ${formatInt(t.protein)} g` : undefined },
          { value: formatInt(totals.carbs ?? 0), unit: 'g', label: 'Carboidratos', note: t ? `de ${formatInt(t.carbs)} g` : undefined },
          { value: formatInt(totals.fats ?? 0), unit: 'g', label: 'Gorduras', note: t ? `de ${formatInt(t.fats)} g` : undefined },
        ]} />
      </View>
      ) : null}

      <WaterCard />

      <Group title="Mais">
        {plan.data?.shopping_list?.length ? (
          <GroupRow icon={ShoppingBasket} title="Lista de compras" value={`${plan.data.shopping_list.length} itens`} onPress={() => router.push('/shopping-list')} />
        ) : null}
        <GroupRow icon={History} title="Histórico alimentar" caption="Como foram os últimos dias" onPress={() => router.push('/nutrition-history')} />
      </Group>
      </>} />

      <MealLogger visible={loggerOpen} onClose={() => setLoggerOpen(false)} />
      {editing && <MealLogger visible meal={editing} onClose={() => setEditing(null)} />}
    </Page>
    <OttoBubble />
    </View>
  );
}
