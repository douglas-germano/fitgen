import { AppAlert, AppActionSheet } from '@/lib/feedback';
import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { ArrowUp, ArrowUpRight, Ellipsis, X } from 'lucide-react-native';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CoachTools } from '@/components/coach-tools';
import { CoachExerciseSwap } from '@/components/coach-exercise-swap';
import { Markdown } from '@/components/markdown';
import { OTTO_KEYBOARD_DELAY } from '@/components/otto';
import { OTTO_LANDED_MS, useOttoArrival } from '@/components/otto-arrival';
import { OttoBadge } from '@/components/otto-live';
import { PremiumLocked } from '@/components/premium-locked';
import { usePremium } from '@/hooks/use-premium';
import { HeaderButton, QueryError, Row, Text, TopBar } from '@/components/ui';
import { Eyebrow } from '@/components/cinematic';
import { useLayout } from '@/constants/layout';
import { Motion } from '@/constants/motion';
import { fontFor, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import { useChatHistory, useProfile } from '@/hooks/queries';
import { api, errorMessage } from '@/lib/api';
import { coachToolForMessage, type CoachTool, type CoachToolRequest } from '@/lib/coach-tools';
import { chatMessageKey, localChatMessage } from '@/lib/chat';
import type { ChatMessage } from '@/types/api';

const QUICK_PROMPTS = [
  { label: 'Ajustar dieta', message: 'Quero ajustar minha dieta. O que você sugere com base no meu progresso?' },
  { label: 'Trocar exercício', message: 'Quero trocar um exercício do meu treino de hoje. Quais alternativas você sugere?' },
  { label: 'Dor muscular', message: 'Estou com dor muscular. Devo treinar hoje ou descansar?' },
];
const WEB_TOOLS: { label: string; tool: CoachTool }[] = [
  { label: 'Adaptar treino', tool: 'adapt' },
  { label: 'Revisar semana', tool: 'week' },
  { label: 'Ajustar refeição', tool: 'diet' },
];
const ANCHOR = { minIndexForVisible: 0 };
/** Width of the 3D Otto at the top of an empty chat. */
const HERO = 128;
const SUGGESTIONS = [
  'Monte um treino rápido de 20 min',
  'O que comer antes do treino?',
  'Como está minha semana?',
  'Troque um exercício do treino de hoje',
];

/** What each thing Otto recorded changes on the other screens. */
const ACTION_QUERIES: Record<string, string[]> = {
  log_meal: ['nutrition-daily', 'nutrition-history', 'nutrition-recent', 'dashboard', 'streaks'],
  log_water: ['hydration', 'hydration-history', 'dashboard', 'streaks'],
  log_body_metric: ['metric-history', 'metric-entries', 'profile', 'dashboard'],
  start_workout_session: ['workout-active-session'],
  log_exercise_set: ['workout-active-session', 'exercise-last-sets'],
};

/** Otto is Premium (freemium): free users see what he does and how to unlock it. */
export default function CoachScreen() {
  const { locked } = usePremium();
  if (locked('coach')) {
    return (
      <PremiumLocked
        feature="coach"
        title="Otto"
        headline="Alguém que conhece a sua rotina"
        description="Tire dúvidas sobre treino e alimentação, troque exercícios e ajuste seu plano em uma conversa."
        perks={['Respostas com base nos seus treinos, refeições e medidas', 'Ajustes de cardápio e de treino na hora', 'Registre água e refeições só contando para ele']}
      />
    );
  }
  return <CoachChat />;
}

/** Chat uses native keyboard timing and anchored messages; layout changes never force a scroll. */
function CoachChat() {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const { gutter } = useLayout();
  const reducedMotion = useReducedMotion();
  const queryClient = useQueryClient();
  const { data: history = [], isLoading, error, refetch } = useChatHistory();
  const { data: profile } = useProfile();
  const [activeTool, setActiveTool] = useState<CoachToolRequest | 'swap' | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showGreeting, setShowGreeting] = useState(true);
  const sendingRef = useRef(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const openedKeyboard = useRef(false);
  const messageSequence = useRef(0);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  // Stack screen opened from the home page: only the home indicator sits below the composer.
  const bottomInset = insets.bottom;
  const messages = [...history].reverse();
  const canSend = !!input.trim() && !sending && !isLoading;
  const latest = history[history.length - 1];
  const latestKey = latest ? chatMessageKey(latest, history.length - 1) : null;
  // Only the newest reply's avatar moves; older ones keep still.
  const liveReply = messages.find((message) => message.role !== 'user');
  const liveReplyKey = liveReply ? chatMessageKey(liveReply, history.indexOf(liveReply)) : null;
  const empty = messages.length === 0;
  const showEmpty = !isLoading && !error && empty && !sending && !activeTool;
  // Otto leaps out of the floating button the first time his screen opens empty.
  const { root: arrivalRoot, hero: ottoHero, layer: ottoLayer, played: arrived } = useOttoArrival(HERO, showEmpty);
  const enter = (step: number) => arrived ? FadeInDown.duration(420).delay(OTTO_LANDED_MS + 60 + step * 70) : undefined;

  useFocusEffect(useCallback(() => {
    // With a conversation already there, the last answer is what matters: the keyboard waits for a tap on the field.
    if (Platform.OS === 'web' || isLoading || error || !empty || !showGreeting || openedKeyboard.current) return;
    const timer = setTimeout(() => {
      openedKeyboard.current = true;
      inputRef.current?.focus();
    }, reducedMotion ? 0 : arrived ? OTTO_LANDED_MS + 700 : OTTO_KEYBOARD_DELAY);
    return () => clearTimeout(timer);
  }, [arrived, empty, error, isLoading, reducedMotion, showGreeting]));

  useFocusEffect(useCallback(() => {
    if (isLoading || !latestKey) return;
    // One native scroll per new message or screen focus; keyboard layout changes never restart it.
    const frame = requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: !reducedMotion }));
    return () => cancelAnimationFrame(frame);
  }, [isLoading, latestKey, reducedMotion]));

  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || sendingRef.current || isLoading || error) return;
    const tool = Platform.OS === 'web' ? coachToolForMessage(message) : undefined;
    if (tool) {
      setActiveTool(tool);
      setShowGreeting(false);
      setInput('');
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
      return;
    }
    sendingRef.current = true;
    const user = localChatMessage('user', message, ++messageSequence.current);
    setShowGreeting(false);
    setInput('');
    setSending(true);
    queryClient.setQueryData<ChatMessage[]>(['chat'], (old = []) => [...old, user]);
    try {
      const response = await api<{ answer: string; actions?: string[] }>('/chat', { method: 'POST', body: { message } });
      const answer = localChatMessage('model', response.answer, ++messageSequence.current);
      queryClient.setQueryData<ChatMessage[]>(['chat'], (old = []) => [...old, answer]);
      for (const key of new Set((response.actions ?? []).flatMap((action) => ACTION_QUERIES[action] ?? []))) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    } catch (error) {
      queryClient.setQueryData<ChatMessage[]>(['chat'], (old = []) => old.filter((entry) => entry.id !== user.id));
      setInput((draft) => draft || message);
      AppAlert.alert('Não foi possível enviar a mensagem.', errorMessage(error));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const clearHistory = () => AppAlert.alert('Limpar todo o histórico de conversas?', undefined, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Limpar', style: 'destructive', onPress: async () => {
      try {
        await api('/chat/clear', { method: 'DELETE' });
        queryClient.setQueryData(['chat'], []);
      } catch (error) { AppAlert.alert('Não foi possível limpar a conversa.', errorMessage(error)); }
    } },
  ]);
  const openMenu = () => {
    if (sendingRef.current) return;
    AppActionSheet.showActionSheetWithOptions(
      { options: ['Limpar conversa', 'Cancelar'], destructiveButtonIndex: 0, cancelButtonIndex: 1 },
      (index) => { if (index === 0) clearHistory(); },
    );
  };

  if (error) return <QueryError title="Otto" back error={error} onRetry={refetch} />;

  return (
    <View ref={arrivalRoot} collapsable={false} style={{ flex: 1, backgroundColor: Colors.surface, paddingTop: insets.top + Spacing.three }}>
      <View style={{ paddingHorizontal: Spacing.five, paddingBottom: Spacing.three }}>
        <TopBar title="Otto" leading={<HeaderButton icon={X} label="Fechar" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />}
          action={<HeaderButton icon={Ellipsis} label="Mais opções" onPress={openMenu} />} />
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1, minHeight: 0 }}
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
        keyboardVerticalOffset={-bottomInset}>
        {isLoading ? <ActivityIndicator style={{ flex: 1 }} color={Colors.inkMuted} /> : showEmpty ? (
          // Empty chat: the 3D Otto (he has just leapt here from the floating button), greeting and suggestions.
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ alignItems: 'center', gap: 16, paddingHorizontal: gutter, paddingTop: 28, paddingBottom: Spacing.five }}>
            {ottoHero}
            <Animated.View entering={enter(0)}><Eyebrow text="Seu coach" /></Animated.View>
            <Animated.View entering={enter(1)}>
              <Text font="display" style={{ fontSize: 28, lineHeight: 34, fontWeight: '700', textAlign: 'center' }}>
                {profile?.name ? `Oi, ${profile.name.split(' ')[0]}! Eu sou o Otto.` : 'Oi! Eu sou o Otto.'}
              </Text>
            </Animated.View>
            <Animated.View entering={enter(2)}><Text muted style={{ fontSize: 14 }}>Como posso te ajudar hoje?</Text></Animated.View>
            <Animated.View entering={enter(2)}><Text variant="caption" style={{ textAlign: 'center' }}>As respostas são criadas com inteligência artificial e podem ter erros.</Text></Animated.View>
            <View style={{ alignSelf: 'stretch', gap: 10, paddingTop: 12 }}>
              {SUGGESTIONS.map((suggestion, index) => (
                <Animated.View key={suggestion} entering={enter(3 + index)}>
                  <Pressable onPress={() => void send(suggestion)} accessibilityRole="button"
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: pressed ? Colors.surfaceChip : Colors.surfaceSunken })}>
                    <Text style={{ flex: 1, fontSize: 14, fontWeight: '500' }}>{suggestion}</Text>
                    <ArrowUpRight size={15} color={Colors.volt} strokeWidth={1.6} />
                  </Pressable>
                </Animated.View>
              ))}
            </View>
          </ScrollView>
        ) : (
          <FlatList
            ref={listRef}
            style={{ flex: 1, minHeight: 0 }}
            inverted
            data={messages}
            keyExtractor={chatMessageKey}
            extraData={liveReplyKey}
            maintainVisibleContentPosition={ANCHOR}
            contentInsetAdjustmentBehavior="never"
            automaticallyAdjustKeyboardInsets={false}
            contentContainerStyle={{ paddingHorizontal: gutter, paddingVertical: Spacing.four, gap: Spacing.six, flexGrow: 1 }}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={sending ? (
              <Row style={{ alignItems: 'center', paddingVertical: Spacing.two }} accessibilityLiveRegion="polite">
                <OttoBadge thinking />
                <Text variant="caption">Preparando resposta…</Text>
              </Row>
            ) : activeTool === 'swap' ? <CoachExerciseSwap /> : activeTool ? <CoachTools key={JSON.stringify(activeTool)} request={activeTool} /> : undefined}
            renderItem={({ item }) => {
              const mine = item.role === 'user';
              const fresh = item.id?.startsWith('local-');
              return (
                <Animated.View entering={fresh && !reducedMotion ? FadeIn.duration(Motion.message) : undefined}
                  style={mine ? { alignItems: 'flex-end' } : { gap: Spacing.three }}>
                  {mine ? (
                    <View style={{ maxWidth: '86%', backgroundColor: Colors.volt, borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: Spacing.four, paddingVertical: Spacing.three }}>
                      <Text color={Colors.onVolt} style={{ fontSize: 15, lineHeight: 22 }} selectable>{item.content}</Text>
                    </View>
                  ) : (
                    // Otto's answers are read, not skimmed: no bubble, the full width of the page and larger type.
                    <>
                      <OttoBadge live={chatMessageKey(item, history.indexOf(item)) === liveReplyKey} first="nod" />
                      <Markdown content={item.content} />
                    </>
                  )}
                </Animated.View>
              );
            }}
          />
        )}
        <View style={{ paddingHorizontal: gutter, paddingTop: Spacing.three, paddingBottom: Spacing.three + bottomInset, gap: Spacing.three, flexShrink: 0, borderTopWidth: 1, borderTopColor: Colors.line, backgroundColor: Colors.surface }}>
          {Platform.OS === 'web' && <Row style={{ gap: Spacing.two }}>
            {QUICK_PROMPTS.map((prompt) => (
              <Pressable key={prompt.label} onPress={() => {
                if (Platform.OS === 'web' && prompt.label === 'Trocar exercício') {
                  setShowGreeting(false);
                  setActiveTool((current) => current === 'swap' ? null : 'swap');
                  listRef.current?.scrollToOffset({ offset: 0, animated: false });
                  return;
                }
                void send(prompt.message);
              }} disabled={sending || isLoading} accessibilityRole="button"
                style={({ pressed }) => ({ flex: 1, minHeight: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.two, borderWidth: 1, borderColor: Colors.lineStrong, backgroundColor: pressed ? Colors.surfaceChip : Colors.surfaceSunken, opacity: sending ? 0.6 : 1 })}>
                <Text variant="label" numberOfLines={1} adjustsFontSizeToFit>{prompt.label}</Text>
              </Pressable>
            ))}
          </Row>}
          {Platform.OS === 'web' && (
            <Row style={{ gap: Spacing.two, flexWrap: 'wrap' }}>
              {WEB_TOOLS.map(({ label, tool }) => (
                <Pressable key={tool} accessibilityRole="button" accessibilityState={{ selected: activeTool !== 'swap' && activeTool?.tool === tool }}
                  disabled={sending || isLoading} onPress={() => {
                    setShowGreeting(false);
                    setActiveTool((current) => current !== 'swap' && current?.tool === tool ? null : { tool });
                    listRef.current?.scrollToOffset({ offset: 0, animated: false });
                  }}
                  style={{ minHeight: 36, paddingHorizontal: Spacing.three, borderRadius: 18, justifyContent: 'center', backgroundColor: activeTool !== 'swap' && activeTool?.tool === tool ? Colors.voltSoft : Colors.surfaceChip }}>
                  <Text variant="label" color={activeTool !== 'swap' && activeTool?.tool === tool ? Colors.voltInk : Colors.inkMuted}>{label}</Text>
                </Pressable>
              ))}
            </Row>
          )}
          <Row style={{ gap: Spacing.two, alignItems: 'flex-end' }}>
            <TextInput ref={inputRef} onFocus={() => { openedKeyboard.current = true; }} value={input} onChangeText={setInput} placeholder="Pergunte sobre treino ou dieta…" placeholderTextColor={Colors.inkMuted}
              selectionColor={Colors.volt} cursorColor={Colors.volt} multiline maxLength={2000} accessibilityLabel="Mensagem para o Otto"
              style={{ flex: 1, minHeight: 48, maxHeight: 120, backgroundColor: Colors.surfaceSunken, borderWidth: 1, borderColor: Colors.lineStrong, color: Colors.ink, borderRadius: 24, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 12, fontSize: 15, fontFamily: fontFor(400) }} />
            <Pressable onPress={() => void send()} disabled={!canSend} accessibilityRole="button" accessibilityLabel="Enviar mensagem"
              style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: canSend ? Colors.volt : Colors.surfaceSunken, borderWidth: canSend ? 0 : 1, borderColor: Colors.lineStrong }}>
              {sending ? <ActivityIndicator size="small" color={Colors.inkMuted} /> : <ArrowUp size={20} strokeWidth={1.8} color={canSend ? Colors.onVolt : Colors.inkMuted} />}
            </Pressable>
          </Row>
        </View>
      </KeyboardAvoidingView>
      {ottoLayer}
    </View>
  );
}
