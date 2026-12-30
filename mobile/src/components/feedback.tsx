import { X } from 'lucide-react-native';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardScroll, CardTail, CardTop, useCardDrag } from '@/components/card-drag';
import { useLayout } from '@/constants/layout';
import { Motion } from '@/constants/motion';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import { completeFeedback, dismissFeedbackInScope, feedbackSnapshot, installFeedbackDismiss, subscribeFeedback, AppAlert, type FeedbackRequest } from '@/lib/feedback';

/**
 * Alerts and short menus: the same card that rises from the bottom as every `Dialog`.
 * Low-level overlay: intentionally independent of ui.tsx so sheets can host their own feedback.
 */
function FeedbackSurface({ request }: { request: FeedbackRequest }) {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { sheet } = useLayout();
  const [progress] = useState(() => new Animated.Value(0));
  const [closing, setClosing] = useState(false);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: reducedMotion ? 0 : Motion.open, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    return () => progress.stopAnimation();
  }, [progress, reducedMotion]);

  const complete = useCallback((index: number | null) => {
    const action = completeFeedback(request.id, index);
    if (action) requestAnimationFrame(() => {
      try { Promise.resolve(action()).catch(() => AppAlert.alert('Não foi possível concluir', 'Tente novamente em instantes.')); }
      catch { AppAlert.alert('Não foi possível concluir', 'Tente novamente em instantes.'); }
    });
  }, [request]);
  const dismiss = useCallback((index: number | null) => {
    if (closing || (index === null && !request.cancelable)) return;
    setClosing(true);
    Animated.timing(progress, { toValue: 0, duration: reducedMotion ? 0 : Motion.close, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
      if (finished) complete(index);
    });
  }, [closing, complete, progress, reducedMotion, request]);
  const drag = useCardDrag({ enabled: request.cancelable && !closing, onCommit: () => setClosing(true), onDismiss: () => complete(null) });
  useEffect(() => installFeedbackDismiss(request.scope, () => dismiss(null)), [request.scope, dismiss]);

  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 100 }]} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: progress }]}>
        <Reanimated.View style={[StyleSheet.absoluteFill, { backgroundColor: Colors.scrim }, drag.shade]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => dismiss(null)} accessibilityLabel="Fechar aviso" accessibilityRole="button" disabled={!request.cancelable || closing} />
        </Reanimated.View>
      </Animated.View>
      {/* Full-screen layer for the entrance: on the card itself, the keyboard's LayoutAnimation could undo it on the iPhone (see Dialog). */}
      <Animated.View pointerEvents="box-none" style={{ flex: 1, transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: reducedMotion ? [0, 0] : [window.height * 0.6, 0] }) }] }}>
        <Reanimated.View pointerEvents="box-none" style={[{ flex: 1 }, drag.card]}>
        <KeyboardAvoidingView pointerEvents="box-none" style={{ flex: 1, justifyContent: 'flex-end' }} behavior={Platform.OS === 'web' ? undefined : 'padding'} keyboardVerticalOffset={-insets.bottom}>
          <View onLayout={drag.onLayout} style={{
            maxHeight: '90%', flexShrink: 1, gap: Spacing.five, backgroundColor: Colors.surface,
            borderWidth: 1, borderBottomWidth: 0, borderColor: Colors.line,
            borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, borderCurve: 'continuous',
            paddingHorizontal: Spacing.five, paddingBottom: insets.bottom + Spacing.five, ...sheet,
          }}>
            {/* A card that asks for an answer has no handle: it does not leave with a pull. */}
            <CardTop drag={drag} handle={request.cancelable} style={{ gap: Spacing.five, paddingTop: request.cancelable ? Spacing.three : Spacing.six, marginHorizontal: -Spacing.five, paddingHorizontal: Spacing.five }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three }}>
              <View style={{ flex: 1, gap: Spacing.two }}>
                <Text accessibilityRole="header" style={{ fontFamily: Fonts.light, color: Colors.ink, fontSize: 26, lineHeight: 32, letterSpacing: -0.4 }}>{request.title}</Text>
                {!!request.message && <Text style={{ color: Colors.inkMuted, fontFamily: Fonts.regular, fontSize: 15, lineHeight: 22 }}>{request.message}</Text>}
              </View>
              {request.cancelable && <Pressable accessibilityRole="button" accessibilityLabel="Fechar aviso" disabled={closing} onPress={() => dismiss(null)} hitSlop={8} style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: Colors.line, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}><X size={18} color={Colors.ink} strokeWidth={1.6} /></Pressable>}
            </View>
            </CardTop>
            <CardScroll drag={drag} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: Spacing.three }}>
              {request.actions.map((action, index) => {
                const cancel = action.style === 'cancel';
                // The close button (and tapping outside) already cancels: a "Cancelar" button would repeat it.
                if (cancel && request.cancelable) return null;
                const destructive = action.style === 'destructive';
                const primary = request.kind === 'alert' && !cancel && !destructive;
                return <Pressable key={index} disabled={closing || action.disabled} accessibilityRole="button" accessibilityLabel={action.label} accessibilityState={{ disabled: closing || !!action.disabled }} onPress={() => dismiss(index)}
                  style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: Spacing.four, paddingVertical: Spacing.three, borderRadius: Radius.full, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: destructive ? Colors.danger : primary ? 'transparent' : Colors.lineStrong, backgroundColor: primary ? (pressed ? Colors.voltStrong : Colors.volt) : pressed ? (destructive ? Colors.dangerSoft : Colors.surfaceChip) : 'transparent', opacity: action.disabled ? 0.45 : 1 })}>
                  <Text style={{ textAlign: 'center', color: destructive ? Colors.danger : primary ? Colors.onVolt : Colors.ink, fontFamily: Fonts.medium, fontSize: 16, lineHeight: 22 }}>{action.label}</Text>
                </Pressable>;
              })}
            </CardScroll>
            <CardTail />
          </View>
        </KeyboardAvoidingView>
        </Reanimated.View>
      </Animated.View>
    </View>
  );
}

/** Existing native sheets render feedback inside their own modal surface. */
export function FeedbackLayer({ scope }: { scope: string }) {
  const request = useSyncExternalStore(subscribeFeedback, feedbackSnapshot, feedbackSnapshot);
  return request?.scope === scope ? <FeedbackSurface key={request.id} request={request} /> : null;
}

export function FeedbackRoot() {
  const request = useSyncExternalStore(subscribeFeedback, feedbackSnapshot, feedbackSnapshot);
  if (!request || request.scope !== 'root') return null;
  return <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => { dismissFeedbackInScope('root'); }}>
    <GestureHandlerRootView style={{ flex: 1 }}><FeedbackSurface key={request.id} request={request} /></GestureHandlerRootView>
  </Modal>;
}
