import { AppAlert } from '@/lib/feedback';
import { QueryError, Button, Dialog, HeaderButton, ListItem, Page, PageSkeleton, TopBar, type DialogHandle } from '@/components/ui';
import { router, useFocusEffect } from 'expo-router';
import { BookOpen, Dumbbell, History, NotebookPen, Play, SlidersHorizontal, Sparkles } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { coverFor } from '@/components/cinematic';
import { PhotoAction, PhotoButton, PhotoStory, PlainList, PlainRow, SectionTitle } from '@/components/editorial';
import { SCREEN_COLUMN } from '@/components/grouped';
import { dayMeta, entryTitle } from '@/components/home-editorial';
import { BelowMonth, MonthCalendar, MonthTitle, useMonthPull } from '@/components/month-pull';
import { BUBBLE_CLEARANCE, OttoBubble } from '@/components/action-menu';
import { openSession, SessionRows } from '@/components/checkin';
import { KIND_LABELS, PRACTICE_LIST, SESSIONS, sessionMinutes } from '@/lib/sessions';
import { useSessionsDone } from '@/lib/checkin';
import { Columns } from '@/components/columns';
import { useLayout } from '@/constants/layout';
import { Control, Spacing } from '@/constants/theme';
import { useActiveSession, useActiveWorkoutPlan, useGenerateWorkout, useProfile, useWorkoutHistory } from '@/hooks/queries';
import { errorMessage, isPremiumRequired } from '@/lib/api';
import {
  monthWeeks,
  relativeDayLabel,
  sessionForDay,
  plannedPractice,
  practiceDone,
  sortedDays,
  todaysWorkout,
  weekAhead,
  workoutMinutes,
  workoutTitle,
  DAY_LABELS,
  shortTitle,
} from '@/lib/workout';
import { distanceLabel } from '@/lib/outdoor';
import { readDraft, type OutdoorDraft } from '@/lib/outdoor-recording';
import type { WorkoutDay, WorkoutPlan } from '@/types/api';
import { usePremium } from '@/hooks/use-premium';

/** Otto and history, side by side. */
const HEADER_ACTIONS = Control.lg;

export default function WorkoutsScreen() {
  const { plan, isLoading, refetch, error } = useActiveWorkoutPlan();
  const history = useWorkoutHistory();
  const active = useActiveSession();
  const generate = useGenerateWorkout();
  const { requirePremium } = usePremium();
  const { width } = useWindowDimensions();
  const { wide } = useLayout();
  const [pickerOpen, setPickerOpen] = useState(false);
  const owner = useProfile().data?.id;
  const [outdoor, setOutdoor] = useState<OutdoorDraft | null>(null);
  const sessionsDone = new Set(useSessionsDone().data ?? []);

  // A session left open elsewhere (or just finished) must show up when the tab regains focus.
  const refetchActive = active.refetch;
  useFocusEffect(useCallback(() => { void refetchActive(); }, [refetchActive]));
  // A run, walk or ride left unfinished on this phone.
  useFocusEffect(useCallback(() => { setOutdoor(owner ? readDraft(owner) : null); }, [owner]));

  const month = monthWeeks(plan, (history.data ?? []).filter((session) => !session.outdoor_type));
  // The pull opens the month, so it also does what pull-to-refresh did here.
  const pull = useMonthPull(plan ? month.weeks.length : 1, () => {
    refetch();
    history.refetch();
    active.refetch();
  });

  // The first plan is free; replacing it is a Premium (AI) feature.
  const confirmGenerate = () => (plan && !requirePremium('workout_plan')) ? undefined :
    AppAlert.alert(
      plan ? 'Montar um novo plano?' : 'Montar seu plano?',
      plan ? 'O Otto monta um plano novo no lugar do atual. O plano atual e o seu histórico ficam guardados.' : 'O Otto monta sua semana de treinos com base no que você já contou.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Montar plano',
          onPress: () =>
            generate.mutate(undefined, {
              onError: (e) => { if (!isPremiumRequired(e)) AppAlert.alert('Não foi possível montar o plano.', errorMessage(e)); },
            }),
        },
      ],
    );

  if (isLoading || history.isLoading) return <PageSkeleton title="Movimento" />;

  if (error || history.error) return <QueryError title="Movimento" tab error={error ?? history.error} onRetry={() => { refetch(); history.refetch(); }} />;

  const today = todaysWorkout(plan);
  const sessions = history.data ?? [];
  // Only a session of today's workout, long enough to count, marks today as done.
  const todaySession = sessionForDay(today, sessions.filter((s) => !s.outdoor_type));
  const activeSession = active.data ?? null;
  // The carousel opens on today and runs one week ahead: workouts and guided sessions together, as in the plan.
  const ahead = weekAhead(plan);
  const practiceToday = plannedPractice(plan);
  const next = ahead.find((entry) => entry.date.getDate() !== new Date().getDate());
  const start = (day: WorkoutDay) => {
    if (plan) router.push(`/workout/${plan.id}/play/${day.id}?start=1`);
  };
  const resume = () => activeSession && router.push(`/workout/${activeSession.plan_id}/play/${activeSession.workout_day_id}`);

  const cells = month.weeks[month.current];

  // The session is re-fetched whenever the tab regains focus, so the snapshot is fresh enough.
  const activeMinutes = activeSession ? Math.floor(activeSession.elapsed_seconds / 60) : 0;

  const doneByDay = new Map(cells.filter((c) => c.day).map((c) => [c.day!.id, c.done]));
  const todayDone = !!(today && todaySession) && activeSession?.workout_day_id !== today?.id;
  const todayActive = !!today && activeSession?.workout_day_id === today.id;

  const cardWidth = Math.min(340, Math.round(width * 0.78));
  const cardStyle = { width: cardWidth, height: Math.round(cardWidth * 1.38) };
  const practiceWidth = Math.min(260, Math.round(width * 0.62));
  const practiceStyle = { width: practiceWidth, height: Math.round(practiceWidth * 1.3) };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <Page
      tab
      spread
      // Otto lives in the floating bubble, so the bar keeps only the history.
      topBar={<TopBar action={<HeaderButton icon={History} label="Histórico" onPress={() => router.push('/workout/history')} />} />}
      contentStyle={{ ...SCREEN_COLUMN, gap: plan ? Spacing.two : Spacing.six, paddingBottom: BUBBLE_CLEARANCE }}
      pull={pull.page}>
      <View style={{ gap: Spacing.six }}>
        <MonthTitle title="Movimento" progress={pull.progress} actionsWidth={HEADER_ACTIONS} />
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

        {outdoor && (
          <Button size="lg" variant="outline" icon={Play} title={`Retomar percurso · ${distanceLabel(outdoor.meters)}`} onPress={() => router.push('/outdoor')} />
        )}

        {!plan ? (
          <PhotoStory cover="fullbody" title="Um plano feito para você" meta="O Otto usa o seu objetivo e os dias que você tem livres. Leva 1 minuto."
            titleSize={32} style={{ height: 460 }}>
            <View style={{ gap: Spacing.three }}>
              <PhotoAction icon={Sparkles} title={generate.isPending ? 'Montando…' : 'Montar meu plano'} onPress={confirmGenerate} disabled={generate.isPending} />
              <PhotoButton title="Montar minha ficha" onPress={() => router.push('/workout/new')} />
            </View>
          </PhotoStory>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={cardWidth + Spacing.three}
            style={{ marginHorizontal: -Spacing.five }} contentContainerStyle={{ paddingHorizontal: Spacing.five, gap: Spacing.three }}>
            {!today && !practiceToday && (
              // Rest is part of the plan: a short mobility session, with the workout still one tap away.
              <PhotoStory cover={SESSIONS.mobilidade.cover} over="Hoje" title="Dia de descanso" style={cardStyle}
                meta={next ? `${relativeDayLabel(next.date)}: ${entryTitle(next)}` : 'Aproveite para recuperar.'}>
                <View style={{ gap: Spacing.three }}>
                  <PhotoAction icon={Play} title={`Mobilidade, ${sessionMinutes(SESSIONS.mobilidade)} min`} onPress={() => openSession('mobilidade')} />
                  <PhotoButton title="Treinar mesmo assim" onPress={() => setPickerOpen(true)} />
                </View>
              </PhotoStory>
            )}
            {ahead.map(({ weekday, day, practice }) => {
              if (practice) {
                const s = SESSIONS[practice];
                const isToday = practice === practiceToday && weekday === ahead[0].weekday;
                const done = isToday && !!practiceDone(practice, sessions);
                return (
                  <PhotoStory key={weekday} cover={s.cover} style={cardStyle} over={isToday ? 'Hoje' : DAY_LABELS[weekday]}
                    title={s.title} meta={`${KIND_LABELS[s.kind]}, ${sessionMinutes(s)} min`} done={done} onPress={() => openSession(s.id)}>
                    {isToday && !done ? (
                      <View style={{ gap: Spacing.three }}>
                        <PhotoAction icon={Play} title="Começar" onPress={() => openSession(s.id)} />
                        <PhotoButton title="Prefiro treinar" onPress={() => setPickerOpen(true)} />
                      </View>
                    ) : null}
                  </PhotoStory>
                );
              }
              if (!day) return null;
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
                      ? (
                        <View style={{ gap: Spacing.three }}>
                          <PhotoAction icon={Play} title="Treinar de novo" onPress={() => start(day)} disabled={!!activeSession} />
                          <PhotoButton title="Escolher outro treino" onPress={() => setPickerOpen(true)} />
                        </View>
                      )
                      : <PhotoAction icon={Play} title={todayActive ? 'Retomar treino' : 'Começar treino'} onPress={todayActive ? resume : () => start(day)} />
                    : null}
                </PhotoStory>
              );
            })}
          </ScrollView>
        )}
      </View>

      <View style={{ gap: Spacing.three }}>
        <SectionTitle title="Ao ar livre" action="Percursos" onAction={() => router.push('/outdoor/history')} />
        <PhotoStory cover="arlivre" title={'Corrida, caminhada ou\u00a0pedal'} meta="Grave seu percurso com GPS" titleSize={24} style={{ height: wide ? 300 : 220 }} onPress={() => router.push('/outdoor')} />
      </View>

      {/* Practices for the body and the mind, as much a part of the week as lifting. */}
      <View style={{ gap: Spacing.three }}>
        <SectionTitle title="Yoga, pilates e meditação" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={practiceWidth + Spacing.three}
          style={{ marginHorizontal: -Spacing.five }} contentContainerStyle={{ paddingHorizontal: Spacing.five, gap: Spacing.three }}>
          {PRACTICE_LIST.map((s) => (
            <PhotoStory key={s.id} cover={s.cover} style={practiceStyle} titleSize={24}
              over={`${KIND_LABELS[s.kind]} · ${sessionMinutes(s)} min`} title={s.title} meta={s.caption}
              done={sessionsDone.has(s.id)} onPress={() => openSession(s.id)} />
          ))}
        </ScrollView>
      </View>

      <Columns gap={48} left={
      <View style={{ gap: Spacing.two }}>
        <SectionTitle title="Pausas curtas" />
        <SessionRows />
      </View>
      } right={
      <View style={{ gap: Spacing.two }}>
        <SectionTitle title="Mais" />
        <PlainList>
          <PlainRow icon={BookOpen} title="Biblioteca de exercícios" caption="Como fazer, dicas e erros comuns" onPress={() => router.push('/exercises')} />
          {plan ? <PlainRow icon={SlidersHorizontal} title="Editar plano" caption="Renomear e ajustar exercícios" onPress={() => router.push(`/workout/${plan.id}`)} /> : null}
          {plan ? <PlainRow icon={Sparkles} title={generate.isPending ? 'Montando seu novo plano…' : 'Montar um novo plano para você'} caption="O Otto troca o plano atual por um novo" onPress={generate.isPending ? undefined : confirmGenerate} /> : null}
          {plan ? <PlainRow icon={NotebookPen} title="Montar minha ficha" caption="Você escolhe os dias e os exercícios" onPress={() => router.push('/workout/new')} /> : null}
        </PlainList>
      </View>
      } />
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
      visible
      onClose={onClose}
      title="Qual treino?"
      description={disabled ? 'Finalize ou retome o treino em andamento antes de iniciar outro.' : 'Escolha o treino que você quer fazer agora.'}>
      {days.map((d) => (
        <ListItem
          key={d.id}
          icon={Dumbbell}
          iconTone="chip"
          title={`${DAY_LABELS[d.day_of_week] ?? d.day_of_week} · ${shortTitle(workoutTitle(d))}`}
          caption={`${d.exercises.length} exercícios · ${workoutMinutes(d)} min`}
          onPress={disabled ? undefined : () => { sheet.current?.dismiss(); onPick(d); }}
        />
      ))}
    </Dialog>
  );
}
