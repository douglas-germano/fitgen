import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Bandage, BatteryLow, CloudRain, Play, Smile, X, Zap, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { CardScroll, CardTail, CardTop, useCardDrag } from '@/components/card-drag';
import { ChoiceOption } from '@/components/choice';
import { type CoverName } from '@/components/cinematic';
import { LightTitle, PhotoAction, PhotoStory } from '@/components/editorial';
import { OttoLive } from '@/components/otto-live';
import { Button, IconButton, Text } from '@/components/ui';
import { useLayout } from '@/constants/layout';
import { Radius, Spacing } from '@/constants/theme';
import { MOODS, suggestionFor, useSetCheckin, type Mood } from '@/lib/checkin';
import { SESSIONS, sessionMinutes } from '@/lib/sessions';
import { useColors } from '@/providers/theme';

export const MOOD_ICONS: Record<Mood, LucideIcon> = {
  energia: Zap,
  bem: Smile,
  cansado: BatteryLow,
  estressado: CloudRain,
  dor: Bandage,
};

/** How long Otto "thinks" before the day's suggestion shows, like the typing pause in the onboarding. */
const THINKING_MS = 1100;
const OTTO = 112;

/** Today's planned workout, when there is one still to do. */
export type CheckInWorkout = { cover: CoverName; title: string; meta: string; start: () => void };

type Phase = 'ask' | 'thinking' | 'answer';

/**
 * "Como você está hoje?" as its own moment: a sheet that rises over Início with Otto alive, the question
 * in large light type and the onboarding's answer buttons. The answer turns into the day's suggestion,
 * with its photo and a way to start right there.
 */
export function CheckInSheet({ visible, current, name, workout, onClose, onSkip }: {
  visible: boolean;
  /** Today's answer, when the sheet opens to change it. */
  current?: Mood | null;
  name?: string;
  workout?: CheckInWorkout;
  onClose: () => void;
  /** Closed without answering. */
  onSkip: () => void;
}) {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const layout = useLayout();
  const reducedMotion = useReducedMotion();
  const set = useSetCheckin();
  const [phase, setPhase] = useState<Phase>('ask');
  const [mood, setMood] = useState<Mood | null>(current ?? null);
  const answered = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  // The sheet rises from below over a fading scrim, and sinks back the same way.
  const shown = useSharedValue(0);
  // Mounted only while open (see Início), so every opening starts from the question with fresh state.
  useEffect(() => {
    if (visible) shown.set(withTiming(1, { duration: reducedMotion ? 0 : 420, easing: Easing.out(Easing.cubic) }));
  }, [visible, reducedMotion, shown]);
  const finish = () => (answered.current || current ? onClose : onSkip)();
  const close = () => {
    clearTimeout(timer.current);
    shown.set(withTiming(0, { duration: reducedMotion ? 0 : 260, easing: Easing.in(Easing.cubic) }, (done) => { if (done) scheduleOnRN(finish); }));
  };
  const drag = useCardDrag({ onCommit: () => clearTimeout(timer.current), onDismiss: finish });
  const scrim = useAnimatedStyle(() => ({ opacity: shown.get() }));
  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - shown.get()) * height * 0.8 }] }));

  const pick = (value: Mood) => {
    if (phase !== 'ask') return;
    void Haptics.selectionAsync();
    setMood(value);
    set.mutate(value);
    answered.current = true;
    if (reducedMotion) { setPhase('answer'); return; }
    setPhase('thinking');
    timer.current = setTimeout(() => {
      setPhase('answer');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }, THINKING_MS);
  };

  const suggestion = mood ? suggestionFor(mood, !!workout) : null;
  const session = suggestion?.session ? SESSIONS[suggestion.session] : undefined;
  const go = (fn: () => void) => { close(); setTimeout(fn, reducedMotion ? 0 : 280); };
  const hello = new Date().getHours();
  const greeting = `${hello < 5 ? 'Boa noite' : hello < 12 ? 'Bom dia' : hello < 18 ? 'Boa tarde' : 'Boa noite'}${name ? `, ${name}` : ''}`;
  const enter = (delay = 0) => reducedMotion ? undefined : FadeIn.duration(320).delay(delay);

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <Animated.View style={[StyleSheet.absoluteFill, scrim]}>
        <Animated.View style={[StyleSheet.absoluteFill, drag.shade]}>
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: Colors.scrim }]} onPress={close} accessibilityRole="button" accessibilityLabel="Fechar" />
        </Animated.View>
      </Animated.View>
      <Animated.View style={[{ flex: 1, justifyContent: 'flex-end' }, drag.card]} pointerEvents="box-none">
        <Animated.View accessibilityViewIsModal onLayout={drag.onLayout} style={[{
          backgroundColor: Colors.surface, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, borderCurve: 'continuous',
          maxHeight: '94%', paddingBottom: insets.bottom + Spacing.five,
        }, layout.sheet, sheet]}>
          <CardTop drag={drag} style={{ paddingTop: Spacing.three, paddingBottom: Spacing.three }} />
          <View style={{ position: 'absolute', top: Spacing.four, right: Spacing.four, zIndex: 1 }}>
            <IconButton icon={X} label="Fechar" onPress={close} />
          </View>

          <CardScroll drag={drag} contentContainerStyle={{ paddingHorizontal: Spacing.five, paddingTop: Spacing.one, gap: Spacing.five }}>
            {/* Otto stays at the top through the whole moment: listening, thinking, then pleased. */}
            <View style={{ alignItems: 'center' }}>
              <OttoLive key={phase} look="hero" size={OTTO} thinking={phase === 'thinking'} first={phase === 'answer' ? 'happy' : 'blink2'} />
            </View>

            {phase === 'ask' ? (
              <Animated.View key="ask" entering={enter()} style={{ gap: Spacing.five }}>
                <View style={{ gap: Spacing.two, alignItems: 'center' }}>
                  <Text muted style={{ fontSize: 15, lineHeight: 21 }}>{greeting}</Text>
                  <LightTitle center size={34}>Como você está hoje?</LightTitle>
                  <Text muted style={{ fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 300 }}>Sua resposta muda o que eu sugiro para o seu dia.</Text>
                </View>
                <View style={{ gap: Spacing.two }} accessibilityRole="radiogroup" accessibilityLabel="Como você está hoje?">
                  {MOODS.map((m, i) => (
                    <Animated.View key={m.value} entering={reducedMotion ? undefined : FadeIn.duration(260).delay(120 + i * 60)}>
                      <ChoiceOption label={m.label} icon={MOOD_ICONS[m.value]} selected={mood === m.value} onPress={() => pick(m.value)} />
                    </Animated.View>
                  ))}
                </View>
                <Pressable accessibilityRole="button" onPress={close} hitSlop={8} style={{ alignItems: 'center', padding: Spacing.two }}>
                  <Text muted style={{ fontSize: 14 }}>Agora não</Text>
                </Pressable>
              </Animated.View>
            ) : phase === 'thinking' ? (
              <Animated.View key="thinking" entering={enter()} style={{ alignItems: 'center', gap: Spacing.two, paddingBottom: Spacing.six }}>
                <LightTitle center size={28}>Pensando no seu dia…</LightTitle>
              </Animated.View>
            ) : suggestion ? (
              <Animated.View key="answer" entering={enter()} style={{ gap: Spacing.five }}>
                <View style={{ alignItems: 'center', gap: Spacing.two }}>
                  <LightTitle center size={28}>{suggestion.otto}</LightTitle>
                </View>
                <Animated.View entering={enter(180)}>
                  {suggestion.train && workout ? (
                    <PhotoStory cover={workout.cover} over="Hoje" title={workout.title} meta={workout.meta} titleSize={26} style={{ height: 260 }}>
                      <PhotoAction icon={Play} title="Começar treino" onPress={() => go(workout.start)} />
                    </PhotoStory>
                  ) : session ? (
                    <PhotoStory cover={session.cover} over={`${sessionMinutes(session)} min`} title={session.title} meta={session.caption} titleSize={26} style={{ height: 260 }}>
                      <PhotoAction icon={Play} title="Começar" onPress={() => go(() => router.push({ pathname: '/pausa/[id]', params: { id: session.id } }))} />
                    </PhotoStory>
                  ) : null}
                </Animated.View>
                <View style={{ gap: Spacing.two }}>
                  {!suggestion.train && workout ? <Button size="lg" variant="outline" title="Treinar mesmo assim" onPress={() => go(workout.start)} /> : null}
                  <Pressable accessibilityRole="button" onPress={close} hitSlop={8} style={{ alignItems: 'center', padding: Spacing.two }}>
                    <Text muted style={{ fontSize: 14 }}>Fechar</Text>
                  </Pressable>
                </View>
              </Animated.View>
            ) : null}
          </CardScroll>
          <CardTail />
        </Animated.View>
      </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}
