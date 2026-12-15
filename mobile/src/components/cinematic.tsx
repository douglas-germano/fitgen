/**
 * FitGen Cinematic screen kit — React Native port of the iPhone app's `Design/Cinematic.swift`:
 * warm photo cards with a status badge, a hero photo that fades into the background, three-column
 * metric rows, the Mon–Sun bar chart, a trend pill, plan rows with thumbnails and the eyebrow tagline.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowDownRight, ArrowUpRight, Bookmark, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { GroupTitle } from '@/components/grouped';
import { Text } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import type { WorkoutDay } from '@/types/api';

// ---------- Cover photos ----------

const COVERS = {
  bracos: require('../../assets/images/covers/cover-bracos.jpg'),
  cardio: require('../../assets/images/covers/cover-cardio.jpg'),
  core: require('../../assets/images/covers/cover-core.jpg'),
  costas: require('../../assets/images/covers/cover-costas.jpg'),
  fullbody: require('../../assets/images/covers/cover-fullbody.jpg'),
  gluteos: require('../../assets/images/covers/cover-gluteos.jpg'),
  mobilidade: require('../../assets/images/covers/cover-mobilidade.jpg'),
  ombros: require('../../assets/images/covers/cover-ombros.jpg'),
  peito: require('../../assets/images/covers/cover-peito.jpg'),
  pernas: require('../../assets/images/covers/cover-pernas.jpg'),
} as const;
export type CoverName = keyof typeof COVERS;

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

/** Warm side-lit photo: a cover image, or the warm placeholder with an optional glyph. */
export function Photo({ cover, icon: Icon, style }: { cover?: CoverName; icon?: LucideIcon; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return (
    <View style={[{ overflow: 'hidden', backgroundColor: colors.photoWarmLow }, style]}>
      <LinearGradient
        colors={[colors.photoWarmHi, colors.photoWarmMid, colors.photoWarmLow, colors.surface]}
        locations={[0, 0.3, 0.62, 1]}
        start={{ x: 0.85, y: 0.15 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {cover ? (
        // Covers keep the athlete on the right third, so they are cropped from the right.
        <Image source={COVERS[cover]} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="right" accessibilityIgnoresInvertColors />
      ) : Icon ? (
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Icon size={52} color={colors.surface} strokeWidth={1.5} opacity={0.55} />
        </View>
      ) : null}
    </View>
  );
}

/** Status badge over a photo: dark glass, amber border, a dot (green = live) and a label. */
export function StatusBadge({ label, live = true }: { label: string; live?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 26, paddingHorizontal: 9, borderRadius: Radius.sm, borderWidth: 1, borderColor: colors.volt, backgroundColor: colors.badgeBg, alignSelf: 'flex-start' }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: live ? colors.live : colors.volt }} />
      <Text style={{ fontSize: 11, lineHeight: 14, fontWeight: '600' }} color={colors.onBadge} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** Sign-in backdrop: the full-body cover over the top 62% of the screen, fading into the background. */
export function AuthBackground({ intensity = 0.5 }: { intensity?: number }) {
  const colors = useColors();
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <View style={{ height: '62%', opacity: Math.min(1, 0.35 + intensity * 0.65) }}>
        <Image source={COVERS.fullbody} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="right" />
        <LinearGradient colors={[`${colors.surface}59`, `${colors.surface}33`, colors.surface]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      </View>
    </View>
  );
}

/** Left-aligned eyebrow + big uppercase title (sign-in screens). */
export function AuthTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <View accessible accessibilityRole="header" style={{ gap: 6 }}>
      <Eyebrow text={eyebrow} />
      <Text variant="display" style={{ fontSize: 42, lineHeight: 46 }}>{title}</Text>
    </View>
  );
}

/** Centered uppercase Oswald screen title with an optional eyebrow tagline (iPhone "CScreenHeader"). */
export function ScreenHeader({ title, eyebrow }: { title: string; eyebrow?: string }) {
  return (
    <View accessible accessibilityRole="header" style={{ alignItems: 'center', gap: 6, paddingHorizontal: Spacing.six }}>
      <Text font="display" style={{ fontSize: 36, lineHeight: 42, fontWeight: '700', textTransform: 'uppercase', textAlign: 'center' }} numberOfLines={1} adjustsFontSizeToFit>{title}</Text>
      {eyebrow ? <Eyebrow text={eyebrow} /> : null}
    </View>
  );
}

/** Uppercase eyebrow tagline with wide tracking. */
export function Eyebrow({ text }: { text: string }) {
  return <Text muted style={{ fontSize: 10, lineHeight: 14, letterSpacing: 4.2, textTransform: 'uppercase' }} numberOfLines={1}>{text}</Text>;
}

// ---------- Photo card ----------

/** Horizontal card: warm photo on the left with a status badge, Oswald title, amber category, caption and meta. */
export function PhotoCard({ title, category, caption, meta, badge, live = true, cover, icon, bookmark = true, onPress }: {
  title: string;
  category: string;
  caption?: string;
  meta?: string;
  badge?: string;
  live?: boolean;
  cover?: CoverName;
  icon?: LucideIcon;
  bookmark?: boolean;
  onPress?: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[badge, title, category, caption, meta].filter(Boolean).join('. ')}
      style={({ pressed }) => [styles.photoCard, { backgroundColor: colors.surfaceSunken, borderColor: colors.line, transform: [{ scale: pressed ? 0.98 : 1 }] }]}>
      <Photo cover={cover} icon={icon} style={{ width: 150, height: '100%' }} />
      {badge ? <View style={{ position: 'absolute', left: 10, bottom: 10 }}><StatusBadge label={badge} live={live} /></View> : null}
      <View style={{ flex: 1, minWidth: 0, padding: Spacing.three, gap: 2 }}>
        <Text font="display" style={{ fontSize: 20, lineHeight: 25, fontWeight: '600' }} numberOfLines={2}>{title}</Text>
        <Text font="display" color={colors.volt} style={{ fontSize: 15, lineHeight: 20, fontWeight: '500' }} numberOfLines={1}>{category}</Text>
        {caption ? <Text muted style={{ fontSize: 12, lineHeight: 16, marginTop: 4 }} numberOfLines={2}>{caption}</Text> : null}
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text muted style={{ flex: 1, fontSize: 11, lineHeight: 14, fontWeight: '500' }} numberOfLines={1}>{meta}</Text>
          {bookmark ? <Bookmark size={15} color={colors.ink} strokeWidth={1.8} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

// ---------- Hero ----------

/** Full-bleed warm photo that fades into the background over its last 120 pt, with a tilted status badge. */
export function Hero({ cover, icon, badge, live = true, height = 270, style }: {
  cover?: CoverName;
  icon?: LucideIcon;
  badge?: string;
  live?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  return (
    <View style={[{ height, overflow: 'hidden' }, style]}>
      <Photo cover={cover} icon={cover ? undefined : icon} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[`${colors.surface}00`, colors.surface]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 }} pointerEvents="none" />
      {badge ? (
        <View style={{ position: 'absolute', right: Spacing.five, bottom: 36, transform: [{ rotate: '-5deg' }] }}>
          <StatusBadge label={badge} live={live} />
        </View>
      ) : null}
    </View>
  );
}

// ---------- Panel ----------

/** Bordered surface panel (charts, reports). */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return <View style={[styles.panel, { backgroundColor: colors.surfaceSunken, borderColor: colors.line }, style]}>{children}</View>;
}

// ---------- Metric row ----------

export type CMetric = { value: string; unit?: string; label: string; onPress?: () => void };

/** Three columns of Oswald numbers with a muted unit and label, split by hairlines, lines above and below. */
/** Each value and label is centered in its column (all screens; `center={false}` aligns left). */
export function MetricRow({ items, center = true }: { items: CMetric[]; center?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', paddingVertical: Spacing.four, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line }}>
      {items.map((item, index) => (
        <Fragment key={item.label}>
          {index > 0 && <View style={{ width: 1, marginVertical: 2, backgroundColor: colors.line }} />}
          <Pressable onPress={item.onPress} disabled={!item.onPress} accessibilityRole={item.onPress ? 'button' : undefined}
            accessibilityLabel={`${item.label}: ${item.value}${item.unit ? ` ${item.unit}` : ''}`}
            style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: 4, paddingLeft: center || index === 0 ? 0 : Spacing.three, paddingHorizontal: center ? Spacing.one : undefined, alignItems: center ? 'center' : undefined, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3, justifyContent: center ? 'center' : undefined }}>
              <Text font="display" style={{ fontSize: 26, lineHeight: 32, fontWeight: '600', fontVariant: ['tabular-nums'], flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit>{item.value}</Text>
              {item.unit ? <Text font="display" muted style={{ fontSize: 13, lineHeight: 17, fontWeight: '500' }} numberOfLines={1}>{item.unit}</Text> : null}
            </View>
            <Text muted style={{ fontSize: 11, lineHeight: 14, fontWeight: '500', textAlign: center ? 'center' : undefined }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{item.label}</Text>
          </Pressable>
        </Fragment>
      ))}
    </View>
  );
}

// ---------- Week chart ----------

const WEEK_LABELS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

/** Mon–Sun rounded columns in dim amber, the selected day in full amber. */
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
              <View style={{ height: Math.max(8, (height * value) / top), borderRadius: 6, borderCurve: 'continuous', backgroundColor: on ? colors.volt : colors.voltSoft }} />
            </View>
            <Text style={{ fontSize: 10, lineHeight: 13, fontWeight: on ? '600' : '400' }} color={on ? colors.ink : colors.inkMuted}>{labels[index] ?? ''}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** Pill with an amber border: "↗ 12%". */
export function TrendBadge({ text, up = true }: { text: string; up?: boolean }) {
  const colors = useColors();
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 26, paddingHorizontal: 10, borderRadius: Radius.full, borderWidth: 1, borderColor: colors.volt }}>
      <Icon size={12} color={colors.volt} strokeWidth={2.6} />
      <Text color={colors.volt} style={{ fontSize: 12, lineHeight: 16, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

// ---------- Plan row ----------

/** Thumbnail, Oswald title, muted subtitle and a chevron (session plan rows). */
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
        <Text font="display" style={{ fontSize: 16, lineHeight: 21, fontWeight: '500' }} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text muted style={{ fontSize: 11, lineHeight: 15 }} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {chevron && onPress ? <ChevronRight size={16} color={colors.inkMuted} /> : null}
    </Pressable>
  );
}

/** Small outlined label (muscle, equipment, level). Amber for the lead one. */
export function Tag({ text, accent }: { text: string; accent?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ height: 28, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1, borderColor: accent ? colors.volt : colors.lineStrong, justifyContent: 'center' }}>
      <Text color={accent ? colors.volt : colors.inkBody} style={{ fontSize: 12, lineHeight: 16, fontWeight: '500' }}>{text}</Text>
    </View>
  );
}

/** Progress ring in amber on a dim track, with optional content in the middle. */
export function Ring({ progress, size = 96, width = 10, children }: { progress: number; size?: number; width?: number; children?: ReactNode }) {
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

/** Bordered shortcut card: amber glyph, Oswald uppercase title, muted caption. */
export function QuickCard({ icon: Icon, title, caption, onPress }: { icon: LucideIcon; title: string; caption?: string; onPress?: () => void }) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={[title, caption].filter(Boolean).join(', ')}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: 4, padding: Spacing.three, borderRadius: Radius.md, borderCurve: 'continuous', backgroundColor: pressed ? colors.voltStrong : colors.volt, opacity: onPress ? 1 : 0.5, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon size={18} color={colors.onVolt} strokeWidth={2.2} />
        <Text font="display" color={colors.onVolt} style={{ flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '600', textTransform: 'uppercase' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{title}</Text>
      </View>
      {caption ? <Text color={colors.onVolt} style={{ fontSize: 11, lineHeight: 14, opacity: 0.75 }} numberOfLines={1}>{caption}</Text> : null}
    </Pressable>
  );
}

/** Section title over a bordered panel. */
export function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View style={{ gap: Spacing.three }}>
      <GroupTitle title={title} action={action} onAction={onAction} />
      <Panel>{children}</Panel>
    </View>
  );
}

/** Amber numbered dot for steps. */
export function StepNumber({ number }: { number: number }) {
  const colors = useColors();
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.volt, alignItems: 'center', justifyContent: 'center' }}>
      <Text font="display" color={colors.onVolt} style={{ fontSize: 13, lineHeight: 17, fontWeight: '700' }}>{number}</Text>
    </View>
  );
}

/** "SÉRIE 1 ........ 40 kg × 10" line inside history panels. */
export function SetLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 }}>
      <Text muted style={{ fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' }}>{label}</Text>
      <Text font="display" style={{ fontSize: 16, lineHeight: 21, fontWeight: '500', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  photoCard: { flexDirection: 'row', height: 150, borderRadius: Radius.md, borderCurve: 'continuous', borderWidth: 1, overflow: 'hidden' },
  panel: { borderRadius: Radius.md, borderCurve: 'continuous', borderWidth: 1, padding: Spacing.four, gap: Spacing.three },
});
