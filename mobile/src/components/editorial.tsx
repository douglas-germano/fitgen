/**
 * Editorial page kit: full-bleed photos, light Inter titles and hairlines instead of cards.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { Check, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Children, Fragment, useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { Photo, type CMetric, type CoverName } from '@/components/cinematic';
import { Text, TitleAnchor, usePageColumn, useTitleRemeasure } from '@/components/ui';
import { useLayout } from '@/constants/layout';
import { DarkColors, Radius, Spacing } from '@/constants/theme';
import { SESSIONS } from '@/lib/sessions';
import type { WeekCell } from '@/lib/workout';
import { useEntryRevealed } from '@/providers/entry';
import { useColors } from '@/providers/theme';

/** Photos stay dark in both themes, so text on them always uses the dark palette. */
const ON_PHOTO = DarkColors.ink;
const ON_PHOTO_MUTED = DarkColors.inkBody;

// ---------- Type ----------

export function LightTitle({ children, size = 34, color, lines, center = false }: { children: ReactNode; size?: number; color?: string; lines?: number; center?: boolean }) {
  return (
    <Text accessibilityRole="header" color={color} numberOfLines={lines}
      style={{ fontSize: size, lineHeight: Math.round(size * 1.14), fontWeight: '300', letterSpacing: -size * 0.025, textAlign: center ? 'center' : undefined }}>{children}</Text>
  );
}

/** Section title with an optional quiet link on the right. */
export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: Spacing.three }}>
      <View style={{ flex: 1 }}><LightTitle size={24}>{title}</LightTitle></View>
      {action ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={12} style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
          <Text muted style={{ fontSize: 14, lineHeight: 20 }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Text tabs over a hairline: the open one in ink with a thin line under it, the others muted. Quieter than a
 * segmented track; `trailing` sits at the right end of the same line (a filter, a link).
 */
export function QuietTabs<T extends string>({ options, value, onChange, trailing }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  trailing?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.five, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: Spacing.five }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }} hitSlop={{ top: 8, bottom: 0, left: 8, right: 8 }}
              style={{ paddingTop: Spacing.two, paddingBottom: Spacing.three, borderBottomWidth: 1, borderBottomColor: on ? colors.ink : 'transparent', marginBottom: -StyleSheet.hairlineWidth }}>
              <Text muted={!on} style={{ fontSize: 16, lineHeight: 22, fontWeight: on ? '400' : '300' }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {trailing ? <View style={{ marginLeft: 'auto', paddingBottom: Spacing.two }}>{trailing}</View> : null}
    </View>
  );
}

/** Thin progress line (2 pt), the same one the quiet numbers use. */
export function HairlineProgress({ value }: { /** 0–1 */ value: number }) {
  const colors = useColors();
  return (
    <View style={{ height: 2, backgroundColor: colors.line }}>
      <View style={{ height: 2, width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, backgroundColor: colors.ink }} />
    </View>
  );
}

/** Small outlined pill for a quiet status ("Premium", "Concluído"): hairline border, no fill. */
export function QuietTag({ label, color }: { label: string; color?: string }) {
  const colors = useColors();
  const ink = color ?? colors.ink;
  return (
    <View style={{ alignSelf: 'center', borderRadius: Radius.full, borderWidth: StyleSheet.hairlineWidth, borderColor: ink, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text color={ink} style={{ fontSize: 12, lineHeight: 16 }}>{label}</Text>
    </View>
  );
}

// ---------- Photos ----------

/** Text at the bottom of a photo: small line, light title, meta and an optional action. */
function PhotoCopy({ over, title, meta, size, anchor = false, children }: { over?: string; title: string; meta?: string; size: number; /** The page's own large title. */ anchor?: boolean; children?: ReactNode }) {
  const line = <LightTitle size={size} color={ON_PHOTO} lines={3}>{title}</LightTitle>;
  return (
    <View style={{ gap: Spacing.two }}>
      <CopyShade />
      {over ? <Text color={ON_PHOTO} style={{ fontSize: 14, lineHeight: 20 }}>{over}</Text> : null}
      {anchor ? <TitleAnchor title={title}>{line}</TitleAnchor> : line}
      {meta ? <Text color={ON_PHOTO_MUTED} style={{ fontSize: 14, lineHeight: 20 }} numberOfLines={2}>{meta}</Text> : null}
      {/* On a tablet's wide photo the buttons keep a phone's width. */}
      {children ? <View style={{ marginTop: Spacing.three, width: '100%', maxWidth: 440 }}>{children}</View> : null}
    </View>
  );
}

/**
 * Shades a photo behind its copy, from a little above the first line down to the edge: it follows the length of the
 * text, so a pale plate or sky never sits right under it. A warm brown that matches the covers' grade (cream
 * highlights, brown shadows), so the rest of the photo still reads as daylight.
 */
function CopyShade() {
  return (
    <LinearGradient pointerEvents="none" colors={['rgba(27,21,17,0)', 'rgba(27,21,17,0.14)', 'rgba(27,21,17,0.5)', 'rgba(27,21,17,0.74)']} locations={[0, 0.12, 0.36, 1]}
      style={{ position: 'absolute', left: -1000, right: -1000, top: -72, bottom: -40 }} />
  );
}

/** Soft shade under the status bar, so the clock and the white buttons stay visible over a bright window or sky. */
export function TopShade() {
  return (
    <LinearGradient pointerEvents="none" colors={['rgba(27,21,17,0.5)', 'rgba(27,21,17,0.28)', 'rgba(27,21,17,0)']} locations={[0, 0.5, 1]}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 148 }} />
  );
}

/** Edge-to-edge opening photo of a screen. Behind the entry curtain it waits slightly zoomed in, then settles as the curtain opens. */
export function PhotoHero({ height, cover, over, title, meta, onPress, children, radius = 0 }: {
  height: number;
  /** Rounds the bottom corners (the top ones run under the status bar). */
  radius?: number;
  cover: CoverName;
  over?: string;
  title: string;
  meta?: string;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const { wide, width } = useLayout();
  const column = usePageColumn();
  const remeasure = useTitleRemeasure();
  const revealed = useEntryRevealed();
  const reducedMotion = useReducedMotion();
  const settle = useSharedValue(revealed || reducedMotion ? 1 : 0);
  useEffect(() => {
    if (revealed) settle.set(withTiming(1, { duration: 1300, easing: Easing.out(Easing.cubic) }));
  }, [revealed, settle]);
  const zoom = useAnimatedStyle(() => ({ transform: [{ scale: 1.14 - 0.14 * settle.get() }] }));
  const rise = useAnimatedStyle(() => ({ opacity: settle.get(), transform: [{ translateY: 28 * (1 - settle.get()) }] }));
  return (
    <View style={{ height, justifyContent: 'flex-end', overflow: 'hidden', borderBottomLeftRadius: radius, borderBottomRightRadius: radius, borderCurve: 'continuous' }}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={onPress ? `Ver ${title}` : undefined}>
        <Animated.View style={[StyleSheet.absoluteFill, zoom]}><Photo cover={cover} style={StyleSheet.absoluteFill} panoramic={width > height * 1.6} /></Animated.View>
        <TopShade />
      </Pressable>
      {/* The button and the small lines arrive with the data and push the title up. */}
      <Animated.View pointerEvents="box-none" onLayout={remeasure} style={[{ width: '100%', maxWidth: wide ? column + 2 * Spacing.five : 480, alignSelf: 'center', paddingHorizontal: Spacing.five, paddingBottom: Spacing.six }, rise]}>
        <PhotoCopy anchor over={over} title={title} meta={meta} size={40}>{children}</PhotoCopy>
      </Animated.View>
    </View>
  );
}

/** Photo with its copy inside: a tall one in the week carousel, a wide one between lists. */
export function PhotoStory({ cover, icon, over, title, meta, done, onPress, children, titleSize = 28, style }: {
  cover?: CoverName;
  /** Glyph on a plain dark photo when there is no cover. */
  icon?: LucideIcon;
  over?: string;
  title: string;
  meta?: string;
  done?: boolean;
  onPress?: () => void;
  children?: ReactNode;
  titleSize?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    // Same corner as the bottom sheets and the opening photo, so every photo belongs to the same family.
    <View style={[{ borderRadius: Radius.lg, borderCurve: 'continuous', overflow: 'hidden', justifyContent: 'flex-end' }, style]}>
      <Pressable style={({ pressed }) => [StyleSheet.absoluteFill, { opacity: pressed ? 0.88 : 1 }]} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={[over, title, meta, done ? 'Feito' : null].filter(Boolean).join('. ')}>
        <Photo cover={cover} icon={icon} style={StyleSheet.absoluteFill} />
      </Pressable>
      {done ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: Spacing.four, right: Spacing.four, width: 28, height: 28, borderRadius: 14, backgroundColor: ON_PHOTO, alignItems: 'center', justifyContent: 'center' }}>
          <Check size={16} color={DarkColors.surface} strokeWidth={1.6} />
        </View>
      ) : null}
      <View pointerEvents="box-none" style={{ padding: Spacing.five }}>
        <PhotoCopy over={over} title={title} meta={meta} size={titleSize}>{children}</PhotoCopy>
      </View>
    </View>
  );
}

/** Main action on a photo: white with black text, in both themes. */
export function PhotoAction({ title, icon: Icon, onPress, disabled }: { title: string; icon?: LucideIcon; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => ({ height: 56, flexDirection: 'row', gap: Spacing.two, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.five, backgroundColor: pressed ? DarkColors.voltStrong : ON_PHOTO, opacity: disabled ? 0.6 : 1 })}>
      {Icon ? <Icon size={18} color={DarkColors.onVolt} strokeWidth={1.8} /> : null}
      <Text color={DarkColors.onVolt} style={{ fontSize: 16, lineHeight: 22, fontWeight: '500' }}>{title}</Text>
    </Pressable>
  );
}

/** Secondary action on a photo: white outline. */
export function PhotoButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({ height: 56, borderRadius: Radius.full, borderWidth: 1, borderColor: ON_PHOTO, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.five, opacity: pressed ? 0.6 : 1 })}>
      <Text color={ON_PHOTO} style={{ fontSize: 16, lineHeight: 22, fontWeight: '500' }}>{title}</Text>
    </Pressable>
  );
}

// ---------- Numbers ----------

export type QuietMetric = CMetric & { /** 0–1: draws a thin progress line under the number. */ progress?: number; /** Second muted line ("meta 1.400"). */ note?: string };

/** Three light numbers side by side, no boxes. */
export function QuietMetrics({ items }: { items: QuietMetric[] }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: Spacing.five }}>
      {items.map((item) => (
        <Pressable key={item.label} onPress={item.onPress} disabled={!item.onPress} accessibilityRole={item.onPress ? 'button' : undefined}
          accessibilityLabel={`${item.label}: ${item.value}${item.unit ? ` ${item.unit}` : ''}${item.note ? `, ${item.note}` : ''}`}
          style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: Spacing.one, opacity: pressed ? 0.5 : 1 })}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
            <Text style={{ fontSize: 32, lineHeight: 40, fontWeight: '300', letterSpacing: -0.8, fontVariant: ['tabular-nums'], flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit>{item.value}</Text>
            {item.unit ? <Text muted style={{ fontSize: 13, lineHeight: 18 }}>{item.unit}</Text> : null}
          </View>
          {item.progress !== undefined ? (
            <View style={{ height: 2, backgroundColor: colors.line, marginBottom: Spacing.one }}>
              <View style={{ height: 2, width: `${Math.round(Math.max(0, Math.min(1, item.progress)) * 100)}%`, backgroundColor: colors.volt }} />
            </View>
          ) : null}
          <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={1}>{item.label}</Text>
          {item.note ? <Text muted style={{ fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{item.note}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

// ---------- Week ----------

/** Number of a day: days with movement are filled, planned ones have a dot (paler for a guided session), today is underlined. */
export function DayMark({ cell }: { cell: WeekCell }) {
  const colors = useColors();
  return (
    <View style={{ width: 40, alignItems: 'center', gap: Spacing.two }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: cell.done ? colors.ink : 'transparent' }}>
        {cell.done
          ? <Check size={17} color={colors.surface} strokeWidth={1.6} />
          : <Text muted={!cell.day && !cell.practice && !cell.today} style={{ fontSize: 18, lineHeight: 24, fontWeight: cell.today ? '500' : '300', fontVariant: ['tabular-nums'] }}>{cell.date.getDate()}</Text>}
      </View>
      <View style={{ height: 3, width: cell.today ? 20 : 3, borderRadius: 2, backgroundColor: cell.today ? colors.volt : !cell.done && cell.day ? colors.inkMuted : !cell.done && cell.practice ? colors.lineStrong : 'transparent' }} />
    </View>
  );
}

export function dayLabel(cell: WeekCell) {
  const state = cell.done ? 'feito' : cell.day ? 'treino planejado' : cell.practice ? `${SESSIONS[cell.practice].title} no plano` : 'livre';
  return `${cell.weekday}, ${cell.date.getDate()}, ${state}${cell.today ? ', hoje' : ''}`;
}

/** Monday to Sunday of this week. */
export function WeekStrip({ cells }: { cells: WeekCell[] }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {cells.map((cell) => (
        <View key={cell.date.toISOString()} accessible accessibilityLabel={dayLabel(cell)} style={{ alignItems: 'center', gap: Spacing.two }}>
          <Text muted={!cell.today} style={{ fontSize: 12, lineHeight: 16, fontWeight: cell.today ? '600' : '400' }}>{cell.weekday}</Text>
          <DayMark cell={cell} />
        </View>
      ))}
    </View>
  );
}

// ---------- Lists ----------

/** Rows split by hairlines, straight on the page. */
export function PlainList({ children }: { children: ReactNode }) {
  const colors = useColors();
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View>
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 && <View style={{ height: 1, backgroundColor: colors.line }} />}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

export function PlainRow({ icon: Icon, title, caption, value, note, onPress, trailing }: {
  icon?: LucideIcon;
  title: string;
  caption?: string | null;
  value?: string | null;
  /** Second line under the value ("+2 kg"). */
  note?: string | null;
  onPress?: () => void;
  /** Replaces the chevron (a "+" on rows that act in place). */
  trailing?: ReactNode;
}) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={[title, value, note, caption].filter(Boolean).join('. ')}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: Spacing.four, minHeight: 64, paddingVertical: Spacing.three, opacity: pressed ? 0.5 : 1 })}>
      {Icon ? <Icon size={22} color={colors.ink} strokeWidth={1.4} /> : null}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontSize: 16, lineHeight: 22 }} numberOfLines={1}>{title}</Text>
        {caption ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={2}>{caption}</Text> : null}
      </View>
      {value ? (
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={{ fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums'] }}>{value}</Text>
          {note ? <Text color={colors.voltInk} style={{ fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] }}>{note}</Text> : null}
        </View>
      ) : null}
      {trailing ?? (onPress ? <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.4} /> : null)}
    </Pressable>
  );
}
