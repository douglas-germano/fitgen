import { AppAlert } from '@/lib/feedback';
import { QueryError, Button, Dialog, IconButton, ListItem, Page, PageSkeleton, TopBar, type DialogHandle } from '@/components/ui';
import { router, useFocusEffect } from 'expo-router';
import { BookOpen, ClipboardList, Dumbbell, History, Map as MapIcon, Moon, Play, Route, Sparkles } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';

import { ActionMenu, FAB_CLEARANCE, FloatingAddButton } from '@/components/action-menu';
import { coverFor, MetricRow, PhotoCard } from '@/components/cinematic';
import { RecordsCard } from '@/components/workout-cards';
import { Group, GroupRow, GroupTitle, SCREEN_COLUMN } from '@/components/grouped';
import { Spacing } from '@/constants/theme';
import { useActiveSession, useActiveWorkoutPlan, useGenerateWorkout, useRecentRecords, useStreaks, useWorkoutHistory } from '@/hooks/queries';
import { errorMessage, isPremiumRequired } from '@/lib/api';
import {
  formatDayMonth,
  isSameDay,
  nextWorkout,
  relativeDayLabel,
  sortedDays,
  todaysWorkout,
  weekCells,
  weeksSince,
  workoutMinutes,
  workoutTitle,
  DAY_LABELS,
} from '@/lib/workout';
import type { WorkoutDay, WorkoutPlan } from '@/types/api';
import { usePremium } from '@/hooks/use-premium';

export default function WorkoutsScreen() {
  const { plan, isLoading, refetch, error } = useActiveWorkoutPlan();
  const history = useWorkoutHistory();
  const active = useActiveSession();
  const recent = useRecentRecords();
  const streak = useStreaks().data?.workout_streak ?? 0;
  const generate = useGenerateWorkout();
  const { locked, requirePremium } = usePremium();
  const [actionsOpen, setActionsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  // A session left open elsewhere (or just finished) must show up when the tab regains focus.
  const refetchActive = active.refetch;
  useFocusEffect(useCallback(() => { void refetchActive(); }, [refetchActive]));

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

  const lastOutdoor = sessions
    .filter((s) => s.outdoor_type)
    .sort((a, b) => b.started_at.localeCompare(a.started_at))[0];

  // Elapsed time is known; the API does not define a fixed plan duration.
  const weeks = weeksSince(plan?.created_at);
  const cells = weekCells(plan, sessions.filter((session) => !session.outdoor_type));

  // The session is re-fetched whenever the tab regains focus, so the snapshot is fresh enough.
  const activeMinutes = activeSession ? Math.floor(activeSession.elapsed_seconds / 60) : 0;


  const doneByDay = new Map(cells.filter((c) => c.day).map((c) => [c.day!.id, c.done]));
  const records = recent.data?.length ?? 0;
  const planned = cells.filter((c) => c.day).length;
  const trained = cells.filter((c) => c.done).length;
  const todayDone = !!(today && todaySession) && activeSession?.workout_day_id !== today?.id;
  const todayActive = !!today && activeSession?.workout_day_id === today.id;

  return (
    <View style={{ flex: 1 }}>
    <Page
      tab
      topBar={<TopBar title="Treino" action={<IconButton icon={History} label="Histórico" onPress={() => router.push('/workout/history')} />} />}
      // Room for the floating "+" so it never covers the last group.
      contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five, paddingBottom: FAB_CLEARANCE }}
      refreshing={history.isRefetching}
      onRefresh={() => {
        refetch();
        history.refetch();
        active.refetch();
        recent.refetch();
      }}>
      {!plan ? (
        <View style={{ gap: Spacing.four }}>
          <PhotoCard title="Nenhum plano ativo" category="Coach IA" caption="O Otto cria um plano a partir do seu objetivo e dos dias que você tem livres."
            meta="Leva 1 minuto" badge="Novo" live={false} icon={Sparkles} bookmark={false} />
          <Button size="lg" icon={Sparkles} title={generate.isPending ? 'Gerando…' : 'Gerar plano com IA'} onPress={confirmGenerate} loading={generate.isPending} />
        </View>
      ) : (
        <>
          {/* Today's workout: one photo card and one call to action. */}
          {today ? (
            <View style={{ gap: Spacing.three }}>
              <PhotoCard title={workoutTitle(today)} category={capitalize(today.focus ?? 'Treino de hoje')}
                caption={today.exercises.slice(0, 3).map((e) => e.name).join(', ')}
                meta={todayDone && todaySession
                  ? `Concluído · ${Math.max(1, Math.round(todaySession.duration_seconds / 60))} min${todaySession.calories ? ` · ${Math.round(todaySession.calories)} kcal` : ''}`
                  : `${today.exercises.length} exercícios · ${workoutMinutes(today)} min`}
                badge={todayDone ? 'Concluído' : todayActive ? 'Em andamento' : 'Próximo'} live={!todayDone}
                cover={coverFor(today)} bookmark={false} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: plan.id, day: today.id } })} />
              {todayDone
                ? <Button size="lg" variant="outline" title="Escolher outro treino" onPress={() => setPickerOpen(true)} />
                : <Button size="lg" icon={Play} title={todayActive ? 'Retomar treino' : 'Começar treino'} onPress={todayActive ? resume : () => start(today)} />}
            </View>
          ) : (
            <View style={{ gap: Spacing.three }}>
              <PhotoCard title="Descanso" category="Recuperação"
                caption={next ? `Próximo: ${relativeDayLabel(next.date).toLowerCase()} · ${workoutTitle(next.day)}` : 'Aproveite para recuperar.'}
                meta={formatDayMonth(new Date(), false)} badge="Hoje" live={false} icon={Moon} bookmark={false} />
              <Button size="lg" variant="outline" title="Treinar mesmo assim" onPress={() => setPickerOpen(true)} />
            </View>
          )}

          <MetricRow items={[
            { value: String(trained), unit: planned ? `de ${planned}` : undefined, label: 'Treinos na semana', onPress: () => router.push('/workout/history') },
            { value: String(streak), unit: streak === 1 ? 'dia' : 'dias', label: 'Sequência' },
            { value: String(records), label: 'Recordes recentes' },
          ]} />

          {/* A session left open on another day: one clear way back into it. */}
          {activeSession && !todayActive && (
            <Button size="lg" variant="outline" icon={Play}
              title={`Retomar treino · ${activeMinutes < 1 ? 'iniciado agora' : `há ${activeMinutes} min`}`} onPress={resume} />
          )}

          <View style={{ gap: Spacing.three }}>
            <GroupTitle title="Plano da semana" action="Editar" onAction={() => router.push(`/workout/${plan.id}`)} />
            {sortedDays(plan).map((day) => {
              const isToday = day.id === today?.id;
              const done = doneByDay.get(day.id) ?? false;
              return (
                <PhotoCard key={day.id} title={workoutTitle(day)} category={DAY_LABELS[day.day_of_week] ?? 'Treino'}
                  caption={day.exercises.slice(0, 3).map((e) => e.name).join(', ')}
                  meta={`${day.exercises.length} exercícios · ${workoutMinutes(day)} min`}
                  badge={done ? 'Feito' : isToday ? 'Hoje' : undefined} live={isToday && !done}
                  cover={coverFor(day)} bookmark={false} onPress={() => router.push({ pathname: '/workout/[id]', params: { id: plan.id, day: day.id } })} />
              );
            })}
          </View>
        </>
      )}

      <RecordsCard />

      <Group title="Mais">
        <GroupRow icon={Route} title="Gravar atividade ao ar livre" caption="Corrida, caminhada e pedal com GPS" onPress={() => router.push('/outdoor')} />
        {lastOutdoor ? <GroupRow icon={MapIcon} title="Última atividade ao ar livre" caption={`${Math.max(1, Math.round(lastOutdoor.duration_seconds / 60))} min · ${formatDayMonth(lastOutdoor.started_at, false)}`}
          onPress={() => router.push({ pathname: '/outdoor/[id]', params: { id: lastOutdoor.id } })} /> : null}
        <GroupRow icon={BookOpen} title="Biblioteca de exercícios" caption="Como fazer, dicas e erros comuns" onPress={() => router.push('/exercises')} />
        {plan ? (
          <GroupRow icon={ClipboardList} title="Plano de treino" caption={plan.name} captionLines={1}
            value={weeks === null ? `${plan.days?.length ?? 0}× por semana` : `${weeks + 1}ª semana`}
            onPress={() => router.push(`/workout/${plan.id}`)} />
        ) : null}
      </Group>

      {plan && <Button size="lg" variant="outline" icon={Sparkles} title={generate.isPending ? 'Gerando novo plano…' : 'Gerar novo plano com IA'}
        loading={generate.isPending} onPress={confirmGenerate} />}
    </Page>
    <FloatingAddButton
      tone="neutral"
      label="Ações de treino"
      hint="Abre as opções de treino"
      busy={generate.isPending}
      onPress={() => setActionsOpen(true)}
    />
    <ActionMenu
      visible={actionsOpen}
      title="Ações de treino"
      compact
      onClose={() => setActionsOpen(false)}
      items={[
        ...(activeSession ? [{
          key: 'resume', icon: Play, tone: 'volt' as const,
          title: 'Retomar treino em andamento',
          caption: activeMinutes < 1 ? 'Iniciado agora' : `Iniciado há ${activeMinutes} min`,
          onPress: resume,
        }] : plan && today && !todaySession ? [{
          key: 'start', icon: Play, tone: 'volt' as const,
          title: 'Abrir treino de hoje',
          caption: `${workoutTitle(today)} · ${today.exercises.length} exercícios`,
          onPress: () => start(today),
        }] : []),
        {
          key: 'outdoor', icon: Route,
          title: 'Atividade ao ar livre',
          caption: 'Corrida, caminhada e pedal com GPS',
          onPress: () => router.push('/outdoor'),
        },
        ...(plan ? [{
          key: 'plan', icon: ClipboardList,
          title: 'Ver plano de treino',
          caption: [plan.name, `${plan.days?.length ?? 0}× por semana`, weeks === null ? null : `${weeks + 1}ª semana`].filter(Boolean).join(' · '),
          onPress: () => router.push(`/workout/${plan.id}`),
        }] : []),
        {
          key: 'generate', icon: Sparkles, tone: plan ? 'chip' : 'volt',
          title: plan ? 'Gerar novo treino com IA' : 'Gerar plano de treino com IA',
          caption: plan ? (locked('workout_plan') ? 'Premium · substitui o plano atual' : 'Substitui o plano atual') : 'Um plano personalizado para você',
          onPress: confirmGenerate,
        },
        { key: 'library', icon: BookOpen, title: 'Biblioteca de exercícios', caption: 'Como fazer, dicas e erros comuns', onPress: () => router.push('/exercises') },
        { key: 'history', icon: History, title: 'Histórico de treinos', caption: 'Sessões e tempo de treino', onPress: () => router.push('/workout/history') },
      ]}
    />
    {plan && pickerOpen && (
      <WorkoutPicker plan={plan} disabled={!!activeSession} onClose={() => setPickerOpen(false)} onPick={start} />
    )}
    </View>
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

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
