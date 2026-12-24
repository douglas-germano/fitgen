import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, Keyboard, type TextInput, View } from 'react-native';

import { AuthLink, AuthScreen, LineField } from '@/components/auth';
import { SocialSignIn } from '@/components/social-sign-in';
import { TermsNote } from '@/components/terms-note';
import { Button, Text } from '@/components/ui';
import { DarkColors, Spacing } from '@/constants/theme';
import { track } from '@/lib/analytics';
import { api, errorMessage } from '@/lib/api';
import { passwordError, validEmail } from '@/lib/forms';
import { useAuth } from '@/providers/auth';

const STEPS = 3;
const RULES: { label: string; ok: (password: string) => boolean }[] = [
  { label: '8 caracteres', ok: (p) => p.length >= 8 },
  { label: 'Uma maiúscula', ok: (p) => /[A-Z]/.test(p) },
  { label: 'Uma minúscula', ok: (p) => /[a-z]/.test(p) },
  { label: 'Um número', ok: (p) => /\d/.test(p) },
];

/** One question at a time: name, contact, password. */
export default function RegisterScreen() {
  const { signIn } = useAuth();
  const { ref } = useLocalSearchParams<{ ref?: string }>();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', referral: ref ?? '' });
  const [withCode, setWithCode] = useState(!!ref);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);
  const [error, setError] = useState('');
  const phoneField = useRef<ComponentRef<typeof TextInput>>(null);
  const change = (key: keyof typeof form) => (value: string) => { setForm((f) => ({ ...f, [key]: value })); setError(''); };

  const goTo = (next: number) => { setError(''); setStep(next); };
  // Once the account exists its name and e-mail are settled, so there is no way back to them.
  const canGoBack = step > 0 && !created && !busy;
  useEffect(() => {
    if (!canGoBack) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setError(''); setStep((s) => s - 1); return true; });
    return () => back.remove();
  }, [canGoBack]);

  const next = () => {
    const invalid = step === 0 ? (form.name.trim().length < 2 ? 'Informe seu nome.' : '') : (validEmail(form.email) ? '' : 'Informe um e-mail válido.');
    if (invalid) setError(invalid); else goTo(step + 1);
  };

  const submit = async () => {
    if (busy) return;
    const invalid = passwordError(form.password);
    if (invalid) { setError(invalid); return; }
    Keyboard.dismiss(); // the entry curtain opens over a full screen
    setBusy(true);
    setError('');
    try {
      if (!created) {
        await api('/auth/register', { public: true, method: 'POST', body: { name: form.name.trim(), email: form.email.trim().toLowerCase(), password: form.password, referral_code: form.referral.trim(), ...(form.phone ? { phone: form.phone.replace(/\D/g, '') } : {}) } });
        setCreated(true);
        track('signed_up');
      }
      // On success the entry curtain takes over from here, so the button stays busy.
      await signIn(form.email, form.password);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
      // 409: the e-mail or phone already has an account, and both live in the previous step.
      if (!created && e instanceof Error && 'status' in e && e.status === 409) setStep(1);
    }
  };

  const firstName = form.name.trim().split(/\s+/)[0];
  const count = `${step + 1} de ${STEPS}`;
  const onBack = canGoBack ? () => goTo(step - 1) : undefined;

  if (step === 0) return (
    <AuthScreen key="register" cover="mobilidade" step={step} title="Como você se chama?" subtitle={count}
      footer={<AuthLink text="Já tem conta?" action="Entrar" onPress={() => router.replace('/login')} />}>
      <Stack.Screen options={{ gestureEnabled: true }} />
      <LineField label="Nome completo" value={form.name} onChangeText={change('name')} autoComplete="name" textContentType="name" autoCapitalize="words"
        returnKeyType="next" submitBehavior="submit" onSubmitEditing={next} error={error || undefined} />
      <View style={{ gap: Spacing.three }}>
        <Button size="lg" title="Continuar" onPress={next} disabled={!form.name.trim()} />
        <SocialSignIn referralCode={form.referral.trim()} />
      </View>
    </AuthScreen>
  );

  if (step === 1) return (
    <AuthScreen key="register" cover="mobilidade" step={step} title={`Prazer, ${firstName}`} subtitle={`${count} · Onde a gente te encontra?`} onBack={onBack}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <LineField label="E-mail" value={form.email} onChangeText={change('email')} autoFocus keyboardType="email-address" autoCapitalize="none" autoCorrect={false}
        autoComplete="email" textContentType="username" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => phoneField.current?.focus()} error={error || undefined} />
      <LineField ref={phoneField} label="Celular com DDD (opcional)" value={form.phone} onChangeText={change('phone')} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
      <Button size="lg" title="Continuar" onPress={next} disabled={!form.email.trim()} />
    </AuthScreen>
  );

  return (
    <AuthScreen key="register" cover="mobilidade" step={step} title="Crie sua senha" subtitle={count} back={canGoBack} onBack={onBack} footer={<TermsNote lead="Ao criar" />}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ gap: Spacing.four }}>
        <LineField password label="Senha" value={form.password} onChangeText={change('password')} autoFocus autoComplete="new-password" textContentType="newPassword"
          returnKeyType="go" onSubmitEditing={submit} error={error || undefined} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.two }}>
          {RULES.map((rule) => {
            const ok = rule.ok(form.password);
            return (
              <View key={rule.label} accessible accessibilityLabel={`${rule.label}: ${ok ? 'cumprido' : 'falta'}`} style={{ width: '50%', flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
                <View style={{ width: 16, height: 16, alignItems: 'center', justifyContent: 'center' }}>
                  {ok ? <Check size={16} color={DarkColors.ink} strokeWidth={2} /> : <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: DarkColors.inkMuted }} />}
                </View>
                <Text color={ok ? DarkColors.ink : DarkColors.inkMuted} style={{ fontSize: 14, lineHeight: 20 }}>{rule.label}</Text>
              </View>
            );
          })}
        </View>
      </View>
      {withCode ? (
        <LineField label="Código de indicação" value={form.referral} onChangeText={change('referral')} autoCapitalize="characters" autoCorrect={false} maxLength={24} editable={!created} />
      ) : null}
      <View style={{ gap: Spacing.three }}>
        <Button size="lg" title={created ? 'Entrar na conta' : 'Criar conta'} onPress={submit} loading={busy} disabled={!form.password} />
        {withCode || created ? null : <AuthLink action="Tenho um código de indicação" onPress={() => setWithCode(true)} />}
      </View>
    </AuthScreen>
  );
}
