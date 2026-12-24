import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, Pause, Play, SkipForward } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { LightTitle, PhotoHero, PlainList, PlainRow } from '@/components/editorial';
import { Button, Page, Text, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useMarkSessionDone } from '@/lib/checkin';
import { breathCycle, breathPhase, SESSIONS, sessionMinutes, sessionSeconds, stepAt, stepStart, type Session, type SessionId } from '@/lib/sessions';
import { useColors } from '@/providers/theme';

const BREATH_SIZE = 220;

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

  // Elapsed time = what ran before the last start + the time since it; ticks only redraw the clock.
  const [base, setBase] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const running = startedAt !== null;
  const elapsed = Math.min(total, base + (startedAt !== null ? Math.max(0, now - startedAt) / 1000 : 0));
  const finished = base >= total;

  const finish = () => {
    setBase(total);
    setStartedAt(null);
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

  const start = () => { const at = Date.now(); setNow(at); setStartedAt(at); };
  const pause = () => { setBase(elapsed); setStartedAt(null); };
  const jumpTo = (seconds: number) => {
    if (seconds >= total) return finish();
    setBase(seconds);
    if (running) { const at = Date.now(); setNow(at); setStartedAt(at); }
  };

  // A light tap when the step or the breathing phase changes, so the screen can stay out of sight.
  const step = session.steps ? stepAt(session.steps, elapsed) : null;
  const phase = session.breath ? breathPhase(session.breath, elapsed) : null;
  const marker = step ? `s${step.index}` : phase && session.breath ? `${Math.floor(elapsed / breathCycle(session.breath))}-${phase.label}-${phase.to}` : '';
  const lastMarker = useRef(marker);
  useEffect(() => {
    if (running && marker !== lastMarker.current) void Haptics.selectionAsync();
    lastMarker.current = marker;
  }, [marker, running]);

  return (
    <Page
      hero={<PhotoHero height={heroHeight} cover={session.cover} over={`${sessionMinutes(session)} min`} title={session.title} meta={session.caption} />}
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
          <Text muted style={{ fontSize: 15, lineHeight: 21, textAlign: 'center' }}>Repare em como o corpo está agora. Até amanhã.</Text>
        </View>
      ) : session.breath && phase ? (
        <BreathGuide label={running || elapsed > 0 ? phase.label : 'Sente-se confortável'} to={phase.to} duration={phase.duration} running={running}
          left={clock(total - elapsed)} />
      ) : session.steps && step ? (
        <View style={{ gap: Spacing.six }}>
          <View style={{ gap: Spacing.three }}>
            <Text muted style={{ fontSize: 14, lineHeight: 20 }}>{`${step.index + 1} de ${session.steps.length}`}</Text>
            <LightTitle size={32}>{session.steps[step.index].title}</LightTitle>
            <Text style={{ fontSize: 17, lineHeight: 25, fontWeight: '300' }}>{session.steps[step.index].cue}</Text>
          </View>
          <View style={{ gap: Spacing.two }}>
            <Text style={{ fontSize: 48, lineHeight: 56, fontWeight: '200', fontVariant: ['tabular-nums'] }} accessibilityLabel={`Faltam ${Math.ceil(step.left)} segundos`}>{clock(step.left)}</Text>
            <View style={{ height: 1, backgroundColor: colors.line }}>
              <View style={{ height: 1, width: `${Math.round((elapsed / total) * 100)}%`, backgroundColor: colors.ink }} />
            </View>
          </View>
          <PlainList>
            {session.steps.slice(step.index + 1).map((next, i) => (
              <PlainRow key={next.title} title={next.title} value={clock(next.seconds)}
                onPress={() => jumpTo(stepStart(session.steps!, step.index + 1 + i))} trailing={<View />} />
            ))}
          </PlainList>
        </View>
      ) : null}
    </Page>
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
