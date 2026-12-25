import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Pause, Play, SkipForward } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { LightTitle, PhotoHero } from '@/components/editorial';
import { Button, Page, Text, TopBar } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useProfile } from '@/hooks/queries';
import { useMarkSessionDone } from '@/lib/checkin';
import { savePractice } from '@/lib/practices';
import { breathCycle, breathPhase, isRestful, SESSIONS, sessionMinutes, sessionSeconds, stepAt, stepStart, type Session, type SessionId } from '@/lib/sessions';
import { useColors } from '@/providers/theme';

const BREATH_SIZE = 220;
const RING = 220;
const RING_STROKE = 2;
const RING_RADIUS = (RING - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** Seconds before the end of a move when the next one is announced. */
const HEADS_UP = 5;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const clock = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** A short guided session: one photo, one thing to do at a time, a quiet clock. */
export default function SessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = SESSIONS[id as SessionId];
  if (!session) {
    return (
      <Page topBar={<TopBar back title="Sessão" />}>
        <Text muted>Esta sessão não existe mais.</Text>
      </Page>
    );
  }
  return <SessionPlayer session={session} />;
}

function SessionPlayer({ session }: { session: Session }) {
  useKeepAwake();
  const colors = useColors();
  const total = sessionSeconds(session);
  const heroHeight = Math.round(Math.min(420, useWindowDimensions().height * 0.42));
  const markDone = useMarkSessionDone();
  const client = useQueryClient();
  const owner = useProfile().data?.id;
  /** When it first ran, and the seconds it really ran: pauses and skipped moves do not count. */
  const firstStart = useRef<number | null>(null);
  const active = useRef(0);
  const saved = useRef(false);

  // Elapsed time = what ran before the last start + the time since it; ticks only redraw the clock.
  const [base, setBase] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const running = startedAt !== null;
  const elapsed = Math.min(total, base + (startedAt !== null ? Math.max(0, now - startedAt) / 1000 : 0));
  const finished = base >= total;

  const bank = () => { if (startedAt !== null) active.current += Math.max(0, Date.now() - startedAt) / 1000; };
  const finish = () => {
    bank();
    setBase(total);
    setStartedAt(null);
    if (owner && !saved.current && firstStart.current !== null && active.current >= 30) {
      saved.current = true;
      void savePractice(owner, session.id, firstStart.current, Math.min(total, active.current))
        .then(() => Promise.all([client.invalidateQueries({ queryKey: ['workout-history'] }), client.invalidateQueries({ queryKey: ['dashboard'] })]));
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    markDone.mutate(session.id);
  };
  const finishRef = useRef(finish);
  useEffect(() => { finishRef.current = finish; });

  useEffect(() => {
    if (startedAt === null) return;
    const timer = setInterval(() => {
      const at = Date.now();
      if (base + (at - startedAt) / 1000 >= total) finishRef.current();
      else setNow(at);
    }, 250);
    return () => clearInterval(timer);
  }, [startedAt, base, total]);

  const start = () => { const at = Date.now(); firstStart.current ??= at; setNow(at); setStartedAt(at); };
  const pause = () => { bank(); setBase(elapsed); setStartedAt(null); };
  const jumpTo = (seconds: number) => {
    if (seconds >= total) return finish();
    setBase(seconds);
    if (running) { bank(); const at = Date.now(); setNow(at); setStartedAt(at); }
  };

  // A light tap when the step or the breathing phase changes, so the screen can stay out of sight.
  const step = session.steps ? stepAt(session.steps, elapsed) : null;
  const phase = session.breath ? breathPhase(session.breath, elapsed) : null;
  // Moves also tap on each of their last three seconds, so the change never comes as a surprise.
  const marker = step ? `s${step.index}-${step.left <= 3 ? Math.ceil(step.left) : 'on'}` : phase && session.breath ? `${Math.floor(elapsed / breathCycle(session.breath))}-${phase.label}-${phase.to}` : '';
  const lastMarker = useRef(marker);
  useEffect(() => {
    if (running && marker !== lastMarker.current) void Haptics.selectionAsync();
    lastMarker.current = marker;
  }, [marker, running]);

  return (
    <Page
      hero={<PhotoHero height={heroHeight} radius={Radius.lg} cover={session.cover} over={`${sessionMinutes(session)} min`} title={session.title} meta={session.caption} />}
      topBar={<TopBar back />}
      contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: 40 }}
      footer={finished ? (
        <Button size="lg" title="Voltar" onPress={() => router.back()} />
      ) : (
        <View style={{ flexDirection: 'row', gap: Spacing.three }}>
          <Button size="lg" style={{ flex: 1 }} icon={running ? Pause : Play} title={running ? 'Pausar' : elapsed > 0 ? 'Continuar' : 'Começar'} onPress={running ? pause : start} />
          {session.steps && step ? (
            <Button size="lg" variant="outline" icon={SkipForward} title="Próximo" accessibilityLabel="Pular para o próximo movimento"
              onPress={() => jumpTo(stepStart(session.steps!, step.index + 1))} />
          ) : null}
        </View>
      )}>
      {finished ? (
        <View style={{ gap: Spacing.three, alignItems: 'center', paddingVertical: Spacing.six }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Check size={26} color={colors.surface} strokeWidth={1.6} />
          </View>
          <LightTitle size={28}>Pronto</LightTitle>
          <Text muted style={{ fontSize: 15, lineHeight: 21, textAlign: 'center' }}>Repare em como o corpo está agora. Já entrou na sua semana.</Text>
        </View>
      ) : session.breath && phase ? (
        <BreathGuide label={running || elapsed > 0 ? phase.label : 'Sente-se confortável'} to={phase.to} duration={phase.duration} running={running}
          left={clock(total - elapsed)} />
      ) : session.steps && step ? (
        <MoveGuide session={session} index={step.index} left={step.left} running={running} started={elapsed > 0} />
      ) : null}
      {!finished && isRestful(session) && elapsed === 0 ? (
        <Text muted style={{ fontSize: 14, lineHeight: 20, textAlign: 'center' }}>Pode fechar os olhos. O celular vibra quando for hora de mudar.</Text>
      ) : null}
    </Page>
  );
}

/**
 * One move at a time, like the breathing circle: a thin ring that closes as the move runs, the time inside it,
 * the move and its cue under it, and the next move announced in the last seconds.
 */
function MoveGuide({ session, index, left, running, started }: { session: Session; index: number; left: number; running: boolean; started: boolean }) {
  const colors = useColors();
  const reducedMotion = useReducedMotion();
  const steps = session.steps!;
  const move = steps[index];
  const next = steps[index + 1];
  const done = useSharedValue(0);

  // The ring runs on the UI thread from where it is to full over what is left of the move; it holds on pause.
  const fraction = 1 - left / move.seconds;
  const fractionRef = useRef(fraction);
  useEffect(() => { fractionRef.current = fraction; });
  useEffect(() => {
    cancelAnimation(done);
    done.set(fractionRef.current);
    if (running && !reducedMotion) done.set(withTiming(1, { duration: (1 - fractionRef.current) * move.seconds * 1000, easing: Easing.linear }));
  }, [index, running, reducedMotion, move.seconds, done]);
  useEffect(() => { if (reducedMotion) done.set(fraction); }, [fraction, reducedMotion, done]);
  const ring = useAnimatedProps(() => ({ strokeDashoffset: RING_LENGTH * (1 - done.get()) }));

  const headsUp = !!next && started && left <= HEADS_UP;
  return (
    <View style={{ alignItems: 'center', gap: Spacing.six, paddingVertical: Spacing.four }}>
      <View style={{ width: RING, height: RING, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
          <Circle cx={RING / 2} cy={RING / 2} r={RING_RADIUS} stroke={colors.line} strokeWidth={RING_STROKE} fill="none" />
          <AnimatedCircle cx={RING / 2} cy={RING / 2} r={RING_RADIUS} stroke={colors.ink} strokeWidth={RING_STROKE} fill="none"
            strokeDasharray={RING_LENGTH} strokeLinecap="round" transform={`rotate(-90 ${RING / 2} ${RING / 2})`} animatedProps={ring} />
        </Svg>
        <Text style={{ fontSize: 56, lineHeight: 64, fontWeight: '200', fontVariant: ['tabular-nums'] }}
          accessibilityLabel={`Faltam ${Math.ceil(left)} segundos`}>{clock(left)}</Text>
        <Text muted style={{ fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] }}>{`${index + 1} de ${steps.length}`}</Text>
      </View>
      <Animated.View key={index} entering={reducedMotion ? undefined : FadeIn.duration(450)}
        style={{ alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.two }} accessibilityLiveRegion="polite">
        {!started ? <Text muted style={{ fontSize: 14, lineHeight: 20 }}>Primeiro movimento</Text> : null}
        <LightTitle size={30}>{move.title}</LightTitle>
        <Text muted style={{ fontSize: 16, lineHeight: 24, textAlign: 'center' }}>{move.cue}</Text>
      </Animated.View>
      {/* Fixed height, so the page never jumps when the next move is announced. */}
      <View style={{ minHeight: 22, alignItems: 'center' }}>
        {headsUp ? <Text style={{ fontSize: 15, lineHeight: 22 }}>{`A seguir: ${next.title}`}</Text> : null}
      </View>
    </View>
  );
}

/** A circle that grows as you breathe in and shrinks as you breathe out. */
function BreathGuide({ label, to, duration, running, left }: { label: string; to: number; duration: number; running: boolean; left: string }) {
  const colors = useColors();
  const reducedMotion = useReducedMotion();
  const size = useSharedValue(0);
  useEffect(() => {
    if (!running) return;
    size.set(reducedMotion ? to : withTiming(to, { duration: duration * 1000, easing: Easing.inOut(Easing.sin) }));
  }, [label, to, duration, running, reducedMotion, size]);
  const circle = useAnimatedStyle(() => ({ transform: [{ scale: 0.45 + 0.55 * size.get() }] }));
  return (
    <View style={{ alignItems: 'center', gap: Spacing.six, paddingVertical: Spacing.four }}>
      <View style={{ width: BREATH_SIZE, height: BREATH_SIZE, alignItems: 'center', justifyContent: 'center' }}>
        <View style={[StyleSheet.absoluteFill, { borderRadius: BREATH_SIZE / 2, borderWidth: 1, borderColor: colors.line }]} />
        <Animated.View style={[{ width: BREATH_SIZE, height: BREATH_SIZE, borderRadius: BREATH_SIZE / 2, backgroundColor: colors.ink, opacity: 0.9 }, circle]} />
      </View>
      <View style={{ alignItems: 'center', gap: Spacing.one }} accessibilityLiveRegion="polite">
        <LightTitle size={30}>{label}</LightTitle>
        <Text muted style={{ fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] }}>{left}</Text>
      </View>
    </View>
  );
}
