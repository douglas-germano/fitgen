/**
 * FitGen UI kit — React Native versions of the "FitGen Cinematic" design system (same as the
 * native iPhone app: black and white, light Inter titles, hairline
 * borders, no shadows except under a button that floats over the page). Component names come from the earlier "Volt Fit" kit
 * components (Button, IconButton, Chip, ProgressBar, MetricTile, OverviewCard,
 * DayPicker, ScheduleItem, TopBar…) plus the app pieces drawn on the
 * "Componentes" board (Input, Badge, EmptyState, Skeleton, Dialog, Sheet).
 */
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { Image } from 'expo-image';
import {
  ArrowDownRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  MoreHorizontal,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { createContext, use, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode, type Ref, type RefObject } from 'react';
import {
  ActivityIndicator,
  Animated as NativeAnimated,
  Easing,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text as RNText,
  TextInput,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  useReducedMotion,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { GestureDetector, GestureHandlerRootView, type useCompetingGestures } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PHONE_COLUMN, useLayout } from '@/constants/layout';
import { tabBarClearance, Control, DarkColors, displayFontFor, fontFor, LightColors, Radius, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import { Motion } from '@/constants/motion';
import { MEDIA_URL, errorMessage } from '@/lib/api';
import { BUBBLE_TRAVEL, bubbleAway } from '@/lib/bubble';
import { CardScroll, CardTail, CardTop, useCardDrag } from '@/components/card-drag';
import { FeedbackLayer } from '@/components/feedback';
import { dismissFeedbackInScope, registerFeedbackScope, sheetIsOpen, subscribeFeedback } from '@/lib/feedback';

// ---------- Typography ----------

export type TextVariant =
  | 'display'
  | 'metric'
  | 'titleLg'
  | 'titleMd'
  | 'titleSm'
  | 'body'
  | 'label'
  | 'caption';

const text = StyleSheet.create({
  display: { fontSize: 36, lineHeight: 42 },
  metric: { fontSize: 28, lineHeight: 34, fontVariant: ['tabular-nums'] },
  titleLg: { fontSize: 24, lineHeight: 30 },
  titleMd: { fontSize: 18, lineHeight: 24 },
  titleSm: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  body: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  caption: { fontSize: 11, lineHeight: 15 },
});

/** Variants set as display type (light, tight); the rest are text. */
const DISPLAY_VARIANTS: ReadonlySet<TextVariant> = new Set(['display', 'metric', 'titleLg', 'titleMd']);

/**
 * Text in Inter. Display variants (`display`, `metric`, `titleLg`, `titleMd`) and `font="display"` get
 * lighter and tighter as they grow; for the rest, the weight in the style picks the font file.
 */
export function Text({
  variant = 'body',
  font,
  muted,
  color,
  style,
  ...rest
}: TextProps & { variant?: TextVariant; font?: 'display' | 'text'; muted?: boolean; color?: string }) {
  const Colors = useColors();
  const flat = StyleSheet.flatten([
    { color: Colors.ink },
    text[variant],
    (muted || variant === 'caption') && { color: Colors.inkMuted },
    color ? { color } : null,
    style,
  ]) as TextStyle;
  const { fontWeight, ...restStyle } = flat;
  const display = font ? font === 'display' : DISPLAY_VARIANTS.has(variant);
  if (!display) return <RNText style={[restStyle, { fontFamily: fontFor(fontWeight) }]} {...rest} />;
  const size = flat.fontSize ?? 14;
  return <RNText style={[restStyle, { fontFamily: displayFontFor(size), letterSpacing: size >= 20 ? -size * 0.025 : 0 }]} {...rest} />;
}


// ---------- Layout ----------

export function Row({ style, ...rest }: ViewProps) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }, style]} {...rest} />;
}

type LargeTitleState = {
  title: string;
  /** Edges inside the scroll content; unknown until the first layout. */
  top?: number;
  bottom?: number;
};

/** What the floating bar and the page under it tell each other. Outside a <Page> a bar just shows its title. */
const PageHeaderContext = createContext<{
  large: LargeTitleState | null;
  /** The large title went under the bar, so the small centered one is showing. */
  collapsed: boolean;
  /** The bar is transparent over the opening photo: its glyphs are white in both themes. */
  onPhoto: boolean;
  /** That photo is a light one: the glyphs are black in both themes. */
  lightPhoto?: boolean;
  setLarge?: (large: LargeTitleState | null) => void;
  content?: RefObject<ComponentRef<typeof View> | null>;
  /** Runs `fn` each time a drag starts on the page, without re-rendering it; returns the unsubscribe. */
  onDrag?: (fn: () => void) => () => void;
  ready: boolean;
  /** Reads the large title's edges again, when what is around it changed size. */
  remeasure?: () => void;
  /** Width of the page's column, so the bar and the opening photo's copy line up with it. */
  column?: number;
}>({ large: null, collapsed: true, onPhoto: false, ready: true });

/** Scroll distance that hands a title sitting in the bar's own row (tab roots) over to the small one. */
const COLLAPSE_MIN = 10;
/** Small line that sits over the title on a photo, with its gap. */
const PHOTO_COPY = 28;

/**
 * Standard screen: 20px gutters, 32px between sections, optional TopBar and pull-to-refresh.
 *
 * One header behavior everywhere: at rest the bar has no fill and the page shows its large title; once that
 * title scrolls under the bar, the bar is solid and the title sits in it, small and centered between the buttons.
 */
export function Page({
  children,
  topBar,
  tab = false,
  spread = false,
  refreshing,
  onRefresh,
  contentStyle,
  footer,
  floatingFooter = false,
  hero,
  lightHero = false,
  pull,
}: {
  /** A gesture that takes the pull at the top of the page, instead of pull-to-refresh. */
  pull?: { gesture: ReturnType<typeof useCompetingGestures>; /** A worklet: runs on the UI thread on every scroll frame. */ onScrollY: (y: number) => void };
  children: ReactNode;
  /** Full-bleed photo at the top: it runs under the status bar and the bar, which stay clear and white until the photo or its title is gone. */
  hero?: ReactNode;
  /** The photo is light at the top, so the bar and the status bar over it are black instead of white. */
  lightHero?: boolean;
  /** Floats over the scroll view (usually a <TopBar /> or <BackBar />). */
  topBar?: ReactNode;
  /** Pad for the native tab bar. */
  tab?: boolean;
  /** On a tablet, use the whole width (for pages with `<Columns>` or carousels) instead of the reading column. */
  spread?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  /** Pinned at the bottom (primary actions). */
  footer?: ReactNode;
  /** The footer has no strip of its own: the page scrolls behind it, down to the edge of the screen. Pair it with `<Button floating />`. */
  floatingFooter?: boolean;
}) {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const column = spread ? layout.spread : layout.column;
  // A page with a narrower column of its own keeps it.
  const ownWidth = StyleSheet.flatten(contentStyle)?.maxWidth;
  const widen: ViewStyle | null = layout.wide && (ownWidth === undefined || ownWidth === PHONE_COLUMN) ? { width: '100%', maxWidth: column, alignSelf: 'center' } : null;
  // Until it is measured: one large button with its padding.
  const [footerHeight, setFooterHeight] = useState(Spacing.three + 56 + insets.bottom + Spacing.three);
  const floating = !!footer && floatingFooter;
  const covered = useSyncExternalStore(subscribeFeedback, sheetIsOpen, sheetIsOpen);
  const bottom = (floating ? footerHeight : footer ? 0 : tab ? tabBarClearance(insets.bottom) : insets.bottom) + Spacing.six;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const ios = Platform.OS === 'ios';
  // The bar floats, so its height is the scroll inset: safe area + 12 + 44 + 12, replaced by the measured value.
  const [barHeight, setBarHeight] = useState(insets.top + Spacing.three + Control.lg + Spacing.three);
  const inset = topBar ? barHeight : 0;
  // Without a top bar the content clears the status bar itself.
  const paddingTop = hero ? 0 : topBar ? Spacing.three + (ios ? 0 : inset) : insets.top + Spacing.four;
  const [heroHeight, setHeroHeight] = useState(0);
  const [large, setLarge] = useState<LargeTitleState | null>(null);
  const [solid, setSolid] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  // Until the page has reported its large title (or that it has none), the bar holds the small one back.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  // Scroll is tracked on the UI thread; React only hears about it when a threshold is crossed.
  const solidNow = useSharedValue(false);
  const collapsedNow = useSharedValue(false);
  const lastY = useSharedValue(0);
  const travelled = useSharedValue(0);
  const dragListeners = useRef(new Set<() => void>());
  const onDrag = useCallback((fn: () => void) => {
    dragListeners.current.add(fn);
    return () => { dragListeners.current.delete(fn); };
  }, []);
  const notifyDrag = useCallback(() => dragListeners.current.forEach((fn) => fn()), []);

  // Where the large title has fully passed under the bar, in scroll distance.
  const collapseAt = large?.bottom === undefined ? Infinity : Math.max(COLLAPSE_MIN, (ios ? inset : 0) + paddingTop + large.bottom - barHeight);
  // The fill is the page's own color, so on plain pages it can come in at once without being seen. Titles in the
  // bar's row wait for the handover, and photos stay uncovered until their copy would run into the buttons.
  const copyAt = large?.top === undefined ? Infinity : large.top - barHeight - PHOTO_COPY;
  const solidAt = hero ? Math.max(COLLAPSE_MIN, Math.min(copyAt, heroHeight - barHeight)) : collapseAt === COLLAPSE_MIN ? COLLAPSE_MIN : 1;
  const onPhoto = !!hero && !solid;

  // Tab screens stay mounted (iOS mounts them all at once), so the status bar override only follows real focus.
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  // On the iPhone the native stack screen decides, and ignores <StatusBar>. A tab page belongs to the stack above its own.
  const barLight = onPhoto ? !lightHero : Colors.surface === DarkColors.surface;
  const navigation = useNavigation();
  useEffect(() => {
    if (!ios || !focused) return;
    (tab ? navigation.getParent() : navigation)?.setOptions({ statusBarStyle: barLight ? 'light' : 'dark' });
  }, [ios, focused, tab, navigation, barLight]);
  useFocusEffect(useCallback(() => {
    if (!tab) return;
    scroll.current?.scrollTo({ y: ios ? -inset : 0, animated: false });
    // A tab that was off screen gets no scroll event for this.
    solidNow.set(false);
    collapsedNow.set(false);
    lastY.set(0);
    bubbleAway.set(false);
    setSolid(false);
    setCollapsed(false);
  }, [tab, ios, inset, solidNow, collapsedNow, lastY]));

  const header = useMemo(() => ({ large, collapsed, onPhoto, lightPhoto: lightHero, setLarge, content, onDrag, remeasure: notifyDrag, ready, column }), [large, collapsed, onPhoto, lightHero, onDrag, notifyDrag, ready, column]);

  const onPullY = pull?.onScrollY;
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => { scheduleOnRN(notifyDrag); },
    onScroll: (e) => {
      const y = e.contentOffset.y + (ios ? inset : 0);
      onPullY?.(y);
      if (tab) {
        // Otto steps aside while the page goes down and returns as it comes back up. The bounce at either end counts for nothing.
        const end = e.contentSize.height - e.layoutMeasurement.height + (ios ? inset : 0);
        const moved = Math.min(y, end) - Math.min(lastY.get(), end);
        lastY.set(y);
        if (y <= BUBBLE_TRAVEL || end < 4 * BUBBLE_TRAVEL) {
          travelled.set(0);
          if (bubbleAway.get()) bubbleAway.set(false);
        } else if (moved !== 0) {
          travelled.set(Math.sign(moved) === Math.sign(travelled.get()) ? travelled.get() + moved : moved);
          const away = travelled.get() > 0;
          if (Math.abs(travelled.get()) > BUBBLE_TRAVEL && away !== bubbleAway.get()) bubbleAway.set(away);
        }
      }
      const s = y >= solidAt;
      if (s !== solidNow.get()) { solidNow.set(s); scheduleOnRN(setSolid, s); }
      const c = y >= collapseAt;
      if (c !== collapsedNow.get()) { collapsedNow.set(c); scheduleOnRN(setCollapsed, c); }
    },
  });

  const list = (
      <Animated.ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        alwaysBounceVertical={onRefresh ? true : undefined}
        contentInsetAdjustmentBehavior="never"
        contentInset={ios ? { top: inset } : undefined}
        contentOffset={ios ? { x: 0, y: -inset } : undefined}
        scrollIndicatorInsets={ios ? { top: inset, bottom: floating ? footerHeight : 0 } : undefined}
        scrollEventThrottle={16}
        onScroll={onScroll}
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: Spacing.five, paddingTop, paddingBottom: bottom }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={Colors.inkMuted} />
          ) : undefined
        }>
        <View ref={content} collapsable={false}>
          {hero ? <View onLayout={(e) => setHeroHeight(e.nativeEvent.layout.height)} style={{ marginHorizontal: -Spacing.five, marginTop: ios ? -inset : 0 }}>{hero}</View> : null}
          <View style={[{ gap: Spacing.eight }, contentStyle, widen, hero ? { marginTop: Spacing.six } : null]}>
            {children}
          </View>
        </View>
      </Animated.ScrollView>
  );

  return (
    <PageHeaderContext value={header}>
      {/* A sheet's keyboard belongs to the sheet: the page behind it stays still. */}
      <KeyboardAvoidingView enabled={!covered} style={{ flex: 1, backgroundColor: Colors.surface }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        {/* Every focused page sets it: the last one mounted wins, so a photo page left in a hurry cannot keep it white. */}
        {focused ? <StatusBar barStyle={barLight ? 'light-content' : 'dark-content'} /> : null}
        {pull ? <GestureDetector gesture={pull.gesture}>{list}</GestureDetector> : list}
        {topBar ? (
          <View
            onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
            pointerEvents="box-none"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, paddingTop: insets.top + Spacing.three, paddingHorizontal: Spacing.five, paddingBottom: Spacing.three }}>
            <Fade visible={solid} style={[StyleSheet.absoluteFill, { backgroundColor: Colors.surface }]} />
            {/* No large title: the line comes in as soon as something is under the bar. */}
            <Fade visible={large ? collapsed : solid} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: Colors.lineStrong }} />
            {topBar}
          </View>
        ) : null}
        {footer ? (
          <View
            onLayout={floating ? (e) => setFooterHeight(e.nativeEvent.layout.height) : undefined}
            pointerEvents="box-none"
            // Floating: pulled up over the scroll view, which then takes the whole height (and it still rises with the keyboard).
            style={{ paddingHorizontal: layout.gutter, paddingTop: Spacing.three, paddingBottom: insets.bottom + Spacing.three, gap: Spacing.three, marginTop: floating ? -footerHeight : 0 }}>
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </PageHeaderContext>
  );
}

/** Width of the page's column, for what sits outside it (the copy over an opening photo). */
export function usePageColumn() {
  const { column } = use(PageHeaderContext);
  const layout = useLayout();
  return column ?? layout.column;
}

/** For a block that holds the page's large title: call it when the block changes size, since the title gets no layout event of its own. */
export const useTitleRemeasure = () => use(PageHeaderContext).remeasure;

/** Fades its content in place; `rise` also lifts it a few points, like the native small title. */
function Fade({ visible, rise = 0, style, children }: { visible: boolean; rise?: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const shown = useAnimatedStyle(() => ({
    opacity: withTiming(visible ? 1 : 0, { duration: Motion.message }),
    transform: [{ translateY: withTiming(visible || reducedMotion ? 0 : rise, { duration: Motion.message }) }],
  }));
  return <Animated.View pointerEvents="none" style={[style, shown]}>{children}</Animated.View>;
}

/**
 * Marks the page's own large title, whatever it looks like (a line of text, a name under a photo). When it
 * scrolls under the bar, the bar shows `title` small and centered.
 */
export function TitleAnchor({ title, style, children }: { title: string; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { setLarge, content, onDrag } = use(PageHeaderContext);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const at = useRef<{ top: number; bottom: number } | undefined>(undefined);
  const measure = useCallback(() => {
    if (!content?.current) return;
    ref.current?.measureLayout(content.current, (_x, y, _w, h) => {
      if (at.current?.top === y && at.current.bottom === y + h) return;
      at.current = { top: y, bottom: y + h };
      setLarge?.({ title, ...at.current });
    });
  }, [content, setLarge, title]);
  // Before the first paint, so the small title never flashes beside the large one.
  useLayoutEffect(() => {
    setLarge?.({ title, ...at.current });
    return () => setLarge?.(null);
  }, [setLarge, title]);
  // What loads around the title moves it without a layout event of its own, so each drag reads the edges again.
  useEffect(() => onDrag?.(measure), [onDrag, measure]);
  return (
    <View ref={ref} collapsable={false} style={style} onLayout={measure}>
      {children}
    </View>
  );
}

/** Large light title that opens a page and collapses into the bar on scroll. `inBar`: in the buttons' own row (tab roots). */
export function LargeTitle({ title, subtitle, lines = 2, inBar = false, actionsWidth = Control.lg }: {
  title: string;
  subtitle?: string | null;
  lines?: number;
  inBar?: boolean;
  /** Room for the buttons beside an `inBar` title. */
  actionsWidth?: number;
}) {
  return (
    <View style={[{ gap: Spacing.one }, inBar && { marginTop: -(Control.lg + 2 * Spacing.three + 1), paddingRight: actionsWidth + Spacing.two }]}>
      <TitleAnchor title={title}>
        <Text accessibilityRole="header" font="display" numberOfLines={inBar ? 1 : lines} style={{ fontSize: 40, lineHeight: 46 }}>{title}</Text>
      </TitleAnchor>
      {subtitle ? <Text muted style={{ fontSize: 15, lineHeight: 21 }}>{subtitle}</Text> : null}
    </View>
  );
}

/** Bar with the title centered between its buttons. On a page with a large title it only shows once that one is gone. */
export function TopBar({
  title,
  back = false,
  onBack,
  action,
  leading,
  center,
  titleAccessory,
}: {
  /** Defaults to the page's large title. */
  title?: string;
  /** Custom content in place of the centered title (e.g. a picker). */
  center?: ReactNode;
  /** Optional image beside the centered title. */
  titleAccessory?: ReactNode;
  /** Show the back button (defaults to the previous screen, or home). */
  back?: boolean;
  onBack?: () => void;
  /** Right slot, usually a <HeaderButton /> or <HeaderActions />. */
  action?: ReactNode;
  /** Optional left action on root pages. */
  leading?: ReactNode;
}) {
  const { large, collapsed, ready, column } = use(PageHeaderContext);
  const layout = useLayout();
  const label = title ?? large?.title ?? '';
  const visible = ready && (!large || collapsed);
  return (
    // Equal side columns keep the title in the middle of the screen, whatever the buttons take.
    <View style={{ width: '100%', maxWidth: column ?? layout.column, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: Spacing.three, height: Control.lg }}>
      <View style={{ flex: 1, minWidth: Control.sm, alignItems: 'flex-start' }}>
        {leading ?? (back || onBack ? (
          <HeaderButton icon={ChevronLeft} label="Voltar" onPress={onBack ?? (() => router.canGoBack() ? router.back() : router.replace('/'))} />
        ) : null)}
      </View>
      {center ?? (
        <Fade visible={visible} rise={8} style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          {titleAccessory}
          <Text accessibilityRole={large ? undefined : 'header'} aria-hidden={!visible} numberOfLines={1} style={{ flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '500' }}>{label}</Text>
        </Fade>
      )}
      <View style={{ flex: 1, minWidth: Control.sm, alignItems: 'flex-end' }}>{action}</View>
    </View>
  );
}

/** Two or more header buttons side by side: the gap makes their 44 pt touch areas meet without overlapping. */
export function HeaderActions({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.five }}>{children}</View>;
}

const WORDMARK = require('../../assets/images/logo-wordmark.png');

/** Glyph size in the bar, and how much of the 44 pt touch area hangs out of the layout on each side. */
const HEADER_GLYPH = 24;

/**
 * Bare glyph in the bar (bell, plus, history, back) with a 44 pt touch area. No disc behind it: the glyph lines
 * up with the page gutter, and turns white over a photo.
 */
export function HeaderButton({ icon: IconCmp, label, onPress, dot = false, hint, children, contentSize = 36 }: {
  icon?: LucideIcon;
  label: string;
  onPress?: () => void;
  /** Small dot at the top right. */
  dot?: boolean;
  hint?: string;
  /** Custom content instead of an icon (the avatar), `contentSize` wide. */
  children?: ReactNode;
  contentSize?: number;
}) {
  const Colors = useColors();
  const { onPhoto, lightPhoto } = use(PageHeaderContext);
  const tint = onPhoto ? (lightPhoto ? LightColors.ink : DarkColors.ink) : Colors.ink;
  const overhang = (Control.lg - (children ? contentSize : HEADER_GLYPH)) / 2;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => ({ width: Control.lg, height: Control.lg, marginHorizontal: -overhang, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.45 : 1 })}>
      {children ?? (IconCmp && <IconCmp size={HEADER_GLYPH} color={tint} strokeWidth={1.5} />)}
      {dot && <View pointerEvents="none" style={{ position: 'absolute', top: 9, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: tint }} />}
    </Pressable>
  );
}

/** Text action in the bar ("OK", "Fechar"). */
export function HeaderTextButton({ title, onPress, disabled }: { title: string; onPress?: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" hitSlop={8}
      style={({ pressed }) => ({ minHeight: Control.lg, justifyContent: 'center', opacity: pressed || disabled ? 0.45 : 1 })}>
      <Text style={{ fontSize: 16, lineHeight: 22, fontWeight: '500' }}>{title}</Text>
    </Pressable>
  );
}

/** Bell button that opens the notifications screen, with an unread dot. */
export function BellButton({ unread = 0 }: { unread?: number; size?: 'md' | 'lg' }) {
  return (
    <HeaderButton icon={Bell} label={unread ? `Notificações, ${unread} não lidas` : 'Notificações'} hint="Abre a tela de notificações"
      dot={unread > 0} onPress={() => router.push('/notifications')} />
  );
}

/** The FitGen name in the middle of Início's bar: always there, white over the photo and ink once the bar is solid. */
export function HeaderBrand() {
  const Colors = useColors();
  const { onPhoto, lightPhoto } = use(PageHeaderContext);
  const tint = onPhoto ? (lightPhoto ? LightColors.ink : DarkColors.ink) : Colors.ink;
  return <Image source={WORDMARK} tintColor={tint} style={{ width: 82, height: 23 }} contentFit="contain" accessibilityRole="header" accessibilityLabel="FitGen" />;
}

/** Section title ("Esta Semana:") with an optional underlined link on the right. */
export function SectionHeader({
  title,
  action,
  onAction,
  note,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  /** Muted text on the right instead of a link ("em litros"). */
  note?: string;
}) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
      <Text variant="titleMd" accessibilityRole="header" style={{ flex: 1 }}>
        {title}
      </Text>
      {action ? <LinkText title={action} onPress={onAction} /> : note ? <Text variant="label" muted style={{ fontSize: 12, fontWeight: '400' }}>{note}</Text> : null}
    </Row>
  );
}

export function LinkText({ title, onPress, style }: { title: string; onPress?: () => void; style?: StyleProp<TextStyle> }) {
  const Colors = useColors();
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="link">
      {({ pressed }) => (
        <Text
          variant="label"
          color={pressed ? Colors.voltStrong : Colors.voltInk}
          style={[{ fontWeight: '600' }, style]}>
          {title}
        </Text>
      )}
    </Pressable>
  );
}

// ---------- Surfaces ----------

/** `surface-sunken` card, radius 16. Cards never have shadows. */
export function Card({ style, children, onPress, ...rest }: ViewProps & { onPress?: () => void }) {
  const Colors = useColors();
  const base: ViewStyle = {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.line,
    paddingVertical: Spacing.four,
    gap: Spacing.three,
  };
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        style={({ pressed }) => [base, { opacity: pressed ? 0.85 : 1 }, style as ViewStyle]}
        {...rest}>
        {children}
      </Pressable>
    );
  }
  return (
    <View style={[base, style]} {...rest}>
      {children}
    </View>
  );
}

/** Round volt badge with a small icon (26px). */
export function BadgeIcon({
  icon: IconCmp,
  size = 26,
  tone = 'volt',
}: {
  icon: LucideIcon;
  size?: number;
  tone?: 'volt' | 'chip';
}) {
  const Colors = useColors();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: tone === 'volt' ? Colors.volt : Colors.surfaceChip,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <IconCmp size={Math.round(size * 0.54)} strokeWidth={1.6} color={tone === 'volt' ? Colors.onVolt : Colors.inkMuted} />
    </View>
  );
}

export function Avatar({ name, uri, size = 44 }: { name?: string | null; uri?: string | null; size?: number }) {
  const Colors = useColors();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  if (uri && uri !== failedUri) {
    const source = /^https?:\/\//.test(uri) ? uri : `${MEDIA_URL}/static/${uri.replace(/^\//, '')}`;
    return <Image source={{ uri: source }} style={{ width: size, height: size, borderRadius: size / 2 }} onError={() => setFailedUri(uri)} accessibilityLabel={name ?? 'Foto do perfil'} />;
  }
  const initials = (name || 'A')
    .split(/\s+/)
    .map((w) => w.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: Colors.volt,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text font="display" color={Colors.onVolt} style={{ fontWeight: '600', fontSize: Math.round(size * 0.4), lineHeight: Math.round(size * 0.5) }}>{initials}</Text>
    </View>
  );
}

// ---------- Controls ----------

type ButtonVariant = 'primary' | 'soft' | 'inverse' | 'outline';

export function Button({
  title,
  onPress,
  variant = 'primary',
  icon: IconLeft,
  size = 'md',
  loading,
  disabled,
  floating,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  /** Sits over scrolling content: a soft shadow lifts it off the page. */
  floating?: boolean;
  variant?: ButtonVariant;
  icon?: LucideIcon;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const Colors = useColors();
  const inactive = disabled || loading;
  const height = { sm: 38, md: Control.lg + 4, lg: 56 }[size];
  const fg = { primary: Colors.onVolt, soft: Colors.ink, inverse: Colors.onInverse, outline: Colors.ink }[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      style={({ pressed }) => [
        {
          height,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: Spacing.two,
          paddingHorizontal: size === 'sm' ? Spacing.four : Spacing.five,
          borderRadius: Radius.full,
          borderCurve: 'continuous',
          borderWidth: variant === 'soft' || variant === 'outline' ? 1 : 0,
          borderColor: variant === 'outline' ? (pressed ? Colors.voltStrong : Colors.volt) : Colors.lineStrong,
          backgroundColor: {
            primary: pressed ? Colors.voltStrong : Colors.volt,
            soft: pressed ? Colors.surfaceChip : 'transparent',
            inverse: pressed ? Colors.inversePressed : Colors.surfaceInverse,
            outline: 'transparent',
          }[variant],
          transform: [{ scale: pressed ? 0.98 : 1 }],
          opacity: inactive && !loading ? 0.45 : 1,
          boxShadow: floating ? '0px 4px 16px rgba(0,0,0,0.26), 0px 1px 4px rgba(0,0,0,0.16)' : undefined,
        },
        style,
      ]}>
      {loading ? (
        <>
          <ActivityIndicator size="small" color={fg} />
          <Text style={{ color: fg, fontSize: size === 'sm' ? 13 : size === 'lg' ? 16 : 15, fontWeight: '600' }}>Carregando…</Text>
        </>
      ) : (
        <>
          {IconLeft && <IconLeft size={size === 'sm' ? 16 : 18} color={fg} />}
          <Text style={{ color: fg, fontSize: size === 'sm' ? 13 : size === 'lg' ? 16 : 15, fontWeight: '600' }} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

type IconButtonVariant = 'chip' | 'volt' | 'surface' | 'inverse';

export function IconButton({
  icon: IconCmp,
  label,
  onPress,
  variant = 'chip',
  size = 'md',
  disabled,
  loading,
}: {
  icon: LucideIcon;
  label: string;
  onPress?: () => void;
  variant?: IconButtonVariant;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  disabled?: boolean;
  loading?: boolean;
}) {
  const Colors = useColors();
  const dim = { sm: Control.sm, md: Control.md, lg: Control.lg, xl: 52 }[size];
  const fg = variant === 'volt' ? Colors.onVolt : variant === 'inverse' ? Colors.onInverse : Colors.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={size === 'sm' ? 8 : 2}
      style={({ pressed }) => ({
        width: dim,
        height: dim,
        borderRadius: dim / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: {
          chip: pressed ? Colors.surfaceChip : Colors.surface,
          volt: pressed ? Colors.voltStrong : Colors.volt,
          surface: pressed ? Colors.surfaceChip : Colors.surface,
          inverse: Colors.surfaceInverse,
        }[variant],
        borderWidth: variant === 'chip' || variant === 'surface' ? 1 : 0,
        borderColor: Colors.line,
        transform: [{ scale: pressed ? 0.95 : 1 }],
        opacity: disabled ? 0.45 : 1,
      })}>
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <IconCmp size={size === 'sm' ? 15 : 20} strokeWidth={size === 'sm' ? 1.8 : 1.5} color={fg} />
      )}
    </Pressable>
  );
}

export function MoreButton({ onPress, size = 'md' }: { onPress?: () => void; size?: 'sm' | 'md' }) {
  return <IconButton icon={MoreHorizontal} label="Mais opções" size={size} onPress={onPress} />;
}

/** `width`: fixed width so every chip in a row has the same size. */
export function Chip({ label, selected, onPress, width }: { label: string; selected?: boolean; onPress?: () => void; width?: number }) {
  const Colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => ({
        height: 36,
        paddingHorizontal: width ? 0 : Spacing.four,
        width,
        borderRadius: Radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: selected ? 0 : 1,
        borderColor: Colors.lineStrong,
        backgroundColor: selected ? (pressed ? Colors.voltStrong : Colors.volt) : pressed ? Colors.surfaceChip : 'transparent',
      })}>
      <Text variant="label" color={selected ? Colors.onVolt : Colors.ink} style={selected && { fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** iOS-style segmented control: one rounded track, the selected segment raised. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const Colors = useColors();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 3, borderRadius: Radius.full, backgroundColor: Colors.surfaceChip }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ flex: 1, minHeight: 34, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? Colors.volt : 'transparent' }}>
            <Text color={on ? Colors.onVolt : Colors.ink} style={{ fontSize: 13, fontWeight: on ? '500' : '400' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <Row style={{ flexWrap: 'wrap' }} accessibilityRole="tablist">
      {options.map((o) => (
        <Chip key={o.value} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </Row>
  );
}

export function ProgressBar({
  value,
  thin,
  knob,
  color,
  trackColor,
}: {
  value: number;
  thin?: boolean;
  knob?: boolean;
  color?: string;
  trackColor?: string;
}) {
  const Colors = useColors();
  const pct = Math.max(0, Math.min(100, value || 0));
  const h = 2;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={{ height: knob ? 12 : h, justifyContent: 'center' }}>
      <View style={{ height: h, borderRadius: h, backgroundColor: trackColor ?? Colors.voltSoft }}>
        <View style={{ width: `${pct}%`, height: '100%', backgroundColor: color ?? Colors.volt, borderRadius: h }} />
      </View>
      {knob && (
        <View
          style={{
            position: 'absolute',
            left: `${pct}%`,
            marginLeft: -6,
            width: 12,
            height: 12,
            borderRadius: 6,
            backgroundColor: Colors.volt,
            borderWidth: 2,
            borderColor: Colors.surface,
          }}
        />
      )}
    </View>
  );
}

export function Input({
  label,
  right,
  labelRight,
  error,
  style,
  containerStyle,
  multiline,
  onFocus,
  onBlur,
  ...rest
}: TextInputProps & {
  label?: string;
  /** Element rendered inside the field, on the right ("Mostrar", unit…). */
  right?: ReactNode;
  /** Element rendered next to the label (e.g. "Esqueceu a senha?"). */
  labelRight?: ReactNode;
  error?: string;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const Colors = useColors();
  const [focused, setFocused] = useState(false);
  const disabled = rest.editable === false;
  return (
    <View style={[{ gap: Spacing.two }, containerStyle]}>
      {(label || labelRight) && (
        <Row style={{ justifyContent: 'space-between' }}>
          {label ? <Text variant="label" color={disabled ? Colors.inkMuted : Colors.ink}>{label}</Text> : <View />}
          {labelRight}
        </Row>
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          backgroundColor: Colors.surface,
          borderWidth: 1,
          borderColor: error ? Colors.danger : focused ? Colors.focus : Colors.lineStrong,
          borderRadius: Radius.sm,
          borderCurve: 'continuous',
          minHeight: multiline ? 96 : 48,
          opacity: disabled ? 0.6 : 1,
        }}>
        <TextInput
          placeholderTextColor={Colors.inkMuted}
          selectionColor={Colors.volt}
          cursorColor={Colors.volt}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            {
              flex: 1,
              minWidth: 0,
              color: Colors.ink,
              fontSize: 15,
              fontFamily: fontFor(400),
              paddingHorizontal: Spacing.three + 2,
              paddingVertical: multiline ? Spacing.four : 0,
              minHeight: multiline ? 92 : 44,
              textAlignVertical: multiline ? 'top' : 'center',
            },
            style,
          ]}
          {...rest}
        />
        {right && <View style={{ paddingRight: Spacing.three + 2, alignSelf: 'center' }}>{right}</View>}
      </View>
      {error ? (
        <Text variant="caption" color={Colors.danger} style={{ fontWeight: '500' }} accessibilityLiveRegion="polite">
          Erro: {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Search box: a pill like the chat field, the chips and the buttons. Magnifier first; what was typed can be cleared at the end. */
export function SearchField({ label, value, onChangeText, onFocus, onBlur, ...rest }: Omit<TextInputProps, 'style' | 'value' | 'multiline'> & {
  /** Read by screen readers; the placeholder is only a hint. */
  label: string;
  value: string;
  onChangeText: (text: string) => void;
}) {
  const Colors = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ height: 48, flexDirection: 'row', alignItems: 'center', gap: Spacing.three - 2, paddingHorizontal: Spacing.four, borderRadius: Radius.full, borderCurve: 'continuous', borderWidth: 1, borderColor: focused ? Colors.focus : Colors.lineStrong, backgroundColor: Colors.surfaceSunken }}>
      <Search size={18} color={Colors.inkMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        accessibilityLabel={label}
        placeholderTextColor={Colors.inkMuted}
        selectionColor={Colors.volt}
        cursorColor={Colors.volt}
        autoCorrect={false}
        returnKeyType="search"
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        style={{ flex: 1, minWidth: 0, height: 46, paddingVertical: 0, paddingHorizontal: 0, color: Colors.ink, fontSize: 15, fontFamily: fontFor(400), textAlignVertical: 'center' }}
        {...rest}
      />
      {value ? (
        <Pressable onPress={() => onChangeText('')} hitSlop={12} accessibilityRole="button" accessibilityLabel="Limpar busca">
          <X size={18} color={Colors.inkMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Badge({ label, tone = 'volt' }: { label: string; tone?: 'volt' | 'chip' | 'inverse' | 'soft' }) {
  const Colors = useColors();
  const bg = { volt: Colors.volt, chip: Colors.surfaceChip, inverse: Colors.surfaceInverse, soft: Colors.voltSoft }[tone];
  const fg = { volt: Colors.onVolt, chip: Colors.ink, inverse: Colors.onInverse, soft: Colors.voltInk }[tone];
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: bg, borderRadius: Radius.full, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ color: fg, fontSize: 12, lineHeight: 16, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

// ---------- Volt Fit composites ----------

/** Card with a volt badge, label, big number + unit, caption and a volt arrow button. */
export function MetricTile({
  icon,
  label,
  value,
  unit,
  caption,
  onOpen,
  style,
}: {
  icon: LucideIcon;
  label: string;
  value: string | number;
  unit?: string;
  caption?: string;
  onOpen?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const Colors = useColors();
  return (
    <View
      style={[
        {
          flex: 1,
          backgroundColor: Colors.surfaceSunken,
          borderRadius: Radius.md,
          borderCurve: 'continuous',
          borderWidth: 1,
          borderColor: Colors.line,
          paddingTop: Spacing.four,
          paddingHorizontal: Spacing.three + 2,
          paddingBottom: Spacing.three + 2,
          gap: Spacing.three,
        },
        style,
      ]}>
      <Row>
        <BadgeIcon icon={icon} />
        <Text style={{ fontSize: 13, lineHeight: 18, fontWeight: '600' }}>{label}</Text>
      </Row>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Row style={{ alignItems: 'baseline', gap: Spacing.one }}>
            <Text variant="metric" style={{ flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit>
              {value}
            </Text>
            {unit ? <Text style={{ fontSize: 12, lineHeight: 16, color: Colors.inkMuted }}>{unit}</Text> : null}
          </Row>
          {caption ? <Text variant="caption" numberOfLines={1}>{caption}</Text> : null}
        </View>
        {onOpen && <IconButton icon={ArrowDownRight} label={`Abrir ${label}`} variant="volt" size="sm" onPress={onOpen} />}
      </Row>
    </View>
  );
}

export type OverviewStat = { value: string; label: string; progress?: number; onPress?: () => void };

/** "Resumo do Dia" card: volt icon, title/subtitle, more button, 3 stats with thin bars. */
export function OverviewCard({
  icon: IconCmp,
  title,
  subtitle,
  stats,
  onMore,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  stats: OverviewStat[];
  onMore?: () => void;
}) {
  const Colors = useColors();
  return (
    <Card style={{ gap: Spacing.four }}>
      <Row style={{ gap: Spacing.three }}>
        <View style={{ width: Control.md, height: Control.md, borderRadius: Control.md / 2, backgroundColor: Colors.volt, alignItems: 'center', justifyContent: 'center' }}>
          <IconCmp size={18} color={Colors.onVolt} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="titleSm">{title}</Text>
          {subtitle ? <Text variant="caption" numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {onMore && <MoreButton size="sm" onPress={onMore} />}
      </Row>
      <Row style={{ gap: Spacing.four, alignItems: 'flex-start' }}>
        {stats.map((s) => {
          const body = (
            <View style={{ gap: 2 }}>
              <Text variant="titleSm" style={{ fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>
                {s.value}
              </Text>
              <Text variant="caption" numberOfLines={1}>{s.label}</Text>
              {s.progress !== undefined && (
                <View style={{ marginTop: Spacing.two }}>
                  <ProgressBar value={s.progress} thin />
                </View>
              )}
            </View>
          );
          return s.onPress ? (
            <Pressable key={s.label} style={{ flex: 1 }} onPress={s.onPress} accessibilityRole="button" accessibilityLabel={`${s.label}: ${s.value}`}>
              {body}
            </Pressable>
          ) : (
            <View key={s.label} style={{ flex: 1 }}>
              {body}
            </View>
          );
        })}
      </Row>
    </Card>
  );
}

export type PickerDay = { weekday: string; day: string; key: string };

/** Horizontal row of day cells (Seg / 16), selected = volt. */
export function DayPicker({
  days,
  selected,
  onSelect,
}: {
  days: PickerDay[];
  selected: string;
  onSelect?: (key: string) => void;
}) {
  const Colors = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.two }}>
      {days.map((d) => {
        const on = d.key === selected;
        return (
          <Pressable
            key={d.key}
            onPress={onSelect ? () => onSelect(d.key) : undefined}
            disabled={!onSelect}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={{
              width: 50,
              paddingVertical: Spacing.two + 2,
              borderRadius: Radius.sm,
              borderCurve: 'continuous',
              alignItems: 'center',
              gap: Spacing.two,
              backgroundColor: on ? Colors.volt : 'transparent',
            }}>
            <Text variant="label" color={on ? Colors.onVolt : Colors.inkMuted} style={on && { fontWeight: '700' }}>
              {d.weekday}
            </Text>
            <View style={{ width: '60%', height: 1, backgroundColor: on ? Colors.inkMuted : Colors.line }} />
            <Text variant="label" color={on ? Colors.onVolt : Colors.inkMuted} style={[{ fontVariant: ['tabular-nums'] }, on && { fontWeight: '700' }]}>
              {d.day}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Time column | rule | title + caption | radio dot. Active = volt fill. */
export function ScheduleItem({
  time,
  period,
  title,
  subtitle,
  detail,
  active,
  onPress,
  right,
}: {
  time: string;
  period?: string;
  title: string;
  subtitle?: string;
  /** Second caption line. */
  detail?: string;
  active?: boolean;
  onPress?: () => void;
  /** Replaces the radio dot (e.g. "520 kcal"). */
  right?: ReactNode;
}) {
  const Colors = useColors();
  const fg = active ? Colors.onVolt : Colors.ink;
  const muted = active ? Colors.voltSoft : Colors.inkMuted;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.three,
        paddingVertical: Spacing.three + 2,
        paddingHorizontal: Spacing.four,
        borderRadius: Radius.md,
        borderCurve: 'continuous',
        borderWidth: active ? 0 : 1,
        borderColor: Colors.line,
        backgroundColor: active ? (pressed ? Colors.voltStrong : Colors.volt) : pressed ? Colors.surfaceChip : Colors.surfaceSunken,
      })}>
      <View style={{ width: 52 }}>
        <Text style={{ fontSize: 14, lineHeight: 18, fontWeight: '600', color: fg, fontVariant: ['tabular-nums'] }}>{time}</Text>
        {period ? <Text variant="caption" color={muted}>{period}</Text> : null}
      </View>
      <View style={{ alignSelf: 'stretch', width: 1, backgroundColor: active ? Colors.onVolt : Colors.lineStrong }} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="titleSm" color={fg} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Text variant="caption" color={muted} numberOfLines={1}>{subtitle}</Text> : null}
        {detail ? <Text variant="caption" color={muted} numberOfLines={1}>{detail}</Text> : null}
      </View>
      {right ?? (
        <View
          style={{
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: 2,
            borderColor: active ? Colors.onVolt : Colors.lineStrong,
            backgroundColor: active ? Colors.onVolt : 'transparent',
          }}
        />
      )}
    </Pressable>
  );
}

function IconGlyph({ icon: Icon, muted }: { icon: LucideIcon; muted?: boolean }) {
  const Colors = useColors();
  return <Icon size={22} strokeWidth={1.4} color={muted ? Colors.inkMuted : Colors.ink} />;
}

/** Row: outline icon, title, caption (+ optional right element / chevron) over a hairline. */
export function ListItem({
  icon,
  iconTone = 'volt',
  leading,
  title,
  caption,
  right,
  onPress,
  arrow,
  danger,
}: {
  icon?: LucideIcon;
  iconTone?: 'volt' | 'chip';
  leading?: ReactNode;
  title: string;
  caption?: string;
  right?: ReactNode;
  onPress?: () => void;
  /** Show a chevron on the right. */
  arrow?: boolean;
  /** Destructive action: the title goes red. */
  danger?: boolean;
}) {
  const Colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.three,
        paddingVertical: Spacing.three + 2,
        borderBottomWidth: 1,
        borderColor: Colors.line,
        opacity: pressed ? 0.5 : 1,
      })}>
      {leading ?? (icon && <View style={{ width: 28 }}><IconGlyph icon={icon} muted={iconTone === 'chip'} /></View>)}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="titleSm" color={danger ? Colors.danger : undefined}>{title}</Text>
        {caption ? <Text muted style={{ fontSize: 13, lineHeight: 18 }}>{caption}</Text> : null}
      </View>
      {right}
      {arrow && <ChevronRight size={18} color={Colors.inkMuted} strokeWidth={1.4} />}
    </Pressable>
  );
}

// ---------- Loading & empty ----------

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const Colors = useColors();
  const opacity = useSharedValue(0.6);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [opacity]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ backgroundColor: Colors.surfaceChip, borderRadius: Radius.sm }, animated, style]} />;
}

/** Generic page skeleton. `title` is the large title the loaded page opens with; leave it out when that is not known yet. */
export function PageSkeleton({ title, back, tab = true }: { title?: string; back?: boolean; tab?: boolean }) {
  return (
    <Page tab={tab} spread={tab} topBar={title || back ? <TopBar back={back} /> : undefined}>
      {title ? <LargeTitle title={title} inBar={!back} /> : <Skeleton style={{ width: 180, height: 22, borderRadius: Radius.full }} />}
      <Skeleton style={{ height: 150 }} />
      <Row style={{ gap: Spacing.four }}>
        <Skeleton style={{ flex: 1, height: 110 }} />
        <Skeleton style={{ flex: 1, height: 110 }} />
      </Row>
      <Skeleton style={{ height: 76 }} />
      <Skeleton style={{ height: 76 }} />
    </Page>
  );
}

export function EmptyState({
  icon: IconCmp,
  title,
  message,
  action,
}: {
  icon: LucideIcon;
  title?: string;
  message: string;
  action?: ReactNode;
}) {
  const Colors = useColors();
  return (
    <Card style={{ alignItems: 'center', paddingVertical: Spacing.eight, paddingHorizontal: Spacing.six, gap: Spacing.three, borderTopWidth: 0 }}>
      <IconCmp size={28} color={Colors.ink} strokeWidth={1.2} />
      {title && <Text variant="titleMd">{title}</Text>}
      <Text muted style={{ textAlign: 'center', fontSize: 13, lineHeight: 18 }}>
        {message}
      </Text>
      {action}
    </Card>
  );
}

/** Failed requests must not look like an empty diary or a missing plan. */
export function QueryError({ title, error, onRetry, back = false, tab = false }: {
  title: string;
  error: unknown;
  onRetry: () => void;
  back?: boolean;
  tab?: boolean;
}) {
  return (
    <Page tab={tab} spread={tab} topBar={<TopBar back={back} />}>
      <LargeTitle title={title} inBar={!back} />
      <EmptyState icon={CircleAlert} title="Não foi possível carregar" message={errorMessage(error, 'Tente novamente em instantes.')} action={<Button title="Tentar novamente" onPress={onRetry} />} />
    </Page>
  );
}

// ---------- Dialog & sheet ----------

/**
 * The app's one kind of dialog: a card that rises from the bottom over the scrim, for forms, menus and
 * short information alike. Alerts look the same (`FeedbackSurface`).
 */
export type DialogHandle = { dismiss: () => void };

export function Dialog({
  ref,
  visible,
  onClose,
  title,
  description,
  children,
  sheetSize = 'content',
  scrollable = true,
  footer,
  onBack,
  onDismissed,
}: {
  ref?: Ref<DialogHandle>;
  visible: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** Shared opening heights; registration forms use the same larger size. */
  sheetSize?: 'content' | 'half' | 'registration';
  scrollable?: boolean;
  footer?: ReactNode;
  /** Inside a step: arrow beside the title (and Android's back) that returns to the previous one. */
  onBack?: () => void;
  /** iOS: the native modal is fully gone, so another modal can be presented safely. */
  onDismissed?: () => void;
}) {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const scope = useId();
  useEffect(() => visible ? registerFeedbackScope(scope) : undefined, [scope, visible]);
  const [progress] = useState(() => new NativeAnimated.Value(0));
  const closing = useRef(false);
  const sheetColumn = useLayout().sheet;
  const height = sheetSize === 'registration' ? Math.min(window.height * 0.7, 640) : sheetSize === 'half' ? window.height * 0.5 : undefined;
  const drag = useCardDrag({
    onCommit: () => {
      closing.current = true;
      Keyboard.dismiss();
    },
    onDismiss: () => {
      // The next opening starts from below, not from where the finger left the card.
      progress.setValue(0);
      onClose();
    },
  });
  const resetDrag = drag.reset;
  const open = useCallback(() => {
    closing.current = false;
    progress.setValue(0);
    resetDrag();
    NativeAnimated.timing(progress, { toValue: 1, duration: reducedMotion ? 0 : Motion.open, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [progress, reducedMotion, resetDrag]);
  const close = useCallback(() => {
    if (dismissFeedbackInScope(scope)) return;
    if (closing.current) return;
    closing.current = true;
    // The keyboard leaves with the panel, instead of after it.
    Keyboard.dismiss();
    NativeAnimated.timing(progress, { toValue: 0, duration: reducedMotion ? 0 : Motion.close, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
      if (finished) onClose();
    });
  }, [onClose, progress, reducedMotion, scope]);
  useImperativeHandle(ref, () => ({ dismiss: close }), [close]);
  useEffect(() => () => progress.stopAnimation(), [progress]);

  return (
    <Modal visible={visible} transparent animationType="none" onShow={open} onRequestClose={onBack ?? close} onDismiss={onDismissed} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <NativeAnimated.View style={[StyleSheet.absoluteFill, { opacity: progress }]}>
        <Animated.View style={[StyleSheet.absoluteFill, drag.shade]}>
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: Colors.scrim }]} onPress={close} accessibilityLabel="Fechar painel" accessibilityRole="button" />
        </Animated.View>
      </NativeAnimated.View>
      {/* The entrance lives on a full-screen layer of its own. On the iPhone the keyboard resizes the panel with a
          LayoutAnimation, which ends by writing back the props the panel had when it started: with the entrance on the
          panel itself, a keyboard that rose during the opening left it where it began, out of sight. */}
      <NativeAnimated.View
        pointerEvents="box-none"
        style={{
          flex: 1,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: reducedMotion ? [0, 0] : [height ?? window.height * 0.75, 0] }) }],
        }}>
        {/* The finger's pull, on a layer of its own for the same reason. */}
        <Animated.View style={[{ flex: 1 }, drag.card]} pointerEvents="box-none">
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'} keyboardVerticalOffset={-insets.bottom} pointerEvents="box-none">
          <View
            style={{ flex: 1, justifyContent: 'flex-end' }}
            pointerEvents="box-none">
            <View
              accessibilityViewIsModal
              onLayout={drag.onLayout}
              style={{
                backgroundColor: Colors.surface,
                borderWidth: 1,
                borderBottomWidth: 0,
                borderColor: Colors.line,
                borderRadius: Radius.lg,
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
                borderCurve: 'continuous',
                paddingHorizontal: Spacing.five,
                paddingBottom: insets.bottom + Spacing.five,
                gap: sheetSize === 'registration' ? Spacing.three : Spacing.five,
                maxHeight: '92%',
                height,
                flexShrink: 1,
                ...sheetColumn,
              }}>
              {/* Edge to edge, so the whole top of the card can be pulled. */}
              <CardTop drag={drag} style={{ gap: sheetSize === 'registration' ? Spacing.three : Spacing.five, paddingTop: Spacing.three, marginHorizontal: -Spacing.five, paddingHorizontal: Spacing.five }}>
              <Row style={{ alignItems: 'flex-start', gap: Spacing.three }}>
                {onBack ? <IconButton icon={ChevronLeft} label="Voltar" onPress={onBack} /> : null}
                <View style={{ flex: 1, gap: 4 }}>
                  <Text variant="titleLg" style={{ fontSize: 28, lineHeight: 34 }}>
                    {title}
                  </Text>
                  {description && <Text muted style={{ fontSize: 13, lineHeight: 18 }}>{description}</Text>}
                </View>
                <IconButton icon={X} label="Fechar" onPress={close} />
              </Row>
              </CardTop>
              {scrollable ? (
                <CardScroll drag={drag} style={{ flexShrink: 1 }} contentContainerStyle={{ gap: Spacing.four }}>
                  {children}
                </CardScroll>
              ) : (
                <View style={{ flex: 1, minHeight: 0, gap: Spacing.three }}>{children}</View>
              )}
              {footer}
              <CardTail />
            </View>
          </View>
        </KeyboardAvoidingView>
        </Animated.View>
      </NativeAnimated.View>
      <FeedbackLayer scope={scope} />
      </GestureHandlerRootView>
    </Modal>
  );
}
