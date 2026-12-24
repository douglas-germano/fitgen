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
import { BarChart3, Bolt, Camera, Dumbbell, Flame, HeartPulse, Plus, Scale, Target, Trophy, User } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { BUBBLE_CLEARANCE, OttoBubble } from '@/components/action-menu';

import { BodyMetricRow, METRIC_KEYS, orderedHistory, type Metric } from '@/components/body-metrics';
import { Group, GroupRow, HeaderCard } from '@/components/grouped';
import { useDayDashboard } from '@/components/dashboard-sections';
import { MetricRow, Panel, TrendBadge, WeekChart } from '@/components/cinematic';
import { Radius, Spacing } from '@/constants/theme';
import { useConnectHealth, useHealthEnabled, useLogMetrics, useMetricHistory, useRecentRecords, useWorkoutHistory } from '@/hooks/queries';
import { useDeleteMetric, useMetricEntries, useProgressPhotos, useUpdateMetric, type MetricEntryRow } from '@/hooks/progress';
import { errorMessage } from '@/lib/api';
import { decimal } from '@/lib/forms';
import { healthProviderName, isHealthAvailable } from '@/lib/health';
import { formatDayMonth, formatDecimal, formatInt } from '@/lib/workout';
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
      topBar={<TopBar action={<HeaderButton icon={Plus} label="Registrar medidas" onPress={() => setSheet({ mode: 'new' })} />} />}
      contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: 40, paddingBottom: BUBBLE_CLEARANCE }}
      refreshing={weight.isRefetching || day.isRefetching}
      onRefresh={refresh}>
      <LargeTitle title="Progresso" inBar />
      <WeeklyReport day={day} currentWeight={currentWeight} />

      <Group title="Medidas">
        {METRIC_KEYS.map((key) => (
          <BodyMetricRow key={key} metric={key} points={histories[key]} fallback={key === 'weight' ? currentWeight : undefined}
            loading={key !== 'weight' && { fat, muscle, waist }[key].isLoading} />
        ))}
      </Group>
      <GoalCard start={histories.weight[0]?.value ?? currentWeight} current={currentWeight} target={profile.data?.target_weight_kg ?? undefined} />
      <PhotosGroup />
      <TrainingGroup volume={day.dashboard.data?.workout_volume ?? undefined} />
      <IndicatorsGroup weight={currentWeight} heightCm={profile.data?.height_cm ?? undefined} bmr={profile.data?.bmr} tdee={profile.data?.tdee} />
      <RecordsGroup entries={entries.data ?? []} onNew={() => setSheet({ mode: 'new' })} onEdit={(entry) => setSheet({ mode: 'edit', entry })} />
      <Button size="lg" icon={Scale} title="Registrar medidas" onPress={() => setSheet({ mode: 'new' })} />

      {sheet && <MetricsSheet sheet={sheet} latestWeight={currentWeight} onClose={() => setSheet(null)} />}
    </Page>
    <OttoBubble />
    </View>
  );
}

/** "Meta de peso": how much is left, a progress bar from the first record to the goal. */
function GoalCard({ start, current, target }: { start?: number; current?: number; target?: number }) {
  const Colors = useColors();
  if (target === undefined || current === undefined || start === undefined) {
    return (
      <Group>
        <GroupRow icon={Target} title={target === undefined ? 'Escolha um peso objetivo' : 'Acompanhe seu peso'}
          caption={target === undefined ? 'No seu perfil, se quiser acompanhar o caminho' : 'Um registro por semana já mostra o caminho'}
          onPress={target === undefined ? () => router.push('/profile-edit') : undefined} />
      </Group>
    );
  }
  const total = Math.abs(start - target);
  const done = total > 0 ? Math.min(Math.max((start - current) / (start - target), 0), 1) : 1;
  const left = current - target;
  return (
    <HeaderCard title="Meta de peso" value={`${Math.round(done * 100)}% concluído`}>
      <View style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.four, gap: Spacing.three }}>
        {Math.abs(left) < 0.1 ? (
          <Text variant="titleLg" color={Colors.volt}>Você chegou lá</Text>
        ) : (
          <Row style={{ alignItems: 'baseline', gap: Spacing.two }}>
            <Text font="display" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700' }}>{formatDecimal(Math.abs(left))} kg</Text>
            <Text muted>{left > 0 ? 'para perder' : 'para ganhar'}</Text>
          </Row>
        )}
        <View style={{ height: 2, backgroundColor: Colors.voltSoft, overflow: 'hidden' }}>
          <View style={{ width: `${done * 100}%`, height: '100%', backgroundColor: Colors.volt }} />
        </View>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="label" muted>Início {formatDecimal(start)} kg</Text>
          <Text variant="label" muted>Meta {formatDecimal(target)} kg</Text>
        </Row>
      </View>
    </HeaderCard>
  );
}

/** "Fotos de progresso": the latest three, or a call to take the first one. */
function PhotosGroup() {
  const Colors = useColors();
  const photos = useProgressPhotos();
  const list = photos.data ?? [];
  const latest = list.slice(0, 3);
  const open = () => router.push('/progress-photos');
  return (
    <HeaderCard title="Fotos de progresso" value={list.length ? `${list.length} ${list.length === 1 ? 'foto' : 'fotos'}` : null} onPress={open}>
      <View style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.four }}>
        {latest.length === 0 ? (
          <Pressable onPress={open} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: Colors.voltSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Camera size={18} color={Colors.voltInk} />
            </View>
            <Text muted style={{ flex: 1 }}>Guarde fotos da sua evolução. Só você vê</Text>
          </Pressable>
        ) : (
          <Pressable onPress={open} accessibilityRole="button" accessibilityLabel="Abrir fotos de progresso" style={{ flexDirection: 'row', gap: Spacing.two }}>
            {[0, 1, 2].map((i) => latest[i] ? (
              <Image key={latest[i].id} source={latest[i].url ?? undefined} contentFit="cover"
                style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: Radius.sm, backgroundColor: Colors.surfaceChip }} />
            ) : <View key={i} style={{ flex: 1, aspectRatio: 3 / 4 }} />)}
          </Pressable>
        )}
      </View>
    </HeaderCard>
  );
}

/** "Treino": weekly volume and the latest personal records. */
function TrainingGroup({ volume }: { volume?: { volume_kg: number; change_percentage: number } }) {
  const records = useRecentRecords();
  const list = (records.data ?? []).slice(0, 3);
  return (
    <Group title="Treino">
      {records.isLoading ? <GroupRow icon={BarChart3} title="Carregando…" /> : null}
      {!records.isLoading && volume && volume.volume_kg > 0 ? (
        <GroupRow icon={BarChart3} title="Volume na semana"
          caption={`${volume.change_percentage >= 0 ? '+' : '−'}${formatInt(Math.abs(volume.change_percentage))}% vs. semana anterior`}
          value={`${formatInt(volume.volume_kg)} kg`} />
      ) : null}
      {!records.isLoading && list.map((r) => (
        <GroupRow key={r.exercise_library_id} icon={Trophy} title={r.name}
          caption={r.previous_kg > 0 ? `Antes ${formatDecimal(r.previous_kg)} kg` : 'Novo recorde'} value={`${formatDecimal(r.weight_kg)} kg`} />
      ))}
      {!records.isLoading && !(volume && volume.volume_kg > 0) && list.length === 0 ? (
        <GroupRow icon={Dumbbell} title="Sem treinos ainda" caption="Seus treinos aparecem aqui assim que você fizer o primeiro" />
      ) : null}
    </Group>
  );
}

const bmiLabel = (bmi: number) => bmi < 18.5 ? 'Abaixo do peso' : bmi < 25 ? 'Peso normal' : bmi < 30 ? 'Sobrepeso' : 'Obesidade';

/** "Indicadores": BMI, basal metabolism, daily expenditure and the health app link. */
function IndicatorsGroup({ weight, heightCm, bmr, tdee }: { weight?: number; heightCm?: number; bmr?: number; tdee?: number }) {
  const { data: connected } = useHealthEnabled();
  const connect = useConnectHealth();
  const bmi = weight !== undefined && heightCm ? weight / (heightCm / 100) ** 2 : undefined;
  return (
    <Group title="Indicadores">
      <GroupRow icon={User} title="IMC" caption={bmi !== undefined ? bmiLabel(bmi) : null} value={bmi !== undefined ? formatDecimal(bmi) : '—'} />
      <GroupRow icon={Flame} title="Metabolismo basal" caption="Energia em repouso" value={bmr ? `${formatInt(bmr)} kcal` : '—'} />
      <GroupRow icon={Bolt} title="Gasto diário" caption="Com sua rotina de atividade" value={tdee ? `${formatInt(tdee)} kcal` : '—'} />
      {isHealthAvailable() && (connected ? (
        <GroupRow icon={HeartPulse} title={healthProviderName()} caption="Peso e gordura sincronizam automaticamente" />
      ) : (
        <GroupRow icon={HeartPulse} title={`Conectar ao ${healthProviderName()}`} caption="Traga peso e gordura da sua balança automaticamente"
          onPress={() => connect.mutate(true, { onError: (e) => AppAlert.alert('Não foi possível conectar', errorMessage(e)) })} />
      ))}
    </Group>
  );
}

/** "Registros": every measurement, tap to edit. */
function RecordsGroup({ entries, onNew, onEdit }: { entries: MetricEntryRow[]; onNew: () => void; onEdit: (entry: MetricEntryRow) => void }) {
  const [showAll, setShowAll] = useState(false);
  const details = (e: MetricEntryRow) => [
    e.body_fat_percentage != null ? `Gordura ${formatDecimal(e.body_fat_percentage)}%` : null,
    e.muscle_mass_kg != null ? `Músculo ${formatDecimal(e.muscle_mass_kg)} kg` : null,
    e.waist_cm != null ? `Cintura ${formatDecimal(e.waist_cm)} cm` : null,
    e.notes || null,
  ].filter(Boolean).join(' · ');
  return (
    <Group title="Registros" action={entries.length > 5 ? (showAll ? 'Ver menos' : 'Ver todos') : undefined} onAction={() => setShowAll((v) => !v)}>
      {entries.length === 0 ? (
        <GroupRow icon={Scale} title="Nenhum registro ainda" caption="Suas medidas aparecem aqui quando você anotar a primeira" onPress={onNew} />
      ) : (showAll ? entries : entries.slice(0, 5)).map((e) => (
        <GroupRow key={e.id} icon={Scale} title={formatDayMonth(e.recorded_at)} caption={details(e) || null}
          value={e.weight_kg != null ? `${formatDecimal(e.weight_kg)} kg` : null} onPress={() => onEdit(e)} />
      ))}
    </Group>
  );
}

/** Minutes trained this week, change vs last week, Mon–Sun bars and three key numbers (iPhone "Activity Report"). */
function WeeklyReport({ day, currentWeight }: { day: ReturnType<typeof useDayDashboard>; currentWeight: number | undefined }) {
  const colors = useColors();
  const history = useWorkoutHistory();
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const lastStart = new Date(start.getFullYear(), start.getMonth(), start.getDate() - 7);
  const sessions = history.data ?? [];
  const minutes = Array.from({ length: 7 }, (_, offset) => {
    const from = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset).getTime();
    return sessions.filter((s) => { const t = new Date(s.started_at).getTime(); return t >= from && t < from + 86400_000; })
      .reduce((sum, s) => sum + s.duration_seconds, 0) / 60;
  });
  const total = minutes.reduce((a, b) => a + b, 0);
  const lastWeek = sessions.filter((s) => { const t = new Date(s.started_at).getTime(); return t >= lastStart.getTime() && t < start.getTime(); })
    .reduce((sum, s) => sum + s.duration_seconds, 0) / 60;
  const change = lastWeek > 0 ? ((total - lastWeek) / lastWeek) * 100 : undefined;
  const stats = day.dashboard.data;
  const planned = day.plan?.days?.length ?? 0;
  const done = stats?.consistency?.workouts_last_7_days ?? 0;
  const streak = stats?.consistency?.current_streak ?? day.streaks.data?.workout_streak ?? 0;

  return (
    // The rule closes the block, like the ones under each measure, instead of sitting under the page title.
    <View style={{ gap: Spacing.four, paddingBottom: Spacing.five, borderBottomWidth: 1, borderBottomColor: colors.line }}>
      {/* The number opens the section, its label right below it. */}
      <Panel style={{ borderTopWidth: 0, paddingTop: 0 }}>
        <View style={{ gap: Spacing.one }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <Row style={{ alignItems: 'baseline', gap: 4 }}>
              <Text font="display" style={{ fontSize: 40, lineHeight: 48, fontWeight: '700' }}>{formatInt(total)}</Text>
              <Text font="display" muted style={{ fontSize: 15, fontWeight: '500' }}>min</Text>
            </Row>
            {change !== undefined && <TrendBadge text={`${Math.round(Math.abs(change))}%`} up={change >= 0} />}
          </Row>
          <Text muted style={{ fontSize: 12 }}>Minutos de treino na semana</Text>
        </View>
        <View style={{ paddingTop: Spacing.two }}>
          <WeekChart values={minutes} selected={(now.getDay() + 6) % 7} />
        </View>
      </Panel>
      <MetricRow center items={[
        { value: String(done), unit: planned ? `de ${planned}` : undefined, label: 'Treinos' },
        { value: String(streak), unit: streak === 1 ? 'dia' : 'dias', label: 'Sequência' },
        { value: currentWeight !== undefined ? formatDecimal(currentWeight) : '—', unit: 'kg', label: 'Peso atual' },
      ]} />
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
      if (editing) await update.mutateAsync({ id: editing.id, entry });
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
    <Dialog ref={ref} sheet sheetSize="registration" visible onClose={onClose} title={editing ? 'Editar registro' : 'Registrar medidas'}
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
