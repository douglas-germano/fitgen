import { router } from 'expo-router';
import { Droplets, Dumbbell, Play, Plus, Sparkles, Target, Utensils } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { CheckInRow, openSession, SessionShelf, useDaySuggestion } from '@/components/checkin';
import { CheckInSheet } from '@/components/checkin-sheet';
import { coverFor, type CoverName } from '@/components/cinematic';
import { type DayDashboard } from '@/components/dashboard-sections';
import { PhotoAction, PhotoHero, PhotoStory, PlainList, PlainRow, SectionTitle, WeekStrip } from '@/components/editorial';
import { MealLogger } from '@/components/meal-logger';
import { WaterLogger } from '@/components/water-logger';
import { Columns } from '@/components/columns';
import { Radius, Spacing } from '@/constants/theme';
import { useActiveSession, useWorkoutHistory } from '@/hooks/queries';
import { useCheckin, useCheckinSkipped, useSkipCheckin } from '@/lib/checkin';
import { useEntryRevealed } from '@/providers/entry';
import { SESSIONS, sessionMinutes } from '@/lib/sessions';
import { formatLiters, plannedPractice, practiceDone, sessionForDay, relativeDayLabel, shortTitle, todaysWorkout, weekAhead, weekCells, workoutMinutes, workoutTitle, type WeekEntry } from '@/lib/workout';
import { useColors } from '@/providers/theme';
import type { WorkoutDay } from '@/types/api';

type HeroState = {
  cover: CoverName;
  title: string;
  meta?: string;
  action?: { title: string; icon?: typeof Play; onPress: () => void };
};

const goWorkouts = () => router.push('/workouts');

/** Where today stands: the planned workout, whether it is done, and the session left open. */
function useToday(d: DayDashboard) {
  const active = useActiveSession().data;
  const history = useWorkoutHistory().data;
  const plan = d.plan;
  const today = todaysWorkout(plan);
  const done = !!sessionForDay(today, history ?? []);
  const running = active && plan ? plan.days?.find((day) => day.id === active.workout_day_id) : undefined;
  // Days without a workout may have a guided session of their own.
  const practice = plannedPractice(plan);
  return { plan, today, done, running, active, practice, practiceDone: !!practiceDone(practice, history ?? []), workoutToday: !!today && !done && !running };
}

/** Today's photo: the workout, or the short session Otto suggests after the check-in. */
function useHeroState(d: DayDashboard): HeroState {
  const { plan, today, done, running, active, practice, practiceDone: practiced, workoutToday } = useToday(d);
  const suggestion = useDaySuggestion(workoutToday);

  if (d.isLoading) return { cover: 'fullbody', title: ' ' };
  if (!plan) {
    return {
      cover: 'fullbody', title: 'Seu plano começa aqui', meta: 'Leva 1 minuto',
      action: { title: 'Criar meu plano', icon: Sparkles, onPress: goWorkouts },
    };
  }

  if (running && active) {
    return {
      cover: coverFor(running), title: shortTitle(workoutTitle(running)), meta: `Em andamento há ${Math.max(1, Math.round(active.elapsed_seconds / 60))} min`,
      action: { title: 'Retomar treino', icon: Play, onPress: () => router.push(`/workout/${plan.id}/play/${running.id}`) },
    };
  }

  // The check-in asked for something lighter: the session takes the photo, the workout waits below.
  if (suggestion?.session && !suggestion.train) {
    const session = SESSIONS[suggestion.session];
    return {
      cover: session.cover, title: session.title, meta: `${sessionMinutes(session)} min · ${session.caption}`,
      action: { title: 'Começar', icon: Play, onPress: () => openSession(session.id) },
    };
  }

  if (today) {
    if (done) return { cover: coverFor(today), title: shortTitle(workoutTitle(today)), meta: 'Treino concluído' };
    return {
      cover: coverFor(today), title: shortTitle(workoutTitle(today)), meta: dayMeta(today),
      action: { title: 'Começar treino', icon: Play, onPress: () => router.push(`/workout/${plan.id}/play/${today.id}?start=1`) },
    };
  }

  // The week is not only lifting: today's session is yoga, pilates, meditation or mobility.
  if (practice) {
    const session = SESSIONS[practice];
    return practiced ? { cover: session.cover, title: session.title, meta: 'Feito por hoje' } : {
      cover: session.cover, title: session.title, meta: `${sessionMinutes(session)} min · ${session.caption}`,
      action: { title: 'Começar', icon: Play, onPress: () => openSession(session.id) },
    };
  }

  // Rest days are part of the plan: a short mobility session instead of nothing.
  const next = weekAhead(plan).find((entry) => entry.date.getDate() !== new Date().getDate());
  return {
    cover: SESSIONS.mobilidade.cover, title: 'Hoje é dia de descanso',
    meta: next ? `${relativeDayLabel(next.date)}: ${entryTitle(next)}` : undefined,
    action: { title: `Mobilidade, ${sessionMinutes(SESSIONS.mobilidade)} min`, icon: Play, onPress: () => openSession('mobilidade') },
  };
}

export function HomeHero({ d, height }: { d: DayDashboard; height: number }) {
  const state = useHeroState(d);
  const name = d.profile.data?.name?.split(' ')[0];
  return (
    // Same corner as the bottom sheets (the meal logger), mirrored: the sheets round the top, the photo the bottom.
    <PhotoHero height={height} radius={Radius.lg} cover={state.cover} over={name ? `${greeting()}, ${name}` : greeting()} title={state.title} meta={state.meta} onPress={goWorkouts}>
      {state.action ? <PhotoAction title={state.action.title} icon={state.action.icon} onPress={state.action.onPress} /> : null}
    </PhotoHero>
  );
}

/**
 * The day in light type: how you are, what is left today, the week, then light movement.
 * Goals, calories and medals live one level down (Nutrição, Progresso), not on the first screen.
 */
export function HomeBody({ d }: { d: DayDashboard }) {
  const colors = useColors();
  const { plan, today, workoutToday } = useToday(d);
  const suggestion = useDaySuggestion(workoutToday);
  const history = useWorkoutHistory().data;
  const [mealOpen, setMealOpen] = useState(false);
  const [waterOpen, setWaterOpen] = useState(false);
  const checkin = useCheckin();
  const skipped = useCheckinSkipped();
  const skip = useSkipCheckin();
  const revealed = useEntryRevealed();
  const [checkinOpen, setCheckinOpen] = useState(false);
  const asked = useRef(false);

  // Once a day, the first time Início settles, Otto asks how you are; "Agora não" holds it until tomorrow.
  const ready = !checkin.isLoading && !skipped.isLoading && !d.isLoading && revealed;
  const shouldAsk = ready && !checkin.data && !skipped.data && d.profile.data?.onboarding_completed !== false;
  useEffect(() => {
    if (!shouldAsk || asked.current) return;
    asked.current = true;
    const timer = setTimeout(() => setCheckinOpen(true), 900);
    return () => clearTimeout(timer);
  }, [shouldAsk]);
  const train = () => plan && today && router.push(`/workout/${plan.id}/play/${today.id}?start=1`);

  const water = d.dashboard.data?.hydration?.consumed_ml ?? 0;
  const meals = d.nutrition.data?.meals?.length ?? 0;

  const cells = weekCells(d.plan, (history ?? []).filter((s) => !s.outdoor_type));
  const next = weekAhead(d.plan).find((entry) => entry.date.getDate() !== new Date().getDate());

  return (
    <>
      {checkinOpen && <CheckInSheet visible current={checkin.data} name={d.profile.data?.name?.split(' ')[0]}
        workout={workoutToday && plan && today ? { cover: coverFor(today), title: shortTitle(workoutTitle(today)), meta: dayMeta(today), start: () => router.push(`/workout/${plan.id}/play/${today.id}?start=1`) } : undefined}
        onClose={() => setCheckinOpen(false)} onSkip={() => { setCheckinOpen(false); skip.mutate(); }} />}

      {d.profile.data?.onboarding_completed === false && (
        <PlainRow icon={Target} title="Termine seu perfil" caption="Conte seus objetivos e os dias em que pode treinar." onPress={() => router.push('/onboarding')} />
      )}

      <Columns gap={48} left={
      <View style={{ gap: Spacing.two }}>
        <SectionTitle title="Hoje" />
        <PlainList>
          <CheckInRow workoutToday={workoutToday} onOpen={() => setCheckinOpen(true)} />
          {/* The check-in asked for something lighter: the planned workout stays one tap away. */}
          {suggestion && !suggestion.train && workoutToday ? (
            <PlainRow icon={Dumbbell} title="Treinar mesmo assim" caption="Seu treino de hoje continua no plano" onPress={train} />
          ) : null}
          <PlainRow icon={Utensils} title="Registrar refeição" caption={meals ? `${meals} ${meals === 1 ? 'refeição registrada' : 'refeições registradas'} hoje` : null}
            onPress={() => setMealOpen(true)} trailing={<Plus size={20} color={colors.ink} strokeWidth={1.4} />} />
          <PlainRow icon={Droplets} title="Registrar água" caption={water ? `${formatLiters(water)} hoje` : null}
            onPress={() => setWaterOpen(true)} trailing={<Plus size={20} color={colors.ink} strokeWidth={1.4} />} />
        </PlainList>
      </View>
      } right={
      <View style={{ gap: Spacing.five }}>
        <SectionTitle title="Sua semana" action="Histórico" onAction={() => router.push('/workout/history')} />
        <WeekStrip cells={cells} />
        {next ? (
          <PhotoStory cover={next.practice ? SESSIONS[next.practice].cover : coverFor(next.day)} over={relativeDayLabel(next.date)} title={entryTitle(next)}
            meta={next.day ? dayMeta(next.day) : next.practice ? `${sessionMinutes(SESSIONS[next.practice])} min` : undefined} titleSize={24} style={{ height: 240 }} onPress={goWorkouts} />
        ) : null}
      </View>
      } />

      <View style={{ gap: Spacing.five }}>
        <SectionTitle title="Pausas curtas" action="Ver todas" onAction={goWorkouts} />
        {/* The session already in the photo is not listed twice. */}
        <SessionShelf exclude={suggestion && !suggestion.train ? suggestion.session : undefined} />
      </View>

      {mealOpen && <MealLogger visible onClose={() => setMealOpen(false)} />}
      {waterOpen && <WaterLogger visible onClose={() => setWaterOpen(false)} />}
    </>
  );
}

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? 'Boa noite' : hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';
}

/** "Pernas e core" or "Yoga fluxo". */
export const entryTitle = (entry: WeekEntry) => entry.day ? shortTitle(workoutTitle(entry.day)) : entry.practice ? SESSIONS[entry.practice].title : '';

/** "5 exercícios, 33 min" */
export function dayMeta(day: WorkoutDay, minutes = workoutMinutes(day)) {
  const count = day.exercises.length;
  return `${count} ${count === 1 ? 'exercício' : 'exercícios'}, ${minutes} min`;
}
