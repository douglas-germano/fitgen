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
} from '@/components/ui';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { BarChart3, Bolt, Camera, Droplet, Dumbbell, Flame, HeartPulse, Plus, Ruler, Scale, Target, Trophy, User, type LucideIcon } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { TrendDotsChart, emaTrend } from '@/components/charts';
import { Group, GroupRow, HeaderCard, Tile, TileColors, TileRow } from '@/components/grouped';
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

type Metric = 'weight' | 'fat' | 'muscle' | 'waist';
const METRICS: Record<Metric, { title: string; unit: string; icon: LucideIcon; color: string }> = {
  weight: { title: 'Peso', unit: 'kg', icon: Scale, color: TileColors.orange },
  fat: { title: 'Gordura', unit: '%', icon: Droplet, color: TileColors.purple },
  muscle: { title: 'Músculo', unit: 'kg', icon: Dumbbell, color: TileColors.blue },
  waist: { title: 'Cintura', unit: 'cm', icon: Ruler, color: TileColors.green },
};

type Period = '1M' | '3M' | '6M' | '1A' | 'Tudo';
const PERIOD_DAYS: Record<Period, number | null> = { '1M': 30, '3M': 90, '6M': 180, '1A': 365, Tudo: null };

function orderedHistory(history: HistoryPoint[] = []) {
  return history
    .filter(({ date, value }) => Number.isFinite(value) && Number.isFinite(new Date(date).getTime()))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

type Sheet = { mode: 'new' } | { mode: 'edit'; entry: MetricEntryRow };

/**
 * "Progresso" in the iPhone layout (`ProgressTabView.swift`): weekly report, measurement tiles that act as
 * tabs, the weight goal, the evolution chart with periods and trend, photos, training, indicators and records.
 */
export default function MetricsScreen() {
  const day = useDayDashboard();
  const { profile } = day;
  const weight = useMetricHistory('weight');
  const fat = useMetricHistory('fat');
  const muscle = useMetricHistory('muscle');
  const waist = useMetricHistory('waist');
  const entries = useMetricEntries();
  const [metric, setMetric] = useState<Metric>('weight');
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
  const latestOf = (key: Metric) => key === 'weight' ? currentWeight : histories[key].at(-1)?.value;
  const tileValue = (key: Metric) => {
    const value = latestOf(key);
    if (value === undefined) return '—';
    return METRICS[key].unit === '%' ? `${formatDecimal(value)}%` : `${formatDecimal(value)} ${METRICS[key].unit}`;
  };

  const refresh = () => { weight.refetch(); fat.refetch(); muscle.refetch(); waist.refetch(); entries.refetch(); day.refetch(); };

  return (
    <Page
      tab
      clearBar
      topBar={<TopBar title="Progresso" showTitle={false} action={<HeaderButton icon={Plus} label="Registrar medidas" onPress={() => setSheet({ mode: 'new' })} />} />}
      contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: Spacing.six, paddingBottom: Spacing.four }}
      refreshing={weight.isRefetching || day.isRefetching}
      onRefresh={refresh}>
      <WeeklyReport day={day} currentWeight={currentWeight} />

      <View accessibilityRole="tablist">
        <TileRow>
          {(Object.keys(METRICS) as Metric[]).map((key) => (
            <Tile key={key} role="tab" icon={METRICS[key].icon} color={METRICS[key].color} title={METRICS[key].title}
              value={tileValue(key)} selected={metric === key} onPress={() => setMetric(key)} />
          ))}
        </TileRow>
      </View>

      <GoalCard start={histories.weight[0]?.value ?? currentWeight} current={currentWeight} target={profile.data?.target_weight_kg ?? undefined} />
      <ChartCard metric={metric} points={histories[metric]} loading={metric !== 'weight' && [fat, muscle, waist][['fat', 'muscle', 'waist'].indexOf(metric)]?.isLoading} />
      <PhotosGroup />
      <TrainingGroup volume={day.dashboard.data?.workout_volume ?? undefined} />
      <IndicatorsGroup weight={currentWeight} heightCm={profile.data?.height_cm ?? undefined} bmr={profile.data?.bmr} tdee={profile.data?.tdee} />
      <RecordsGroup entries={entries.data ?? []} onNew={() => setSheet({ mode: 'new' })} onEdit={(entry) => setSheet({ mode: 'edit', entry })} />
      <Button size="lg" variant="outline" title="Registrar medidas" onPress={() => setSheet({ mode: 'new' })} />

      {sheet && <MetricsSheet sheet={sheet} latestWeight={currentWeight} onClose={() => setSheet(null)} />}
    </Page>
  );
}

/** "Meta de peso": how much is left, a progress bar from the first record to the goal. */
function GoalCard({ start, current, target }: { start?: number; current?: number; target?: number }) {
  const Colors = useColors();
  if (target === undefined || current === undefined || start === undefined) {
    return (
      <Group>
        <GroupRow icon={Target} title={target === undefined ? 'Defina seu peso meta' : 'Registre seu peso'}
          caption={target === undefined ? 'No seu perfil, para acompanhar o progresso' : 'Para ver quanto falta até a meta'}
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
          <Text variant="titleLg" color={Colors.volt}>Meta alcançada!</Text>
        ) : (
          <Row style={{ alignItems: 'baseline', gap: Spacing.two }}>
            <Text font="display" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700' }}>{formatDecimal(Math.abs(left))} kg</Text>
            <Text muted>{left > 0 ? 'para perder' : 'para ganhar'}</Text>
          </Row>
        )}
        <View style={{ height: 10, borderRadius: 5, backgroundColor: Colors.voltSoft, overflow: 'hidden' }}>
          <View style={{ width: `${done * 100}%`, height: '100%', backgroundColor: Colors.volt, borderRadius: 5 }} />
        </View>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="label" muted>Início {formatDecimal(start)} kg</Text>
          <Text variant="label" muted>Meta {formatDecimal(target)} kg</Text>
        </Row>
      </View>
    </HeaderCard>
  );
}

/** "Evolução de …": period chips, the latest value and the dots + trend chart. */
function ChartCard({ metric, points: all, loading }: { metric: Metric; points: HistoryPoint[]; loading?: boolean }) {
  const Colors = useColors();
  const [period, setPeriod] = useState<Period>('3M');
  const [now] = useState(() => Date.now());
  const days = PERIOD_DAYS[period];
  const points = all.map((p) => ({ timestamp: new Date(p.date).getTime(), value: p.value }))
    .filter((p) => days === null || p.timestamp >= now - days * 86400_000);
  const trend = emaTrend(points);
  const { title, unit, color } = METRICS[metric];
  const delta = trend.length > 1 ? trend.at(-1)!.value - trend[0].value : null;
  const deltaText = delta === null ? null : Math.abs(delta) < 0.05 ? 'Estável' : `${delta > 0 ? '+' : '−'}${formatDecimal(Math.abs(delta))} ${unit}`;
  const last = points.at(-1);
  return (
    <HeaderCard title={`Evolução de ${title.toLowerCase()}`} value={deltaText}>
      <View style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.four, gap: Spacing.four }}>
        <Row style={{ gap: Spacing.two }}>
          {(Object.keys(PERIOD_DAYS) as Period[]).map((p) => {
            const on = p === period;
            return (
              <Pressable key={p} onPress={() => setPeriod(p)} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={{ flex: 1, minHeight: 36, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: on ? Colors.volt : Colors.surfaceSunken, borderWidth: on ? 0 : 1, borderColor: Colors.lineStrong }}>
                <Text style={{ fontSize: 13, fontWeight: on ? '600' : '500' }} color={on ? Colors.onVolt : Colors.ink}>{p}</Text>
              </Pressable>
            );
          })}
        </Row>
        {last ? (
          <>
            <Row style={{ alignItems: 'baseline', gap: Spacing.one }}>
              <Text variant="metric" style={{ fontSize: 34, lineHeight: 40 }}>{formatDecimal(last.value)}</Text>
              <Text muted style={{ fontSize: 17, fontWeight: '600', flex: 1 }}>{unit}</Text>
              <Text variant="label" muted>{formatDayMonth(new Date(last.timestamp), false)}</Text>
            </Row>
            <TrendDotsChart points={points} color={color} formatValue={(v) => formatDecimal(v)} />
            <Row style={{ gap: Spacing.four }}>
              <Row style={{ gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, opacity: 0.35 }} /><Text variant="caption">Registros</Text></Row>
              <Row style={{ gap: 6 }}><View style={{ width: 16, height: 3, borderRadius: 2, backgroundColor: color }} /><Text variant="caption">Tendência</Text></Row>
            </Row>
          </>
        ) : (
          <Text muted style={{ textAlign: 'center', paddingVertical: Spacing.six }}>
            {loading ? 'Carregando…' : all.length ? 'Nenhum registro neste período.' : `Nenhum registro de ${title.toLowerCase()} ainda. Use o + para registrar.`}
          </Text>
        )}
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
            <Text muted style={{ flex: 1 }}>Registre sua evolução com fotos privadas</Text>
          </Pressable>
        ) : (
          <Pressable onPress={open} accessibilityRole="button" accessibilityLabel="Abrir fotos de progresso" style={{ flexDirection: 'row', gap: Spacing.two }}>
            {[0, 1, 2].map((i) => latest[i] ? (
              <Image key={latest[i].id} source={latest[i].url ?? undefined} contentFit="cover"
                style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: Radius.sm + 2, backgroundColor: Colors.surfaceChip }} />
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
        <GroupRow icon={Dumbbell} title="Sem treinos ainda" caption="Treine para ver seu volume e recordes aqui" />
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
        <GroupRow icon={Scale} title="Nenhum registro ainda" caption="Registre suas medidas para acompanhar a evolução" onPress={onNew} />
      ) : (showAll ? entries : entries.slice(0, 5)).map((e) => (
        <GroupRow key={e.id} icon={Scale} title={formatDayMonth(e.recorded_at)} caption={details(e) || null}
          value={e.weight_kg != null ? `${formatDecimal(e.weight_kg)} kg` : null} onPress={() => onEdit(e)} />
      ))}
    </Group>
  );
}

/** Minutes trained this week, change vs last week, Mon–Sun bars and three key numbers (iPhone "Activity Report"). */
function WeeklyReport({ day, currentWeight }: { day: ReturnType<typeof useDayDashboard>; currentWeight: number | undefined }) {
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
    <View style={{ gap: Spacing.four }}>
      <Panel>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Text muted style={{ fontSize: 12 }}>Minutos de treino na semana</Text>
          {change !== undefined && <TrendBadge text={`${Math.round(Math.abs(change))}%`} up={change >= 0} />}
        </Row>
        <Row style={{ alignItems: 'baseline', gap: 4 }}>
          <Text font="display" style={{ fontSize: 40, lineHeight: 48, fontWeight: '700' }}>{formatInt(total)}</Text>
          <Text font="display" muted style={{ fontSize: 15, fontWeight: '500' }}>min</Text>
        </Row>
        <View style={{ paddingTop: Spacing.two }}>
          <WeekChart values={minutes} selected={(now.getDay() + 6) % 7} />
        </View>
      </Panel>
      <MetricRow items={[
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
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: Spacing.four, gap: Spacing.two }}>
      <Text style={{ flex: 1, fontSize: 15, fontWeight: '500' }}>{label}</Text>
      <Input value={form[key]} onChangeText={(v) => { setForm({ ...form, [key]: v }); setError(''); }} keyboardType="decimal-pad" placeholder="—"
        containerStyle={{ width: 100 }} style={{ textAlign: 'right', fontSize: 20 }} />
      <Text font="display" muted style={{ width: 30, fontSize: 14, fontWeight: '500' }}>{unit}</Text>
    </View>
  );

  return (
    <Dialog ref={ref} sheet sheetSize="registration" visible onClose={onClose} title={editing ? 'Editar registro' : 'Registrar medidas'}
      footer={<Button size="lg" title={busy ? 'Salvando…' : 'Salvar'} onPress={submit} loading={logMetrics.isPending || update.isPending} disabled={busy} />}>
      <Text muted style={{ fontSize: 11, fontWeight: '600', letterSpacing: 1.5 }}>OBRIGATÓRIO</Text>
      <Group>{field('weight', 'Peso', 'kg')}</Group>
      <Text muted style={{ fontSize: 11, fontWeight: '600', letterSpacing: 1.5 }}>OPCIONAL</Text>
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
