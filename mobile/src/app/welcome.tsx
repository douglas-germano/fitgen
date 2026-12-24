import { router } from 'expo-router';
import { Linking, ScrollView, StatusBar, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PhotoBackground } from '@/components/cinematic';
import { SocialSignIn } from '@/components/social-sign-in';
import { Button, Text } from '@/components/ui';
import { DarkTheme, useColors } from '@/providers/theme';

/** First screen when signed out (iPhone `WelcomeView`): wordmark, one line of pitch, social sign-in and e-mail. */
export default function WelcomeScreen() {
  return <DarkTheme><Welcome /></DarkTheme>;
}

function Welcome() {
  const Colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  return (
    <View style={{ flex: 1, backgroundColor: Colors.surface }}>
      <StatusBar barStyle="light-content" />
      <PhotoBackground cover="fullbody" />
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: insets.top, paddingBottom: insets.bottom + 16 }}>
        <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(700)} style={{ flex: 1 }}>
          <View style={{ height: height * 0.42 }} />
          <View style={{ gap: 10 }}>
            <Text font="display" accessibilityLabel="FitGen" style={{ fontSize: 20, lineHeight: 26 }}>FitGen</Text>
            <Text variant="display" accessibilityRole="header" style={{ fontSize: 40, lineHeight: 44 }}>{'Treino e dieta,\nguiados pelo Otto'}</Text>
            <Text style={{ fontSize: 15 }} color={Colors.inkBody}>Seu coach de treino e nutrição.</Text>
          </View>
          <View style={{ flex: 1, minHeight: 40 }} />
          <View style={{ gap: 12 }}>
            <SocialSignIn divider={false} />
            <Button size="lg" variant="outline" title="Continuar com e-mail" onPress={() => router.push('/login')} />
          </View>
          <Text muted style={{ fontSize: 12, lineHeight: 18, textAlign: 'center', paddingTop: 12 }}>
            Ao continuar, você concorda com os <Text style={{ fontSize: 12, lineHeight: 18 }} color={Colors.volt} onPress={() => void Linking.openURL('https://fitgen.pro/termos')}>Termos</Text> e a{' '}
            <Text style={{ fontSize: 12, lineHeight: 18 }} color={Colors.volt} onPress={() => void Linking.openURL('https://fitgen.pro/privacidade')}>Privacidade</Text>.
          </Text>
        </Animated.View>
      </ScrollView>
    </View>
  );
}
