import { useQueries } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Check, Lightbulb, Play, Timer } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import { KeyboardDoneBar, Stepper } from '@/components/stepper';
import { Badge, Button, Dialog, IconButton, LinkText, ProgressBar, Row, Text, type DialogHandle } from '@/components/ui';
import { ExerciseGuide } from '@/components/exercise-guide';
import { displayFontFor, Radius, Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { useExerciseLibrary } from '@/hooks/queries';
import { useColors } from '@/providers/theme';
import { repsLabel } from '@/lib/workout';
import type { Exercise } from '@/types/api';

export type SetEntry = { weight: string; reps: string; done: boolean };

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (s: number) =>
  s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;

/** First number of a rep target ("8-12" → "8", "12" → "12"); empty when it isn't numeric ("até a falha"). */
const targetReps = (reps: string | undefined) => {
  const n = parseInt(reps ?? '', 10);
  return Number.isFinite(n) && n > 0 ? String(n) : '';
};

/** Untouched set grid of an exercise; the reps start at the plan's target. */
export const defaultSets = (ex: Exercise): SetEntry[] =>
  Array.from({ length: ex.sets }, () => ({ weight: '', reps: targetReps(ex.reps), done: false }));

/** kg × reps of the finished sets (empty weight = bodyweight = 0). */
export const volumeOf = (sets: SetEntry[]) =>
  sets.reduce((sum, s) => {
    if (!s.done) return sum;
    const weight = parseFloat(s.weight.replace(',', '.'));
    const reps = parseInt(s.reps, 10);
    return sum + (Number.isFinite(weight) ? weight : 0) * (Number.isFinite(reps) ? reps : 0);
  }, 0);

/** Countdown card with ±15 s and skip. Pinned by the caller so it never scrolls away. */
export function RestCard({ restLeft, restTotal, onAdjust, onSkip }: {
  restLeft: number;
  restTotal: number;
  onAdjust: (delta: number) => void;
  onSkip: () => void;
}) {
  const Colors = useColors();
  const pill = { flex: 0, width: 56, borderRadius: Radius.full } as const;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ gap: Spacing.three, padding: 14, borderRadius: Radius.md, borderCurve: 'continuous', borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: Colors.surfaceSunken }}>
      <Row style={{ gap: Spacing.three }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 4, borderColor: Colors.volt, alignItems: 'center', justifyContent: 'center' }}>
          <Timer size={16} color={Colors.volt} strokeWidth={2.4} />
        </View>
        <View style={{ flex: 1 }}>
          <Text muted style={{ fontSize: 10, lineHeight: 13, fontWeight: '600', letterSpacing: 1.5 }}>DESCANSO</Text>
          <Text font="display" accessibilityLabel={`Descanso, faltam ${restLeft} segundos`}
            style={{ fontSize: 30, lineHeight: 36, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {clock(restLeft)}
          </Text>
        </View>
        <Button variant="soft" size="sm" title="−15" accessibilityLabel="Menos 15 segundos" onPress={() => onAdjust(-15)} style={pill} />
        <Button variant="soft" size="sm" title="+15" accessibilityLabel="Mais 15 segundos" onPress={() => onAdjust(15)} style={pill} />
        <Button size="sm" title="Pular" onPress={onSkip} />
      </Row>
      <ProgressBar value={restTotal ? (restLeft / restTotal) * 100 : 0} thin />
    </View>
  );
}

/**
 * The card that rises when an exercise is tapped. Before the workout starts it previews the planned sets
 * (and can start the workout); once started it logs sets with steppers and lets finished sets be corrected.
 */
export function SetsSheet({
  exercise,
  sets,
  started,
  editing,
  saving,
  starting,
  restLeft,
  restTotal,
  onChange,
  onEdit,
  onCompleteSet,
  onSaveEdit,
  onStart,
  onAdjustRest,
  onSkipRest,
  onClose,
}: {
  exercise: Exercise;
  sets: SetEntry[];
  started: boolean;
  editing: number | null;
  saving: boolean;
  starting: boolean;
  restLeft: number;
  restTotal: number;
  onChange: (setIndex: number, patch: Partial<SetEntry>) => void;
  onEdit: (setIndex: number | null) => void;
  onCompleteSet: () => void;
  onSaveEdit: () => void;
  onStart: () => void;
  onAdjustRest: (delta: number) => void;
  onSkipRest: () => void;
  onClose: () => void;
}) {
  const Colors = useColors();
  const sheet = useRef<DialogHandle>(null);
  const current = sets.findIndex((s) => !s.done);
  const exerciseDone = current === -1;
  const editingSet = started && editing !== null && sets[editing]?.done ? editing : null;
  /** The set whose numbers are on the steppers: the one being corrected, or the next one to do. */
  const focusIdx = !started ? -1 : editingSet ?? (exerciseDone ? -1 : current);
  const doneCount = sets.filter((s) => s.done).length;
  // "Como fazer" from the library, collapsed so the sets stay in view.
  const library = useExerciseLibrary();
  const guide = exercise.exercise_library_id ? library.data?.find((ex) => ex.id === exercise.exercise_library_id) : undefined;
  const [guideOpen, setGuideOpen] = useState(false);

  const primary = !started
    ? { title: 'Iniciar Treino', onPress: onStart, loading: starting }
    : editingSet !== null
      ? { title: `Salvar Série ${editingSet + 1}`, onPress: onSaveEdit, loading: saving }
      : !exerciseDone
        ? { title: `Concluir Série ${current + 1}`, onPress: onCompleteSet, loading: saving }
        : { title: 'Voltar à Lista', onPress: () => sheet.current?.dismiss(), loading: false };

  const description = [
    `${exercise.sets} séries · ${repsLabel(exercise.reps)} reps`,
    exercise.rest_seconds ? `descanso ${exercise.rest_seconds} s` : null,
  ].filter(Boolean).join(' · ');

  return (
    <Dialog
      ref={sheet}
      sheet
      sheetSize="registration"
      visible
      onClose={onClose}
      title={exercise.name}
      description={description}
      footer={
        <View style={{ gap: Spacing.three }}>
          {started && restLeft > 0 && <RestCard restLeft={restLeft} restTotal={restTotal} onAdjust={onAdjustRest} onSkip={onSkipRest} />}
          <Button size="lg" title={primary.title} onPress={primary.onPress} loading={primary.loading} disabled={saving || starting} />
        </View>
      }>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row style={{ gap: Spacing.two, flex: 1 }}>
          {exercise.muscle_group ? <Badge label={exercise.muscle_group} tone="chip" /> : null}
          {started && <Badge label={`${doneCount}/${sets.length} séries`} tone={exerciseDone ? 'soft' : 'chip'} />}
        </Row>
        {exercise.video_url ? (
          <IconButton icon={Play} variant="surface" size="lg" label="Ver vídeo do exercício" onPress={() => WebBrowser.openBrowserAsync(exercise.video_url!)} />
        ) : null}
      </Row>

      <View style={{ gap: Spacing.two }}>
        {sets.map((s, i) => {
          if (i === focusIdx) {
            const correcting = editingSet === i;
            return (
              <View key={i} style={{ gap: Spacing.three, padding: Spacing.four, borderRadius: Radius.md, borderCurve: 'continuous', borderWidth: 1.5, borderColor: Colors.volt, backgroundColor: Colors.surfaceSunken }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text font="display" style={{ fontSize: 17, lineHeight: 22, fontWeight: '600', textTransform: 'uppercase' }} color={Colors.volt}>{correcting ? `Corrigindo série ${i + 1}` : `Série ${i + 1} de ${sets.length}`}</Text>
                  {correcting && <LinkText title="Cancelar" onPress={() => onEdit(null)} />}
                </Row>
                <Stepper size="lg" label="Carga" suffix="kg" decimal step={2.5} value={s.weight} onChange={(weight) => onChange(i, { weight })} />
                <Stepper size="lg" label="Repetições" value={s.reps} onChange={(reps) => onChange(i, { reps })} />
              </View>
            );
          }
          const canEdit = started && s.done && !saving;
          return (
            <Pressable
              key={i}
              disabled={!canEdit}
              onPress={() => onEdit(i)}
              accessibilityRole={canEdit ? 'button' : undefined}
              accessibilityLabel={s.done ? `Série ${i + 1}: ${s.weight || 0} quilos por ${s.reps} repetições. Toque para corrigir` : `Série ${i + 1}, pendente`}
              style={({ pressed }) => ({
                minHeight: 48,
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.three,
                paddingHorizontal: Spacing.three,
                borderRadius: Radius.sm + 4,
                borderWidth: s.done ? 0 : 1,
                borderColor: Colors.line,
                backgroundColor: pressed ? Colors.surfaceChip : s.done ? Colors.voltSoft : Colors.surface,
              })}>
              <Text font="display" style={{ width: 24, fontSize: 17, fontWeight: '600', color: s.done ? Colors.ink : Colors.inkMuted }}>{i + 1}</Text>
              <Text font={s.done ? 'display' : 'text'} style={{ flex: 1, fontSize: s.done ? 17 : 15, fontWeight: '500', fontVariant: ['tabular-nums'] }} muted={!s.done}>
                {s.done ? `${s.weight || 0} kg × ${s.reps}` : started ? 'Pendente' : `${repsLabel(exercise.reps)} reps`}
              </Text>
              {s.done ? <Check size={20} strokeWidth={3} color={Colors.voltInk} /> : null}
            </Pressable>
          );
        })}
      </View>

      {exercise.notes ? <Text variant="caption" style={{ fontSize: 12 }}>Observações: {exercise.notes}</Text> : null}
      {guide && (
        <View style={{ gap: Spacing.four }}>
          <LinkText title={guideOpen ? 'Ocultar como fazer' : 'Ver como fazer'} onPress={() => setGuideOpen(!guideOpen)} />
          {guideOpen && <ExerciseGuide exercise={guide} compact />}
        </View>
      )}
      <KeyboardDoneBar />
    </Dialog>
  );
}

export type PreviousSet = { reps: number; weight_kg: number | null };

/** "Anterior": the sets of each exercise's last session, keyed by plan exercise id then set number. */
export function usePreviousSets(exercises: Exercise[]) {
  const results = useQueries({
    queries: exercises.map((ex) => ({
      queryKey: ['exercise-last-sets', ex.exercise_library_id],
      enabled: !!ex.exercise_library_id,
      staleTime: 5 * 60_000,
      retry: false,
      queryFn: async () => {
        const page = await api<{ sessions: { sets: { set_number: number; reps: number; weight_kg: number | null }[] }[] }>(`/exercises/library/${ex.exercise_library_id}/history?page=1`);
        const last = page.sessions.find((s) => s.sets.length);
        return Object.fromEntries((last?.sets ?? []).map((s) => [s.set_number, { reps: s.reps, weight_kg: s.weight_kg }])) as Record<number, PreviousSet>;
      },
    })),
  });
  const map: Record<string, Record<number, PreviousSet>> = {};
  exercises.forEach((ex, i) => { if (results[i]?.data) map[ex.id] = results[i].data!; });
  return map;
}

export const previousLabel = (p?: PreviousSet) =>
  !p ? '—' : p.weight_kg && p.weight_kg > 0 ? `${p.weight_kg.toLocaleString('pt-BR')} × ${p.reps}` : `${p.reps} reps`;

/**
 * Sets of an expanded exercise card (iPhone player): SÉRIE · ANTERIOR · KG · REPS · ✓. The next set has an amber
 * outline, done sets are filled; tapping a done set opens it for correction.
 */
export function InlineSets({ exercise, sets, previous, started, editing, saving, onChange, onEdit, onCompleteSet, onSaveEdit }: {
  exercise: Exercise;
  sets: SetEntry[];
  previous?: Record<number, PreviousSet>;
  started: boolean;
  editing: number | null;
  saving: boolean;
  onChange: (setIndex: number, patch: Partial<SetEntry>) => void;
  onEdit: (setIndex: number | null) => void;
  onCompleteSet: () => void;
  onSaveEdit: () => void;
}) {
  const Colors = useColors();
  const next = sets.findIndex((s) => !s.done);
  const field = { height: 40, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: Colors.surface, color: Colors.ink, textAlign: 'center' as const, fontSize: 17, fontFamily: displayFontFor(500), padding: 0 };
  const head = { fontSize: 10, lineHeight: 13, fontWeight: '600' as const, letterSpacing: 1.5 };
  const fallback = previous ? previous[Math.max(...Object.keys(previous).map(Number))] : undefined;
  return (
    <View style={{ gap: Spacing.two }}>
      {exercise.animation_url ? (
        <View style={{ height: 220, borderRadius: Radius.sm + 4, overflow: 'hidden', backgroundColor: '#fff' }}>
          <Image source={exercise.animation_url} contentFit="contain" style={{ width: '100%', height: '100%' }} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: 4 }}>
        <Text muted style={[head, { width: 36 }]}>SÉRIE</Text>
        <Text muted style={[head, { flex: 1 }]}>ANTERIOR</Text>
        <Text muted style={[head, { width: 70, textAlign: 'center' }]}>KG</Text>
        <Text muted style={[head, { width: 56, textAlign: 'center' }]}>REPS</Text>
        <View style={{ width: 50 }} />
      </View>
      {sets.map((s, i) => {
        const isNext = started && i === next;
        const isEditing = editing === i;
        const locked = s.done && !isEditing;
        const prev = previous?.[i + 1] ?? fallback;
        return (
          <Pressable key={i} disabled={!locked} onPress={() => onEdit(i)} accessibilityHint={locked ? 'Toque para corrigir' : undefined}
            style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 3, paddingHorizontal: 4, borderRadius: Radius.md - 4, backgroundColor: locked ? `${Colors.voltSoft}99` : 'transparent' }}>
            <Text font="display" style={{ width: 36, fontSize: 17, fontWeight: '600' }} color={isNext ? Colors.volt : Colors.ink}>{i + 1}</Text>
            <Text muted style={{ flex: 1, fontSize: 13 }} numberOfLines={1}>{previousLabel(prev)}</Text>
            <TextInput value={s.weight} onChangeText={(weight) => onChange(i, { weight })} editable={!locked} keyboardType="decimal-pad" placeholder="—"
              placeholderTextColor={Colors.inkMuted} selectionColor={Colors.volt} accessibilityLabel={`Carga da série ${i + 1}, em quilos`} style={[field, { width: 70 }]} />
            <TextInput value={s.reps} onChangeText={(reps) => onChange(i, { reps })} editable={!locked} keyboardType="number-pad" placeholder="0"
              placeholderTextColor={Colors.inkMuted} selectionColor={Colors.volt} accessibilityLabel={`Repetições da série ${i + 1}`} style={[field, { width: 56 }]} />
            <Pressable
              disabled={saving || !started || (!isEditing && !s.done && !isNext)}
              onPress={() => (isEditing ? onSaveEdit() : s.done ? onEdit(i) : onCompleteSet())}
              accessibilityRole="button"
              accessibilityLabel={isEditing ? `Salvar série ${i + 1}` : s.done ? `Série ${i + 1} concluída` : `Concluir série ${i + 1}`}
              style={{ width: 50, height: 40, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center',
                backgroundColor: s.done || isEditing ? Colors.volt : Colors.surface,
                borderWidth: s.done || isEditing ? 0 : isNext ? 1.5 : 1, borderColor: isNext ? Colors.volt : Colors.lineStrong }}>
              {isEditing ? <Text style={{ fontSize: 12, fontWeight: '600' }} color={Colors.onVolt}>Salvar</Text>
                : <Check size={16} strokeWidth={3.4} color={s.done ? Colors.onVolt : isNext ? Colors.volt : Colors.inkMuted} />}
            </Pressable>
          </Pressable>
        );
      })}
      {exercise.notes ? (
        <Row style={{ alignItems: 'flex-start', gap: 8, paddingTop: 2 }}>
          <Lightbulb size={14} color={Colors.volt} />
          <Text style={{ flex: 1, fontSize: 12 }} color={Colors.inkBody}>{exercise.notes}</Text>
        </Row>
      ) : null}
    </View>
  );
}
