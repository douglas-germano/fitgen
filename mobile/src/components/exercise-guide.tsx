import { CircleAlert, Lightbulb } from 'lucide-react-native';
import { View } from 'react-native';

import { Section, StepNumber } from '@/components/cinematic';
import { Row, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import type { LibraryExercise } from '@/types/api';

/** How to do an exercise: numbered steps, tips and common mistakes. */
export function ExerciseGuide({ exercise, compact = false }: { exercise: LibraryExercise; compact?: boolean }) {
  const Colors = useColors();
  return (
    <View style={{ gap: compact ? Spacing.three : Spacing.four }}>
      {exercise.instructions.length > 0 && (
        <Section title="Como fazer">
          {exercise.instructions.map((step, i) => (
            <Row key={i} style={{ alignItems: 'flex-start', gap: Spacing.three }}>
              <StepNumber number={i + 1} />
              <Text style={{ flex: 1, lineHeight: 21 }} color={Colors.inkBody}>{step}</Text>
            </Row>
          ))}
        </Section>
      )}
      <GuideList icon={Lightbulb} title="Dicas" items={exercise.tips} />
      <GuideList icon={CircleAlert} title="Erros comuns" items={exercise.common_mistakes} />
    </View>
  );
}

function GuideList({ icon: Icon, title, items }: { icon: typeof Lightbulb; title: string; items: string[] }) {
  const Colors = useColors();
  if (!items.length) return null;
  return (
    <Section title={title}>
      {items.map((item, i) => (
        <Row key={i} style={{ alignItems: 'flex-start', gap: Spacing.three }}>
          <View style={{ width: 24, alignItems: 'center', paddingTop: 2 }}>
            <Icon size={16} color={Colors.volt} />
          </View>
          <Text style={{ flex: 1, lineHeight: 21 }} color={Colors.inkBody}>{item}</Text>
        </Row>
      ))}
    </Section>
  );
}
