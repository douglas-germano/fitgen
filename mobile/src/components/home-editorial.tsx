import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Award, Droplets, Footprints, Play, Plus, Scale, Sparkles, Target, Utensils, Zap } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { coverFor, type CoverName } from '@/components/cinematic';
import { useTrendRows, type DayDashboard } from '@/components/dashboard-sections';
import { LightTitle, PhotoAction, PhotoHero, PhotoStory, PlainList, PlainRow, QuietMetrics, SectionTitle, WeekStrip } from '@/components/editorial';
import { MealLogger } from '@/components/meal-logger';
import { OttoAvatar } from '@/components/otto';
import { Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAchievements, useActiveSession, useLogWater, useWorkoutHistory } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { AppAlert } from '@/lib/feedback';
import { healthProviderName } from '@/lib/health';
import { formatInt, formatLiters, isSameDay, nextWorkout, relativeDayLabel, todaysWorkout, weekCells, workoutMinutes, workoutTitle } from '@/lib/workout';
import { useColors } from '@/providers/theme';
import type { WorkoutDay } from '@/types/api';

type HeroState = {
  cover: CoverName;
  title: string;
  meta?: string;
  /** What Otto says under the photo. */
  otto: string;
  action?: { title: string; icon?: typeof Play; onPress: () => void };
};

const goWorkouts = () => router.push('/workouts');

/** Today's workout: loading, no plan, in progress, done, to do or rest day. */
function useHeroState(d: DayDashboard): HeroState {
  const active = useActiveSession().data;
  const history = useWorkoutHistory().data;
  const plan = d.plan;

  if (d.isLoading) return { cover: 'fullbody', title: ' ', otto: 'Um instante, estou vendo o seu dia.' };
  if (!plan) {
    return {
      cover: 'fullbody', title: 'Seu plano começa aqui', meta: 'Leva 1 minuto',
      otto: 'Me conte seu objetivo e eu monto o seu treino.',
      action: { title: 'Criar meu plano', icon: Sparkles, onPress: goWorkouts },
    };
  }

  const running = active ? plan.days?.find((day) => day.id === active.workout_day_id) : undefined;
  if (running && active) {
    return {
      cover: coverFor(running), title: shortTitle(workoutTitle(running)), meta: `Em andamento há ${Math.max(1, Math.round(active.elapsed_seconds / 60))} min`,
      otto: 'Seu treino está aberto. Continue de onde parou.',
      action: { title: 'Retomar treino', icon: Play, onPress: () => router.push(`/workout/${plan.id}/play/${running.id}`) },
    };
  }

  const today = todaysWorkout(plan);
  if (today) {
    const done = (history ?? []).some((s) => !s.from_health && isSameDay(new Date(s.started_at), new Date()));
    if (done) return { cover: coverFor(today), title: shortTitle(workoutTitle(today)), meta: 'Treino concluído', otto: 'Treino feito. Agora é comer bem e descansar.' };
    return {
      cover: coverFor(today), title: shortTitle(workoutTitle(today)), meta: dayMeta(today),
      otto: 'Comece leve e aumente a carga aos poucos.',
      action: { title: 'Começar treino', icon: Play, onPress: () => router.push(`/workout/${plan.id}/play/${today.id}`) },
    };
  }

  const next = nextWorkout(plan);
  return {
    cover: 'mobilidade', title: 'Hoje é dia de descanso',
    meta: next ? `${relativeDayLabel(next.date)}: ${shortTitle(workoutTitle(next.day))}` : undefined,
    otto: 'Descansar também constrói força.',
  };
}

export function HomeHero({ d, height }: { d: DayDashboard; height: number }) {
  const state = useHeroState(d);
  const name = d.profile.data?.name?.split(' ')[0];
  return (
    <PhotoHero height={height} cover={state.cover} over={name ? `${greeting()}, ${name}` : greeting()} title={state.title} meta={state.meta} onPress={goWorkouts}>
      {state.action ? <PhotoAction title={state.action.title} icon={state.action.icon} onPress={state.action.onPress} /> : null}
    </PhotoHero>
  );
}

export function HomeBody({ d }: { d: DayDashboard }) {
  const colors = useColors();
  const { otto } = useHeroState(d);
  const history = useWorkoutHistory().data;
  const trends = useTrendRows();
  const achievements = useAchievements().data;
  const logWater = useLogWater();
  const [mealOpen, setMealOpen] = useState(false);

  const stats = d.dashboard.data;
  const kcal = stats?.nutrition?.calories ?? d.nutrition.data?.totals?.calories ?? 0;
  const kcalGoal = stats?.nutrition?.goal;
  const water = stats?.hydration?.consumed_ml ?? 0;
  const waterGoal = stats?.hydration?.goal_ml;
  const protein = d.nutrition.data?.totals?.protein ?? 0;
  const proteinGoal = d.diet.data?.macro_targets?.protein;
  const activity = d.activity.data;

  const cells = weekCells(d.plan, (history ?? []).filter((s) => !s.outdoor_type));
  const planned = cells.filter((c) => c.day).length;
  const trained = cells.filter((c) => c.done).length;
  const next = nextWorkout(d.plan);

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Otto: ${otto} Conversar com o Otto`} onPress={() => router.push('/coach')}
        style={({ pressed }) => ({ flexDirection: 'row', gap: Spacing.four, opacity: pressed ? 0.5 : 1 })}>
        <OttoAvatar size={36} />
        <View style={{ flex: 1, gap: Spacing.one }}>
          <LightTitle size={22}>{otto}</LightTitle>
          <Text muted style={{ fontSize: 14, lineHeight: 20 }}>Conversar com o Otto</Text>
        </View>
      </Pressable>

      {d.profile.data?.onboarding_completed === false && (
        <PlainRow icon={Target} title="Complete seu perfil" caption="Informe seus objetivos e os dias em que pode treinar." onPress={() => router.push('/onboarding')} />
      )}

      <View style={{ gap: Spacing.five }}>
        <SectionTitle title="Hoje" />
        <QuietMetrics items={[
          { value: formatInt(kcal), unit: 'kcal', label: 'Calorias', note: kcalGoal ? `meta ${formatInt(kcalGoal)}` : undefined, progress: kcalGoal ? kcal / kcalGoal : undefined, onPress: () => router.push('/diet') },
          { value: formatLiters(water, false), unit: 'L', label: 'Água', note: waterGoal ? `meta ${formatLiters(waterGoal, false)}` : undefined, progress: waterGoal ? water / waterGoal : undefined, onPress: () => router.push('/hydration') },
          { value: formatInt(protein), unit: 'g', label: 'Proteína', note: proteinGoal ? `meta ${formatInt(proteinGoal)}` : undefined, progress: proteinGoal ? protein / proteinGoal : undefined, onPress: () => router.push('/diet') },
        ]} />
        <PlainList>
          <PlainRow icon={Utensils} title="Registrar refeição" onPress={() => setMealOpen(true)} trailing={<Plus size={20} color={colors.ink} strokeWidth={1.4} />} />
          <PlainRow icon={Droplets} title={logWater.isPending ? 'Salvando…' : 'Registrar água'}
            trailing={<>
              <Text muted style={{ fontSize: 14, lineHeight: 20 }}>250 ml</Text>
              <Plus size={20} color={colors.ink} strokeWidth={1.4} />
            </>}
            onPress={logWater.isPending ? undefined : () => logWater.mutate(250, {
              onSuccess: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
              onError: (e) => AppAlert.alert('Não foi possível registrar a água', errorMessage(e)),
            })} />
          {activity ? <PlainRow icon={Footprints} title="Passos" caption={healthProviderName()} value={formatInt(activity.steps)} /> : null}
          {activity ? <PlainRow icon={Zap} title="Energia ativa" caption={healthProviderName()} value={`${formatInt(activity.activeKcal)} kcal`} /> : null}
        </PlainList>
      </View>

      <View style={{ gap: Spacing.five }}>
        <SectionTitle title={planned ? `${trained} de ${planned} ${planned === 1 ? 'treino' : 'treinos'}` : 'Sua semana'} action="Histórico" onAction={() => router.push('/workout/history')} />
        <WeekStrip cells={cells} />
        {next ? (
          <PhotoStory cover={coverFor(next.day)} over={relativeDayLabel(next.date)} title={shortTitle(workoutTitle(next.day))}
            meta={dayMeta(next.day)} titleSize={24} style={{ height: 220 }} onPress={goWorkouts} />
        ) : null}
      </View>

      <View style={{ gap: Spacing.two }}>
        <SectionTitle title="Sua evolução" action="Ver tudo" onAction={() => router.push('/metrics')} />
        <PlainList>
          {trends.length ? trends.map((row) => <PlainRow key={row.title} title={row.title} caption={row.caption} value={row.value} />)
            : <PlainRow icon={Scale} title="Registre seu peso" caption="Veja como você evolui semana a semana" onPress={() => router.push('/metrics')} />}
          <PlainRow icon={trends.length ? undefined : Award} title="Medalhas" value={achievements ? String(achievements.filter((a) => a.unlocked).length) : null} onPress={() => router.push('/achievements')} />
        </PlainList>
      </View>

      {mealOpen && <MealLogger visible onClose={() => setMealOpen(false)} />}
    </>
  );
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? 'Boa noite' : hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
}

/** "5 exercícios, 33 min" */
export function dayMeta(day: WorkoutDay, minutes = workoutMinutes(day)) {
  const count = day.exercises.length;
  return `${count} ${count === 1 ? 'exercício' : 'exercícios'}, ${minutes} min`;
}

/** "Treino C - Pernas e Core" and "Treino de Pernas e Core" → "Pernas e Core": the photo already says it is a workout. */
export function shortTitle(title: string) {
  const short = title.replace(/^treino\s+(?:\S{1,2}\s*[-–—:]|d[eao]s?\s)\s*(?=\S)/i, '');
  return short.charAt(0).toUpperCase() + short.slice(1);
}
