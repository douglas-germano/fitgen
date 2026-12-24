import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Children, Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';

import { HeaderButton, Text } from '@/components/ui';
import { displayFontFor, Radius, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';

/**
 * Screen kit: lists straight on the page, split by hairlines, with light section titles and outline
 * glyphs. Groups bleed by the row padding, so their text lines up with the page gutter.
 */

export const GROUP_RADIUS = Radius.sm;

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

/** Big page title under a floating BackBar (pushed screens), with an optional muted line. */
export function ScreenTitle({ title, subtitle }: { title: string; subtitle?: string | null }) {
  return (
    <View style={{ gap: Spacing.one }}>
      <Text accessibilityRole="header" font="display" style={{ fontSize: 36, lineHeight: 42 }}>{title}</Text>
      {subtitle ? <Text muted style={{ fontSize: 13 }}>{subtitle}</Text> : null}
    </View>
  );
}

/** Light section title that sits outside a group or card. */
export function GroupTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: Spacing.three }}>
      <Text accessibilityRole="header" font="display" style={{ flex: 1, fontSize: 24, lineHeight: 30 }}>{title}</Text>
      {action ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
          <Text muted style={{ fontSize: 14, lineHeight: 20 }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Section label over a group. */
export function SectionLabel({ text }: { text: string }) {
  return (
    <Text accessibilityRole="header" font="display" style={{ fontSize: 24, lineHeight: 30, marginTop: Spacing.four, marginBottom: -Spacing.two }}>{text}</Text>
  );
}

/** Group row with a label on the left and a right-aligned number field with its unit . */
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
        style={{ minWidth: 70, textAlign: 'right', color: colors.ink, fontSize: 20, fontFamily: displayFontFor(20), padding: 0 }} />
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
      <View style={styles.group}>
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 && <View style={{ height: 1, backgroundColor: colors.line, marginHorizontal: Spacing.four }} />}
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
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.5 : 1 }]}>
      <View style={{ width: 24, alignItems: 'center' }}>
        {leading ?? (Icon && <Icon size={22} color={colors.ink} strokeWidth={1.4} />)}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          <Text style={{ fontSize: 16, lineHeight: 22, flexShrink: 1 }} numberOfLines={1}>{title}</Text>
          {dot && <View style={[styles.dot, { backgroundColor: colors.danger }]} />}
        </View>
        {caption ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={captionLines}>{caption}</Text> : null}
      </View>
      {value ? <Text muted style={{ fontSize: 14, maxWidth: '50%', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{value}</Text> : null}
      {onPress && chevron && <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.4} />}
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
      style={({ pressed }) => [styles.mediaRow, { opacity: pressed ? 0.5 : 1 }]}>
      {leading}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontSize: 16, lineHeight: 22 }} numberOfLines={1}>{title}</Text>
        {caption ? <Text muted style={{ fontSize: 13, lineHeight: 18 }} numberOfLines={captionLines}>{caption}</Text> : null}
      </View>
      {value ? <Text muted style={{ fontSize: 14, maxWidth: '40%', fontVariant: ['tabular-nums'] }} numberOfLines={1}>{value}</Text> : null}
      {trailing ?? (onPress && chevron && <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.4} />)}
    </Pressable>
  );
}

export function TileRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: Spacing.three, alignItems: 'stretch' }}>{children}</View>;
}

/** Square shortcut tile: outline glyph, optional big value, title and caption. */
export function Tile({ icon: Icon, title, value, caption, selected, onPress, role = 'button' }: {
  icon: LucideIcon;
  title: string;
  value?: string;
  caption?: string;
  selected?: boolean;
  onPress?: () => void;
  role?: 'button' | 'tab';
}) {
  const colors = useColors();
  const ink = selected ? colors.onVolt : colors.ink;
  return (
    <Pressable accessibilityRole={role} aria-selected={role === 'tab' ? !!selected : undefined}
      accessibilityLabel={[title, value, caption].filter(Boolean).join('. ')} onPress={onPress} disabled={!onPress}
      style={({ pressed }) => [styles.tile, {
        backgroundColor: selected ? colors.volt : pressed ? colors.surfaceChip : 'transparent',
        borderTopWidth: 1, borderTopColor: colors.ink, borderRadius: 0,
      }]}>
      <Icon size={24} color={ink} strokeWidth={1.3} />
      {value ? (
        <Text font="display" color={ink} style={{ textAlign: 'center', fontSize: 28, lineHeight: 34, fontWeight: '600', fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      ) : null}
      <Text variant="titleSm" color={ink} style={{ textAlign: 'center', fontSize: 14, lineHeight: 18 }} numberOfLines={2}>{title}</Text>
      {caption ? <Text color={selected ? colors.voltSoft : colors.inkMuted} style={{ textAlign: 'center', fontSize: 12, lineHeight: 16 }} numberOfLines={3}>{caption}</Text> : null}
    </Pressable>
  );
}

/** Block with a "Title  value >" header row, like "Minhas medalhas  13 >". */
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
    <View style={styles.group}>
      <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress}
        style={({ pressed }) => [styles.headerRow, { opacity: pressed ? 0.7 : 1 }]}>
        <Text font="display" style={{ flex: 1, fontSize: 24, lineHeight: 30 }} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        {value ? <Text muted style={{ fontSize: 15, lineHeight: 20, flexShrink: 1 }} numberOfLines={1}>{value}</Text> : null}
        {action ?? (onPress && <ChevronRight size={18} color={colors.inkMuted} strokeWidth={1.4} />)}
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginHorizontal: -Spacing.four },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.four, minHeight: 60,
    paddingHorizontal: Spacing.four, paddingVertical: Spacing.three,
  },
  mediaRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 64,
    paddingHorizontal: Spacing.four, paddingVertical: Spacing.three,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  tile: {
    flex: 1, minWidth: 0, borderRadius: Radius.sm, borderCurve: 'continuous', alignItems: 'center',
    paddingVertical: Spacing.five, paddingHorizontal: Spacing.two, gap: Spacing.one,
  },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.two,
    paddingHorizontal: Spacing.four, paddingBottom: Spacing.three,
  },
});
