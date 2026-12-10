import { AppAlert, AppActionSheet } from '@/lib/feedback';
import { QueryError, Button, Chip, Dialog, IconButton, Input, MoreButton, Page, PageSkeleton, Row, Text } from '@/components/ui';
import { coverFor, Hero, MetricRow, PlanRow } from '@/components/cinematic';
import { useColors } from '@/providers/theme';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, ClipboardList, Clock, Dumbbell, Pencil, Play, Plus, Zap } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { ExerciseFormSheet } from '@/components/exercise-form-sheet';
import { ExerciseThumbnailImage } from '@/components/exercise-thumbnail';
import { BackBar, Group, GroupRow, GroupTitle, SCREEN_COLUMN } from '@/components/grouped';
import { Spacing } from '@/constants/theme';
import { useRenameWorkout, useWorkoutPlan } from '@/hooks/queries';
import { useExercisePicker } from '@/hooks/use-exercise-picker';
import { api, errorMessage } from '@/lib/api';
import {
  DAY_LABELS,
  exerciseLine,
  formatDayMonth,
  isSameDay,
  sortedDays,
  WEEKDAY_SHORT,
  workoutMinutes,
  workoutTitle,
} from '@/lib/workout';
import type { Exercise, WorkoutDay } from '@/types/api';
import { muscleLabel } from '@/lib/exercise-library';

const DAY_INDEX: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

/** Date of this week's occurrence of a plan day (to tell which chip is "Hoje"). */
function isToday(day: WorkoutDay) {
  const now = new Date();
  const target = new Date(now);
  target.setDate(now.getDate() + (DAY_INDEX[day.day_of_week] - now.getDay()));
  return isSameDay(target, now);
}

/** "Seg · Peito" — or "Hoje · Peito" for today's workout. */
const dayChipLabel = (day: WorkoutDay) => `${isToday(day) ? 'Hoje' : WEEKDAY_SHORT[DAY_INDEX[day.day_of_week]] ?? ''} · ${workoutTitle(day)}`;

export default function WorkoutPlanScreen() {
  const Colors = useColors();
  const queryClient = useQueryClient();
  const { id, day: initialDay } = useLocalSearchParams<{ id: string; day?: string }>();
  const { data: plan, isLoading, refetch, isRefetching, error } = useWorkoutPlan(id);
  const picker = useExercisePicker(id, 'plan');
  const [activeDayId, setActiveDayId] = useState<string | null>(initialDay ?? null);
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [renaming, setRenaming] = useState<RenameTarget | null>(null);

  if (isLoading) return <PageSkeleton title="Plano" back tab={false} />;
  if (error) return <QueryError title="Plano" back error={error} onRetry={refetch} />;
  if (!plan) {
    return (
      <Page tab={false} topBar={<BackBar />} contentStyle={SCREEN_COLUMN}>
        <Group>
          <GroupRow icon={Dumbbell} title="Plano não encontrado" />
        </Group>
      </Page>
    );
  }

  const days = sortedDays(plan);
  // Open on today's workout when the plan has one.
  const activeDay = days.find((d) => d.id === (picker.addition?.dayId ?? activeDayId)) ?? days.find(isToday) ?? days[0];
  const addition = picker.addition?.dayId === activeDay?.id ? picker.addition : null;
  const reload = () => queryClient.invalidateQueries({ queryKey: ['workout', id] });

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
        (i) => (i === 0 ? setEditing(ex) : i === 1 ? remove(ex) : undefined),
      );
    } else {
      AppAlert.alert(ex.name, undefined, [
        { text: 'Editar', onPress: () => setEditing(ex) },
        { text: 'Remover', style: 'destructive', onPress: () => remove(ex) },
        { text: 'Cancelar', style: 'cancel' },
      ]);
    }
  };

  const sets = activeDay ? activeDay.exercises.reduce((sum, ex) => sum + ex.sets, 0) : 0;
  const minutes = activeDay ? workoutMinutes(activeDay) : 0;
  const groups = activeDay?.muscle_groups?.map(muscleLabel).filter(Boolean) ?? [];
  const today = activeDay ? isToday(activeDay) : false;

  return (
    <Page
      tab={false}
      topBar={<BackBar><IconButton icon={Pencil} label="Renomear plano" onPress={() => setRenaming({ kind: 'plan', id: plan.id, name: plan.name })} /></BackBar>}
      hero={activeDay ? <Hero cover={coverFor(activeDay)} badge={today ? 'Treino de hoje' : DAY_LABELS[activeDay.day_of_week]} live={today} /> : <Hero icon={Dumbbell} />}
      refreshing={isRefetching}
      onRefresh={refetch}
      contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.four }}
      footer={
        activeDay?.exercises.length ? (
          <Button size="lg" icon={Play} title="Iniciar treino" onPress={() => router.push(`/workout/${plan.id}/play/${activeDay.id}`)} />
        ) : undefined
      }>
      {activeDay ? (
        <>
          <Pressable onPress={() => setRenaming({ kind: 'day', id: activeDay.id, name: workoutTitle(activeDay) })} accessibilityRole="button"
            accessibilityHint="Renomear treino" style={({ pressed }) => ({ gap: 4, opacity: pressed ? 0.7 : 1 })}>
            <Text accessibilityRole="header" font="display" style={{ fontSize: 40, lineHeight: 46, fontWeight: '700', textTransform: 'uppercase' }} numberOfLines={2} adjustsFontSizeToFit>
              {workoutTitle(activeDay)}
            </Text>
            <Text font="display" color={Colors.volt} style={{ fontSize: 19, lineHeight: 24, fontWeight: '500' }}>
              {capitalize(activeDay.focus ?? DAY_LABELS[activeDay.day_of_week] ?? 'Treino')}
            </Text>
          </Pressable>
          <Row style={{ gap: Spacing.four }}>
            <Row style={{ gap: 6 }}><Clock size={14} color={Colors.inkBody} /><Text style={{ fontSize: 12 }} color={Colors.inkBody}>{minutes} min</Text></Row>
            <Row style={{ gap: 6 }}><Zap size={14} color={Colors.inkBody} /><Text style={{ fontSize: 12 }} color={Colors.inkBody}>{activeDay.exercises.length} exercícios</Text></Row>
          </Row>
          {groups.length > 0 && (
            <Text style={{ fontSize: 13, lineHeight: 21 }} color={Colors.inkBody}>
              Foco em {groups.join(', ').toLowerCase()}. Controle a descida e respeite o descanso entre as séries.
            </Text>
          )}

          {days.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two }}>
              {days.map((d) => (
                <Chip key={d.id} label={dayChipLabel(d)} selected={d.id === activeDay?.id} onPress={() => setActiveDayId(d.id)} />
              ))}
            </ScrollView>
          )}

          <MetricRow items={[
            { value: String(activeDay.exercises.length), label: 'Exercícios' },
            { value: String(sets), label: 'Séries' },
            { value: String(minutes), unit: 'min', label: 'Duração' },
          ]} />

          <View style={{ gap: Spacing.three }}>
            <GroupTitle title="Exercícios" />
            {activeDay.exercises.length === 0 && (
              <Group><GroupRow icon={CalendarDays} title="Nenhum exercício neste dia" /></Group>
            )}
            {activeDay.exercises.map((ex, index) => (
              <View key={ex.id} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <PlanRow title={`${index + 1}. ${ex.name}`} subtitle={[exerciseLine(ex), ex.notes].filter(Boolean).join(' · ')}
                    thumb={<ExerciseThumbnailImage url={ex.animation_url} size={68} />}
                    chevron={false}
                    onPress={ex.exercise_library_id ? () => router.push({ pathname: '/exercises/[id]', params: { id: ex.exercise_library_id! } }) : undefined} />
                </View>
                <MoreButton size="sm" onPress={() => exerciseMenu(ex)} />
              </View>
            ))}
            <Button variant="outline" icon={Plus} title="Adicionar exercício" onPress={() => picker.open(activeDay.id)} />
          </View>

          <Group title="Plano">
            <GroupRow icon={ClipboardList} title={plan.name} caption={`${days.length === 1 ? '1 treino por semana' : `${days.length} treinos por semana`} · desde ${formatDayMonth(plan.created_at)}`}
              onPress={() => setRenaming({ kind: 'plan', id: plan.id, name: plan.name })} />
          </Group>
        </>
      ) : (
        <Group>
          <GroupRow icon={Dumbbell} title="Este plano ainda não tem treinos" />
        </Group>
      )}

      {renaming && <RenameDialog target={renaming} onClose={() => setRenaming(null)} />}
      {(editing || addition) && activeDay && (
        <ExerciseFormSheet
          key={editing?.id ?? addition?.entry?.id ?? 'custom'}
          dayId={activeDay.id}
          exercise={editing}
          libraryExercise={addition?.entry}
          onClose={() => {
            if (addition) {
              setActiveDayId(addition.dayId);
              picker.clear();
            }
            setEditing(null);
          }}
          onSaved={reload}
        />
      )}
    </Page>
  );
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

type RenameTarget = { kind: 'plan' | 'day'; id: string; name: string };

/** Renames the plan or the selected workout ("Treino A – Peito e Tríceps"). */
function RenameDialog({ target, onClose }: { target: RenameTarget; onClose: () => void }) {
  const rename = useRenameWorkout();
  const [name, setName] = useState(target.name);
  const trimmed = name.trim();
  const save = async () => {
    if (!trimmed || rename.isPending) return;
    if (trimmed === target.name) { onClose(); return; }
    try {
      await rename.mutateAsync({ kind: target.kind, id: target.id, name: trimmed });
      onClose();
    } catch (e) {
      AppAlert.alert('Não foi possível renomear.', errorMessage(e));
    }
  };
  return (
    <Dialog visible onClose={onClose} title={target.kind === 'plan' ? 'Renomear plano' : 'Renomear treino'}>
      <Input label="Nome" value={name} onChangeText={setName} maxLength={80} autoFocus
        returnKeyType="done" onSubmitEditing={save} />
      <Row style={{ gap: Spacing.three }}>
        <Button title="Salvar" onPress={save} disabled={!trimmed} loading={rename.isPending} style={{ flex: 1 }} />
      </Row>
    </Dialog>
  );
}
