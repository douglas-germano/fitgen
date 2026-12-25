import { Droplets, Dumbbell, Scale, Timer } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';


import { HealthWeekCard } from '@/components/health-week';
import { ProfileMedals } from '@/components/profile-overview';
import {
  useActiveWorkoutPlan,
  useDailyNutrition,
  useDashboard,
  useDietPlan,
  useHealthActivity,
  useMetricHistory,
  useProfile,
  useStreaks,
  useWorkoutHistory,
} from '@/hooks/queries';
import { formatDecimal } from '@/lib/workout';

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

/** Weight, training and hydration trends as list rows (empty until there is data). */
export function useTrendRows() {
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
  const sessions = (history.data ?? []).filter((s) => !s.outdoor_type && !s.practice_key);
  if (sessions.length) {
    const fourWeeks = sessions.filter((s) => new Date(s.started_at).getTime() > since).length;
    rows.push({ title: 'Treinos por semana', value: formatDecimal(fourWeeks / 4), icon: Dumbbell, caption: 'Média das últimas 4 semanas' });
    const recent = sessions.slice(0, 10);
    const avg = recent.reduce((sum, s) => sum + s.duration_seconds, 0) / recent.length;
    rows.push({ title: 'Duração média', value: `${Math.round(avg / 60)} min`, icon: Timer, caption: 'Últimos 10 treinos' });
  }
  const hydration = streaks.data?.hydration_streak ?? 0;
  if (hydration > 0) rows.push({ title: 'Água em dia', value: `${hydration} dias`, icon: Droplets });
  return rows;
}

/** Medals and the weekly health summary. */
export function DashboardBottom() {
  return (
    <>
      <ProfileMedals />
      <HealthWeekCard />
    </>
  );
}
