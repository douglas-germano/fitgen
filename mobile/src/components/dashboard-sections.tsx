import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { CalendarDays, Droplets, Dumbbell, Flame, Footprints, Heart, Moon, Play, Scale, Sparkles, Target, Timer, Utensils, Zap } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { coverFor, MetricRow, PhotoCard } from '@/components/cinematic';
import { MealLogger } from '@/components/meal-logger';
import { Button, Skeleton } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';

import { HealthWeekCard } from '@/components/health-week';
import { OttoAvatar } from '@/components/otto';
import { Group, GroupRow } from '@/components/grouped';
import { ProfileMedals } from '@/components/profile-overview';
import {
  useActiveSession,
  useActiveWorkoutPlan,
  useDailyNutrition,
  useDashboard,
  useDietPlan,
  useHealthActivity,
  useLogWater,
  useMetricHistory,
  useProfile,
  useStreaks,
  useWorkoutHistory,
} from '@/hooks/queries';
import { healthProviderName } from '@/lib/health';
import {
  formatDayMonth,
  formatDecimal,
  formatInt,
  formatLiters,
  isSameDay,
  nextWorkout,
  relativeDayLabel,
  todaysWorkout,
  workoutMinutes,
  workoutTitle,
} from '@/lib/workout';

export type LogKind = 'meal' | 'water';

/**
 * Data behind the day summary that lives on the Medidas tab (the former home dashboard).
 * The screen owns loading/error/refresh; the sections below only render.
 */
export function useDayDashboard() {
  const queryClient = useQueryClient();
  const profile = useProfile();
  const dashboard = useDashboard();
  const nutrition = useDailyNutrition();
  const diet = useDietPlan();
  const streaks = useStreaks();
  const activity = useHealthActivity();
  const planQuery = useActiveWorkoutPlan();

  const refetch = () => {
    profile.refetch();
    dashboard.refetch();
    nutrition.refetch();
    streaks.refetch();
    activity.refetch();
    void queryClient.invalidateQueries({ queryKey: ['health-week'] });
    void queryClient.invalidateQueries({ queryKey: ['health-summary-weight'] });
    void queryClient.invalidateQueries({ queryKey: ['workout-history'] });
    void queryClient.invalidateQueries({ queryKey: ['health', 'sync'] });
    planQuery.refetch();
  };

  return {
    profile, dashboard, nutrition, diet, streaks, activity,
    plan: planQuery.plan,
    isLoading: dashboard.isLoading || planQuery.isLoading,
    error: dashboard.error ?? planQuery.error,
    isRefetching: dashboard.isRefetching,
    refetch,
  };
}
export type DayDashboard = ReturnType<typeof useDayDashboard>;

/**
 * "Resumo" in the iPhone layout (`TodayView.swift`): today's workout as a photo card with one amber call
 * to action, three metrics, then grouped lists for the day and the week, medals and trends.
 */
export function DashboardOverview({ d }: { d: DayDashboard }) {
  const stats = d.dashboard.data;
  const kcal = stats?.nutrition?.calories ?? d.nutrition.data?.totals?.calories ?? 0;
  const kcalGoal = stats?.nutrition?.goal;
  const water = stats?.hydration?.consumed_ml ?? 0;
  const waterGoal = stats?.hydration?.goal_ml;
  const protein = d.nutrition.data?.totals?.protein ?? 0;
  const proteinGoal = d.diet.data?.macro_targets?.protein;

  return (
    <>
      {d.profile.data?.onboarding_completed === false && (
        <Group>
          <GroupRow icon={Target} title="Complete seu perfil" caption="Informe seus objetivos e os dias em que pode treinar para criar seu primeiro plano." dot onPress={() => router.push('/onboarding')} />
        </Group>
      )}

      <TodayWorkout d={d} />

      <MetricRow items={[
        { value: formatInt(kcal), unit: 'kcal', label: kcalGoal ? `Calorias · meta ${formatInt(kcalGoal)}` : 'Calorias', onPress: () => router.push('/diet') },
        { value: formatLiters(water, false), unit: 'L', label: waterGoal ? `Água · meta ${formatLiters(waterGoal, false)}` : 'Água', onPress: () => router.push('/hydration') },
        { value: formatInt(protein), unit: 'g', label: proteinGoal ? `Proteína · ${formatInt(proteinGoal)}` : 'Proteína', onPress: () => router.push('/diet') },
      ]} />

      <DayGroup d={d} />
      <WeekGroup d={d} />
      <ProfileMedals />
      <TrendsGroup />
    </>
  );
}

/** Today's workout: in progress, to do, done, rest day or no plan yet. */
function TodayWorkout({ d }: { d: DayDashboard }) {
  const plan = d.plan;
  const active = useActiveSession();
  const history = useWorkoutHistory();
  const goWorkouts = () => router.push('/workouts');

  if (d.isLoading) return <Skeleton style={{ height: 150 }} />;

  if (!plan) {
    return (
      <View style={{ gap: Spacing.three }}>
        <PhotoCard title="Seu plano" category="Coach IA" caption="O Otto monta um plano de treino para o seu objetivo." meta="Leva 1 minuto"
          badge="Novo" live={false} icon={Sparkles} bookmark={false} onPress={goWorkouts} />
        <Button size="lg" title="Criar meu plano" onPress={goWorkouts} />
      </View>
    );
  }

  const running = active.data ? plan.days?.find((day) => day.id === active.data!.workout_day_id) : undefined;
  if (running && active.data) {
    return (
      <View style={{ gap: Spacing.three }}>
        <PhotoCard title={workoutTitle(running)} category={capitalize(running.focus ?? 'Treino de hoje')} caption="Treino em andamento."
          meta={`${Math.max(1, Math.round(active.data.elapsed_seconds / 60))} min`} badge="Em andamento" cover={coverFor(running)} onPress={goWorkouts} />
        <Button size="lg" title="Retomar treino" icon={Play} onPress={() => router.push(`/workout/${plan.id}/play/${running.id}`)} />
      </View>
    );
  }

  const today = todaysWorkout(plan);
  if (today) {
    const done = (history.data ?? []).some((s) => !s.from_health && isSameDay(new Date(s.started_at), new Date()));
    if (done) {
      return (
        <PhotoCard title={workoutTitle(today)} category={capitalize(today.focus ?? 'Treino de hoje')} caption="Treino concluído. Bom trabalho!"
          meta={`${today.exercises.length} exercícios`} badge="Concluído" live={false} cover={coverFor(today)} onPress={goWorkouts} />
      );
    }
    return (
      <View style={{ gap: Spacing.three }}>
        <PhotoCard title={workoutTitle(today)} category={capitalize(today.focus ?? 'Treino de hoje')}
          caption={today.exercises.slice(0, 3).map((e) => e.name).join(', ')}
          meta={`${today.exercises.length} exercícios · ${workoutMinutes(today)} min`} badge="Hoje" cover={coverFor(today)} onPress={goWorkouts} />
        <Button size="lg" title="Começar treino" icon={Play} onPress={() => router.push(`/workout/${plan.id}/play/${today.id}`)} />
      </View>
    );
  }

  const next = nextWorkout(plan);
  return (
    <PhotoCard title="Descanso" category="Recuperação"
      caption={next ? `Próximo: ${relativeDayLabel(next.date).toLowerCase()} · ${workoutTitle(next.day)}` : 'Aproveite para recuperar.'}
      meta={formatDayMonth(new Date(), false)} badge="Hoje" live={false} icon={Moon} bookmark={false} onPress={goWorkouts} />
  );
}

function DayGroup({ d }: { d: DayDashboard }) {
  const logWater = useLogWater();
  const [mealOpen, setMealOpen] = useState(false);
  return (
    <>
      <Group title="Hoje">
        {d.activity.data && <GroupRow icon={Footprints} title="Passos" caption={`${d.activity.data.distanceKm.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km · ${healthProviderName()}`} value={formatInt(d.activity.data.steps)} />}
        {d.activity.data && <GroupRow icon={Zap} title="Energia ativa" caption={healthProviderName()} value={`${formatInt(d.activity.data.activeKcal)} kcal`} />}
        <GroupRow icon={Utensils} title="Registrar refeição" caption="Foto, texto ou busca" onPress={() => setMealOpen(true)} />
        <GroupRow icon={Droplets} title={logWater.isPending ? 'Salvando…' : 'Beber 250 ml de água'} chevron={false}
          onPress={logWater.isPending ? undefined : () => logWater.mutate(250, {
            onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
            onError: (e) => AppAlert.alert('Não foi possível registrar a água', errorMessage(e)),
          })} />
        <GroupRow leading={<OttoAvatar size={26} />} title="Converse com o Otto" caption="Tire dúvidas sobre seu treino e sua dieta" onPress={() => router.push('/coach')} />
      </Group>
      {mealOpen && <MealLogger visible onClose={() => setMealOpen(false)} />}
    </>
  );
}

function WeekGroup({ d }: { d: DayDashboard }) {
  const stats = d.dashboard.data;
  const plan = d.plan;
  const planDays = plan?.days?.length ?? 0;
  const streak = stats?.consistency?.current_streak ?? d.streaks.data?.workout_streak ?? 0;
  const workouts = stats?.consistency?.workouts_last_7_days ?? 0;
  const next = nextWorkout(plan);
  return (
    <Group title="Esta semana" action={plan ? 'Ver plano' : undefined} onAction={() => router.push('/workouts')}>
      <GroupRow icon={Flame} title="Sequência" value={`${streak} ${streak === 1 ? 'dia' : 'dias'}`} onPress={() => router.push('/achievements')} />
      <GroupRow icon={Heart} title="Treinos na semana" value={planDays ? `${workouts} de ${planDays}` : String(workouts)} onPress={() => router.push('/workout/history')} />
      {plan && next ? (
        <GroupRow icon={CalendarDays} title={workoutTitle(next.day)}
          caption={`${relativeDayLabel(next.date)} · ${next.day.exercises.length} exercícios · ${workoutMinutes(next.day)} min`}
          onPress={() => router.push('/workouts')} />
      ) : !plan ? (
        <GroupRow icon={CalendarDays} title="Criar plano de treino" caption="Gere um plano com a IA na aba Treino" onPress={() => router.push('/workouts')} />
      ) : null}
    </Group>
  );
}

function TrendsGroup() {
  const weights = useMetricHistory('weight');
  const history = useWorkoutHistory();
  const streaks = useStreaks();
  // Four weeks back from when the screen opened (render must stay pure).
  const [since] = useState(() => Date.now() - 28 * 86400_000);
  const rows: { title: string; value: string; icon: typeof Scale; caption?: string }[] = [];

  const points = [...(weights.data ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const last = points.at(-1);
  if (last) {
    const first = points.length > 1 ? points[Math.max(0, points.length - 5)].value : last.value;
    const delta = last.value - first;
    rows.push({
      title: 'Peso', value: `${formatDecimal(last.value)} kg`, icon: Scale,
      caption: Math.abs(delta) < 0.05 ? 'Estável' : `${delta > 0 ? '+' : '−'}${formatDecimal(Math.abs(delta))} kg nos últimos registros`,
    });
  }
  const sessions = (history.data ?? []).filter((s) => !s.outdoor_type);
  if (sessions.length) {
    const fourWeeks = sessions.filter((s) => new Date(s.started_at).getTime() > since).length;
    rows.push({ title: 'Treinos por semana', value: formatDecimal(fourWeeks / 4), icon: Dumbbell, caption: 'Média das últimas 4 semanas' });
    const recent = sessions.slice(0, 10);
    const avg = recent.reduce((sum, s) => sum + s.duration_seconds, 0) / recent.length;
    rows.push({ title: 'Duração média', value: `${Math.round(avg / 60)} min`, icon: Timer, caption: 'Últimos 10 treinos' });
  }
  const hydration = streaks.data?.hydration_streak ?? 0;
  if (hydration > 0) rows.push({ title: 'Água em dia', value: `${hydration} dias`, icon: Droplets });

  return (
    <Group title="Tendências" action="Progresso" onAction={() => router.push('/metrics')}>
      {rows.length ? rows.map((row) => <GroupRow key={row.title} icon={row.icon} title={row.title} caption={row.caption} value={row.value} />)
        : <GroupRow icon={Scale} title="Registre seu peso" caption="Veja como você evolui semana a semana" onPress={() => router.push('/metrics')} />}
    </Group>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Medals and the weekly health summary. */
export function DashboardBottom() {
  return (
    <>
      <ProfileMedals />
      <HealthWeekCard />
    </>
  );
}
