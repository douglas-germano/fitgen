import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { formatDelta, formatMetric, isMetric, METRICS, orderedHistory, PERIOD_DAYS, PERIODS, type Metric, type Period } from '@/components/body-metrics';
import { emaTrend, TrendDotsChart } from '@/components/charts';
import { Eyebrow, MetricRow, Panel } from '@/components/cinematic';
import { BackBar, SCREEN_COLUMN } from '@/components/grouped';
import { PlainList, PlainRow, QuietTabs, SectionTitle } from '@/components/editorial';
import { Page, PageSkeleton, QueryError, Row, Text, LargeTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import { useMetricHistory } from '@/hooks/queries';
import { formatDayMonth, formatDecimal } from '@/lib/workout';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const shortDate = (t: number, year: boolean) => {
  const d = new Date(t);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${year ? ` ${d.getFullYear()}` : ''}`;
};

/** One body measurement, like a metric page in Apple Health: period on top, average, chart, then every record. */
export default function BodyMetricScreen() {
  const { metric: param } = useLocalSearchParams<{ metric: string }>();
  const metric: Metric = isMetric(param) ? param : 'weight';
  const history = useMetricHistory(metric);
  const [period, setPeriod] = useState<Period>('3M');
  const [now] = useState(() => Date.now());
  const Colors = useColors();
  const { title, unit } = METRICS[metric];

  if (history.isLoading) return <PageSkeleton title={title} back tab={false} />;
  if (history.error) return <QueryError title={title} back error={history.error} onRetry={history.refetch} />;

  const all = orderedHistory(history.data);
  const days = PERIOD_DAYS[period];
  const from = days === null ? (all[0] ? new Date(all[0].date).getTime() : now) : now - days * 86400_000;
  const points = all.map((p) => ({ timestamp: new Date(p.date).getTime(), value: p.value })).filter((p) => p.timestamp >= from);
  const values = points.map((p) => p.value);
  const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
  const trend = emaTrend(points);
  const delta = trend.length > 1 ? trend.at(-1)!.value - trend[0].value : null;
  const last = points.at(-1);
  const crossesYear = new Date(from).getFullYear() !== new Date(now).getFullYear();
  const fmt = (v: number) => formatMetric(metric, v);

  return (
    <Page topBar={<BackBar />} contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five }} refreshing={history.isRefetching} onRefresh={history.refetch}>
      <LargeTitle title={title} />

      <QuietTabs options={PERIODS.map((p) => ({ value: p, label: p }))} value={period} onChange={setPeriod} />

      <Panel style={{ borderTopWidth: 0, paddingTop: 0 }}>
        <View style={{ gap: 4 }}>
          <Eyebrow text="Média" />
          <Row style={{ alignItems: 'baseline', gap: 4 }}>
            <Text font="display" style={{ fontSize: 40, lineHeight: 48, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{average !== undefined ? formatDecimal(average) : '—'}</Text>
            <Text font="display" muted style={{ fontSize: 18, fontWeight: '500' }}>{unit}</Text>
          </Row>
          <Text muted style={{ fontSize: 13 }}>
            {shortDate(from, crossesYear)} – {shortDate(now, true)}{delta !== null ? ` · ${formatDelta(metric, delta)} no período` : ''}
          </Text>
        </View>
        {points.length ? <>
          <TrendDotsChart points={points} color={Colors.ink} formatValue={(v) => formatDecimal(v)} />
          <Row style={{ gap: Spacing.four }}>
            <Row style={{ gap: 6 }}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: Colors.ink, opacity: 0.35 }} /><Text variant="caption">Registros</Text></Row>
            <Row style={{ gap: 6 }}><View style={{ width: 16, height: 3, borderRadius: 2, backgroundColor: Colors.ink }} /><Text variant="caption">Tendência</Text></Row>
          </Row>
        </> : (
          <Text muted style={{ textAlign: 'center', paddingVertical: Spacing.six }}>
            {all.length ? 'Nenhum registro neste período.' : `Nenhum registro de ${title.toLowerCase()} ainda.`}
          </Text>
        )}
      </Panel>

      {points.length > 0 && <MetricRow items={[
        { value: last ? formatDecimal(last.value) : '—', unit, label: last ? `Último · ${formatDayMonth(new Date(last.timestamp), false)}` : 'Último' },
        { value: formatDecimal(Math.min(...values)), unit, label: 'Mínimo' },
        { value: formatDecimal(Math.max(...values)), unit, label: 'Máximo' },
      ]} />}

      <View style={{ gap: Spacing.two }}>
        <SectionTitle title="Todos os registros" />
        <PlainList>
          {all.length === 0
            ? <PlainRow icon={METRICS[metric].icon} title="Nenhum registro ainda" caption="Você anota suas medidas na tela de Progresso" onPress={() => router.back()} />
            : [...all].reverse().map((p, i) => (
              <PlainRow key={`${p.date}-${i}`} title={formatDayMonth(p.date, false)} value={fmt(p.value)} />
            ))}
        </PlainList>
      </View>
    </Page>
  );
}
