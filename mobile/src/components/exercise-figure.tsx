import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui';
import { useLayout } from '@/constants/layout';
import { Control, LightColors, Radius, Spacing } from '@/constants/theme';

/**
 * A warm veil over the whole opening, the same matte grade as the covers: over white it gives their sand wall
 * (#f3ede3 to #e4d8c7) and it lifts the blacks of the drawing to brown. It is plain transparency on purpose:
 * Android drops `mixBlendMode` while a screen slides away, and the white paper of the drawing would show.
 */
const VEIL = ['rgba(205,180,138,0.24)', 'rgba(143,93,22,0.24)'] as const;
/** Every catalog drawing has a thin gray frame 9% in from its edge: this much is cropped on each side. */
const FRAME = 0.095;
/** Opening of an exercise: its moving drawing on a warm wall, edge to edge and rounded at the bottom like the photos. */
export function ExerciseFigure({ url, name }: { url: string; name: string }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { wide } = useLayout();
  const [failed, setFailed] = useState<string>();
  const side = Math.round(Math.min(width * 0.84, wide ? 440 : 340));
  const drawing = side / (1 - 2 * FRAME);
  return (
    <View style={{ paddingTop: insets.top + Control.lg, paddingBottom: Spacing.five, alignItems: 'center', overflow: 'hidden', backgroundColor: '#ffffff', borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg, borderCurve: 'continuous' }}>
      <View style={{ width: side, height: side, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {failed === url ? (
          <Text color={LightColors.inkBody} style={{ fontSize: 14, lineHeight: 20, textAlign: 'center', padding: Spacing.four }}>A demonstração não carregou. Os passos estão logo abaixo.</Text>
        ) : (
          <Image source={url} autoplay contentFit="contain" transition={200} accessibilityLabel={`Demonstração de ${name}`}
            style={{ width: drawing, height: drawing }} onError={() => setFailed(url)} />
        )}
      </View>
      <LinearGradient pointerEvents="none" colors={VEIL} style={StyleSheet.absoluteFill} />
    </View>
  );
}
