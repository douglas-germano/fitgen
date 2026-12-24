import { AppAlert } from '@/lib/feedback';
import { QueryError, Button, Dialog, HeaderButton, ListItem, Page, PageSkeleton, TopBar, type DialogHandle } from '@/components/ui';
import { router, useFocusEffect } from 'expo-router';
import { BookOpen, Dumbbell, History, Play, SlidersHorizontal, Sparkles } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { coverFor } from '@/components/cinematic';
import { PhotoAction, PhotoButton, PhotoStory, PlainList, PlainRow, QuietMetrics, SectionTitle } from '@/components/editorial';
import { SCREEN_COLUMN } from '@/components/grouped';
import { dayMeta, shortTitle } from '@/components/home-editorial';
import { BelowMonth, MonthCalendar, MonthTitle, useMonthPull } from '@/components/month-pull';
import { BUBBLE_CLEARANCE, OttoBubble } from '@/components/action-menu';
import { openSession, SessionRows } from '@/components/checkin';
import { SESSIONS, sessionMinutes } from '@/lib/sessions';
import { Control, Spacing } from '@/constants/theme';
import { useActiveSession, useActiveWorkoutPlan, useGenerateWorkout, useRecentRecords, useStreaks, useWorkoutHistory } from '@/hooks/queries';
import { errorMessage, isPremiumRequired } from '@/lib/api';
import { timeAgo } from '@/lib/community';
import {
  formatDecimal,
  isSameDay,
  monthWeeks,
  nextWorkout,
  relativeDayLabel,
  sortedDays,
  todaysWorkout,
  workoutMinutes,
  workoutTitle,
  DAY_LABELS,
} from '@/lib/workout';
import type { WorkoutDay, WorkoutPlan } from '@/types/api';
import { usePremium } from '@/hooks/use-premium';

/** Otto and history, side by side. */
const HEADER_ACTIONS = Control.lg;

export default function WorkoutsScreen() {
  const { plan, isLoading, refetch, error } = useActiveWorkoutPlan();
  const history = useWorkoutHistory();
  const active = useActiveSession();
  const recent = useRecentRecords();
  const streak = useStreaks().data?.workout_streak ?? 0;
  const generate = useGenerateWorkout();
  const { requirePremium } = usePremium();
  const { width } = useWindowDimensions();
  const [pickerOpen, setPickerOpen] = useState(false);

  // A session left open elsewhere (or just finished) must show up when the tab regains focus.
  const refetchActive = active.refetch;
  useFocusEffect(useCallback(() => { void refetchActive(); }, [refetchActive]));

  const month = monthWeeks(plan, (history.data ?? []).filter((session) => !session.outdoor_type));
  // The pull opens the month, so it also does what pull-to-refresh did here.
  const pull = useMonthPull(plan ? month.weeks.length : 1, () => {
    refetch();
    history.refetch();
    active.refetch();
    recent.refetch();
  });

  // The first plan is free; replacing it is a Premium (AI) feature.
  const confirmGenerate = () => (plan && !requirePremium('workout_plan')) ? undefined :
    AppAlert.alert(
      'Gerar novo plano?',
      'Isso substituirá seu plano atual por um novo gerado pela IA. O progresso do plano atual será arquivado.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Gerar Plano',
          onPress: () =>
            generate.mutate(undefined, {
              onError: (e) => { if (!isPremiumRequired(e)) AppAlert.alert('Erro ao gerar plano.', errorMessage(e)); },
            }),
        },
      ],
    );

  if (isLoading || history.isLoading) return <PageSkeleton title="Treino" />;

  if (error || history.error) return <QueryError title="Treino" tab error={error ?? history.error} onRetry={() => { refetch(); history.refetch(); }} />;

  const today = todaysWorkout(plan);
  const sessions = history.data ?? [];
  const todaySession = sessions
    .filter((s) => !s.from_health && !s.outdoor_type && isSameDay(new Date(s.started_at), new Date()))
    .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const activeSession = active.data ?? null;
  const next = nextWorkout(plan);
  const start = (day: WorkoutDay) => {
    if (plan) router.push(`/workout/${plan.id}/play/${day.id}`);
  };
  const resume = () => activeSession && router.push(`/workout/${activeSession.plan_id}/play/${activeSession.workout_day_id}`);

  const cells = month.weeks[month.current];

  // The session is re-fetched whenever the tab regains focus, so the snapshot is fresh enough.
  const activeMinutes = activeSession ? Math.floor(activeSession.elapsed_seconds / 60) : 0;

  const doneByDay = new Map(cells.filter((c) => c.day).map((c) => [c.day!.id, c.done]));
  const records = recent.data ?? [];
  const planned = cells.filter((c) => c.day).length;
  const trained = cells.filter((c) => c.done).length;
  const todayDone = !!(today && todaySession) && activeSession?.workout_day_id !== today?.id;
  const todayActive = !!today && activeSession?.workout_day_id === today.id;

  // The carousel opens on today (or the next workout) and runs through the rest of the week.
  const days = sortedDays(plan);
  const first = Math.max(0, days.findIndex((day) => day.id === (today ?? next?.day)?.id));
  const upcoming = [...days.slice(first), ...days.slice(0, first)];
  const cardWidth = Math.min(340, Math.round(width * 0.78));
  const cardStyle = { width: cardWidth, height: Math.round(cardWidth * 1.38) };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <Page
      tab
      // Otto lives in the floating bubble, so the bar keeps only the history.
      topBar={<TopBar action={<HeaderButton icon={History} label="Histórico" onPress={() => router.push('/workout/history')} />} />}
      contentStyle={{ ...SCREEN_COLUMN, gap: plan ? Spacing.two : Spacing.six, paddingBottom: BUBBLE_CLEARANCE }}
      pull={pull.page}>
      <View style={{ gap: Spacing.six }}>
        <MonthTitle title="Treino" progress={pull.progress} actionsWidth={HEADER_ACTIONS} />
        {plan ? <MonthCalendar {...month} progress={pull.progress} travel={pull.travel} /> : null}
      </View>

      <BelowMonth progress={pull.progress} travel={pull.travel} onToggle={plan ? pull.toggle : undefined}>
      <View style={{ gap: 48 }}>
      <View style={{ gap: Spacing.six }}>

        {/* A session left open on another day: one clear way back into it. */}
        {activeSession && !todayActive && (
          <Button size="lg" icon={Play}
            title={`Retomar treino · ${activeMinutes < 1 ? 'iniciado agora' : `há ${activeMinutes} min`}`} onPress={resume} />
        )}

        {!plan ? (
          <PhotoStory cover="fullbody" title="Um plano feito para você" meta="O Otto usa o seu objetivo e os dias que você tem livres. Leva 1 minuto."
            titleSize={32} style={{ height: 460 }}>
            <PhotoAction icon={Sparkles} title={generate.isPending ? 'Gerando…' : 'Gerar plano com IA'} onPress={confirmGenerate} disabled={generate.isPending} />
          </PhotoStory>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={cardWidth + Spacing.three}
            style={{ marginHorizontal: -Spacing.five }} contentContainerStyle={{ paddingHorizontal: Spacing.five, gap: Spacing.three }}>
            {!today && (
              // Rest is part of the plan: a short mobility session, with the workout still one tap away.
              <PhotoStory cover={SESSIONS.mobilidade.cover} over="Hoje" title="Dia de descanso" style={cardStyle}
                meta={next ? `Próximo treino: ${relativeDayLabel(next.date).toLowerCase()}` : 'Aproveite para recuperar.'}>
                <View style={{ gap: Spacing.three }}>
                  <PhotoAction icon={Play} title={`Mobilidade, ${sessionMinutes(SESSIONS.mobilidade)} min`} onPress={() => openSession('mobilidade')} />
                  <PhotoButton title="Treinar mesmo assim" onPress={() => setPickerOpen(true)} />
                </View>
              </PhotoStory>
            )}
            {upcoming.map((day) => {
              const isToday = day.id === today?.id;
              const minutes = isToday && todayDone && todaySession ? Math.max(1, Math.round(todaySession.duration_seconds / 60)) : workoutMinutes(day);
              return (
                <PhotoStory key={day.id} cover={coverFor(day)} style={cardStyle}
                  over={isToday ? 'Hoje' : DAY_LABELS[day.day_of_week] ?? 'Treino'}
                  title={shortTitle(workoutTitle(day))}
                  meta={dayMeta(day, minutes)}
                  done={isToday ? todayDone : doneByDay.get(day.id) ?? false}
                  onPress={() => router.push({ pathname: '/workout/[id]', params: { id: plan.id, day: day.id } })}>
                  {isToday
                    ? todayDone
                      ? <PhotoButton title="Escolher outro treino" onPress={() => setPickerOpen(true)} />
                      : <PhotoAction icon={Play} title={todayActive ? 'Retomar treino' : 'Começar treino'} onPress={todayActive ? resume : () => start(day)} />
                    : null}
                </PhotoStory>
              );
            })}
          </ScrollView>
        )}
      </View>

      {plan ? (
        <QuietMetrics items={[
          { value: String(trained), unit: planned ? `de ${planned}` : undefined, label: 'Esta semana', onPress: () => router.push('/workout/history') },
          { value: String(streak), unit: streak === 1 ? 'dia' : 'dias', label: 'Sequência', onPress: () => router.push('/achievements') },
          { value: String(records.length), label: 'Recordes' },
        ]} />
      ) : null}

      <View style={{ gap: Spacing.two }}>
        <SectionTitle title="Movimento leve" />
        <SessionRows />
      </View>

      <View style={{ gap: Spacing.three }}>
        <SectionTitle title="Ao ar livre" action="Percursos" onAction={() => router.push('/outdoor/history')} />
        <PhotoStory cover="arlivre" title="Corrida, caminhada ou pedal" meta="Grave seu percurso com GPS" titleSize={24} style={{ height: 220 }} onPress={() => router.push('/outdoor')} />
      </View>

      {records.length ? (
        <View style={{ gap: Spacing.two }}>
          <SectionTitle title="Recordes" />
          <PlainList>
            {records.map((record) => (
              <PlainRow key={record.exercise_library_id} title={record.name} caption={timeAgo(record.achieved_at)}
                value={`${formatDecimal(record.weight_kg)} kg`} note={`+${formatDecimal(record.weight_kg - record.previous_kg)} kg`} />
            ))}
          </PlainList>
        </View>
      ) : null}

      <View style={{ gap: Spacing.two }}>
        <SectionTitle title="Mais" />
        <PlainList>
          <PlainRow icon={BookOpen} title="Biblioteca de exercícios" caption="Como fazer, dicas e erros comuns" onPress={() => router.push('/exercises')} />
          {plan ? <PlainRow icon={SlidersHorizontal} title="Editar plano" caption="Renomear e ajustar exercícios" onPress={() => router.push(`/workout/${plan.id}`)} /> : null}
          {plan ? <PlainRow icon={Sparkles} title={generate.isPending ? 'Gerando novo plano…' : 'Gerar novo plano com IA'} caption="Substitui o plano atual" onPress={generate.isPending ? undefined : confirmGenerate} /> : null}
        </PlainList>
      </View>
      </View>
      </BelowMonth>
    </Page>
    <OttoBubble />
    {plan && pickerOpen && (
      <WorkoutPicker plan={plan} disabled={!!activeSession} onClose={() => setPickerOpen(false)} onPick={start} />
    )}
    </GestureHandlerRootView>
  );
}

/** Bottom sheet to train a day other than today's. */
function WorkoutPicker({ plan, disabled, onClose, onPick }: {
  plan: WorkoutPlan;
  disabled: boolean;
  onClose: () => void;
  onPick: (day: WorkoutDay) => void;
}) {
  const sheet = useRef<DialogHandle>(null);
  const days = sortedDays(plan).filter((d) => d.exercises.length > 0);
  return (
    <Dialog
      ref={sheet}
      sheet
      visible
      onClose={onClose}
      title="Qual treino?"
      description={disabled ? 'Finalize ou retome o treino em andamento antes de iniciar outro.' : 'Escolha o treino que você quer fazer agora.'}>
      {days.map((d) => (
        <ListItem
          key={d.id}
          icon={Dumbbell}
          iconTone="chip"
          title={`${DAY_LABELS[d.day_of_week] ?? d.day_of_week} · ${workoutTitle(d)}`}
          caption={`${d.exercises.length} exercícios · ${workoutMinutes(d)} min`}
          onPress={disabled ? undefined : () => { sheet.current?.dismiss(); onPick(d); }}
        />
      ))}
    </Dialog>
  );
}
