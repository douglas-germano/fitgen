import { router } from 'expo-router';
import { View } from 'react-native';

import { AuthLink, AuthScreen } from '@/components/auth';
import { SocialSignIn } from '@/components/social-sign-in';
import { TermsNote } from '@/components/terms-note';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';

/** First screen when signed out: one photo, one line of pitch and the ways in. */
export default function WelcomeScreen() {
  return (
    <AuthScreen cover="dupla" photo={0.8} back={false} signature title="Movimento e calma" subtitle="No ritmo da sua semana"
      footer={<TermsNote />}>
      <View style={{ gap: Spacing.three }}>
        <Button size="lg" title="Criar conta" onPress={() => router.push('/register')} />
        <SocialSignIn />
        <AuthLink text="Já tem conta?" action="Entrar" onPress={() => router.push('/login')} />
      </View>
    </AuthScreen>
  );
}
