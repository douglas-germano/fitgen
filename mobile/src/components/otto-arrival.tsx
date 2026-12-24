import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, interpolate, measure, useAnimatedRef, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OTTO_HERO_FILL, OTTO_LEAP, OTTO_LEAP_MS, OttoLive } from '@/components/otto-live';
import { Spacing, tabBarClearance } from '@/constants/theme';
import { useColors } from '@/providers/theme';

const SHADOW = require('../../assets/brand/otto-hero/otto-shadow.png');
/** The screen slides in first; Otto leaps once it has nearly settled. */
const DELAY = 280;
/** Size of the floating button he jumps out of, and how much of it his body fills. */
const BUTTON = 58;
const BUTTON_BODY = BUTTON * 1.1 * 0.74;
/** When, inside the leap clip, he leaves the floor and lands (matches the rendered clip). */
const TAKE_OFF = 0.22;
const FLIGHT = 0.52;
const LANDING = 0.76;
/** Time from mount until he has landed, for whatever follows him on screen. */
export const OTTO_LANDED_MS = DELAY + Math.round(OTTO_LEAP_MS * LANDING);

/**
 * Otto leaving the floating button and leaping to the top of his own screen.
 * `root` goes on the screen's outer view, `layer` is rendered last inside it (he flies above
 * the scroll view, which would clip him), and `hero` goes where he lands.
 * It plays once, the first time `enabled` is true.
 */
export function useOttoArrival(width: number, enabled: boolean) {
  const reducedMotion = useReducedMotion();
  const ink = useColors().ink;
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const root = useAnimatedRef<View>();
  const slot = useAnimatedRef<View>();
  const progress = useSharedValue(0);
  const [phase, setPhase] = useState<'idle' | 'wait' | 'leap' | 'landed'>('idle');
  const [still] = useState(reducedMotion);
  // Starts once, the first render it is enabled; with reduced motion he is simply there.
  if (enabled && phase === 'idle') setPhase(still ? 'landed' : 'wait');
  const arriving = phase === 'wait' || phase === 'leap';
  const played = phase !== 'idle' && !still;

  // Keyed on `played`, which stays true from the start to the end, so the timers are not cut short.
  useEffect(() => {
    if (!played) return;
    const leap = setTimeout(() => {
      setPhase('leap');
      progress.set(withTiming(1, { duration: OTTO_LEAP_MS, easing: Easing.linear }));
    }, DELAY);
    const touch = setTimeout(() => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), OTTO_LANDED_MS);
    const land = setTimeout(() => setPhase('landed'), DELAY + OTTO_LEAP_MS);
    return () => {
      clearTimeout(leap);
      clearTimeout(touch);
      clearTimeout(land);
      cancelAnimation(progress);
    };
  }, [played, progress]);

  const frame = width / OTTO_HERO_FILL;
  // Where the floating button sits on the tab screens.
  const startX = window.width - Spacing.five - BUTTON / 2;
  const startY = window.height - tabBarClearance(insets.bottom) - Spacing.four - BUTTON / 2;

  const flight = useAnimatedStyle(() => {
    const host = measure(root);
    const target = measure(slot);
    if (!host || !target) return { opacity: 0 };
    const endX = target.pageX - host.pageX + target.width / 2;
    const endY = target.pageY - host.pageY + target.height / 2;
    const fromX = startX - host.pageX;
    const fromY = startY - host.pageY;
    const u = progress.value;
    const s = Math.min(1, Math.max(0, (u - TAKE_OFF) / FLIGHT));
    const q = s < 0.5 ? 4 * s * s * s : 1 - (-2 * s + 2) ** 3 / 2;
    const grow = 1 - (1 - q) ** 3;
    const x = fromX + (endX - fromX) * q;
    const y = fromY + (endY - fromY) * q - Math.sin(Math.PI * q) * width * 1.1;
    const body = BUTTON_BODY + (width - BUTTON_BODY) * grow;
    return {
      opacity: 1,
      transform: [{ translateX: x - frame / 2 }, { translateY: y - frame / 2 }, { scale: body / width }],
    };
  });

  const shadow = useAnimatedStyle(() => ({
    opacity: played ? interpolate(progress.value, [0, 0.4, LANDING, 1], [0, 0.35, 1, 1]) : 1,
    transform: [{ scaleX: played ? interpolate(progress.value, [0, LANDING, LANDING + 0.06, 1], [0.6, 1, 1.12, 1]) : 1 }],
  }));
  const ring = useAnimatedStyle(() => {
    const r = Math.min(1, Math.max(0, (progress.value - LANDING) / 0.24));
    return {
      opacity: played && r > 0 && r < 1 ? 0.3 * (1 - r) : 0,
      transform: [{ scaleX: 1 + r * 1.2 }, { scaleY: 1 + r * 1.2 }],
    };
  });

  const layer: ReactNode = phase === 'leap' ? (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 20 }]}>
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: frame, height: frame }, flight]}>
        <Image source={OTTO_LEAP} style={StyleSheet.absoluteFill} contentFit="cover" autoplay transition={null} />
      </Animated.View>
    </View>
  ) : null;

  // His feet are a little under the middle of the frame.
  const floor = width * 0.92;
  const hero: ReactNode = (
    <View ref={slot} collapsable={false} style={{ width, height: width }} pointerEvents="none">
      <Animated.View style={[{ position: 'absolute', left: -width * 0.1, top: floor - width * 0.16, width: width * 1.2, height: width * 0.3 }, shadow]}>
        <Image source={SHADOW} style={StyleSheet.absoluteFill} contentFit="fill" transition={null} />
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', left: 0, top: floor - width * 0.11, width, height: width * 0.22, borderRadius: width, borderWidth: 1, borderColor: ink }, ring]} />
      {/* Mounted (and loaded) from the start, shown once he lands, so the hand-over has no blank frame. */}
      <View style={{ position: 'absolute', left: (width - frame) / 2, top: (width - frame) / 2, width: frame, height: frame, opacity: phase === 'landed' ? 1 : 0 }}>
        <OttoLive look="hero" size={frame} first={played ? 'happy' : undefined} still={phase !== 'landed'} />
      </View>
    </View>
  );

  return { root, layer, hero, arriving, played };
}
