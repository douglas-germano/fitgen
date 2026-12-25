import { router } from 'expo-router';
import { Droplets, Dumbbell, Flame, Leaf, Utensils } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { HeaderCard } from '@/components/grouped';
import { Dialog, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAchievements } from '@/hooks/queries';
import { useColors } from '@/providers/theme';
import type { Achievement } from '@/types/api';

const SHOWN = 5;

function AchievementGlyph({ category, color }: { category: string; color: string }) {
  const props = { size: 18, color, strokeWidth: 1.6 };
  if (/streak|consist/i.test(category)) return <Flame {...props} />;
  if (/work|trein/i.test(category)) return <Dumbbell {...props} />;
  if (/hydr|hidrat/i.test(category)) return <Droplets {...props} />;
  if (/nutri|diet/i.test(category)) return <Utensils {...props} />;
  return <Leaf {...props} />;
}

// ---------- Medals ----------

export function ProfileMedals() {
  const colors = useColors();
  const achievements = useAchievements();
  const [selected, setSelected] = useState<Achievement | null>(null);
  const unlocked = (achievements.data ?? [])
    .filter((item) => item.unlocked)
    .sort((a, b) => (b.unlocked_at ?? '').localeCompare(a.unlocked_at ?? ''));

  return (
    <HeaderCard title="Minhas medalhas" value={achievements.data ? String(unlocked.length) : null} onPress={() => router.push('/achievements')}>
      {unlocked.length ? (
        <View style={styles.medalRow}>
          {unlocked.slice(0, SHOWN).map((item) => (
            <Medal key={item.id} achievement={item} onPress={() => setSelected(item)} />
          ))}
          {Array.from({ length: Math.max(0, SHOWN - unlocked.length) }, (_, i) => (
            <View key={`empty-${i}`} style={[styles.medal, styles.medalEmpty, { borderColor: colors.line }]} />
          ))}
        </View>
      ) : (
        <Text muted style={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.four }}>
          {achievements.error ? 'Não foi possível carregar suas medalhas.' : achievements.data ? 'Sua primeira medalha chega com o primeiro treino.' : 'Carregando suas medalhas…'}
        </Text>
      )}
      {selected && (
        <Dialog visible title={selected.name} onClose={() => setSelected(null)}>
          <Text muted>{selected.description}</Text>
        </Dialog>
      )}
    </HeaderCard>
  );
}

function Medal({ achievement, onPress }: { achievement: Achievement; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={achievement.name} onPress={onPress}
      style={({ pressed }) => [styles.medal, { borderColor: colors.ink, opacity: pressed ? 0.6 : 1 }]}>
      <AchievementGlyph category={achievement.category} color={colors.ink} />
    </Pressable>
  );
}

export { Group as ProfileGroup, GroupRow as ProfileRow } from '@/components/grouped';

const styles = StyleSheet.create({
  medalRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.five, paddingTop: Spacing.two, paddingBottom: Spacing.five,
  },
  medal: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  medalEmpty: { borderStyle: 'dashed' },
});
