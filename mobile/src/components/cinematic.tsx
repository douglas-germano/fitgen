/**
 * Photo, number and chart kit: black and white covers, hero photos, metric rows, the week chart,
 * plan rows and small labels. Page-level pieces (photo stories, plain lists) live in `editorial.tsx`.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowDownRight, ArrowUpRight, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { GroupTitle } from '@/components/grouped';
import { Text } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useProfile } from '@/hooks/queries';
import { useColors } from '@/providers/theme';
import type { WorkoutDay } from '@/types/api';

// ---------- Cover photos ----------

const COVERS = {
  bracos: require('../../assets/images/covers/cover-bracos.jpg'),
  cardio: require('../../assets/images/covers/cover-cardio.jpg'),
  core: require('../../assets/images/covers/cover-core.jpg'),
  costas: require('../../assets/images/covers/cover-costas.jpg'),
  /** Opening screen: a woman and a man, centered. */
  dupla: require('../../assets/images/covers/cover-dupla.jpg'),
  fullbody: require('../../assets/images/covers/cover-fullbody.jpg'),
  gluteos: require('../../assets/images/covers/cover-gluteos.jpg'),
  mobilidade: require('../../assets/images/covers/cover-mobilidade.jpg'),
  ombros: require('../../assets/images/covers/cover-ombros.jpg'),
  peito: require('../../assets/images/covers/cover-peito.jpg'),
  pernas: require('../../assets/images/covers/cover-pernas.jpg'),
  // Life outside the gym, for the short sessions, rest days and outdoor training.
  /** Calm, seated, natural light: breathing. */
  respirar: require('../../assets/images/covers/cover-respirar.jpg'),
  /** At home on a mat: mobility. */
  casa: require('../../assets/images/covers/cover-casa.jpg'),
  /** Outdoors in the morning: waking up, walks, runs. */
  arlivre: require('../../assets/images/covers/cover-arlivre.jpg'),
  // Yoga, pilates and meditation practices.
  yoga: require('../../assets/images/covers/cover-yoga.jpg'),
  yoganoite: require('../../assets/images/covers/cover-yoganoite.jpg'),
  pilates: require('../../assets/images/covers/cover-pilates.jpg'),
  postura: require('../../assets/images/covers/cover-postura.jpg'),
  meditar: require('../../assets/images/covers/cover-meditar.jpg'),
  meditarnoite: require('../../assets/images/covers/cover-meditarnoite.jpg'),
  // Food, the road so far and people together, for Nutrição, Progresso and Comunidade.
  mesa: require('../../assets/images/covers/cover-mesa.jpg'),
  cafe: require('../../assets/images/covers/cover-cafe.jpg'),
  progresso: require('../../assets/images/covers/cover-progresso.jpg'),
  juntos: require('../../assets/images/covers/cover-juntos.jpg'),
} as const;
export type CoverName = keyof typeof COVERS;

/** Which part of the height a wide crop keeps, for the photos whose subject is not near the top. */
const COVER_TOP: Partial<Record<CoverName, `${number}%`>> = {
  mesa: '55%', cafe: '62%', arlivre: '38%', cardio: '42%', juntos: '35%', casa: '6%', core: '55%', ombros: '14%', peito: '6%',
  pernas: '45%', gluteos: '36%', mobilidade: '42%', meditar: '14%', respirar: '42%', postura: '62%', yoga: '55%', yoganoite: '80%',
};
/** The same for the photos in FEMALE_COVERS, which are framed differently. */
const FEMALE_COVER_TOP: Partial<Record<CoverName, `${number}%`>> = { arlivre: '20%', core: '62%', costas: '6%', fullbody: '34%', peito: '88%', pernas: '16%' };

/** Same scenes with a woman, for accounts whose profile says so. Covers missing here already show a woman. */
const FEMALE_COVERS: Partial<Record<CoverName, number>> = {
  arlivre: require('../../assets/images/covers/cover-arlivre-f.jpg'),
  bracos: require('../../assets/images/covers/cover-bracos-f.jpg'),
  core: require('../../assets/images/covers/cover-core-f.jpg'),
  costas: require('../../assets/images/covers/cover-costas-f.jpg'),
  fullbody: require('../../assets/images/covers/cover-fullbody-f.jpg'),
  ombros: require('../../assets/images/covers/cover-ombros-f.jpg'),
  peito: require('../../assets/images/covers/cover-peito-f.jpg'),
  pernas: require('../../assets/images/covers/cover-pernas-f.jpg'),
};

/** Same rules as the iPhone app (`Covers` in WorkoutsView.swift). */
const COVER_RULES: [CoverName, string[]][] = [
  ['cardio', ['cardio', 'corrida', 'hiit', 'esteira', 'aeróbic', 'aerobic', 'caminhada', 'bike', 'ciclismo']],
  ['mobilidade', ['mobilidade', 'alongamento', 'flexibilidade']],
  ['core', ['core', 'abdom', 'abdôm']],
  ['pernas', ['perna', 'quadríceps', 'quadriceps', 'inferior', 'lower']],
  ['gluteos', ['glúteo', 'gluteo', 'posterior']],
  ['peito', ['peito', 'peitoral', 'chest', 'push', 'empurrar']],
  ['costas', ['costas', 'dorsal', 'back', 'pull', 'puxar']],
  ['ombros', ['ombro', 'deltoide', 'shoulder']],
  ['bracos', ['braço', 'braco', 'bíceps', 'biceps', 'tríceps', 'triceps', 'arm']],
];

/** The muscle named first in the text wins ("Peito, Tríceps e Core" is chest). */
function firstMention(text: string): CoverName | undefined {
  let best: { name: CoverName; at: number } | undefined;
  for (const [name, words] of COVER_RULES) {
    for (const word of words) {
      const at = text.indexOf(word);
      if (at >= 0 && (!best || at < best.at)) best = { name, at };
    }
  }
  return best?.name;
}

/** Cover for a workout day: its name/focus, then its exercise names, then the full-body photo. */
export function coverFor(day: Pick<WorkoutDay, 'name' | 'focus' | 'muscle_groups' | 'exercises'> | undefined): CoverName {
  if (!day) return 'fullbody';
  const text = `${day.name ?? ''} ${day.focus ?? ''} ${(day.muscle_groups ?? []).join(' ')}`.toLowerCase();
  if (text.includes('full') || text.includes('corpo inteiro')) return 'fullbody';
  return firstMention(text) ?? firstMention(day.exercises.map((e) => e.name).join(' ').toLowerCase()) ?? 'fullbody';
}

/** Cover for free text (a session's workout name). */
export function coverForText(text: string): CoverName {
  const lower = text.toLowerCase();
  if (lower.includes('full') || lower.includes('corpo inteiro')) return 'fullbody';
  return firstMention(lower) ?? 'fullbody';
}

// ---------- Photo ----------

/** Side-lit photo: a cover image, or a dark placeholder with an optional glyph. */
export function Photo({ cover, icon: Icon, style, panoramic = false }: { cover?: CoverName; icon?: LucideIcon; style?: StyleProp<ViewStyle>; /** Across a tablet lying down: so little of the height fits that the crop moves up to keep the face. */ panoramic?: boolean }) {
  const colors = useColors();
  // Reads what is already loaded: a photo never asks the server for the profile itself.
  const female = useProfile(false).data?.gender === 'female';
  const femaleCover = female && cover ? FEMALE_COVERS[cover] : undefined;
  const top = (cover && (femaleCover ? FEMALE_COVER_TOP : COVER_TOP)[cover]) ?? '28%';
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: colors.photoWarmLow }, style]}>
      <LinearGradient
        colors={[colors.photoWarmHi, colors.photoWarmMid, colors.photoWarmLow, '#1b1511']}
        locations={[0, 0.3, 0.62, 1]}
        start={{ x: 0.85, y: 0.15 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {cover ? (
        // Tall photos with the person in the middle and the face in the upper third: a wide crop keeps the top.
        <Image source={femaleCover ?? COVERS[cover]} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition={{ left: '50%', top: panoramic ? `${parseFloat(top) * 0.6}%` : top }} accessibilityIgnoresInvertColors />
      ) : Icon ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Icon size={48} color={colors.onBadge} strokeWidth={1.1} opacity={0.8} />
        </View>
      ) : null}
    </View>
  );
}

/** Label over a photo: white on dark glass; a filled dot means live. */
export function StatusBadge({ label, live = true }: { label: string; live?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 12, borderRadius: Radius.full, backgroundColor: colors.badgeBg, alignSelf: 'flex-start' }}>
      {live ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.onBadge }} /> : null}
      <Text style={{ fontSize: 13, lineHeight: 18 }} color={colors.onBadge} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** Quiet line next to a title. */
export function Eyebrow({ text }: { text: string }) {
  return <Text muted style={{ fontSize: 15, lineHeight: 21 }} numberOfLines={1}>{text}</Text>;
}

// ---------- Hero ----------

/** Full-bleed photo with rounded bottom corners, like the home one, and an optional label at the bottom left. */
export function Hero({ cover, icon, badge, live = true, height = 320, style }: {
  cover?: CoverName;
  icon?: LucideIcon;
  badge?: string;
  live?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ height, overflow: 'hidden', borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg, borderCurve: 'continuous' }, style]}>
      <Photo cover={cover} icon={cover ? undefined : icon} style={StyleSheet.absoluteFill} />
      <LinearGradient pointerEvents="none" colors={['rgba(27,21,17,0.5)', 'rgba(27,21,17,0.28)', 'rgba(27,21,17,0)']} locations={[0, 0.5, 1]}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 148 }} />
      {badge ? <View style={{ position: 'absolute', left: Spacing.five, bottom: Spacing.five }}><StatusBadge label={badge} live={live} /></View> : null}
    </View>
  );
}

// ---------- Panel ----------

/** Block opened by a hairline (charts, reports, forms). */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return <View style={[styles.panel, { borderColor: colors.line }, style]}>{children}</View>;
}

// ---------- Metric row ----------

export type CMetric = { /** Second line under the label (\"meta 150\"). */ note?: string; value: string; unit?: string; label: string; onPress?: () => void };

/** Light numbers side by side with their unit and label, no boxes, each one centered in its column. */
export function MetricRow({ items }: { items: CMetric[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: Spacing.four }}>
      {items.map((item) => (
        <Pressable key={item.label} onPress={item.onPress} disabled={!item.onPress} accessibilityRole={item.onPress ? 'button' : undefined}
          accessibilityLabel={`${item.label}: ${item.value}${item.unit ? ` ${item.unit}` : ''}${item.note ? `, ${item.note}` : ''}`}
          style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: 2, alignItems: 'center', opacity: pressed ? 0.5 : 1 })}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
            <Text font="display" style={{ fontSize: 30, lineHeight: 38, fontVariant: ['tabular-nums'], flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit>{item.value}</Text>
            {item.unit ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={1}>{item.unit}</Text> : null}
          </View>
          <Text muted style={{ fontSize: 13, lineHeight: 18, textAlign: 'center' }} numberOfLines={2}>{item.label}</Text>
          {item.note ? <Text muted style={{ fontSize: 13, lineHeight: 18, textAlign: 'center' }} numberOfLines={1}>{item.note}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

// ---------- Week chart ----------

const WEEK_LABELS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

/** Mon–Sun columns in pale grey, the selected day in ink. */
export function WeekChart({ values, selected, height = 110, labels = WEEK_LABELS }: { values: number[]; selected?: number; height?: number; labels?: string[] }) {
  const colors = useColors();
  const top = Math.max(...values, 1);
  return (
    <View accessible accessibilityLabel="Gráfico da semana" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.three }}>
      {values.map((value, index) => {
        const on = index === selected;
        return (
          <View key={index} style={{ flex: 1, alignItems: 'center', gap: Spacing.two }}>
            <View style={{ height, width: '100%', justifyContent: 'flex-end' }}>
              <View style={{ height: Math.max(2, (height * value) / top), borderRadius: 1, backgroundColor: on ? colors.volt : colors.voltSoft }} />
            </View>
            <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: on ? '600' : '400' }} color={on ? colors.ink : colors.inkMuted}>{labels[index] ?? ''}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** "↗ 12%". */
export function TrendBadge({ text, up = true }: { text: string; up?: boolean }) {
  const colors = useColors();
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Icon size={16} color={colors.ink} strokeWidth={1.5} />
      <Text style={{ fontSize: 15, lineHeight: 21 }}>{text}</Text>
    </View>
  );
}

// ---------- Plan row ----------

/** Thumbnail, title, muted subtitle and a chevron (session plan rows). */
export function PlanRow({ title, subtitle, cover, icon, thumb, chevron = true, onPress }: {
  title: string;
  subtitle?: string;
  cover?: CoverName;
  icon?: LucideIcon;
  /** Custom 68×48 thumbnail instead of a photo. */
  thumb?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: 4, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 68, height: 48, borderRadius: Radius.sm, borderCurve: 'continuous', overflow: 'hidden' }}>
        {thumb ?? <Photo cover={cover} icon={icon} style={{ flex: 1 }} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontSize: 16, lineHeight: 22 }} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {chevron && onPress ? <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.4} /> : null}
    </Pressable>
  );
}

/** Small outlined label (muscle, equipment, level). Darker outline for the lead one. */
export function Tag({ text, accent }: { text: string; accent?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ height: 28, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1, borderColor: accent ? colors.volt : colors.lineStrong, justifyContent: 'center' }}>
      <Text color={accent ? colors.volt : colors.inkBody} style={{ fontSize: 12, lineHeight: 16, fontWeight: '500' }}>{text}</Text>
    </View>
  );
}

/** Thin progress ring on a pale track, with optional content in the middle. */
export function Ring({ progress, size = 96, width = 3, children }: { progress: number; size?: number; width?: number; children?: ReactNode }) {
  const colors = useColors();
  const r = (size - width) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress || 0));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.voltSoft} strokeWidth={width} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.volt} strokeWidth={width} fill="none" strokeLinecap="round"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      {children}
    </View>
  );
}

/** Shortcut: outline glyph, title and caption on a quiet fill. */
export function QuickCard({ icon: Icon, title, caption, onPress }: { icon: LucideIcon; title: string; caption?: string; onPress?: () => void }) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={[title, caption].filter(Boolean).join(', ')}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: Spacing.three, paddingVertical: Spacing.four, borderTopWidth: 1, borderTopColor: colors.ink, opacity: !onPress || pressed ? 0.5 : 1 })}>
      <Icon size={22} color={colors.ink} strokeWidth={1.4} />
      <View>
        <Text style={{ fontSize: 16, lineHeight: 22 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{title}</Text>
        {caption ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={1}>{caption}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Section title over a panel. */
export function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View style={{ gap: Spacing.three }}>
      <GroupTitle title={title} action={action} onAction={onAction} />
      <Panel>{children}</Panel>
    </View>
  );
}

/** Step number. */
export function StepNumber({ number }: { number: number }) {
  const colors = useColors();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.volt, alignItems: 'center', justifyContent: 'center' }}>
      <Text color={colors.onVolt} style={{ fontSize: 13, lineHeight: 17, fontWeight: '500' }}>{number}</Text>
    </View>
  );
}

/** "Série 1 ........ 40 kg × 10" line inside history panels. */
export function SetLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}>
      <Text muted style={{ fontSize: 14, lineHeight: 20 }}>{label}</Text>
      <Text font="display" style={{ fontSize: 16, lineHeight: 21, fontWeight: '500', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderTopWidth: 1, paddingTop: Spacing.four, gap: Spacing.three },
});
