import { router, useFocusEffect } from 'expo-router';
import { useKeepAwake } from 'expo-keep-awake';
import { Bike, Footprints, Pause, Play, Square, X, Zap } from 'lucide-react-native';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { StatusBadge } from '@/components/cinematic';
import { LiveMap } from '@/components/live-map';
import { OutdoorTrace } from '@/components/outdoor-summary';
import { Button, IconButton, Row, Text } from '@/components/ui';
import { useLayout } from '@/constants/layout';
import { Radius, Spacing } from '@/constants/theme';
import { useProfile } from '@/hooks/queries';
import { useColors } from '@/providers/theme';
import { AppAlert } from '@/lib/feedback';
import { elapsedLabel, OUTDOOR_NAMES, paceLabel, speedLabel, type OutdoorType } from '@/lib/outdoor';
import { publishOutdoorLive } from '@/lib/outdoor-live';
import { requestOutdoorLocation, startOutdoorLocation, stopOutdoorLocation } from '@/lib/outdoor-location';
import { durationSeconds, finishDraft, pauseDraft, readDraft, removeDraft, writeDraft, type OutdoorDraft } from '@/lib/outdoor-recording';
import { randomUUID } from 'expo-crypto';
import { useQueryClient } from '@tanstack/react-query';

function KeepScreenAwake() {
  useKeepAwake('outdoor-gps', { suppressDeactivateWarnings: true });
  return null;
}

const announceError = (error: unknown) => AppAlert.alert('Atividade ao ar livre', error instanceof Error ? error.message : 'Tente novamente.');
const ACTIVITY_OPTIONS = [
  { value: 'run', Icon: Zap },
  { value: 'walk', Icon: Footprints },
  { value: 'bike', Icon: Bike },
] as const;

export default function OutdoorScreen() {
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const { gutter } = useLayout();
  const stackActions = width / Math.max(1, fontScale) < 300;
  const profile = useProfile().data;
  const owner = profile?.id;
  const query = useQueryClient();
  const [type, setType] = useState<OutdoorType>('run');
  const [draft, setDraft] = useState<OutdoorDraft | null>(null);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string>();
  const activeScreen = useRef(false);
  const insets = useSafeAreaInsets();
  const [here, setHere] = useState<[number, number] | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);

  // Center the map on the user before recording, like the iPhone (asks for location on open).
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!alive) return;
        if (!permission.granted) { setLocationDenied(true); return; }
        const known = await Location.getLastKnownPositionAsync();
        if (alive && known) setHere([known.coords.latitude, known.coords.longitude]);
        const fresh = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (alive) setHere([fresh.coords.latitude, fresh.coords.longitude]);
      } catch {
        // No fix yet: the map waits for the first GPS point of the recording.
      }
    })();
    return () => { alive = false; };
  }, []);
  const startInProgress = useRef(false);

  const pause = useCallback((at = Date.now()) => {
    if (!owner) return;
    const current = readDraft(owner);
    if (current?.runningSince == null) return;
    setNow(at);
    setDraft(pauseDraft(current, at));
    void stopOutdoorLocation().catch(announceError);
  }, [owner]);

  useFocusEffect(useCallback(() => {
    if (!owner) return;
    activeScreen.current = true;
    try {
      const current = readDraft(owner);
      if (current?.runningSince != null) {
        setDraft(pauseDraft(current, Math.max(current.runningSince, current.lastFix ?? 0)));
        void stopOutdoorLocation().catch(announceError);
      } else {
        setDraft(current);
      }
    } catch (error) {
      announceError(error);
    }
    return () => {
      activeScreen.current = false;
      pause();
    };
  }, [owner, pause]));

  useEffect(() => {
    if (!owner || draft?.runningSince == null) return;
    const tick = () => {
      const timestamp = Date.now();
      const current = readDraft(owner);
      setNow(timestamp);
      if (current && durationSeconds(current, timestamp) >= 86400) pause(timestamp);
      else {
        setDraft(current);
        if (Platform.OS === 'android' && current?.runningSince != null) {
          publishOutdoorLive(current, durationSeconds(current, timestamp));
        }
      }
    };
    const timer = setInterval(tick, 1000);
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'active') tick();
      else if (next === 'background' && readDraft(owner)?.background === false) pause();
    });
    return () => { clearInterval(timer); state.remove(); };
  }, [draft?.runningSince, owner, pause]);

  async function start() {
    if (!owner || startInProgress.current) return;
    startInProgress.current = true;
    setBusy(true);
    setGpsMessage(undefined);
    let current: OutdoorDraft | null = null;
    try {
      current = readDraft(owner);
      await stopOutdoorLocation();
      await requestOutdoorLocation();
      if (!activeScreen.current) return;
      const timestamp = Date.now();
      const recording: OutdoorDraft = {
        id: current?.id ?? randomUUID(),
        owner,
        type: current?.type ?? type,
        weight: current ? current.weight : profile.current_weight_kg,
        started: current?.started ?? timestamp,
        activeMs: current?.activeMs ?? 0,
        runningSince: timestamp,
        lastFix: current?.lastFix ?? null,
        lastPointAt: null,
        background: false,
        route: current?.route ?? [],
        meters: current?.meters ?? 0,
      };
      // Register the watcher after storing its draft so the first GPS fix can be accepted.
      writeDraft(recording);
      let gpsFailed = false;
      const background = await startOutdoorLocation(owner, recording.id, () => {
        gpsFailed = true;
        setGpsMessage('Sinal GPS indisponível. Verifique a permissão e tente retomar em um local aberto.');
        pause();
      });
      const tracked = readDraft(owner);
      if (!activeScreen.current || gpsFailed || tracked?.runningSince == null) {
        await stopOutdoorLocation();
        if (gpsFailed && activeScreen.current) {
          if (current) writeDraft(current);
          else removeDraft(owner);
          setDraft(current);
        }
        return;
      }
      const updated = { ...tracked, background };
      writeDraft(updated);
      const now = Date.now();
      publishOutdoorLive(updated, durationSeconds(updated, now), 'start');
      setNow(now);
      setDraft(updated);
    } catch (error) {
      if (current) writeDraft(current);
      else removeDraft(owner);
      if (activeScreen.current) {
        setDraft(current);
        announceError(error);
      }
    } finally {
      startInProgress.current = false;
      setBusy(false);
    }
  }

  function finish() {
    if (!owner) return;
    try {
      const current = readDraft(owner);
      if (!current) return;
      const timestamp = Date.now();
      if (!durationSeconds(current, timestamp)) return;
      const record = finishDraft(current, timestamp);
      void stopOutdoorLocation().catch(announceError);
      setDraft(null);
      void query.invalidateQueries({ queryKey: ['workout-history'] });
      void query.invalidateQueries({ queryKey: ['streaks'] });
      router.replace({ pathname: '/outdoor/[id]', params: { id: record.id } });
    } catch (error) {
      announceError(error);
    }
  }

  function confirmFinish() {
    AppAlert.alert('Finalizar atividade?', 'Ela vai para o seu histórico e não pode mais ser retomada.', [
      { text: 'Continuar atividade', style: 'cancel' },
      { text: 'Finalizar', onPress: finish },
    ]);
  }

  function discard() {
    if (!owner) return;
    AppAlert.alert('Descartar atividade?', 'O tempo e o trajeto desta sessão serão apagados.', [
      { text: 'Continuar atividade', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: () => {
        removeDraft(owner);
        void stopOutdoorLocation().catch(announceError);
        setDraft(null);
      } },
    ]);
  }

  const running = draft?.runningSince != null;
  const seconds = draft ? durationSeconds(draft, now) : 0;
  const gpsReady = running && draft.lastFix !== null && draft.lastFix >= draft.runningSince!
    && now - draft.lastFix <= 45_000;

  const gpsStatus = running ? (gpsReady ? 'GPS ativo' : 'Buscando sinal GPS…') : 'Atividade pausada';

  const paused = !!draft && !running;
  const kind = draft?.type ?? type;
  const pace = kind === 'bike'
    ? { label: 'Velocidade', value: speedLabel(seconds, draft?.meters ?? 0).replace(' km/h', ''), unit: 'km/h' }
    : { label: 'Ritmo', value: paceLabel(seconds, draft?.meters ?? 0).replace(' /km', ''), unit: '/km' };

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      {running && draft && !draft.background && <KeepScreenAwake />}

      {/* Map on top, like the iPhone recorder: follows you and draws the route in amber. */}
      <View style={{ flex: 1 }}>
        {Platform.OS === 'web'
          ? <View style={{ flex: 1, justifyContent: 'center', padding: Spacing.five }}><OutdoorTrace route={draft?.route ?? []} emptyMessage="Mantenha esta aba visível para registrar o trajeto." /></View>
          : <LiveMap route={draft?.route ?? []} user={here} follow bottomInset={28} style={StyleSheet.absoluteFill} />}
        <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + Spacing.three, left: Spacing.five, right: Spacing.five, flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
          <IconButton icon={X} label="Fechar" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
          {draft && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: colors.badgeBg, borderWidth: 1, borderColor: colors.lineStrong }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: gpsReady ? colors.live : paused ? colors.volt : colors.lineStrong }} />
              <Text style={{ fontSize: 12, fontWeight: '600' }} color={colors.onBadge} accessibilityLiveRegion="polite">{gpsStatus}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Bottom panel: activity pills + start, or the live numbers and controls. */}
      <View style={{ paddingHorizontal: gutter, paddingTop: Spacing.four, paddingBottom: insets.bottom + Spacing.three, gap: 18,
        backgroundColor: colors.surfaceSunken, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, borderColor: colors.line, marginTop: -28 }}>
        {!draft ? (
          <>
            <View accessibilityRole="radiogroup" accessibilityLabel="Tipo de atividade" style={{ flexDirection: 'row', gap: Spacing.two }}>
              {ACTIVITY_OPTIONS.map(({ value, Icon }) => {
                const selected = type === value;
                return (
                  <Pressable key={value} accessibilityRole="radio" aria-checked={selected} onPress={() => setType(value)} disabled={busy}
                    style={({ pressed }) => ({
                      flex: 1, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
                      borderRadius: Radius.full, borderWidth: selected ? 0 : 1, borderColor: colors.lineStrong,
                      backgroundColor: selected ? colors.volt : pressed ? colors.surfaceChip : colors.surface,
                    })}>
                    <Icon size={16} color={selected ? colors.onVolt : colors.ink} />
                    <Text style={{ fontSize: 13, fontWeight: '600' }} color={selected ? colors.onVolt : colors.ink} numberOfLines={1}>{OUTDOOR_NAMES[value].title}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Button title={OUTDOOR_NAMES[type].start} icon={Play} size="lg" onPress={() => void start()} loading={busy} disabled={!owner} />
            {locationDenied && (
              <Text muted style={{ fontSize: 12, textAlign: 'center' }}>Permita o acesso à localização para gravar o trajeto.</Text>
            )}
          </>
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: 14 }}>
              <Text font="display" style={{ fontSize: 64, lineHeight: 72, fontWeight: '700', fontVariant: ['tabular-nums'] }} color={paused ? colors.inkMuted : colors.ink}>
                {elapsedLabel(seconds)}
              </Text>
              <Row style={{ alignSelf: 'stretch' }}>
                <LiveStat label="Distância" value={(draft.meters / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} unit="km" />
                <LiveStat label={pace.label} value={pace.value} unit={pace.unit} />
              </Row>
              {paused && <StatusBadge label="Pausado" live={false} />}
            </View>
            <View style={{ flexDirection: stackActions ? 'column' : 'row', gap: Spacing.three }}>
              {running
                ? <Button title="Pausar" icon={Pause} size="lg" variant="outline" style={stackActions ? undefined : { flex: 1 }} onPress={() => pause()} />
                : <Button title="Retomar" icon={Play} size="lg" style={stackActions ? undefined : { flex: 1 }} onPress={() => void start()} loading={busy} disabled={seconds >= 86400} />}
              <Button title="Finalizar" icon={Square} accessibilityLabel="Finalizar atividade" size="lg" style={stackActions ? undefined : { flex: 1 }}
                disabled={!seconds || busy} onPress={confirmFinish} />
            </View>
            {paused && (
              <Pressable accessibilityRole="button" onPress={discard} disabled={busy} style={{ minHeight: 36, alignSelf: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 13, fontWeight: '600' }} color={colors.danger}>Descartar atividade</Text>
              </Pressable>
            )}
            {running && !draft.background && (
              <Text muted style={{ fontSize: 12, textAlign: 'center' }}>
                {Platform.OS === 'ios'
                  ? 'O GPS em segundo plano não iniciou. A atividade será pausada se você sair do app.'
                  : 'Mantenha esta tela aberta durante o percurso.'}
              </Text>
            )}
          </>
        )}
        {gpsMessage && <Text muted style={{ fontSize: 12, textAlign: 'center' }} accessibilityLiveRegion="polite">{gpsMessage}</Text>}
      </View>
    </View>
  );
}

function LiveStat({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text muted style={{ fontSize: 10, fontWeight: '600' }}>{label}</Text>
      <Row style={{ alignItems: 'baseline', gap: 3 }}>
        <Text font="display" style={{ fontSize: 34, lineHeight: 40, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{value}</Text>
        <Text font="display" muted style={{ fontSize: 14, fontWeight: '500' }}>{unit}</Text>
      </Row>
    </View>
  );
}
