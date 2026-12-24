import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { AuthScreen, LineField } from '@/components/auth';
import { Button } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { passwordError } from '@/lib/forms';

export default function ResetPasswordScreen() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const save = async () => {
    if (busy || !token) return;
    const validation = passwordError(password);
    if (validation) { setError(validation); return; }
    setBusy(true); setError('');
    try { await api('/auth/reset-password', { public: true, method: 'POST', body: { token, new_password: password } }); setDone(true); }
    catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  };

  if (done) return (
    <AuthScreen key="reset" cover="core" step="done" back={false} title="Senha alterada" subtitle="Entre com a senha nova.">
      <Button size="lg" title="Entrar" onPress={() => router.replace('/login')} />
    </AuthScreen>
  );

  if (!token) return (
    <AuthScreen key="reset" cover="core" step="expired" title="Link inválido" subtitle="Ele pode ter expirado. Peça outro.">
      <Button size="lg" title="Solicitar novo link" onPress={() => router.replace('/forgot-password')} />
    </AuthScreen>
  );

  return (
    <AuthScreen key="reset" cover="core" step="form" title="Nova senha" subtitle="8+ caracteres: maiúscula, minúscula e número.">
      <LineField password label="Nova senha" value={password} onChangeText={(v) => { setPassword(v); setError(''); }} textContentType="newPassword" autoComplete="new-password"
        returnKeyType="go" onSubmitEditing={save} error={error || undefined} />
      <Button size="lg" title="Salvar nova senha" onPress={save} loading={busy} disabled={!password} />
    </AuthScreen>
  );
}
