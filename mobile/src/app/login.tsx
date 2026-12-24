import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, type TextInput, View } from 'react-native';

import { AuthLink, AuthScreen, LineField } from '@/components/auth';
import { SocialSignIn } from '@/components/social-sign-in';
import { Button } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { track } from '@/lib/analytics';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/providers/auth';

export default function LoginScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);

  const handleSubmit = async () => {
    if (!email || !password || loading) return;
    Keyboard.dismiss(); // the entry curtain opens over a full screen
    setLoading(true);
    setError('');
    try {
      // On success the entry curtain covers this screen while the app loads behind it, so the button stays busy.
      await signIn(email, password);
      track('logged_in');
    } catch (e) {
      setError(errorMessage(e, 'Não foi possível entrar'));
      setLoading(false);
    }
  };

  return (
    <AuthScreen cover="ombros" title="Bom te ver de novo" subtitle="Entre e continue de onde parou." footer={<AuthLink text="Ainda não tem conta?" action="Criar conta" onPress={() => router.replace('/register')} />}>
      <LineField
        label="E-mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current?.focus()}
      />
      <LineField
        ref={passwordField}
        password
        label="Senha"
        value={password}
        onChangeText={setPassword}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={handleSubmit}
        error={error || undefined}
      />
      <View style={{ gap: Spacing.three }}>
        <Button size="lg" title="Entrar" onPress={handleSubmit} loading={loading} disabled={!email || !password} />
        <SocialSignIn />
        <AuthLink action="Esqueci minha senha" onPress={() => router.push('/forgot-password')} />
      </View>
    </AuthScreen>
  );
}
