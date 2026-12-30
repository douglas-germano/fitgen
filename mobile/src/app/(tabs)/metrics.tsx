import { AppAlert } from '@/lib/feedback';
import {
  QueryError,
  Button,
  Dialog,
  HeaderButton,
  Input,
  Page,
  PageSkeleton,
  Row,
  Text,
  TopBar,
  type DialogHandle,
  LargeTitle,
} from '@/components/ui';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Bolt, Camera, ChevronDown, ChevronUp, Dumbbell, Flame, Flower2, Footprints, History, Moon, PersonStanding, Plus, Target, TrendingUp, User, Wind, type LucideIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { BUBBLE_CLEARANCE, OttoBubble } from '@/components/action-menu';

import { BodyMetricRow, METRIC_KEYS, orderedHistory, type Metric } from '@/components/body-metrics';
import { Group, GroupRow, HeaderCard } from '@/components/grouped';
import { useDayDashboard } from '@/components/dashboard-sections';
import { HairlineProgress, LightTitle, PhotoAction, PhotoStory, PlainList, PlainRow, SectionTitle, WeekStrip } from '@/components/editorial';
import { Columns } from '@/components/columns';
import { Radius, Spacing } from '@/constants/theme';
import { useLogMetrics, useMetricHistory, useRecentRecords, useWorkoutHistory } from '@/hooks/queries';
import { useDeleteMetric, useMetricEntries, useProgressPhotos, useUpdateMetric, type MetricEntryRow } from '@/hooks/progress';
import { errorMessage } from '@/lib/api';
import { decimal } from '@/lib/forms';
import { countsAsWorkout, formatDayMonth, formatDecimal, formatInt, weekCells } from '@/lib/workout';
import { SESSIONS, type SessionId } from '@/lib/sessions';
import { useColors } from '@/providers/theme';
import type { HistoryPoint } from '@/types/api';

type Sheet = { mode: 'new' } | { mode: 'edit'; entry: MetricEntryRow };

/**
 * "Progresso": weekly report, a list of body measurements (each opens an Apple Health–style page in
 * `progress/[metric]`), the weight goal, photos, training, indicators and records.
 */
export default function MetricsScreen() {
  const day = useDayDashboard();
  const { profile } = day;
  const weight = useMetricHistory('weight');
  const fat = useMetricHistory('fat');
  const muscle = useMetricHistory('muscle');
  const waist = useMetricHistory('waist');
  const entries = useMetricEntries();
  const [sheet, setSheet] = useState<Sheet | null>(null);

  if (weight.isLoading || profile.isLoading || day.isLoading) return <PageSkeleton title="Progresso" />;
  const error = profile.error ?? day.error ?? weight.error;
  if (error) return <QueryError title="Progresso" tab error={error} onRetry={() => { day.refetch(); weight.refetch(); }} />;

  const histories: Record<Metric, HistoryPoint[]> = {
    weight: orderedHistory(weight.data),
    fat: orderedHistory(fat.data),
    muscle: orderedHistory(muscle.data),
    waist: orderedHistory(waist.data),
  };
  const currentWeight = histories.weight.at(-1)?.value ?? profile.data?.current_weight_kg ?? undefined;
  const refresh = () => { weight.refetch(); fat.refetch(); muscle.refetch(); waist.refetch(); entries.refetch(); day.refetch(); };

  return (
    <View style={{ flex: 1 }}>
    <Page
      tab
      spread
      topBar={<TopBar action={<HeaderButton icon={Plus} label="Registrar medidas" onPress={() => setSheet({ mode: 'new' })} />} />}
      contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: 40, paddingBottom: BUBBLE_CLEARANCE }}
      refreshing={weight.isRefetching || day.isRefetching}
      onRefresh={refresh}>
      <LargeTitle title="Progresso" inBar />
      <Columns gap={40} left={<>
      <WeekSection day={day} />
      <MonthMovement />
      <PhotosGroup />
      </>} right={<>
      <Group title="Seu corpo">
        {METRIC_KEYS.map((key) => (
          <BodyMetricRow key={key} metric={key} points={histories[key]} fallback={key === 'weight' ? currentWeight : undefined}
            loading={key !== 'weight' && { fat, muscle, waist }[key].isLoading} />
        ))}
      </Group>
      <MeasureHistory entries={entries.data ?? []} onEdit={(entry) => setSheet({ mode: 'edit', entry })} />
      <GoalCard start={histories.weight[0]?.value ?? currentWeight} current={currentWeight} target={profile.data?.target_weight_kg ?? undefined} />
      <IndicatorsGroup weight={currentWeight} heightCm={profile.data?.height_cm ?? undefined} bmr={profile.data?.bmr} tdee={profile.data?.tdee} />
      </>} />

      {sheet && <MetricsSheet sheet={sheet} latestWeight={currentWeight} onClose={() => setSheet(null)} />}
    </Page>
    <OttoBubble />
    </View>
  );
}

/** "Seu objetivo": how far the goal is, in plain words, and a thin line from the first record to it. */
function GoalCard({ start, current, target }: { start?: number; current?: number; target?: number }) {
  if (target === undefined || current === undefined || start === undefined) {
    return (
      <Group>
        <GroupRow icon={Target} title={target === undefined ? 'Defina um objetivo, se quiser' : 'Acompanhe seu peso'}
          caption={target === undefined ? 'No seu perfil, se quiser acompanhar o caminho' : 'Um registro por semana já mostra o caminho'}
          onPress={target === undefined ? () => router.push('/profile-edit') : undefined} />
      </Group>
    );
  }
  const total = Math.abs(start - target);
  const done = total > 0 ? Math.min(Math.max((start - current) / (start - target), 0), 1) : 1;
  const left = Math.abs(current - target);
  return (
    <View style={{ gap: Spacing.four }}>
      <SectionTitle title="Seu objetivo" />
      <View style={{ gap: Spacing.one }}>
        <LightTitle size={28}>{left < 0.1 ? 'Você chegou lá' : `Faltam ${formatDecimal(left)} kg`}</LightTitle>
        <Text muted style={{ fontSize: 14, lineHeight: 20 }}>{left < 0.1 ? 'Agora é manter, no seu ritmo' : `para chegar aos ${formatDecimal(target)} kg`}</Text>
      </View>
      <HairlineProgress value={done} />
      <Row style={{ justifyContent: 'space-between' }}>
        <Text muted style={{ fontSize: 13 }}>Início {formatDecimal(start)} kg</Text>
        <Text muted style={{ fontSize: 13 }}>Objetivo {formatDecimal(target)} kg</Text>
      </Row>
    </View>
  );
}

/** "Fotos de progresso": the latest three, or a call to take the first one. */
function PhotosGroup() {
  const Colors = useColors();
  const photos = useProgressPhotos();
  const list = photos.data ?? [];
  const latest = list.slice(0, 3);
  const open = () => router.push('/progress-photos');
  if (!photos.isLoading && !latest.length) {
    return <PhotoStory cover="progresso" over="Só você vê" title="Seu caminho em fotos" meta="Uma foto por mês já conta a história" titleSize={26} style={{ height: 300 }} onPress={open} />;
  }
  return (
    <HeaderCard title="Fotos de progresso" value={list.length ? `${list.length} ${list.length === 1 ? 'foto' : 'fotos'}` : null} onPress={open}>
      <View style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.four }}>
        {latest.length === 0 ? (
          <Pressable onPress={open} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
            <Camera size={22} color={Colors.ink} strokeWidth={1.4} />
            <Text muted style={{ flex: 1 }}>Guarde fotos do seu caminho. Só você vê.</Text>
          </Pressable>
        ) : (
          <Pressable onPress={open} accessibilityRole="button" accessibilityLabel="Abrir fotos de progresso" style={{ flexDirection: 'row', gap: Spacing.two }}>
            {[0, 1, 2].map((i) => latest[i] ? (
              <Image key={latest[i].id} source={latest[i].url ?? undefined} contentFit="cover"
                style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: Radius.lg, borderCurve: 'continuous', backgroundColor: Colors.surfaceChip }} />
            ) : <View key={i} style={{ flex: 1, aspectRatio: 3 / 4 }} />)}
          </Pressable>
        )}
      </View>
    </HeaderCard>
  );
}

type MoveKind = 'treino' | 'yoga' | 'pilates' | 'meditacao' | 'pausa' | 'arlivre';
const MOVE_KINDS: { key: MoveKind; icon: LucideIcon; one: string; many: string }[] = [
  { key: 'treino', icon: Dumbbell, one: 'treino', many: 'treinos' },
  { key: 'yoga', icon: Flower2, one: 'aula de yoga', many: 'aulas de yoga' },
  { key: 'pilates', icon: PersonStanding, one: 'aula de pilates', many: 'aulas de pilates' },
  { key: 'meditacao', icon: Moon, one: 'meditação', many: 'meditações' },
  { key: 'pausa', icon: Wind, one: 'pausa curta', many: 'pausas curtas' },
  { key: 'arlivre', icon: Footprints, one: 'atividade ao ar livre', many: 'atividades ao ar livre' },
];
const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const kindOf = (s: { outdoor_type?: unknown; practice_key?: SessionId }): MoveKind =>
  s.outdoor_type ? 'arlivre' : s.practice_key ? (SESSIONS[s.practice_key]?.kind ?? 'pausa') : 'treino';

/** "3 h 20 min", "45 min". */
function duration(seconds: number) {
  const min = Math.round(seconds / 60);
  return min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
}

/**
 * "Seu movimento em dezembro": every kind of practice counts the same (workouts, yoga, pilates, meditation,
 * short breaks, outdoors), then the latest strength marks for whoever lifts.
 */
function MonthMovement() {
  const history = useWorkoutHistory();
  const records = useRecentRecords();
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const month = (history.data ?? []).filter((s) => countsAsWorkout(s) && new Date(s.started_at) >= start);
  const rows = MOVE_KINDS.map((k) => {
    const list = month.filter((s) => kindOf(s) === k.key);
    return { ...k, count: list.length, seconds: list.reduce((sum, s) => sum + s.duration_seconds, 0) };
  }).filter((k) => k.count > 0);
  const marks = (records.data ?? []).slice(0, 3);
  return (
    <View style={{ gap: Spacing.two }}>
      <SectionTitle title={`Seu movimento em ${MONTH_NAMES[now.getMonth()]}`} />
      <PlainList>
        {history.isLoading ? <PlainRow title="Carregando…" /> : null}
        {!history.isLoading && rows.length === 0 ? (
          <PlainRow icon={Footprints} title="Nada registrado neste mês" caption="Treinos, yoga, pilates, meditação e caminhadas aparecem aqui" />
        ) : null}
        {rows.map((k) => (
          <PlainRow key={k.key} icon={k.icon} title={`${k.count} ${k.count === 1 ? k.one : k.many}`} value={duration(k.seconds)} />
        ))}
      </PlainList>
      {marks.length ? (
        <View style={{ gap: Spacing.two, marginTop: Spacing.five }}>
          <SectionTitle title="Suas marcas" />
          <PlainList>
            {marks.map((r) => (
              <PlainRow key={r.exercise_library_id} icon={TrendingUp} title={r.name}
                caption={r.previous_kg > 0 ? `Antes ${formatDecimal(r.previous_kg)} kg` : 'Sua primeira marca'} value={`${formatDecimal(r.weight_kg)} kg`} />
            ))}
          </PlainList>
        </View>
      ) : null}
    </View>
  );
}


/**
 * "Para quem gosta de números": BMI, basal metabolism and daily expenditure, at the end of the page and
 * without judging labels. The health app link lives in Perfil.
 */
function IndicatorsGroup({ weight, heightCm, bmr, tdee }: { weight?: number; heightCm?: number; bmr?: number; tdee?: number }) {
  const bmi = weight !== undefined && heightCm ? weight / (heightCm / 100) ** 2 : undefined;
  return (
    <Group title="Para quem gosta de números">
      <GroupRow icon={User} title="IMC" caption="Uma referência geral, não diz tudo sobre você" value={bmi !== undefined ? formatDecimal(bmi) : '—'} />
      <GroupRow icon={Flame} title="Energia em repouso" caption="O que o corpo gasta só para funcionar" value={bmr ? `${formatInt(bmr)} kcal` : '—'} />
      <GroupRow icon={Bolt} title="Energia no dia" caption="Somando a sua rotina" value={tdee ? `${formatInt(tdee)} kcal` : '—'} />
    </Group>
  );
}

/** "Histórico de medidas": one line that opens every record in place, each one editable. */
function MeasureHistory({ entries, onEdit }: { entries: MetricEntryRow[]; onEdit: (entry: MetricEntryRow) => void }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  if (!entries.length) return null;
  const details = (e: MetricEntryRow) => [
    e.body_fat_percentage != null ? `Gordura ${formatDecimal(e.body_fat_percentage)}%` : null,
    e.muscle_mass_kg != null ? `Músculo ${formatDecimal(e.muscle_mass_kg)} kg` : null,
    e.waist_cm != null ? `Cintura ${formatDecimal(e.waist_cm)} cm` : null,
    e.notes || null,
  ].filter(Boolean).join(' · ');
  return (
    <View style={{ marginTop: -Spacing.six }}>
      <PlainList>
        <PlainRow icon={History} title="Histórico de medidas" caption={`${entries.length} ${entries.length === 1 ? 'registro' : 'registros'}`}
          onPress={() => setOpen((v) => !v)} trailing={open ? <ChevronUp size={18} color={colors.inkMuted} strokeWidth={1.4} /> : <ChevronDown size={18} color={colors.inkMuted} strokeWidth={1.4} />} />
        {open ? entries.map((e) => (
          <PlainRow key={e.id} title={formatDayMonth(e.recorded_at)} caption={details(e) || null}
            value={e.weight_kg != null ? `${formatDecimal(e.weight_kg)} kg` : null} onPress={() => onEdit(e)} />
        )) : null}
      </PlainList>
    </View>
  );
}

/**
 * "Sua semana": how many days had some movement and the time in total, over the Monday–Sunday strip. No
 * streaks, no percentages; a week with nothing yet is an invitation instead of a row of zeros.
 */
function WeekSection({ day }: { day: ReturnType<typeof useDayDashboard> }) {
  const history = useWorkoutHistory();
  const sessions = (history.data ?? []).filter(countsAsWorkout);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const week = sessions.filter((s) => new Date(s.started_at) >= start);
  const days = new Set(week.map((s) => new Date(s.started_at).toDateString())).size;
  const seconds = week.reduce((sum, s) => sum + s.duration_seconds, 0);
  const cells = weekCells(day.plan, history.data ?? []);
  if (history.isLoading) return <SectionTitle title="Sua semana" />;
  return (
    <View style={{ gap: Spacing.five }}>
      <SectionTitle title="Sua semana" action="Histórico" onAction={() => router.push('/workout/history')} />
      {days ? (
        <View style={{ gap: Spacing.one }}>
          <LightTitle size={30}>{days} {days === 1 ? 'dia' : 'dias'} com movimento</LightTitle>
          <Text muted style={{ fontSize: 14, lineHeight: 20 }}>{duration(seconds)} no total</Text>
        </View>
      ) : null}
      <WeekStrip cells={cells} />
      {!days ? (
        <PhotoStory cover={SESSIONS.yoga.cover} titleSize={26} style={{ height: 300 }} over="Esta semana"
          title="Comece quando quiser" meta="Um treino, uma aula de yoga ou uma caminhada já contam." onPress={() => router.push('/(tabs)/workouts')}>
          <PhotoAction title="Ver o que fazer hoje" onPress={() => router.push('/(tabs)/workouts')} />
        </PhotoStory>
      ) : null}
    </View>
  );
}

/** "Registrar medidas" / "Editar registro" — weight required, the rest optional; edit mode can delete. */
function MetricsSheet({ sheet: mode, latestWeight, onClose }: { sheet: Sheet; latestWeight?: number; onClose: () => void }) {
  const Colors = useColors();
  const logMetrics = useLogMetrics();
  const update = useUpdateMetric();
  const remove = useDeleteMetric();
  const ref = useRef<DialogHandle>(null);
  const editing = mode.mode === 'edit' ? mode.entry : null;
  const str = (n: number | null | undefined) => n == null ? '' : String(n).replace('.', ',');
  const [form, setForm] = useState({
    weight: editing ? str(editing.weight_kg) : str(latestWeight),
    fat: str(editing?.body_fat_percentage), muscle: str(editing?.muscle_mass_kg), waist: str(editing?.waist_cm), notes: editing?.notes ?? '',
  });
  const [error, setError] = useState('');
  const busy = logMetrics.isPending || update.isPending || remove.isPending;

  const submit = async () => {
    if (busy) return;
    const entry = {
      weight_kg: decimal(form.weight),
      body_fat_percentage: decimal(form.fat),
      muscle_mass_kg: decimal(form.muscle),
      waist_cm: decimal(form.waist),
      notes: form.notes,
    };
    if (!entry.weight_kg || (entry.body_fat_percentage !== undefined && entry.body_fat_percentage > 100)) {
      setError(entry.weight_kg ? 'Gordura deve ficar entre 0 e 100%.' : 'Informe o peso.');
      return;
    }
    try {
      // An emptied field is erased, not ignored.
      if (editing) await update.mutateAsync({ id: editing.id, entry: { ...entry, body_fat_percentage: entry.body_fat_percentage ?? null, muscle_mass_kg: entry.muscle_mass_kg ?? null, waist_cm: entry.waist_cm ?? null } });
      else await logMetrics.mutateAsync(entry);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      ref.current?.dismiss();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const confirmDelete = () => editing && AppAlert.alert('Excluir este registro?', undefined, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Excluir', style: 'destructive', onPress: async () => {
      try { await remove.mutateAsync(editing.id); ref.current?.dismiss(); } catch (e) { setError(errorMessage(e)); }
    } },
  ]);

  const field = (key: 'weight' | 'fat' | 'muscle' | 'waist', label: string, unit: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.three, paddingHorizontal: Spacing.four, gap: Spacing.two }}>
      <Text style={{ flex: 1, fontSize: 16 }}>{label}</Text>
      <Input value={form[key]} onChangeText={(v) => { setForm({ ...form, [key]: v }); setError(''); }} keyboardType="decimal-pad" placeholder="—"
        containerStyle={{ width: 100 }} style={{ textAlign: 'right', fontSize: 20 }} />
      <Text font="display" muted style={{ width: 30, fontSize: 14, fontWeight: '500' }}>{unit}</Text>
    </View>
  );

  return (
    <Dialog ref={ref} sheetSize="registration" visible onClose={onClose} title={editing ? 'Editar registro' : 'Registrar medidas'}
      footer={<Button size="lg" title={busy ? 'Salvando…' : 'Salvar'} onPress={submit} loading={logMetrics.isPending || update.isPending} disabled={busy} />}>
      <Text muted style={{ fontSize: 13 }}>Obrigatório</Text>
      <Group>{field('weight', 'Peso', 'kg')}</Group>
      <Text muted style={{ fontSize: 13 }}>Opcional</Text>
      <Group>
        {field('fat', 'Gordura', '%')}
        {field('muscle', 'Músculo', 'kg')}
        {field('waist', 'Cintura', 'cm')}
      </Group>
      <Input placeholder="Notas (ex: em jejum)" value={form.notes} onChangeText={(notes) => setForm({ ...form, notes })} />
      {!!error && <Text color={Colors.danger}>{error}</Text>}
      {editing && <Button variant="outline" title="Excluir registro" onPress={confirmDelete} style={{ borderColor: Colors.danger }} />}
    </Dialog>
  );
}
