import { Linking } from 'react-native';

import { ONE_LINE } from '@/components/auth';
import { Text } from '@/components/ui';

const small = { fontSize: 12, lineHeight: 18 } as const;

export function TermsNote({ lead = 'Ao continuar' }: { lead?: string }) {
  return (
    <Text muted {...ONE_LINE} style={{ ...small, textAlign: 'center' }}>
      {lead}, você aceita os <Text style={small} accessibilityRole="link" onPress={() => void Linking.openURL('https://fitgen.pro/termos')}>Termos</Text> e a{' '}
      <Text style={small} accessibilityRole="link" onPress={() => void Linking.openURL('https://fitgen.pro/privacidade')}>Privacidade</Text>.
    </Text>
  );
}
