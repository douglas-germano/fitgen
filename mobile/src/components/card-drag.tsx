/**
 * The cards that rise from the bottom can be pulled down and thrown away: the card follows the finger, the shade
 * behind it clears at the same pace, and a flick or a long enough pull closes it. Used by `Dialog`, by the alerts
 * and by the check-in. Independent of ui.tsx, so all three can share it.
 *
 * The drag has a layer of its own, on top of each card's entrance: the two add up, so a card can be caught mid-way.
 */
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, GestureStateManager, useCompetingGestures, useNativeGesture, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useColors } from '@/providers/theme';

/** Finger travel before deciding between the card and the scroll inside it. */
const SLOP = 8;
/** Part of the card's height the pull has to be heading to. */
const CLOSE_AT = 0.4;
/** Surface under the card, for when it is pulled up past its place. */
const TAIL = 120;

/** Where the finger would come to rest if it kept slowing down. */
function project(velocity: number) {
  'worklet';
  return (velocity / 1000) * 0.998 / (1 - 0.998);
}

/** Past its place the card gives a little, instead of stopping dead. */
function resist(over: number, height: number) {
  'worklet';
  return (over * height * 0.15) / (height + 0.15 * Math.abs(over));
}

const thump = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

/** `onCommit` runs as the finger lets go of a card that will close; `onDismiss` once it is out of sight. */
export function useCardDrag({ onCommit, onDismiss, enabled = true }: { onCommit?: () => void; onDismiss: () => void; enabled?: boolean }) {
  const y = useSharedValue(0);
  const height = useSharedValue(600);
  const from = useSharedValue(0);
  const origin = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  const commit = () => { thump(); onCommit?.(); };
  const gone = () => onDismiss();

  const grab = (absoluteY: number) => {
    'worklet';
    // From wherever the card is now, even in the middle of a spring.
    from.set(y.get());
    origin.set(absoluteY);
    y.set(from.get());
  };
  const follow = (absoluteY: number) => {
    'worklet';
    const next = from.get() + absoluteY - origin.get();
    y.set(next >= 0 ? next : resist(next, height.get()));
  };
  const release = (velocity: number) => {
    'worklet';
    if (y.get() + project(velocity) > height.get() * CLOSE_AT) {
      scheduleOnRN(commit);
      y.set(withSpring(height.get() + TAIL, { duration: 300, dampingRatio: 1, overshootClamping: true, velocity: Math.max(0, velocity) }, (finished) => {
        if (finished) scheduleOnRN(gone);
      }));
    } else {
      y.set(withSpring(0, { duration: 300, dampingRatio: 0.8, velocity }));
    }
  };

  // The top of the card (handle and title) always pulls it.
  const header = usePanGesture({
    enabled,
    activeOffsetY: [-SLOP, SLOP],
    failOffsetX: [-24, 24],
    onActivate: (e) => { grab(e.absoluteY); },
    onUpdate: (e) => { follow(e.absoluteY); },
    onDeactivate: (e) => { release(e.velocityY); },
  });

  // The content pulls it too, once it is scrolled to its own top.
  const native = useNativeGesture({});
  const pan = usePanGesture({
    // On the web a pan would take over the browser's own scroll; there the top of the card does it.
    enabled: enabled && Platform.OS !== 'web',
    manualActivation: true,
    block: native,
    onTouchesDown: (e) => {
      if (e.numberOfTouches > 1) return;
      if (scrollY.get() > 1) {
        GestureStateManager.fail(e.handlerTag);
        return;
      }
      startX.set(e.allTouches[0].absoluteX);
      startY.set(e.allTouches[0].absoluteY);
    },
    onTouchesMove: (e) => {
      const dx = e.allTouches[0].absoluteX - startX.get();
      const dy = e.allTouches[0].absoluteY - startY.get();
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return;
      if (dy > Math.abs(dx) && scrollY.get() <= 1) GestureStateManager.activate(e.handlerTag);
      else GestureStateManager.fail(e.handlerTag);
    },
    onActivate: (e) => { grab(e.absoluteY); },
    onUpdate: (e) => { follow(e.absoluteY); },
    onDeactivate: (e) => { release(e.velocityY); },
  });
  const content = useCompetingGestures(pan, native);

  const card = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));
  const shade = useAnimatedStyle(() => ({ opacity: 1 - Math.min(1, Math.max(0, y.get() / height.get())) }));
  const onScroll = useAnimatedScrollHandler({ onScroll: (e) => { scrollY.set(e.contentOffset.y); } });

  return {
    header,
    content,
    card,
    shade,
    onScroll,
    onLayout: (e: LayoutChangeEvent) => { height.set(e.nativeEvent.layout.height); },
    /** Back in place, for a card that stays mounted between openings. */
    reset: () => { y.set(0); scrollY.set(0); },
  };
}

export type CardDrag = ReturnType<typeof useCardDrag>;

/** Handle and title of a card: the part that always pulls it. */
export function CardTop({ drag, handle = true, style, children }: { drag: CardDrag; handle?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const Colors = useColors();
  return (
    <GestureDetector gesture={drag.header}>
      <View collapsable={false} style={style}>
        {handle ? <View style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: Colors.lineStrong }} /> : null}
        {children}
      </View>
    </GestureDetector>
  );
}

/** Scroll area of a card: at its top, pulling down takes the card along. */
export function CardScroll({ drag, style, contentContainerStyle, children }: { drag: CardDrag; style?: StyleProp<ViewStyle>; contentContainerStyle?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <GestureDetector gesture={drag.content}>
      <Animated.ScrollView onScroll={drag.onScroll} scrollEventThrottle={16} keyboardShouldPersistTaps="handled" bounces={false} overScrollMode="never"
        style={style} contentContainerStyle={contentContainerStyle}>
        {children}
      </Animated.ScrollView>
    </GestureDetector>
  );
}

/** The card's own colour below its bottom edge. */
export function CardTail() {
  const Colors = useColors();
  return <View pointerEvents="none" style={[styles.tail, { backgroundColor: Colors.surface }]} />;
}

const styles = StyleSheet.create({
  tail: { position: 'absolute', left: 0, right: 0, top: '100%', height: TAIL },
});
