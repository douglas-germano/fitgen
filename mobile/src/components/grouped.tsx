import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';

import { HeaderButton, Text } from '@/components/ui';
import { displayFontFor, Radius, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';

/**
 * Screen kit (same as the iPhone app's `Volt.swift`, Cinematic look): rounded bordered groups of rows
 * with inset dividers and amber outline glyphs, square shortcut tiles and header cards.
 */

/** Glyph colors for tiles and metrics: warm, low-saturation tones around the one amber accent. */
export const TileColors = {
  orange: '#f2b23a',
  purple: '#c9a27a',
  blue: '#9db0b8',
  green: '#d9c29a',
  red: '#e0794f',
} as const;

export const GROUP_RADIUS = Radius.md;

/** Centered column used by every screen in this layout. */
export const SCREEN_COLUMN: ViewStyle = { width: '100%', maxWidth: 480, alignSelf: 'center', gap: Spacing.four };

/** Untitled top bar of a pushed screen: back on the left, optional actions on the right. */
export function BackBar({ children }: { children?: ReactNode }) {
  return (
    <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two }}>
      <HeaderButton icon={ChevronLeft} label="Voltar" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
      {children ? <View style={{ flexDirection: 'row', gap: Spacing.two }}>{children}</View> : null}
    </View>
  );
}

/** Big uppercase page title under a floating BackBar (pushed screens), with an optional muted line. */
export function ScreenTitle({ title, subtitle }: { title: string; subtitle?: string | null }) {
  return (
    <View style={{ gap: 2, paddingHorizontal: Spacing.two }}>
      <Text accessibilityRole="header" font="display" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700', textTransform: 'uppercase' }}>{title}</Text>
      {subtitle ? <Text muted style={{ fontSize: 13 }}>{subtitle}</Text> : null}
    </View>
  );
}

/** Bold section title that sits outside a group or card. */
export function GroupTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.two, gap: Spacing.two }}>
      <Text accessibilityRole="header" font="display" style={{ flex: 1, fontSize: 18, lineHeight: 24, fontWeight: '600' }}>{title}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ fontSize: 12, fontWeight: '500' }} color={colors.voltInk}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Small uppercase label over a group (iPhone grouped-list section header). */
export function SectionLabel({ text }: { text: string }) {
  return (
    <Text muted style={{ fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 1.5, textTransform: 'uppercase', paddingHorizontal: Spacing.four, marginBottom: -Spacing.two }}>{text}</Text>
  );
}

/** Group row with a label on the left and a right-aligned number field with its unit (iPhone form rows). */
export function FieldRow({ label, value, onChangeText, unit, decimal = true, placeholder = '—' }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  unit?: string;
  decimal?: boolean;
  placeholder?: string;
}) {
  const colors = useColors();
  return (
    <View style={[styles.row, { minHeight: 52 }]}>
      <Text style={{ flex: 1, fontSize: 15, fontWeight: '500' }}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} keyboardType={decimal ? 'decimal-pad' : 'number-pad'} placeholder={placeholder}
        placeholderTextColor={colors.inkMuted} selectionColor={colors.volt} cursorColor={colors.volt} accessibilityLabel={label}
        style={{ minWidth: 70, textAlign: 'right', color: colors.ink, fontSize: 20, fontFamily: displayFontFor(600), padding: 0 }} />
      {unit ? <Text font="display" muted style={{ width: 36, fontSize: 14, fontWeight: '500' }}>{unit}</Text> : null}
    </View>
  );
}

/** Rounded group of rows with inset dividers, like the system settings lists. */
export function Group({ title, action, onAction, children, nativeID }: {
  title?: string;
  action?: string;
  onAction?: () => void;
  children: ReactNode;
  nativeID?: string;
}) {
  const colors = useColors();
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View nativeID={nativeID} style={{ gap: Spacing.three }}>
      {title ? <GroupTitle title={title} action={action} onAction={onAction} /> : null}
      <View style={[styles.group, { backgroundColor: colors.surfaceSunken, borderColor: colors.line }]}>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 && <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 56, marginRight: Spacing.four }} />}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

export function GroupRow({ icon: Icon, leading, title, caption, captionLines = 2, value, dot, onPress, accessibilityLabel, chevron = true }: {
  icon?: LucideIcon;
  /** Custom 24px leading view instead of an icon (avatar, mascot). */
  leading?: ReactNode;
  title: string;
  /** Muted second line. */
  caption?: string | null;
  captionLines?: number;
  accessibilityLabel?: string;
  /** Muted text before the chevron ("Versão: 1.0.12", "82,4 kg"). */
  value?: string | null;
  /** Small red attention dot after the title. */
  dot?: boolean;
  onPress?: () => void;
  /** Hide the trailing chevron on a pressable row that toggles instead of navigating. */
  chevron?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={accessibilityLabel} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceChip : 'transparent' }]}>
      <View style={{ width: 24, alignItems: 'center' }}>
        {leading ?? (Icon && <Icon size={22} color={colors.volt} strokeWidth={1.6} />)}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          <Text style={{ fontSize: 15, lineHeight: 21, fontWeight: '500', flexShrink: 1 }} numberOfLines={1}>{title}</Text>
          {dot && <View style={[styles.dot, { backgroundColor: colors.danger }]} />}
        </View>
        {caption ? <Text muted style={{ fontSize: 12, lineHeight: 17 }} numberOfLines={captionLines}>{caption}</Text> : null}
      </View>
      {value ? <Text muted style={{ fontSize: 14, maxWidth: '50%', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{value}</Text> : null}
      {onPress && chevron && <ChevronRight size={16} color={colors.inkMuted} />}
    </Pressable>
  );
}

/** Group row with a larger leading view (avatar, club photo, thumbnail) and an optional trailing control. */
export function MediaRow({ leading, title, caption, captionLines = 2, value, trailing, onPress, accessibilityLabel, chevron = true }: {
  leading: ReactNode;
  title: string;
  caption?: string | null;
  captionLines?: number;
  value?: string | null;
  /** Control at the end of the row (a button), shown instead of the chevron. */
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  chevron?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={accessibilityLabel} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => [styles.mediaRow, { backgroundColor: pressed ? colors.surfaceChip : 'transparent' }]}>
      {leading}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontSize: 16, lineHeight: 22 }} numberOfLines={1}>{title}</Text>
        {caption ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={captionLines}>{caption}</Text> : null}
      </View>
      {value ? <Text muted style={{ fontSize: 14, maxWidth: '40%', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{value}</Text> : null}
      {trailing ?? (onPress && chevron && <ChevronRight size={16} color={colors.inkMuted} />)}
    </Pressable>
  );
}

export function TileRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: Spacing.three, alignItems: 'stretch' }}>{children}</View>;
}

/** Square shortcut tile: colored glyph, optional big value, title and caption. */
export function Tile({ icon: Icon, color, title, value, caption, selected, onPress, role = 'button' }: {
  icon: LucideIcon;
  color: string;
  title: string;
  value?: string;
  caption?: string;
  selected?: boolean;
  onPress?: () => void;
  role?: 'button' | 'tab';
}) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole={role} aria-selected={role === 'tab' ? !!selected : undefined}
      accessibilityLabel={[title, value, caption].filter(Boolean).join('. ')} onPress={onPress} disabled={!onPress}
      style={({ pressed }) => [styles.tile, {
        backgroundColor: pressed ? colors.surfaceChip : colors.surfaceSunken,
        borderColor: selected ? colors.volt : colors.line,
        borderWidth: selected ? 1.5 : 1,
      }]}>
      <Icon size={28} color={color} strokeWidth={1.8} />
      {value ? (
        <Text font="display" style={{ textAlign: 'center', fontSize: 22, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      ) : null}
      <Text variant="titleSm" style={{ textAlign: 'center', fontSize: 14, lineHeight: 18 }} numberOfLines={2}>{title}</Text>
      {caption ? <Text muted style={{ textAlign: 'center', fontSize: 12, lineHeight: 16 }} numberOfLines={3}>{caption}</Text> : null}
    </Pressable>
  );
}

/** Card with a "Title  value >" header row, like "Minhas medalhas  13 >". */
export function HeaderCard({ title, value, onPress, action, children }: {
  title: string;
  value?: string | null;
  onPress?: () => void;
  /** Small control at the end of the header (e.g. an edit button), instead of the chevron. */
  action?: ReactNode;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={[styles.group, { backgroundColor: colors.surfaceSunken, borderColor: colors.line }]}>
      <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress}
        style={({ pressed }) => [styles.headerRow, { opacity: pressed ? 0.7 : 1 }]}>
        <Text font="display" style={{ flex: 1, fontSize: 18, lineHeight: 24, fontWeight: '600' }} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        {value ? <Text muted style={{ fontSize: 15, lineHeight: 20, flexShrink: 1 }} numberOfLines={1}>{value}</Text> : null}
        {action ?? (onPress && <ChevronRight size={18} color={colors.inkMuted} />)}
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { borderRadius: GROUP_RADIUS, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 1 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.four, minHeight: 56,
    paddingHorizontal: Spacing.four, paddingVertical: Spacing.three,
  },
  mediaRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 64,
    paddingLeft: Spacing.three, paddingRight: Spacing.four, paddingVertical: Spacing.three,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  tile: {
    flex: 1, minWidth: 0, borderRadius: Radius.md - 4, borderCurve: 'continuous', borderWidth: 1, alignItems: 'center',
    paddingVertical: Spacing.four, paddingHorizontal: Spacing.two, gap: Spacing.one,
  },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
    paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: Spacing.three,
  },
});
