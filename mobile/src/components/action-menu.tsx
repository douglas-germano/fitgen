import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Check, ChevronRight, MessageCircle, Plus, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OttoLive } from '@/components/otto-live';
import { Dialog, ListItem, Text, type DialogHandle } from '@/components/ui';
import { tabBarClearance, Spacing } from '@/constants/theme';
import { bubbleAway } from '@/lib/bubble';
import { useColors } from '@/providers/theme';

const FAB_SIZE = 58;
const OTTO_SIZE = 50;
/** Background of the live Otto frames, so the clipped circle has no seams. */
const OTTO_INK = '#000';
const FAB_GAP = Spacing.three;
/** Extra bottom room for a page with the floating "+" and Otto, so they never cover the last item. */
export const FAB_CLEARANCE = FAB_SIZE + FAB_GAP + OTTO_SIZE + Spacing.four;
/** Bottom room for a page that shows only the floating Otto button. */
export const OTTO_CLEARANCE = 60 + Spacing.four;

/** Size of the floating Otto bubble. */
const BUBBLE = 58;
/** Bottom room for a tab with the Otto bubble, so it never covers the last item. */
export const BUBBLE_CLEARANCE = BUBBLE + Spacing.six;

/** With a screen reader on, Otto never leaves: out of sight he could not be reached. */
function useScreenReader() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setOn);
    const change = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => change.remove();
  }, []);
  return on;
}

/**
 * Otto in the bottom-right corner of a tab, above the tab bar: one tap opens the chat. He steps down behind the
 * tab bar while the page scrolls down, so he never sits on what is being read, and returns as it scrolls up.
 * Render it after the <Page>, inside a view that fills the screen.
 */
export function OttoBubble() {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const bottom = tabBarClearance(insets.bottom) + Spacing.four;
  const reader = useScreenReader();
  const travel = bottom + BUBBLE;
  const place = useAnimatedStyle(() => {
    const away = bubbleAway.get() && !reader;
    return { transform: [{ translateY: withTiming(away ? travel : 0, { duration: away ? 220 : 280, easing: Easing.bezier(0.23, 1, 0.32, 1) }) }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', right: Spacing.five, bottom, width: BUBBLE, height: BUBBLE }, place]}>
    <Pressable
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        router.push('/coach');
      }}
      accessibilityRole="button"
      accessibilityLabel="Conversar com o Otto"
      accessibilityHint="Abre o chat com o Otto, seu coach de treino e dieta"
      hitSlop={6}
      style={({ pressed }) => ({
        width: BUBBLE, height: BUBBLE, borderRadius: BUBBLE / 2,
        overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
        // Otto's frames are black: a black circle makes the bubble Otto himself; the hairline keeps it apart from a dark page.
        backgroundColor: '#000', borderWidth: StyleSheet.hairlineWidth, borderColor: Colors.lineStrong,
        opacity: pressed ? 0.85 : 1,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}>
      {/* A touch larger than the circle, so Otto fills it the way the flat mark did. */}
      <OttoLive size={BUBBLE * 1.1} first="blink2" />
    </Pressable>
    </Animated.View>
  );
}

/** Floating "+" in the bottom-right corner, above the native tab bar, with the Otto chat button above it. */
/** Floating direct-messages button, in the Otto position (Comunidade), with the unread count. */
export function MessagesButton({ unread = 0 }: { unread?: number }) {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const bottom = tabBarClearance(insets.bottom) + Spacing.four;
  return <Pressable
    onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push('/community/messages'); }}
    accessibilityRole="button"
    accessibilityLabel={unread ? `Mensagens, ${unread} ${unread === 1 ? 'conversa nova' : 'conversas novas'}` : 'Mensagens'}
    hitSlop={6}
    style={({ pressed }) => ({
      position: 'absolute', right: Spacing.five, bottom, width: 60, height: 60, borderRadius: 30,
      alignItems: 'center', justifyContent: 'center',
      backgroundColor: pressed ? Colors.voltStrong : Colors.volt,
      transform: [{ scale: pressed ? 0.94 : 1 }],
    })}>
    <MessageCircle size={26} strokeWidth={1.6} color={Colors.onVolt} />
    {unread > 0 && <View pointerEvents="none" style={{ position: 'absolute', top: -2, right: -2, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.ink, borderWidth: 2, borderColor: Colors.surface }}>
      <Text style={{ fontSize: 11, fontWeight: '800', lineHeight: 14 }} color={Colors.surface}>{unread > 9 ? '9+' : unread}</Text>
    </View>}
  </Pressable>;
}

export function FloatingAddButton({ onPress, label, hint, busy, tone = 'volt', otto = true, plus = true }: {
  onPress: () => void;
  /** Show the "+" (false = only the Otto button, in the "+" position). */
  plus?: boolean;
  label: string;
  hint?: string;
  busy?: boolean;
  tone?: 'volt' | 'neutral';
  /** Show the "talk to Otto" button above the "+". */
  otto?: boolean;
}) {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const bottom = tabBarClearance(insets.bottom) + Spacing.four;
  return (
    <>
    {otto && (
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          router.push('/coach');
        }}
        accessibilityRole="button"
        accessibilityLabel="Conversar com o Otto"
        accessibilityHint="Abre o chat com o Otto, seu coach de treino e dieta"
        hitSlop={6}
        style={({ pressed }) => ({
          position: 'absolute',
          right: plus ? Spacing.five + (FAB_SIZE - OTTO_SIZE) / 2 : Spacing.five,
          bottom: plus ? bottom + FAB_SIZE + FAB_GAP : bottom,
          width: plus ? OTTO_SIZE : 60,
          height: plus ? OTTO_SIZE : 60,
          borderRadius: 30,
          transform: [{ scale: pressed ? 0.94 : 1 }],
        })}>
        {({ pressed }) => (
          // Otto's frames are black; clipping them to a black circle makes the button Otto himself.
          <View style={[styles.otto, { borderRadius: (plus ? OTTO_SIZE : 60) / 2, opacity: pressed ? 0.85 : 1 }]}>
            <OttoLive size={(plus ? OTTO_SIZE : 60) * 1.1} first="blink2" />
          </View>
        )}
      </Pressable>
    )}
    {plus && <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ busy: !!busy, disabled: !!busy }}
      hitSlop={8}
      style={({ pressed }) => ({
        position: 'absolute',
        right: Spacing.five,
        bottom,
        width: FAB_SIZE,
        height: FAB_SIZE,
        borderRadius: FAB_SIZE / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tone === 'neutral'
          ? (pressed ? Colors.surfaceChip : Colors.surface)
          : (pressed ? Colors.voltStrong : Colors.volt),
        borderWidth: tone === 'neutral' ? StyleSheet.hairlineWidth : 0,
        borderColor: Colors.line,
        opacity: busy ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.94 : 1 }],
        
      })}>
      <Plus size={28} strokeWidth={1.6} color={tone === 'neutral' ? Colors.ink : Colors.onVolt} />
    </Pressable>}
    </>
  );
}

export type ActionMenuItem = {
  key: string;
  /** `volt` for the main action(s), `chip` for the rest. */
  tone?: 'volt' | 'chip';
  title: string;
  caption?: string;
  /** Destructive action. */
  danger?: boolean;
  /** For a menu that picks one of several values: a check on the current one, and no arrows. */
  selected?: boolean;
  onPress: () => void;
} & ({ icon: LucideIcon; leading?: never } | { leading: ReactNode; icon?: never });

/**
 * Bottom sheet of actions opened by the floating "+".
 * The chosen action runs only after the sheet is gone, so it can safely open another sheet.
 */
export function ActionMenu({ visible, title, items, onClose, compact = false, header }: {
  visible: boolean;
  title: string;
  items: ActionMenuItem[];
  onClose: () => void;
  compact?: boolean;
  /** Something of its own above the actions; `dismiss` closes the card. */
  header?: (dismiss: () => void) => ReactNode;
}) {
  const Colors = useColors();
  const sheet = useRef<DialogHandle>(null);
  const pending = useRef<(() => void) | null>(null);

  const run = () => {
    const action = pending.current;
    pending.current = null;
    action?.();
  };
  const choose = (item: ActionMenuItem) => {
    pending.current = item.onPress;
    sheet.current?.dismiss();
  };

  return (
    <Dialog
      ref={sheet}
      visible={visible}
      title={title}
      onClose={() => {
        onClose();
        // iOS can't present the next modal until this one is gone: wait for onDismissed there.
        if (Platform.OS !== 'ios') run();
      }}
      onDismissed={run}>
      {header ? <MenuHeader render={header} dismiss={() => sheet.current?.dismiss()} /> : null}
      <View style={compact ? undefined : { gap: Spacing.two }}>
        {items.map((item, index) => compact ? (
          <Pressable
            key={item.key}
            accessibilityRole="button"
            onPress={() => choose(item)}
            style={({ pressed }) => ({
              minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: Spacing.three,
              paddingVertical: Spacing.two, paddingHorizontal: Spacing.one,
              borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth, borderColor: Colors.line,
              backgroundColor: pressed ? Colors.surfaceSunken : Colors.surface,
            })}>
            {item.leading ?? (item.icon && <item.icon size={21} color={item.tone === 'volt' ? Colors.voltInk : Colors.inkMuted} />)}
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="titleMd">{item.title}</Text>
              {item.caption && <Text variant="label" muted>{item.caption}</Text>}
            </View>
            <ChevronRight size={17} color={Colors.inkMuted} />
          </Pressable>
        ) : (
          <ListItem
            key={item.key}
            icon={item.icon}
            leading={item.leading}
            iconTone={item.tone ?? 'chip'}
            title={item.title}
            caption={item.caption}
            danger={item.danger}
            onPress={() => choose(item)}
            right={item.selected ? <Check size={18} color={Colors.ink} strokeWidth={1.6} accessibilityLabel="Selecionado" /> : undefined}
            arrow={item.selected === undefined}
          />
        ))}
      </View>
    </Dialog>
  );
}

function MenuHeader({ render, dismiss }: { render: (dismiss: () => void) => ReactNode; dismiss: () => void }) {
  return render(dismiss);
}

const styles = StyleSheet.create({
  otto: {
    flex: 1,
    borderRadius: OTTO_SIZE / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: OTTO_INK,
  },
});
