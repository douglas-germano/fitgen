import { router } from 'expo-router';
import { useState } from 'react';

import { AuthLink, AuthScreen, LineField } from '@/components/auth';
import { Button } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { validEmail } from '@/lib/forms';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    if (loading) return;
    if (!validEmail(email)) { setError('Informe um e-mail válido.'); return; }
    setLoading(true);
    setError('');
    try {
      await api('/auth/forgot-password', { method: 'POST', body: { email: email.trim().toLowerCase() }, public: true });
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  if (sent) return (
    <AuthScreen key="forgot" cover="core" step="sent" title="Olhe seu e-mail" subtitle="Se a conta existir, o link já está a caminho."
      footer={<AuthLink text="Não chegou?" action="Tentar outro e-mail" onPress={() => setSent(false)} />}>
      <Button size="lg" title="Voltar ao login" onPress={() => router.canGoBack() ? router.back() : router.replace('/login')} />
    </AuthScreen>
  );

  return (
    <AuthScreen key="forgot" cover="core" step="form" title="Esqueceu a senha?" subtitle="Enviamos um link para criar outra.">
      <LineField label="E-mail" value={email} onChangeText={(v) => { setEmail(v); setError(''); }} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email"
        textContentType="username" returnKeyType="send" onSubmitEditing={handleSubmit} error={error || undefined} />
      <Button size="lg" title="Enviar link" onPress={handleSubmit} loading={loading} disabled={!email} />
    </AuthScreen>
  );
}
