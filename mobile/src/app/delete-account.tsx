import { AppAlert } from '@/lib/feedback';
import { Mail, Trash2 } from 'lucide-react-native';
import { Linking, Pressable, View } from 'react-native';

import { Group, SectionLabel, SCREEN_COLUMN } from '@/components/grouped';
import { Page, Row, Text, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useProfile } from '@/hooks/queries';
import { useColors } from '@/providers/theme';

/** Account deletion is a support request by email (iPhone `DeleteAccountView`). */
export default function DeleteAccountScreen() {
  const Colors = useColors();
  const { data: profile } = useProfile();
  const requestDeletion = () => {
    const subject = encodeURIComponent('Exclusão de Conta');
    const body = encodeURIComponent(`Solicito a exclusão da minha conta FitGen e dos dados associados.\n\nEmail da conta: ${profile?.email ?? ''}`);
    Linking.openURL(`mailto:suporte@fitgen.com?subject=${subject}&body=${body}`).catch(() => AppAlert.alert('Solicitar exclusão', 'Envie um email para suporte@fitgen.com com o assunto “Exclusão de Conta”, usando o email cadastrado.'));
  };
  return (
    <Page topBar={<TopBar title="Excluir minha conta" back />} contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five }}>
      <View style={{ alignItems: 'center', gap: 12, paddingVertical: Spacing.two }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, borderWidth: 1, borderColor: Colors.danger, alignItems: 'center', justifyContent: 'center' }}>
          <Trash2 size={26} color={Colors.danger} />
        </View>
        <Text font="display" accessibilityRole="header" style={{ fontSize: 24, lineHeight: 30, fontWeight: '700', textTransform: 'uppercase' }}>Solicitação de exclusão</Text>
        <Text muted style={{ fontSize: 13, textAlign: 'center' }}>Envie a solicitação pelo email cadastrado na sua conta. O botão abre uma mensagem para você revisar e enviar no seu aplicativo de email.</Text>
      </View>
      <SectionLabel text="Seus dados de treino e alimentação" />
      <Group>
        <Text style={{ fontSize: 13, padding: Spacing.four }}>A solicitação inclui a conta, seu histórico de treinos, refeições e preferências. Confirme com o suporte os dados que serão removidos antes da exclusão.</Text>
      </Group>
      <Group>
        <Pressable onPress={requestDeletion} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 52, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? Colors.surfaceChip : 'transparent' })}>
          <Row style={{ gap: Spacing.two }}><Mail size={18} color={Colors.danger} /><Text style={{ fontSize: 15, fontWeight: '600' }} color={Colors.danger}>Abrir email de solicitação</Text></Row>
        </Pressable>
      </Group>
      <Text muted style={{ fontSize: 12, paddingHorizontal: Spacing.four, marginTop: -Spacing.three }}>Sua conta continua ativa até o atendimento da solicitação pelo suporte.</Text>
    </Page>
  );
}
