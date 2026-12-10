import { router } from 'expo-router';
import { ChevronRight, Droplet, Dumbbell, Ruler, Scale, type LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { TileColors } from '@/components/grouped';
import { Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { formatDayMonth, formatDecimal } from '@/lib/workout';
import { useColors } from '@/providers/theme';
import type { HistoryPoint } from '@/types/api';

/** Body measurements shown on Progresso, one detail screen each (Apple Health style). */
export type Metric = 'weight' | 'fat' | 'muscle' | 'waist';
export const METRIC_KEYS: Metric[] = ['weight', 'fat', 'muscle', 'waist'];
export const METRICS: Record<Metric, { title: string; unit: string; icon: LucideIcon; color: string }> = {
  weight: { title: 'Peso', unit: 'kg', icon: Scale, color: TileColors.orange },
  fat: { title: 'Gordura', unit: '%', icon: Droplet, color: TileColors.purple },
  muscle: { title: 'Músculo', unit: 'kg', icon: Dumbbell, color: TileColors.blue },
  waist: { title: 'Cintura', unit: 'cm', icon: Ruler, color: TileColors.green },
};
export const isMetric = (v: unknown): v is Metric => typeof v === 'string' && (METRIC_KEYS as string[]).includes(v);

export type Period = '1M' | '3M' | '6M' | '1A' | 'Tudo';
export const PERIODS: Period[] = ['1M', '3M', '6M', '1A', 'Tudo'];
export const PERIOD_DAYS: Record<Period, number | null> = { '1M': 30, '3M': 90, '6M': 180, '1A': 365, Tudo: null };

export function orderedHistory(history: HistoryPoint[] = []) {
  return history
    .filter(({ date, value }) => Number.isFinite(value) && Number.isFinite(new Date(date).getTime()))
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

/** "83,0 kg", "25,4%". */
export const formatMetric = (metric: Metric, value: number) =>
  METRICS[metric].unit === '%' ? `${formatDecimal(value)}%` : `${formatDecimal(value)} ${METRICS[metric].unit}`;

/** "−3,0 kg", "+0,4%", "Estável". */
export function formatDelta(metric: Metric, delta: number) {
  if (Math.abs(delta) < 0.05) return 'Estável';
  const unit = METRICS[metric].unit;
  return `${delta > 0 ? '+' : '−'}${formatDecimal(Math.abs(delta))}${unit === '%' ? '%' : ` ${unit}`}`;
}

/** Tiny line of the last values, like the sparklines in Apple Health's list. */
export function Sparkline({ values, color, width = 64, height = 26 }: { values: number[]; color: string; width?: number; height?: number }) {
  if (values.length < 2) return <View style={{ width, height }} />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;
  const points = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (v - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <Svg width={width} height={height} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Polyline points={points} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** One measurement in the Progresso list, laid out like an Apple Health card: name and date on top, value and sparkline below. */
export function BodyMetricRow({ metric, points, fallback, loading }: { metric: Metric; points: HistoryPoint[]; fallback?: number; loading?: boolean }) {
  const colors = useColors();
  const { title, unit, icon: Icon, color } = METRICS[metric];
  const last = points.at(-1);
  const value = last?.value ?? fallback;
  const when = loading ? 'Carregando…' : last ? formatDayMonth(last.date, false) : 'Sem registro';
  return (
    <Pressable onPress={() => router.push(`/progress/${metric}`)} accessibilityRole="button"
      accessibilityLabel={`${title}: ${value !== undefined ? formatMetric(metric, value) : 'sem registro'}. ${last ? `Último registro ${when}` : when}`}
      style={({ pressed }) => ({ gap: Spacing.two, paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, backgroundColor: pressed ? colors.surfaceChip : 'transparent' })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
        <Icon size={16} color={color} strokeWidth={2.2} />
        <Text style={{ flex: 1, fontSize: 14, lineHeight: 19, fontWeight: '700' }} color={color} numberOfLines={1}>{title}</Text>
        <Text muted style={{ fontSize: 12, lineHeight: 17 }}>{when}</Text>
        <ChevronRight size={16} color={colors.inkMuted} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: Spacing.three }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
          <Text font="display" style={{ fontSize: 28, lineHeight: 34, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{value !== undefined ? formatDecimal(value) : '—'}</Text>
          {value !== undefined && <Text font="display" muted style={{ fontSize: 15, fontWeight: '500' }}>{unit}</Text>}
        </View>
        <Sparkline values={points.slice(-12).map((p) => p.value)} color={color} width={88} height={30} />
      </View>
    </Pressable>
  );
}
