import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useLayout } from '@/constants/layout';
import { Spacing } from '@/constants/theme';

/**
 * Two groups of blocks: side by side on a tablet, one after the other on a phone. The tree is the same in both,
 * so turning the tablet never resets what is inside.
 */
export function Columns({ left, right, gap }: { left: ReactNode; right: ReactNode; /** Between blocks. */ gap: number }) {
  const { split } = useLayout();
  const side = split ? { flex: 1, minWidth: 0, gap } : { gap };
  return (
    <View style={split ? { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.eight } : { gap }}>
      <View style={side}>{left}</View>
      <View style={side}>{right}</View>
    </View>
  );
}
