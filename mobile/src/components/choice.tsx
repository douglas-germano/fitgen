import { Check, ChevronRight, type LucideIcon } from 'lucide-react-native';
import { Pressable } from 'react-native';

import { Text } from '@/components/ui';
import { useColors } from '@/providers/theme';

/**
 * One answer to a question, as in the onboarding: a full-width row with a chevron for a single choice
 * (tapping it answers), or a pill that toggles for a multiple choice. Selected: soft fill and a check.
 */
export function ChoiceOption({ label, selected = false, multi = false, icon: Icon, onPress, disabled }: {
  label: string;
  selected?: boolean;
  multi?: boolean;
  /** Glyph before the label (single choices only). */
  icon?: LucideIcon;
  onPress: () => void;
  disabled?: boolean;
}) {
  const Colors = useColors();
  return (
    <Pressable accessibilityRole={multi ? 'checkbox' : 'radio'} accessibilityState={{ checked: selected, disabled }} onPress={onPress} disabled={disabled}
      style={({ pressed }) => ({
        flexDirection: 'row', alignItems: 'center', gap: multi ? 8 : 12, width: multi ? undefined : '100%',
        borderWidth: 1, borderColor: selected ? Colors.voltInk : Colors.line,
        backgroundColor: selected ? Colors.voltSoft : pressed ? Colors.surfaceChip : Colors.surface,
        paddingVertical: 12, paddingHorizontal: 16, borderRadius: multi ? 24 : 18, minHeight: 46,
      })}>
      {Icon && !multi ? <Icon size={18} color={Colors.ink} strokeWidth={1.5} /> : null}
      <Text style={{ flexShrink: 1, ...(multi ? {} : { flex: 1 }) }}>{label}</Text>
      {selected ? <Check size={16} color={Colors.voltInk} /> : multi ? null : <ChevronRight size={16} color={Colors.inkMuted} />}
    </Pressable>
  );
}
