import { Check, X, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { PlainList, SectionTitle } from '@/components/editorial';
import { Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import type { LibraryExercise } from '@/types/api';

/** How to do an exercise: numbered steps, what helps and what to avoid. */
export function ExerciseGuide({ exercise, compact = false }: { exercise: LibraryExercise; compact?: boolean }) {
  return (
    <View style={{ gap: compact ? Spacing.six : 40 }}>
      {exercise.instructions.length > 0 && (
        <View style={{ gap: Spacing.two }}>
          <SectionTitle title="Como fazer" />
          <PlainList>
            {exercise.instructions.map((step, i) => (
              <GuideLine key={i} text={step} compact={compact}
                lead={<Text style={{ fontSize: 24, lineHeight: 26, fontWeight: '300', fontVariant: ['tabular-nums'] }}>{i + 1}</Text>} />
            ))}
          </PlainList>
        </View>
      )}
      <GuideList icon={Check} title="Dicas" items={exercise.tips} compact={compact} />
      <GuideList icon={X} title="Evite" items={exercise.common_mistakes} compact={compact} />
    </View>
  );
}

function GuideList({ icon: Icon, title, items, compact }: { icon: LucideIcon; title: string; items: string[]; compact: boolean }) {
  const colors = useColors();
  if (!items.length) return null;
  return (
    <View style={{ gap: Spacing.two }}>
      <SectionTitle title={title} />
      <View>
        {items.map((item, i) => (
          <GuideLine key={i} text={item} compact={compact} tight lead={<Icon size={18} color={colors.inkMuted} strokeWidth={1.6} style={{ marginTop: 4 }} />} />
        ))}
      </View>
    </View>
  );
}

/** One line of the guide: its number or mark in a narrow column, then the text. */
function GuideLine({ lead, text, compact, tight = false }: { lead: ReactNode; text: string; compact: boolean; tight?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: Spacing.three, paddingVertical: tight ? Spacing.two : compact ? Spacing.three : Spacing.four }}>
      <View style={{ width: 28 }}>{lead}</View>
      <Text style={{ flex: 1, fontSize: compact ? 15 : 16, lineHeight: compact ? 22 : 25 }} color={colors.inkBody}>{text}</Text>
    </View>
  );
}
