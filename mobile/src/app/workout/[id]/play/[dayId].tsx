import { track } from '@/lib/analytics';
import { AppAlert, AppActionSheet } from '@/lib/feedback';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { Camera, Check, ChevronDown, ChevronUp, Dumbbell, Flag, Play, Plus, Timer } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Confetti } from '@/components/confetti';
import { coverFor, Eyebrow, Hero, MetricRow, Photo, StatusBadge } from '@/components/cinematic';
import { ExerciseFormSheet } from '@/components/exercise-form-sheet';
import { ExerciseThumbnailImage } from '@/components/exercise-thumbnail';
import {
  Button,
  EmptyState,
  HeaderButton,
  ListItem,
  MoreButton,
  ProgressBar,
  QueryError,
  Text,
  TopBar,
} from '@/components/ui';
import { clock, defaultSets, InlineSets, RestCard, usePreviousSets, volumeOf, type SetEntry } from '@/components/workout-session';
import { Radius, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import { Motion } from '@/constants/motion';
import { useActiveSession, useStreaks, useWorkoutPlan } from '@/hooks/queries';
import { useExercisePicker } from '@/hooks/use-exercise-picker';
import { liveActivity } from '@/lib/live-activity';
import { saveWorkoutToHealth } from '@/lib/health';
import { api, ApiError, errorMessage } from '@/lib/api';
import { exerciseLine, formatInt, workoutMinutes, workoutTitle } from '@/lib/workout';
import type { Exercise, WorkoutDay } from '@/types/api';

/** Rough strength-training burn used for the final estimate (kcal per minute). */
const KCAL_PER_MIN = 6;
const NO_EXERCISES: Exercise[] = [];

/** Keeps the screen on while mounted — nobody wants the phone to lock between sets. */
function KeepAwake() {
  useKeepAwake();
  return null;
}

/**
 * The workout: the exercise list is the hub. Before "Iniciar" it is a preview (edit the list, see the
 * estimate); after it, tap any exercise — in any order — to log its sets in the card that rises.
 */
export default function WorkoutScreen() {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { id, dayId } = useLocalSearchParams<{ id: string; dayId: string }>();
  const { data: plan, isLoading, error, refetch } = useWorkoutPlan(id);
  const active = useActiveSession();
  const day = plan?.days?.find((d) => d.id === dayId);
  const picker = useExercisePicker(id, 'session');
  const addition = picker.addition?.dayId === dayId ? picker.addition : null;

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [logs, setLogs] = useState<Record<string, SetEntry[]>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Index of an already finished set being corrected (in the open exercise), or null. */
  const [editing, setEditing] = useState<number | null>(null);
  const [formFor, setFormFor] = useState<Exercise | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [restLeft, setRestLeft] = useState(0);
  const [restTotal, setRestTotal] = useState(0);
  /** Wall-clock end of the rest, so the countdown survives the app being backgrounded. */
  const [restEnd, setRestEnd] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finished, setFinished] = useState<{ duration: number; calories: number } | null>(null);
  const restored = useRef(false);
  const startedAt = useRef<number | null>(null);
  const liveStartedFor = useRef<string | null>(null);

  // A session already open for this very workout (left earlier, or opened from the banner) resumes in place.
  useEffect(() => {
    const open = active.data;
    if (!day || !open || open.workout_day_id !== day.id || restored.current || finished) return;
    restored.current = true;
    startedAt.current = Date.now() - open.elapsed_seconds * 1000;
    setSessionId(open.session_id);
    setElapsed(open.elapsed_seconds);
    setLogs(
      Object.fromEntries(
        day.exercises.map((ex) => [
          ex.id,
          defaultSets(ex).map((entry, i) => {
            const saved = open.logs.find((log) => log.exercise_id === ex.id && log.set_number === i + 1);
            return saved ? { weight: String(saved.weight_used_kg ?? 0), reps: String(saved.reps_done ?? 0), done: true } : entry;
          }),
        ]),
      ),
    );
  }, [active.data, day, finished]);

  // Session clock + rest countdown.
  useEffect(() => {
    if (finished || !sessionId) return;
    const t = setInterval(() => {
      setElapsed(Math.max(0, Math.floor((Date.now() - (startedAt.current ?? Date.now())) / 1000)));
      if (restEnd !== null) {
        const left = Math.max(0, Math.ceil((restEnd - Date.now()) / 1000));
        setRestLeft(left);
        if (left === 0) {
          setRestEnd(null);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        }
      }
    }, 1000);
    return () => clearInterval(t);
  }, [finished, sessionId, restEnd]);

  const exercises = day?.exercises ?? NO_EXERCISES;
  const previous = usePreviousSets(exercises);
  // Untouched sets start from the last session's load and reps, like the iPhone.
  const setsFor = (ex: Exercise) => logs[ex.id] ?? defaultSets(ex).map((set, i) => {
    const last = previous[ex.id];
    if (!last) return set;
    const p = last[i + 1] ?? last[Math.max(...Object.keys(last).map(Number))];
    return p ? { ...set, weight: p.weight_kg && p.weight_kg > 0 ? String(p.weight_kg).replace('.', ',') : set.weight, reps: p.reps > 0 ? String(p.reps) : set.reps } : set;
  });
  const started = !!sessionId;
  const allSets = exercises.flatMap(setsFor);
  const doneCount = allSets.filter((s) => s.done).length;
  const exercisesDone = exercises.filter((ex) => { const sets = setsFor(ex); return sets.length > 0 && sets.every((x) => x.done); }).length;
  const selected = exercises.find((exercise) => exercise.id === selectedId);
  const nextExercise = selected && setsFor(selected).some((set) => !set.done)
    ? selected
    : exercises.find((exercise) => setsFor(exercise).some((set) => !set.done));
  const nextSets = nextExercise ? setsFor(nextExercise) : [];
  const nextSet = nextSets.findIndex((set) => !set.done);
  const liveDetail = nextExercise
    ? `${nextExercise.name} · Série ${nextSet + 1}/${nextSets.length}`
    : allSets.length ? 'Todas as séries registradas' : 'Treino em andamento';
  const liveSessionId = sessionId && !finished ? sessionId : null;
  const liveTitle = day ? workoutTitle(day) : null;
  const liveProgress = `${doneCount}/${allSets.length} séries registradas`;

  useEffect(() => {
    if (!liveSessionId) return;
    return () => { void liveActivity?.end(liveSessionId).catch(() => {}); };
  }, [liveSessionId]);

  useEffect(() => {
    if (!liveActivity || !liveSessionId || liveTitle === null || startedAt.current === null) return;
    const native = liveActivity;
    const start = startedAt.current;
    const url = `fitgen:///workout/${encodeURIComponent(id)}/play/${encodeURIComponent(dayId)}`;
    const publish = (foreground: boolean) => {
      const end = restEnd !== null && restEnd > Date.now() ? restEnd : null;
      const requestStart = foreground && liveStartedFor.current !== liveSessionId;
      if (requestStart) liveStartedFor.current = liveSessionId;
      void native.publishWorkout(liveSessionId, liveTitle, liveDetail, liveProgress, start, end, url, requestStart)
        .catch(() => {
          if (requestStart && liveStartedFor.current === liveSessionId) liveStartedFor.current = null;
        });
    };

    publish(AppState.currentState === 'active');
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') publish(true);
    });
    return () => listener.remove();
  }, [id, dayId, liveSessionId, liveTitle, liveDetail, liveProgress, restEnd]);

  // A different workout is still open: it must be resumed or finished before this one can start.
  const other = active.data && day && active.data.workout_day_id !== day.id ? active.data : null;

  if (error) return <QueryError title="Treino" back error={error} onRetry={refetch} />;

  if (isLoading || !day) {
    return (
      <View style={{ flex: 1, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', gap: Spacing.four }}>
        {isLoading ? (
          <ActivityIndicator size="large" color={Colors.inkMuted} />
        ) : (
          <>
            <Text muted>Treino não encontrado.</Text>
            <Button variant="soft" title="Voltar" onPress={() => router.back()} />
          </>
        )}
      </View>
    );
  }

  const progress = allSets.length ? Math.round((doneCount / allSets.length) * 100) : 0;
  const volume = volumeOf(allSets);
  const reload = () => queryClient.invalidateQueries({ queryKey: ['workout', id] });

  if (finished) {
    const fullLogs = Object.fromEntries(exercises.map((ex) => [ex.id, setsFor(ex)]));
    return <WorkoutDone day={day} stats={finished} logs={fullLogs} />;
  }

  // ---------- rest ----------
  const startRest = (seconds: number) => {
    setRestTotal(seconds);
    setRestLeft(seconds);
    setRestEnd(Date.now() + seconds * 1000);
  };
  const skipRest = () => {
    setRestEnd(null);
    setRestLeft(0);
  };
  const adjustRest = (delta: number) => {
    if (restEnd === null) return;
    const end = restEnd + delta * 1000;
    setRestEnd(end);
    setRestTotal((t) => Math.max(1, t + delta));
    setRestLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
  };

  // ---------- session ----------
  const start = async () => {
    if (sessionId || starting || !exercises.length) return;
    setStarting(true);
    try {
      const res = await api<{ session_id: string }>('/exercises/sessions/start', { method: 'POST', body: { workout_day_id: day.id } });
      restored.current = true;
      startedAt.current = Date.now();
      setElapsed(0);
      setSessionId(res.session_id);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      queryClient.invalidateQueries({ queryKey: ['workout-active-session'] });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // Already open: the effect above resumes it if it is this workout, otherwise the banner explains.
        const open = (await active.refetch()).data;
        if (open && open.workout_day_id !== day.id) AppAlert.alert('Há um treino em andamento', 'Retome ou finalize essa sessão antes de iniciar outro treino.');
      } else {
        AppAlert.alert('Erro ao iniciar treino.', errorMessage(e));
      }
    } finally {
      setStarting(false);
    }
  };

  const updateSet = (ex: Exercise, i: number, patch: Partial<SetEntry>) =>
    setLogs((prev) => ({ ...prev, [ex.id]: (prev[ex.id] ?? defaultSets(ex)).map((s, idx) => (idx === i ? { ...s, ...patch } : s)) }));

  /** Validates and sends one set. An empty weight counts as bodyweight (0 kg). */
  const submitSet = async (ex: Exercise, setIndex: number): Promise<boolean> => {
    if (saving || finishing) return false;
    const entry = setsFor(ex)[setIndex];
    const reps = parseInt(entry.reps, 10);
    const weight = entry.weight.trim() === '' ? 0 : parseFloat(entry.weight.replace(',', '.'));
    if (!Number.isInteger(reps) || reps <= 0 || !Number.isFinite(weight) || weight < 0) {
      AppAlert.alert('Informe as repetições', 'Use o + e o − para ajustar o peso e as repetições da série.');
      return false;
    }
    if (!sessionId) {
      AppAlert.alert('Sessão ainda não iniciada', 'Aguarde um instante e tente novamente.');
      return false;
    }
    setSaving(true);
    try {
      await api(`/exercises/sessions/${sessionId}/log-set`, {
        method: 'POST',
        body: { exercise_id: ex.id, set_number: setIndex + 1, reps_done: reps, weight_used_kg: weight },
      });
      return true;
    } catch (e) {
      AppAlert.alert('Erro ao salvar série.', errorMessage(e));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const completeSet = async (ex: Exercise) => {
    const sets = setsFor(ex);
    const current = sets.findIndex((s) => !s.done);
    if (current === -1) return;
    const entry = sets[current];
    if (!(await submitSet(ex, current))) return;
    setLogs((prev) => ({
      ...prev,
      // The next untouched set inherits this set's weight AND reps — same load is the common case.
      [ex.id]: (prev[ex.id] ?? defaultSets(ex)).map((s, i) =>
        i === current ? { ...s, done: true } : i === current + 1 && !s.weight ? { ...s, weight: entry.weight, reps: entry.reps } : s,
      ),
    }));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    // No rest after the very last set of the workout.
    const lastOfWorkout = doneCount + 1 === allSets.length;
    if (ex.rest_seconds && !lastOfWorkout) startRest(ex.rest_seconds);
  };

  const saveEdit = async (ex: Exercise) => {
    if (editing === null) return;
    if (!(await submitSet(ex, editing))) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setEditing(null);
  };

  const finish = async () => {
    if (!sessionId || finishing || saving) return;
    setFinishing(true);
    try {
      const res = await api<{ duration?: number; calories?: number }>(`/exercises/sessions/${sessionId}/finish`, {
        method: 'PUT',
        body: { notes: 'Treino finalizado via App' },
      });
      queryClient.invalidateQueries({ queryKey: ['workout-history'] });
      queryClient.invalidateQueries({ queryKey: ['exercise-history'] });
      queryClient.invalidateQueries({ queryKey: ['workout-active-session'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['streaks'] });
      queryClient.invalidateQueries({ queryKey: ['achievements'] });
      queryClient.invalidateQueries({ queryKey: ['gamification-progress'] });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const stats = { duration: res.duration ?? elapsed, calories: Math.round(res.calories ?? (elapsed / 60) * KCAL_PER_MIN) };
      void saveWorkoutToHealth({ durationSeconds: stats.duration, calories: stats.calories, name: workoutTitle(day) });
      track('workout_completed', { duration_min: Math.round(stats.duration / 60) });
      setSelectedId(null);
      setFinished(stats);
    } catch (e) {
      AppAlert.alert('Erro ao finalizar treino.', errorMessage(e));
    } finally {
      setFinishing(false);
    }
  };

  const confirmFinish = () =>
    AppAlert.alert(
      'Finalizar Treino?',
      doneCount < allSets.length
        ? `Você registrou ${doneCount} de ${allSets.length} séries. Deseja finalizar mesmo assim?`
        : 'Todas as séries foram registradas.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Finalizar', onPress: finish },
      ],
    );

  const confirmLeave = () =>
    AppAlert.alert('Sair do treino?', 'As séries já registradas ficam salvas. Você pode retomar o treino pela tela de Treinos.', [
      { text: 'Continuar treinando', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: () => router.back() },
    ]);

  // ---------- plan editing (before starting) ----------
  const remove = (ex: Exercise) =>
    AppAlert.alert('Remover Exercício?', `"${ex.name}" será removido deste treino.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          try {
            await api(`/workouts/exercises/${ex.id}`, { method: 'DELETE' });
            reload();
          } catch (e) {
            AppAlert.alert('Erro ao remover exercício.', errorMessage(e));
          }
        },
      },
    ]);

  const exerciseMenu = (ex: Exercise) => {
    if (Platform.OS === 'ios') {
      AppActionSheet.showActionSheetWithOptions(
        { title: ex.name, options: ['Editar', 'Remover', 'Cancelar'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
        (i) => (i === 0 ? setFormFor(ex) : i === 1 ? remove(ex) : undefined),
      );
    } else {
      AppAlert.alert(ex.name, undefined, [
        { text: 'Editar', onPress: () => setFormFor(ex) },
        { text: 'Remover', style: 'destructive', onPress: () => remove(ex) },
        { text: 'Cancelar', style: 'cancel' },
      ]);
    }
  };

  const allDone = started && allSets.length > 0 && doneCount === allSets.length;
  const showRest = started && restLeft > 0;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.surface, paddingTop: insets.top + Spacing.three }}>
      {started && <KeepAwake />}
      <View style={{ paddingHorizontal: Spacing.five }}>
        <TopBar
          title="Treino"
          showTitle={false}
          leading={
            <Pressable onPress={started ? confirmLeave : () => router.back()} accessibilityRole="button" hitSlop={8}
              style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: 22, justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth * 2, borderColor: 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(36,32,28,0.62)' }}>
              <Text style={{ fontSize: 15, fontWeight: '600' }}>Fechar</Text>
            </Pressable>
          }
          actionWidth={88}
          action={!started ? <HeaderButton icon={Plus} label="Adicionar exercício" onPress={() => picker.open(day.id)} /> : undefined}
        />
      </View>

      <ScrollView contentContainerStyle={{ padding: Spacing.five, gap: Spacing.five }} keyboardShouldPersistTaps="handled">
        {other && !started && (
          <ListItem
            icon={Timer}
            title="Há um treino em andamento"
            caption="Retome essa sessão antes de iniciar outro treino."
            arrow
            onPress={() => router.replace(`/workout/${other.plan_id}/play/${other.workout_day_id}`)}
          />
        )}

        {/* Cover photo with the day's name, then time · sets · exercises (iPhone "SessionHeader"). */}
        <View style={{ gap: Spacing.four }}>
          <View style={{ height: 150, borderRadius: Radius.md, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1, borderColor: Colors.line }}>
            <Photo cover={coverFor(day)} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
            <LinearGradient colors={[`${Colors.surface}e6`, `${Colors.surface}33`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
            <View style={{ flex: 1, justifyContent: 'flex-end', padding: Spacing.four, gap: 4 }}>
              <StatusBadge label={started ? 'Em andamento' : 'Pronto para começar'} live={started} />
              <Text font="display" style={{ fontSize: 28, lineHeight: 34, fontWeight: '700', textTransform: 'uppercase' }} numberOfLines={2} adjustsFontSizeToFit>
                {workoutTitle(day)}
              </Text>
              {day.focus ? <Text font="display" color={Colors.volt} style={{ fontSize: 15, lineHeight: 20, fontWeight: '500' }} numberOfLines={1}>{capitalize(day.focus)}</Text> : null}
            </View>
          </View>
          <MetricRow items={[
            { value: started ? clock(elapsed) : `${workoutMinutes(day)}`, unit: started ? undefined : 'min', label: started ? 'Tempo' : 'Estimado' },
            { value: started ? String(doneCount) : String(allSets.length), unit: started ? `/${allSets.length}` : undefined, label: 'Séries' },
            started
              ? { value: String(exercisesDone), unit: `/${exercises.length}`, label: 'Exercícios' }
              : { value: formatInt(volume), unit: 'kg', label: 'Volume' },
          ]} />
          {started && <ProgressBar value={progress} />}
        </View>

        {exercises.length === 0 && <EmptyState icon={Dumbbell} message="Nenhum exercício neste treino." />}

        <View style={{ gap: Spacing.two }}>
          {exercises.map((ex) => {
            const sets = setsFor(ex);
            const done = sets.filter((s) => s.done).length;
            const complete = started && done === sets.length;
            return (
              <View
                key={ex.id}
                style={{
                  gap: Spacing.three,
                  padding: Spacing.four,
                  borderRadius: Radius.md,
                  borderCurve: 'continuous',
                  borderWidth: 1,
                  borderColor: selectedId === ex.id ? Colors.lineStrong : Colors.line,
                  backgroundColor: Colors.surfaceSunken,
                }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
                  <Pressable
                    onPress={() => { setEditing(null); setSelectedId(selectedId === ex.id ? null : ex.id); }}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: selectedId === ex.id }}
                    accessibilityLabel={`${ex.name}, ${exerciseLine(ex)}${started ? `, ${done} de ${sets.length} séries feitas` : ''}`}
                    style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, opacity: pressed ? 0.65 : 1 })}>
                    <View>
                      <ExerciseThumbnailImage url={ex.animation_url} size={52} />
                      {complete && (
                        <View style={{ position: 'absolute', right: -5, bottom: -5, width: 20, height: 20, borderRadius: 10, backgroundColor: Colors.volt, alignItems: 'center', justifyContent: 'center' }}>
                          <Check size={12} strokeWidth={3.5} color={Colors.onVolt} />
                        </View>
                      )}
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text font="display" style={{ fontSize: 17, lineHeight: 22, fontWeight: '600' }} numberOfLines={2}>{ex.name}</Text>
                      <Text variant="caption" style={{ fontSize: 12 }} color={complete ? Colors.volt : Colors.inkMuted} numberOfLines={1}>
                        {done}/{sets.length} séries · {exerciseLine(ex)}
                      </Text>
                    </View>
                    {selectedId === ex.id ? <ChevronUp size={16} color={Colors.inkMuted} /> : <ChevronDown size={16} color={Colors.inkMuted} />}
                  </Pressable>
                  {!started && <MoreButton size="sm" onPress={() => exerciseMenu(ex)} />}
                </View>
                {selectedId === ex.id && (
                  <InlineSets exercise={ex} sets={sets} previous={previous[ex.id]} started={started} editing={editing} saving={saving}
                    onChange={(i, patch) => updateSet(ex, i, patch)} onEdit={setEditing}
                    onCompleteSet={async () => {
                      await completeSet(ex);
                    }}
                    onSaveEdit={() => saveEdit(ex)} />
                )}
              </View>
            );
          })}

        </View>
      </ScrollView>

      <View style={{ paddingHorizontal: Spacing.five, paddingTop: Spacing.three, paddingBottom: insets.bottom + Spacing.three, gap: 10 }}>
        {showRest && <RestCard restLeft={restLeft} restTotal={restTotal} onAdjust={adjustRest} onSkip={skipRest} />}
        {started ? (
          <Button size="lg" icon={Flag} title="Finalizar treino" onPress={allDone ? finish : confirmFinish} loading={finishing} disabled={finishing} />
        ) : (
          <Button size="lg" icon={Play} title="Começar treino" onPress={start} loading={starting} disabled={starting || !!other || !exercises.length} />
        )}
      </View>


      {(formFor || addition) && (
        <ExerciseFormSheet
          key={formFor?.id ?? addition?.entry?.id ?? 'custom'}
          dayId={day.id}
          exercise={formFor}
          libraryExercise={addition?.entry}
          onClose={() => {
            if (addition) picker.clear();
            setFormFor(null);
          }}
          onSaved={reload}
        />
      )}
    </View>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "Treino concluído" — full-bleed cover, the numbers, then history and done (iPhone "FinishedView"). */
function WorkoutDone({
  day,
  stats,
  logs,
}: {
  day: WorkoutDay;
  stats: { duration: number; calories: number };
  logs: Record<string, SetEntry[]>;
}) {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const streak = useStreaks().data?.workout_streak;
  const done = Object.values(logs).flat().filter((s) => s.done).length;

  return (
    <View style={{ flex: 1, backgroundColor: Colors.surface, paddingBottom: insets.bottom + Spacing.three }}>
      <ScrollView contentContainerStyle={{ paddingBottom: Spacing.six }}>
        <Hero cover={coverFor(day)} badge="Concluído" live={false} height={340} />
        <Animated.View entering={reducedMotion ? undefined : FadeIn.duration(Motion.message)}
          style={{ paddingHorizontal: Spacing.five, marginTop: -60, gap: Spacing.five }}>
          <View style={{ gap: 4 }}>
            <Eyebrow text="Bom trabalho" />
            <Text font="display" accessibilityRole="header" style={{ fontSize: 42, lineHeight: 44, fontWeight: '700', textTransform: 'uppercase' }}>
              {'Treino\nconcluído'}
            </Text>
            <Text font="display" color={Colors.volt} style={{ fontSize: 19, lineHeight: 24, fontWeight: '500' }}>{workoutTitle(day)}</Text>
            {streak ? <Text muted style={{ fontSize: 13, marginTop: 4 }}>São {streak} {streak === 1 ? 'dia seguido' : 'dias seguidos'} de treino.</Text> : null}
          </View>
          <MetricRow items={[
            { value: String(Math.max(1, Math.round(stats.duration / 60))), unit: 'min', label: 'Tempo' },
            { value: String(stats.calories), unit: 'kcal', label: 'Calorias' },
            { value: String(done), label: 'Séries' },
          ]} />
        </Animated.View>
      </ScrollView>

      <View style={{ paddingHorizontal: Spacing.five, gap: Spacing.three }}>
        <Button size="lg" icon={Camera} title="Compartilhar na comunidade" onPress={() => router.push({ pathname: '/community/post', params: {
          workout: JSON.stringify({ title: workoutTitle(day), minutes: Math.max(1, Math.round(stats.duration / 60)), kcal: stats.calories, sets: done }),
        } })} />
        <Button size="lg" variant="outline" title="Ver histórico" onPress={() => router.replace('/workout/history')} />
        <Button size="lg" variant="soft" title="Concluir" onPress={() => router.dismissTo('/')} />
      </View>
      <Confetti />
    </View>
  );
}
