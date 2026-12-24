/**
 * The week of the Treino tab opens into the whole month when the page is pulled down at the top.
 * Two layers move, with transforms that follow the finger on the UI thread: the weeks and the page, which
 * covers the hidden weeks. Each extra animated view costs frames on Android, so keep them few.
 */
import * as Haptics from 'expo-haptics';
import { ChevronDown } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { GestureStateManager, useCompetingGestures, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { DayMark, dayLabel, LightTitle } from '@/components/editorial';
import { Text, TitleAnchor } from '@/components/ui';
import { Control, Spacing } from '@/constants/theme';
import type { MonthCell } from '@/lib/workout';
import { useColors } from '@/providers/theme';

/** Height of a week and the distance between two of them. */
const ROW = 47;
const PITCH = 56;
/** Finger travel before deciding between the calendar and the page scroll. */
const SLOP = 8;
/** A flick this fast (pt/s) decides on its own. */
const FLICK = 500;

const settle = (velocity = 0) => {
  'worklet';
  return { duration: 320, dampingRatio: 1, overshootClamping: true, velocity } as const;
};

const tick = () => void Haptics.selectionAsync();

/** `rows` is how many weeks the month has; `onOpen` runs each time it opens. */
export function useMonthPull(rows: number, onOpen: () => void) {
  /** 0 = only this week, 1 = whole month. */
  const progress = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const dragging = useSharedValue(false);
  const from = useSharedValue(0);
  const origin = useSharedValue(0);
  const travel = Math.max(1, (rows - 1) * PITCH);

  // The refetch re-renders the page, so it waits for the animation to end.
  const settled = (finished?: boolean) => {
    'worklet';
    if (finished && progress.get() === 1) scheduleOnRN(onOpen);
  };

  const native = useNativeGesture({});
  const pan = usePanGesture({
    // On the web a pan would take over the browser's own scroll; there the arrow opens the month.
    enabled: Platform.OS !== 'web' && rows > 1,
    manualActivation: true,
    block: native,
    onTouchesDown: (e) => {
      if (e.numberOfTouches > 1) return;
      // Away from the top with the month closed there is nothing to pull: let the scroll take the finger at once,
      // instead of holding it for the first few points.
      if (scrollY.get() > 1 && progress.get() === 0) {
        GestureStateManager.fail(e.handlerTag);
        return;
      }
      startX.set(e.allTouches[0].absoluteX);
      startY.set(e.allTouches[0].absoluteY);
    },
    onTouchesMove: (e) => {
      if (dragging.get()) return;
      const dx = e.allTouches[0].absoluteX - startX.get();
      const dy = e.allTouches[0].absoluteY - startY.get();
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return;
      const vertical = Math.abs(dy) > Math.abs(dx);
      const opens = dy > 0 && scrollY.get() <= 1 && progress.get() < 1;
      const closes = dy < 0 && progress.get() > 0;
      if (vertical && (opens || closes)) GestureStateManager.activate(e.handlerTag);
      else GestureStateManager.fail(e.handlerTag);
    },
    onActivate: (e) => {
      dragging.set(true);
      from.set(progress.get());
      origin.set(e.absoluteY);
      progress.set(from.get());
    },
    onUpdate: (e) => {
      if (!dragging.get()) return;
      progress.set(Math.min(1, Math.max(0, from.get() + (e.absoluteY - origin.get()) / travel)));
    },
    onDeactivate: (e) => {
      const p = progress.get();
      const wasOpen = from.get() > 0.5;
      // A third of the way is enough in either direction.
      const open = Math.abs(e.velocityY) > FLICK ? e.velocityY > 0 : wasOpen ? p > 0.67 : p > 0.33;
      progress.set(withSpring(open ? 1 : 0, settle(e.velocityY / travel), open && !wasOpen ? settled : undefined));
      if (open && !wasOpen) scheduleOnRN(tick);
    },
    onFinalize: () => { dragging.set(false); },
  });
  const gesture = useCompetingGestures(pan, native);

  return {
    progress,
    travel,
    toggle: () => {
      const open = progress.get() < 0.5;
      progress.set(withSpring(open ? 1 : 0, settle(), open ? settled : undefined));
      if (open) tick();
    },
    page: {
      gesture,
      onScrollY: (y: number) => {
        'worklet';
        scrollY.set(y);
        // Scrolled by something other than the finger (screen reader, mouse wheel): back to the week.
        if (y > Spacing.eight && progress.get() === 1) progress.set(withSpring(0, settle()));
      },
    },
  };
}

/** Tab title that turns into the month's name as the calendar opens. */
export function MonthTitle({ title, progress, actionsWidth }: { title: string; progress: SharedValue<number>; actionsWidth: number }) {
  const month = new Date().toLocaleDateString('pt-BR', { month: 'long' });
  const closed = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0, 0.45], [1, 0], 'clamp') }));
  const open = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0.45, 0.9], [0, 1], 'clamp') }));
  return (
    <View style={{ marginTop: -(Control.lg + Spacing.three), marginRight: actionsWidth + Spacing.two }}>
      <TitleAnchor title={title}>
        <Animated.View style={closed}><LightTitle size={40} lines={1}>{title}</LightTitle></Animated.View>
      </TitleAnchor>
      <Animated.View aria-hidden pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0 }, open]}>
        <LightTitle size={40} lines={1}>{month.charAt(0).toUpperCase() + month.slice(1)}</LightTitle>
      </Animated.View>
    </View>
  );
}

/** Takes the room of one week; the other weeks wait under the page (`BelowMonth`) and slide out with it. */
export function MonthCalendar({ weeks, current, progress, travel }: { weeks: MonthCell[][]; current: number; progress: SharedValue<number>; travel: number }) {
  const open = useIsOpen(progress);
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: -current * PITCH * (1 - progress.get()) }] }));
  return (
    <View style={{ gap: Spacing.two }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {weeks[current].map((cell) => (
          <View key={cell.weekday} aria-hidden style={{ width: 40, alignItems: 'center' }}>
            <Text muted={!cell.today} style={{ fontSize: 12, lineHeight: 16, fontWeight: cell.today ? '600' : '400' }}>{cell.weekday}</Text>
          </View>
        ))}
      </View>
      <View style={{ height: ROW }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: travel + ROW, overflow: 'hidden' }}>
            <Animated.View style={sheet}>
              {weeks.map((week, row) => (
                <View key={week[0].date.toISOString()} aria-hidden={row !== current && !open}
                  style={{ position: 'absolute', top: row * PITCH, left: 0, right: 0, height: ROW, flexDirection: 'row', justifyContent: 'space-between' }}>
                  {week.map((cell) => (
                    <View key={cell.date.toISOString()} accessible accessibilityLabel={dayLabel(cell)} style={{ opacity: cell.inMonth || row === current ? 1 : 0.35 }}>
                      <DayMark cell={cell} />
                    </View>
                  ))}
                </View>
              ))}
            </Animated.View>
        </View>
      </View>
    </View>
  );
}

/** Everything under the calendar: the arrow that also opens it, and the page. */
export function BelowMonth({ progress, travel, onToggle, children }: { progress: SharedValue<number>; travel: number; onToggle?: () => void; children: ReactNode }) {
  const colors = useColors();
  const open = useIsOpen(progress);
  const push = useAnimatedStyle(() => ({ transform: [{ translateY: travel * progress.get() }] }));
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${180 * progress.get()}deg` }] }));
  return (
    <Animated.View style={[{ backgroundColor: colors.surface }, push]}>
      {onToggle ? (
        <Pressable accessibilityRole="button" accessibilityLabel={open ? 'Mostrar só esta semana' : 'Mostrar o mês inteiro'} aria-expanded={open}
          onPress={onToggle} hitSlop={8} style={({ pressed }) => ({ alignSelf: 'center', width: 64, height: 32, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.two, opacity: pressed ? 0.5 : 1 })}>
          <Animated.View style={turn}><ChevronDown size={20} color={colors.inkMuted} strokeWidth={1.4} /></Animated.View>
        </Pressable>
      ) : null}
      {children}
    </Animated.View>
  );
}

function useIsOpen(progress: SharedValue<number>) {
  const [open, setOpen] = useState(false);
  useAnimatedReaction(() => progress.get() === 1, (now, before) => {
    if (now !== before) scheduleOnRN(setOpen, now);
  });
  return open;
}
