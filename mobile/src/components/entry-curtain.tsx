import { useIsFetching } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useEffectEvent, useState } from 'react';
import { StatusBar, StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { DarkColors, Spacing } from '@/constants/theme';

/** Same artwork, size and place as the native splash, so opening the app has no cut between the two. */
const MARK = require('../../assets/images/splash-icon.png');
const MARK_WIDTH = 140;
const MARK_HEIGHT = Math.round((MARK_WIDTH * 615) / 640);

const COVER = 360;
const LIFT = 620;
const OUT = Easing.out(Easing.cubic);

/**
 * Black curtain between signing in (or the splash) and the app. The app mounts and loads behind it, then the
 * curtain fades and the opening photo settles into place, instead of the skeleton that used to flash by.
 */
export function EntryCurtain({ signingIn, greeting, settled, onCovered, onReveal, onDone }: {
  /** Fades in over the sign-in screen and greets; otherwise it starts opaque, taking over from the splash. */
  signingIn: boolean;
  greeting?: string;
  /** The app behind is mounted (or failed to load). */
  settled: boolean;
  onCovered: () => void;
  onReveal: () => void;
  onDone: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const cover = useSharedValue(signingIn ? 0 : 1);
  const mark = useSharedValue(signingIn ? 0 : 1);
  const words = useSharedValue(0);
  const exit = useSharedValue(0);
  const [held, setHeld] = useState(false);
  const [late, setLate] = useState(false);
  const loading = useIsFetching({ predicate: (query) => query.state.status === 'pending' }) > 0;

  const covered = useEffectEvent(onCovered);
  const reveal = useEffectEvent(onReveal);
  const done = useEffectEvent(onDone);

  useEffect(() => {
    if (signingIn) {
      cover.set(withTiming(1, { duration: COVER, easing: OUT }));
      mark.set(withDelay(120, withTiming(1, { duration: 420, easing: OUT })));
    }
    const timer = setTimeout(() => covered(), signingIn ? COVER + 40 : 0);
    return () => clearTimeout(timer);
  }, [signingIn, cover, mark]);

  // The greeting gets a moment to be read; a slow network never holds the door for long.
  useEffect(() => {
    if (!settled) return;
    if (greeting) words.set(withTiming(1, { duration: 420, easing: OUT }));
    const hold = setTimeout(() => setHeld(true), greeting ? 1150 : 150);
    const cap = setTimeout(() => setLate(true), greeting ? 2600 : 1500);
    return () => { clearTimeout(hold); clearTimeout(cap); };
  }, [settled, greeting, words]);

  const open = settled && held && (!loading || late);
  useEffect(() => {
    if (!open) return;
    exit.set(withTiming(1, { duration: LIFT, easing: Easing.inOut(Easing.cubic) }));
    reveal();
    const timer = setTimeout(() => done(), LIFT + 40);
    return () => clearTimeout(timer);
  }, [open, exit]);

  const curtain = useAnimatedStyle(() => ({ opacity: cover.get() * (1 - exit.get()) }));
  // The mark leaves first and a little closer, so the photo seems to come through it.
  const logo = useAnimatedStyle(() => {
    const leaving = Math.min(1, exit.get() * 2);
    return { opacity: mark.get() * (1 - leaving), transform: [{ scale: reducedMotion ? 1 : 0.94 + 0.06 * mark.get() + 0.12 * leaving }] };
  });
  const copy = useAnimatedStyle(() => ({
    opacity: words.get() * (1 - Math.min(1, exit.get() * 2)),
    transform: [{ translateY: reducedMotion ? 0 : 12 * (1 - words.get()) }],
  }));

  return (
    <Animated.View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { zIndex: 100, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' }, curtain]}>
      <StatusBar barStyle="light-content" />
      <Animated.View style={logo}>
        <Image source={MARK} style={{ width: MARK_WIDTH, height: MARK_HEIGHT }} contentFit="contain" accessibilityLabel="FitGen" />
      </Animated.View>
      {/* Hung under the mark, which never moves from the splash position. */}
      <Animated.View accessibilityLiveRegion="polite" style={[{ position: 'absolute', top: '50%', left: Spacing.five, right: Spacing.five, marginTop: MARK_HEIGHT / 2 + Spacing.eight }, copy]}>
        {greeting ? <Text font="display" color={DarkColors.ink} style={{ fontSize: 28, lineHeight: 34, textAlign: 'center' }}>{greeting}</Text> : null}
      </Animated.View>
    </Animated.View>
  );
}
