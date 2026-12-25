import Constants from 'expo-constants';
import { Linking, Pressable, View } from 'react-native';

import { SCREEN_COLUMN } from '@/components/grouped';
import { LargeTitle, Page, Text, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';

/** Perfil → Sobre: what FitGen is, its version and the credits the licences ask for. */
export default function AboutScreen() {
  const Colors = useColors();
  const link = (label: string, url: string) => (
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(url)} hitSlop={8}>
      {({ pressed }) => (
        <Text style={{ fontSize: 15, lineHeight: 23, textDecorationLine: 'underline', color: Colors.ink, opacity: pressed ? 0.6 : 1 }}>
          {label}
        </Text>
      )}
    </Pressable>
  );

  return (
    <Page topBar={<TopBar back />} contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.six }}>
      <View style={{ gap: Spacing.two }}>
        <LargeTitle title="Sobre" />
        <Text variant="caption">FitGen {Constants.expoConfig?.version ?? '—'}</Text>
      </View>

      <Text muted style={{ fontSize: 15, lineHeight: 23 }}>
        O FitGen monta seus treinos e cardápios, acompanha seu progresso e conversa com você pelo Otto.
      </Text>

      <View style={{ gap: Spacing.three }}>
        <Text font="display" accessibilityRole="header" style={{ fontSize: 20, lineHeight: 26 }}>Créditos</Text>
        <Text muted selectable style={{ fontSize: 15, lineHeight: 23 }}>
          Dados de exercícios: MoveKit (movekit.com), sob a licença Creative Commons Atribuição 4.0 (CC BY 4.0).
          O FitGen adaptou os dados: nomes, grupos musculares e equipamentos seguem o padrão do app, e o passo a
          passo, as dicas e os erros comuns foram escritos pelo FitGen.
        </Text>
        <Text muted selectable style={{ fontSize: 13, lineHeight: 20 }}>
          Exercise data by MoveKit (https://movekit.com), CC BY 4.0.
        </Text>
        <View style={{ gap: Spacing.two }}>
          {link('MoveKit', 'https://movekit.com')}
          {link('Licença CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.pt-br')}
        </View>
      </View>
    </Page>
  );
}
