import { AppAlert } from '@/lib/feedback';
import { QueryError, Button, Dialog, Input, Page, PageSkeleton, ProgressBar, Row, Text, TopBar, type DialogHandle } from '@/components/ui';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Camera, CirclePlus, History, PencilLine, ShoppingBasket, Utensils } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { ActionMenu, FAB_CLEARANCE, FloatingAddButton } from '@/components/action-menu';
import { MetricRow, Panel, TrendBadge, WeekChart } from '@/components/cinematic';
import { Group, GroupRow, GroupTitle, HeaderCard, SCREEN_COLUMN } from '@/components/grouped';
import { MEAL_ICONS, MEAL_TYPES, MealLogger, MealTypePicker } from '@/components/meal-logger';
import { OttoAvatar } from '@/components/otto';
import { Spacing } from '@/constants/theme';
import {
  useDailyNutrition,
  useDeleteMeal,
  useDietPlan,
  useHydration,
  useLogMeal,
  useLogWater,
  useUpdateMeal,
} from '@/hooks/queries';
import { api, errorMessage } from '@/lib/api';
import { decimal } from '@/lib/forms';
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
  const percent = goal > 0 ? Math.round((calories / goal) * 100) : 0;

  return (
    <Panel>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Text muted style={{ fontSize: 12 }}>Calorias de hoje</Text>
        {hasGoal && <TrendBadge text={`${percent}% da meta`} />}
      </Row>
      <Row style={{ alignItems: 'baseline', gap: 4 }}>
        <Text font="display" style={{ fontSize: 40, lineHeight: 48, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{formatInt(calories)}</Text>
        <Text font="display" muted style={{ fontSize: 15, fontWeight: '500' }}>{hasGoal ? `kcal de ${formatInt(goal)}` : 'kcal'}</Text>
      </Row>
      {/* Over the goal is shown neutrally, never in alarm red. */}
      <Text muted style={{ fontSize: 12 }}>
        {!hasGoal ? 'Complete peso, altura e idade no perfil ou peça um plano ao Otto para ter uma meta.'
          : calories <= goal ? `Restam ${formatInt(goal - calories)} kcal` : `${formatInt(calories - goal)} kcal acima da meta`}
      </Text>
      <View style={{ paddingTop: Spacing.two, gap: Spacing.two }}>
        <WeekChart values={values} selected={days.indexOf(today)} height={90} />
        {logged.length > 0 && <Text muted style={{ fontSize: 11, fontWeight: '500' }}>Média da semana: {formatInt(logged.reduce((a, b) => a + b, 0) / logged.length)} kcal</Text>}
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
  const [editing, setEditing] = useState<LoggedMeal | 'new' | null>(null);
  const [actionsOpen, setActionsOpen] = useState(false);

  if (daily.isLoading || plan.isLoading) return <PageSkeleton title="Dieta" />;

  if (daily.error || plan.error) return <QueryError title="Dieta" tab error={daily.error ?? plan.error} onRetry={() => { daily.refetch(); plan.refetch(); }} />;

  const totals = daily.data?.totals ?? {};
  const t = plan.data?.macro_targets;
  const target = plan.data?.calories || (t ? t.protein * 4 + t.carbs * 4 + t.fats * 9 : 0) || 2000;
  const calories = Math.round(totals.calories ?? 0);
  const meals = [...(daily.data?.meals ?? [])].sort((a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? ''));


  return (
    <View style={{ flex: 1 }}>
    <Page
      tab
      topBar={<TopBar title="Dieta" />}
      // Room for the floating "+" so it never covers the last meal.
      contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.six, paddingBottom: FAB_CLEARANCE }}
      refreshing={daily.isRefetching}
      onRefresh={() => {
        daily.refetch();
        plan.refetch();
      }}>
      <CaloriesPanel calories={calories} goal={target} hasGoal={!!(plan.data?.calories || t)} />

      <View style={{ gap: Spacing.two }}>
        <GroupTitle title="Macronutrientes" action={plan.data ? 'Ver plano' : 'Criar plano'} onAction={() => router.push(plan.data ? '/diet-plan' : '/diet-preferences')} />
        <MetricRow items={[
          { value: formatInt(totals.protein ?? 0), unit: 'g', label: t ? `Proteína · ${formatInt(t.protein)}` : 'Proteína' },
          { value: formatInt(totals.carbs ?? 0), unit: 'g', label: t ? `Carbo · ${formatInt(t.carbs)}` : 'Carboidratos' },
          { value: formatInt(totals.fats ?? 0), unit: 'g', label: t ? `Gordura · ${formatInt(t.fats)}` : 'Gorduras' },
        ]} />
      </View>

      <Group title="Refeições de hoje">
        {meals.length === 0 ? (
          <GroupRow icon={Utensils} title="Nenhuma refeição registrada" caption="Tire uma foto ou descreva o que você comeu" onPress={() => setLoggerOpen(true)} />
        ) : [...meals.map((meal) => {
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

      <WaterCard />

      <Group title="Plano alimentar">
        <GroupRow leading={<OttoAvatar size={26} />} title={plan.data ? 'Cardápio da semana' : 'Peça um plano ao Otto'}
          caption={plan.data ? 'Refeições e metas montadas pelo Otto' : 'Um cardápio com base nas suas preferências'}
          onPress={() => router.push(plan.data ? '/diet-plan' : '/diet-preferences')} />
        {plan.data?.shopping_list?.length ? (
          <GroupRow icon={ShoppingBasket} title="Lista de compras" value={`${plan.data.shopping_list.length} itens`} onPress={() => router.push('/shopping-list')} />
        ) : null}
        <GroupRow icon={History} title="Histórico alimentar" caption="Média de calorias dos últimos dias" onPress={() => router.push('/nutrition-history')} />
      </Group>

      <Button size="lg" icon={Camera} title="Registrar refeição" onPress={() => setLoggerOpen(true)} />

      <MealLogger visible={loggerOpen} onClose={() => setLoggerOpen(false)} />
      {editing && <MealDialog meal={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Page>
    <FloatingAddButton label="Adicionar" hint="Abre as opções de refeição e plano alimentar" onPress={() => setActionsOpen(true)} />
    <ActionMenu
      visible={actionsOpen}
      title="O que você quer fazer?"
      onClose={() => setActionsOpen(false)}
      items={[
        {
          key: 'ai',
          leading: <OttoAvatar size={34} />,
          title: 'Conte ao Otto o que você comeu',
          caption: 'Tire uma foto ou descreva a refeição',
          onPress: () => setLoggerOpen(true),
        },
        { key: 'manual', icon: PencilLine, title: 'Adicionar refeição manualmente', caption: 'Informe calorias e macros', onPress: () => setEditing('new') },
        {
          key: 'plan',
          leading: <OttoAvatar size={34} />,
          title: plan.data ? 'Ver o plano alimentar do Otto' : 'Peça um plano alimentar ao Otto',
          caption: plan.data ? 'Refeições e metas da semana' : 'O Otto monta o cardápio com base nas suas preferências',
          onPress: () => router.push(plan.data ? '/diet-plan' : '/diet-preferences'),
        },
      ]}
    />
    </View>
  );
}

/** Manual add / edit of a logged meal. */
function MealDialog({ meal, onClose }: { meal: LoggedMeal | null; onClose: () => void }) {
  const update = useUpdateMeal();
  const create = useLogMeal();
  const remove = useDeleteMeal();
  const sheet = useRef<DialogHandle>(null);
  // Slide the sheet down before unmounting, like the AI logger.
  const close = () => sheet.current?.dismiss();
  const [mealType, setMealType] = useState<MealType>((meal?.meal_type as MealType) ?? 'lunch');
  const [form, setForm] = useState({
    name: meal?.name ?? '',
    calories: meal ? String(Math.round(meal.calories)) : '',
    protein: meal ? String(Math.round(meal.protein)) : '',
    carbs: meal ? String(Math.round(meal.carbs)) : '',
    fats: meal ? String(Math.round(meal.fats)) : '',
  });
  const num = (v: string) => decimal(v) ?? 0;

  const save = async () => {
    if (update.isPending || create.isPending) return;
    if (!form.name.trim()) {
      AppAlert.alert('Informe o nome da refeição.');
      return;
    }
    if ([form.calories, form.protein, form.carbs, form.fats].some((v) => v.trim() && decimal(v) === undefined)) {
      AppAlert.alert('Valores inválidos', 'Informe calorias e nutrientes com números positivos ou zero.'); return;
    }
    try {
      if (meal) {
        await update.mutateAsync({
          id: meal.id,
          data: { name: form.name.trim(), calories: num(form.calories), protein: num(form.protein), carbs: num(form.carbs), fats: num(form.fats), meal_type: mealType },
        });
      } else {
        await create.mutateAsync({
          name: form.name.trim(),
          calories: num(form.calories),
          protein: num(form.protein),
          carbs: num(form.carbs),
          fats: num(form.fats),
          meal_type: mealType,
        });
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      close();
    } catch (e) {
      AppAlert.alert('Erro ao salvar refeição.', errorMessage(e));
    }
  };

  const confirmDelete = () =>
    meal &&
    AppAlert.alert('Excluir refeição?', `"${meal.name}" será removida do seu diário.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Excluir',
        style: 'destructive',
        onPress: () =>
          remove.mutate(meal.id, {
            onSuccess: close,
            onError: (e) => AppAlert.alert('Erro ao excluir refeição.', errorMessage(e)),
          }),
      },
    ]);

  const field = (key: keyof typeof form, label: string, placeholder: string) => (
    <Input
      containerStyle={{ flex: 1 }}
      label={label}
      placeholder={placeholder}
      keyboardType="decimal-pad"
      value={form[key]}
      onChangeText={(v) => setForm({ ...form, [key]: v })}
    />
  );

  const saving = update.isPending || create.isPending;

  // Same bottom sheet as "Registrar Refeição" (AI): handle, large title, pinned footer.
  return (
    <Dialog
      ref={sheet}
      sheet
      sheetSize="registration"
      visible
      onClose={onClose}
      title={meal ? 'Editar refeição' : 'Adicionar refeição'}
      footer={meal ? (
        <Row style={{ gap: Spacing.three }}>
          <Button variant="soft" size="lg" title="Excluir" onPress={confirmDelete} loading={remove.isPending} disabled={saving} style={{ flex: 1 }} />
          <Button size="lg" title="Salvar" onPress={save} loading={saving} disabled={remove.isPending} style={{ flex: 1 }} />
        </Row>
      ) : (
        <Button size="lg" title="Salvar refeição" onPress={save} loading={saving} />
      )}>
      <MealTypePicker value={mealType} onChange={setMealType} />
      <Input label="O que você comeu?" placeholder="Ex: Arroz, feijão e frango" value={form.name} onChangeText={(name) => setForm({ ...form, name })} />
      <Row style={{ gap: Spacing.three }}>
        {field('calories', 'Calorias (kcal)', '0')}
        {field('protein', 'Proteína (g)', '0')}
      </Row>
      <Row style={{ gap: Spacing.three }}>
        {field('carbs', 'Carbos (g)', '0')}
        {field('fats', 'Gorduras (g)', '0')}
      </Row>
    </Dialog>
  );
}
