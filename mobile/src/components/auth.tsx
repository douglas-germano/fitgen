/**
 * Sign-in kit: every signed-out screen is a black page under a photo that melts into it, with
 * the copy and the form anchored at the bottom, close to the thumb. Always dark, like the photos.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { Eye, EyeOff } from 'lucide-react-native';
import { useEffect, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, TextInput, useWindowDimensions, View, type TextInputProps } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Photo, type CoverName } from '@/components/cinematic';
import { Accent, HeaderBrand, Text, TopBar } from '@/components/ui';
import { fontFor, Spacing } from '@/constants/theme';
import { DarkTheme, useColors } from '@/providers/theme';

/** Copy never wraps: it is written short and shrinks a little on narrow screens or with large system text. */
export const ONE_LINE = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 } as const;

const SETTLE = { duration: 1600, easing: Easing.out(Easing.cubic) };

/** Photo behind the top of the screen: it settles from a slight zoom and fades to black before the form. */
function AuthPhoto({ cover, height, dimmed }: { cover: CoverName; height: number; dimmed: boolean }) {
  const reducedMotion = useReducedMotion();
  const settle = useSharedValue(reducedMotion ? 1 : 0);
  useEffect(() => { settle.set(withTiming(1, SETTLE)); }, [settle]);
  const zoom = useAnimatedStyle(() => ({ transform: [{ scale: 1.12 - 0.12 * settle.get() }] }));
  const dim = useAnimatedStyle(() => ({ opacity: withTiming(dimmed ? 0.3 : 1, { duration: 280 }) }));
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{ position: 'absolute', top: 0, left: 0, right: 0, height, overflow: 'hidden' }, dim]}>
      <Animated.View style={[StyleSheet.absoluteFill, zoom]}><Photo cover={cover} style={StyleSheet.absoluteFill} /></Animated.View>
      <LinearGradient colors={['rgba(0,0,0,0.4)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.6)', '#000000']} locations={[0, 0.2, 0.52, 0.82, 1]} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

export function AuthScreen(props: {
  cover: CoverName;
  /** Share of the screen the photo takes. */
  photo?: number;
  title: string;
  subtitle?: string;
  /** Sets the subtitle in the brand's serif italic (opening screen). */
  signature?: boolean;
  /** Remounts (and replays) the copy and the form, for steps. */
  step?: string | number;
  back?: boolean;
  onBack?: () => void;
  children: ReactNode;
  /** Quiet line under everything ("Ainda não tem conta?"). */
  footer?: ReactNode;
}) {
  return <DarkTheme><AuthLayout {...props} /></DarkTheme>;
}

function AuthLayout({ cover, photo = 0.58, title, subtitle, signature = false, step, back = true, onBack, children, footer }: Parameters<typeof AuthScreen>[0]) {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [typing, setTyping] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [copyTop, setCopyTop] = useState(0);
  const enter = (delay: number) => reducedMotion ? undefined : FadeInDown.duration(520).delay(delay);
  return (
    <View style={{ flex: 1, backgroundColor: Colors.surface }}>
      <StatusBar barStyle="light-content" />
      <AuthPhoto cover={cover} height={Math.round(height * photo)} dimmed={typing} />
      {/* Follows the copy, however tall the form is, so the title always reads over the photo. */}
      {copyTop ? (
        <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.66)', '#000000']} locations={[0, 0.45, 1]}
          style={{ position: 'absolute', left: 0, right: 0, top: scrollTop + copyTop - 120, height: 320 }} />
      ) : null}
      {copyTop ? <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: scrollTop + copyTop + 199, bottom: 0, backgroundColor: '#000000' }} /> : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'} keyboardVerticalOffset={-insets.bottom}>
        <View style={{ paddingTop: insets.top + Spacing.three, paddingHorizontal: Spacing.five }}>
          <TopBar back={back} onBack={onBack} center={<HeaderBrand />} />
        </View>
        <ScrollView onLayout={(e) => setScrollTop(e.nativeEvent.layout.y)} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end', width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: Spacing.five, paddingTop: Spacing.eight, paddingBottom: insets.bottom + Spacing.four }}>
          <View key={step} onLayout={(e) => setCopyTop(e.nativeEvent.layout.y)} onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} style={{ gap: Spacing.eight }}>
            <Animated.View entering={enter(60)} style={{ gap: Spacing.one }}>
              <Text accessibilityRole="header" font="display" {...ONE_LINE} style={{ fontSize: 32, lineHeight: 40, textAlign: 'center' }}>{title}</Text>
              {subtitle && signature ? <Accent size={21} color={Colors.inkBody} {...ONE_LINE} style={{ textAlign: 'center' }}>{subtitle}</Accent> : subtitle ? <Text color={Colors.inkBody} {...ONE_LINE} style={{ fontSize: 15, lineHeight: 22, textAlign: 'center' }}>{subtitle}</Text> : null}
            </Animated.View>
            <Animated.View entering={enter(160)} style={{ gap: Spacing.six }}>{children}</Animated.View>
          </View>
          {footer ? <View style={{ paddingTop: Spacing.six }}>{footer}</View> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Large field on a hairline that draws itself white on focus. `password` hides the text and adds the eye. */
export function LineField({ ref, label, error, password = false, onFocus, onBlur, ...rest }: Omit<TextInputProps, 'style'> & {
  ref?: Ref<ComponentRef<typeof TextInput>>;
  label: string;
  error?: string;
  password?: boolean;
}) {
  const Colors = useColors();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const line = useAnimatedStyle(() => ({ transform: [{ scaleX: withTiming(focused || error ? 1 : 0, { duration: 280, easing: Easing.out(Easing.cubic) }) }] }));
  return (
    <View>
      <Text color={error ? Colors.danger : Colors.inkMuted} style={{ fontSize: 14, lineHeight: 20 }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: Colors.lineStrong, opacity: rest.editable === false ? 0.5 : 1 }}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={Colors.inkMuted}
          selectionColor={Colors.ink}
          cursorColor={Colors.ink}
          keyboardAppearance="dark"
          secureTextEntry={password && hidden}
          {...(password ? { autoCapitalize: 'none', autoCorrect: false, spellCheck: false } as const : null)}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={{ flex: 1, minWidth: 0, height: 48, padding: 0, color: Colors.ink, fontSize: 20, fontFamily: fontFor(400) }}
          {...rest}
        />
        {password ? (
          <Pressable onPress={() => setHidden((v) => !v)} accessibilityRole="button" accessibilityLabel={hidden ? 'Mostrar senha' : 'Ocultar senha'}
            style={({ pressed }) => ({ width: 44, height: 44, marginRight: -11, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.45 : 1 })}>
            {hidden ? <Eye size={22} color={Colors.inkBody} strokeWidth={1.5} /> : <EyeOff size={22} color={Colors.inkBody} strokeWidth={1.5} />}
          </Pressable>
        ) : null}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: -1, height: 1.5, transformOrigin: 'left', backgroundColor: error ? Colors.danger : Colors.ink }, line]} />
      </View>
      {error ? <Text color={Colors.danger} accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ fontSize: 14, lineHeight: 20, paddingTop: Spacing.two }}>{error}</Text> : null}
    </View>
  );
}

/** "Ainda não tem conta? Criar conta" */
export function AuthLink({ text, action, onPress }: { text?: string; action: string; onPress: () => void }) {
  const Colors = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={[text, action].filter(Boolean).join(' ')}
      style={({ pressed }) => ({ minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.45 : 1 })}>
      <Text color={Colors.inkBody} {...ONE_LINE} style={{ fontSize: 15, lineHeight: 21 }}>
        {text ? `${text} ` : ''}<Text style={{ fontSize: 15, lineHeight: 21, fontWeight: '500' }}>{action}</Text>
      </Text>
    </Pressable>
  );
}
