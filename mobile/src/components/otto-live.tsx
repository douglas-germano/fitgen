import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * The 3D Otto, pre-rendered from the approved three.js model: a still pose plus short clips
 * that start and end on it. Playing clips as animated WebP keeps every Otto on screen free of
 * a GL context. Two sets: `badge` on black (the floating button, chat avatars) and `hero` on
 * transparent (the big Otto on his own screen).
 */
export type OttoClip =
  | 'blink' | 'blink2' | 'look' | 'peek' | 'hop' | 'wiggle' | 'nod' | 'happy' | 'stretch' | 'spin' | 'think';

const BADGE = {
  rest: require('../../assets/brand/otto-live/otto-rest.png'),
  blink: require('../../assets/brand/otto-live/otto-blink.webp'),
  blink2: require('../../assets/brand/otto-live/otto-blink2.webp'),
  look: require('../../assets/brand/otto-live/otto-look.webp'),
  peek: require('../../assets/brand/otto-live/otto-peek.webp'),
  hop: require('../../assets/brand/otto-live/otto-hop.webp'),
  wiggle: require('../../assets/brand/otto-live/otto-wiggle.webp'),
  nod: require('../../assets/brand/otto-live/otto-nod.webp'),
  happy: require('../../assets/brand/otto-live/otto-happy.webp'),
  stretch: require('../../assets/brand/otto-live/otto-stretch.webp'),
  spin: require('../../assets/brand/otto-live/otto-spin.webp'),
  think: require('../../assets/brand/otto-live/otto-think.webp'),
};
const HERO = {
  rest: require('../../assets/brand/otto-hero/otto-rest.png'),
  blink: require('../../assets/brand/otto-hero/otto-blink.webp'),
  blink2: require('../../assets/brand/otto-hero/otto-blink2.webp'),
  look: require('../../assets/brand/otto-hero/otto-look.webp'),
  peek: require('../../assets/brand/otto-hero/otto-peek.webp'),
  hop: require('../../assets/brand/otto-hero/otto-hop.webp'),
  wiggle: require('../../assets/brand/otto-hero/otto-wiggle.webp'),
  nod: require('../../assets/brand/otto-hero/otto-nod.webp'),
  happy: require('../../assets/brand/otto-hero/otto-happy.webp'),
  stretch: require('../../assets/brand/otto-hero/otto-stretch.webp'),
  spin: require('../../assets/brand/otto-hero/otto-spin.webp'),
  think: require('../../assets/brand/otto-hero/otto-think.webp'),
};
export const OTTO_LEAP = require('../../assets/brand/otto-hero/otto-leap.webp');
/** Frames of the leap clip at 30 fps. */
export const OTTO_LEAP_MS = Math.round((31 * 1000) / 30);
/** Share of a frame's width that Otto's body takes in the hero set. */
export const OTTO_HERO_FILL = 0.7;

/** Rendered frames at 30 fps (equal frames are merged in the files, the duration is the same). */
const FRAMES: Record<OttoClip, number> = {
  blink: 10, blink2: 18, look: 52, peek: 46, hop: 25, wiggle: 28, nod: 28, happy: 37, stretch: 49, spin: 31, think: 61,
};
/** How often each idle gesture is picked. */
const WEIGHTS: Partial<Record<OttoClip, number>> = {
  blink: 6, blink2: 3, look: 4, peek: 3, hop: 3, wiggle: 2, nod: 2, happy: 2, stretch: 1, spin: 1,
};
const IDLE = Object.keys(WEIGHTS) as OttoClip[];
const clipMs = (clip: OttoClip) => Math.round((FRAMES[clip] * 1000) / 30);

function pick(last: OttoClip | null): OttoClip {
  const pool = IDLE.filter((name) => name !== last);
  let roll = Math.random() * pool.reduce((sum, name) => sum + (WEIGHTS[name] ?? 0), 0);
  for (const name of pool) {
    roll -= WEIGHTS[name] ?? 0;
    if (roll <= 0) return name;
  }
  return pool[0];
}

/** True while the screen holding it is in front and the app is in the foreground. */
function useOnStage() {
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  return focused && active;
}

/**
 * Otto with a life of his own: every few seconds he blinks, looks around, hops or spins.
 * `thinking` holds the thinking face instead; `still` keeps the resting pose.
 * He keeps still while his screen is not in front, while the app is in the background,
 * and when the system asks for reduced motion.
 */
export function OttoLive({ size, look = 'badge', first, thinking = false, still = false }: {
  size: number;
  look?: 'badge' | 'hero';
  /** Gesture for the first take (it comes sooner than the others). */
  first?: OttoClip;
  thinking?: boolean;
  still?: boolean;
}) {
  const set = look === 'hero' ? HERO : BADGE;
  const reducedMotion = useReducedMotion();
  const onStage = useOnStage();
  const [clip, setClip] = useState<{ name: OttoClip; take: number } | null>(null);
  const last = useRef<OttoClip | null>(null);
  const takes = useRef(0);

  const alive = onStage && !reducedMotion && !still && !thinking;
  useEffect(() => {
    if (!alive) return;
    let timer: ReturnType<typeof setTimeout>;
    let opening = true;
    const next = (delay: number) => {
      timer = setTimeout(() => {
        const name = opening && first ? first : pick(last.current);
        opening = false;
        last.current = name;
        takes.current += 1;
        setClip({ name, take: takes.current });
        timer = setTimeout(() => {
          setClip(null);
          next(2600 + Math.random() * 4400);
        }, clipMs(name));
      }, delay);
    };
    next(first ? 150 : 700 + Math.random() * 1200);
    return () => {
      clearTimeout(timer);
      setClip(null);
    };
  }, [alive, first]);

  // The thinking face loops for as long as it is asked for.
  const looping = thinking && onStage && !reducedMotion;
  const source = looping ? set.think : clip ? set[clip.name] : null;
  return (
    <View style={{ width: size, height: size }} pointerEvents="none" accessible={false}>
      <Image source={set.rest} style={StyleSheet.absoluteFill} contentFit="cover" transition={null} />
      {source && (
        // A new take remounts the image, so the clip always starts from its first frame.
        <Image key={looping ? 'think' : clip?.take} source={source} style={StyleSheet.absoluteFill} contentFit="cover" autoplay transition={null} />
      )}
    </View>
  );
}

/** Otto in a black circle, the floating button's look, for chat avatars. */
export function OttoBadge({ size = 28, live = false, first, thinking = false }: {
  size?: number;
  /** Only the newest reply's avatar moves, so a long chat stays calm. */
  live?: boolean;
  first?: OttoClip;
  thinking?: boolean;
}) {
  const inner = size * 1.1;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }} accessible={false}>
      <View style={{ width: inner, height: inner }}>
        <OttoLive size={inner} first={first} thinking={thinking} still={!live && !thinking} />
      </View>
    </View>
  );
}
