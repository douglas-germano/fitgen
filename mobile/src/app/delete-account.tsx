import { AppAlert } from '@/lib/feedback';
import { useMutation } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Group, SectionLabel, SCREEN_COLUMN } from '@/components/grouped';
import { Button, Input, LinkText, Page, Text, TopBar, LargeTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useProfile } from '@/hooks/queries';
import { api, errorMessage } from '@/lib/api';
import { outdoorStorage } from '@/lib/outdoor-storage';
import { useAuth } from '@/providers/auth';
import { useColors } from '@/providers/theme';

const ERASED = [
  'Seu perfil, foto e respostas do cadastro, incluindo sono e estresse',
  'Treinos, atividades ao ar livre e sessões de yoga, pilates e meditação',
  'Refeições, água, cardápios, medidas e fotos de progresso',
  'Conversas com o Otto, publicações, comentários e mensagens',
];

/** The account goes away here, at once. An active card subscription is cancelled by the server first. */
export default function DeleteAccountScreen() {
  const Colors = useColors();
  const { signOut } = useAuth();
  const { data: profile } = useProfile();
  const [value, setValue] = useState('');
  const hasPassword = profile?.has_password ?? true;
  const ready = hasPassword ? !!value : value.trim().toUpperCase() === 'EXCLUIR';

  const remove = useMutation({
    mutationFn: () => api('/profile/me', { method: 'DELETE', body: hasPassword ? { password: value } : { confirm: 'EXCLUIR' } }),
    onSuccess: async () => {
      // What only existed on this phone goes too.
      for (const key of ['outdoor.draft', 'outdoor.pending', 'practices.pending']) {
        try { outdoorStorage.removeItemSync(`${key}.${profile?.id}`); } catch { /* storage blocked: nothing was kept */ }
      }
      await signOut();
      AppAlert.alert('Conta excluída', 'Seus dados foram apagados. Obrigado por ter treinado com a gente.');
    },
    onError: (e) => AppAlert.alert('Não foi possível excluir a conta', errorMessage(e)),
  });

  const confirm = () =>
    AppAlert.alert('Excluir sua conta agora?', 'Tudo é apagado na hora e não dá para recuperar.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => remove.mutate() },
    ]);

  return (
    <Page topBar={<TopBar back />} contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five }}>
      <LargeTitle title="Excluir minha conta" />
      <Text muted style={{ fontSize: 15, lineHeight: 22 }}>A exclusão é imediata e definitiva. Se um dia voltar, você começa uma conta nova.</Text>
      <View style={{ gap: Spacing.three }}>
        <SectionLabel text="O que será apagado" />
        <Group>
          {ERASED.map((text) => <Text key={text} style={{ fontSize: 14, lineHeight: 20, padding: Spacing.four }}>{text}</Text>)}
        </Group>
      </View>
      <Text muted style={{ fontSize: 13, lineHeight: 19 }}>
        Assinatura feita pela Google Play ou pela App Store é cancelada na própria loja. A feita no nosso site é cancelada junto com a conta.
      </Text>
      <Input label={hasPassword ? 'Sua senha' : 'Digite EXCLUIR para confirmar'} value={value} onChangeText={setValue}
        secureTextEntry={hasPassword} autoCapitalize={hasPassword ? 'none' : 'characters'} autoCorrect={false} />
      <Button size="lg" icon={Trash2} title="Excluir conta" onPress={confirm} loading={remove.isPending} disabled={!ready || remove.isPending} />
      <View style={{ alignItems: 'center', gap: Spacing.two }}>
        <Text variant="caption" color={Colors.inkMuted}>Não lembra a senha ou precisa de ajuda?</Text>
        <LinkText title="suporte@fitgen.pro" onPress={() => void Linking.openURL('mailto:suporte@fitgen.pro?subject=Exclus%C3%A3o%20de%20Conta').catch(() => undefined)} />
      </View>
    </Page>
  );
}
