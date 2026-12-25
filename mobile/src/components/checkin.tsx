import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Check, Dumbbell, Flower2, Leaf, Moon, PersonStanding, Sparkle, Sunrise, Wind, type LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { LightTitle, PlainList, PlainRow } from '@/components/editorial';
import { OttoAvatar } from '@/components/otto';
import { Chip, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { MOODS, moodLabel, suggestionFor, useCheckin, useSessionsDone, useSetCheckin, type DaySuggestion } from '@/lib/checkin';
import { SESSION_LIST, sessionLabel, type SessionId } from '@/lib/sessions';
import { useColors } from '@/providers/theme';

export const SESSION_ICONS: Record<SessionId, LucideIcon> = {
  respiracao: Wind,
  mobilidade: PersonStanding,
  alongamento: Leaf,
  despertar: Sunrise,
  yoga: Flower2,
  yoganoite: Moon,
  pilates: PersonStanding,
  postura: PersonStanding,
  meditar: Sparkle,
  meditarnoite: Moon,
};

export const openSession = (id: SessionId) => router.push({ pathname: '/pausa/[id]', params: { id } });

/** Today's suggestion, once the check-in is answered. `workoutToday`: a workout is planned and not done yet. */
export function useDaySuggestion(workoutToday: boolean): DaySuggestion | null {
  const mood = useCheckin().data;
  return mood ? suggestionFor(mood, workoutToday) : null;
}

/**
 * "Como você está hoje?" at the top of Início. Unanswered: the question and five answers.
 * Answered: what Otto suggests for the day, and a way to change the answer.
 */
export function CheckIn({ workoutToday, onTrain }: { workoutToday: boolean; onTrain: () => void }) {
  const checkin = useCheckin();
  const set = useSetCheckin();
  if (checkin.isLoading) return null;
  const mood = checkin.data;

  if (!mood) {
    return (
      <View style={{ gap: Spacing.four }}>
        <View style={{ flexDirection: 'row', gap: Spacing.four }}>
          <OttoAvatar size={36} />
          <View style={{ flex: 1, gap: Spacing.one }}>
            <LightTitle size={22}>Como você está hoje?</LightTitle>
            <Text muted style={{ fontSize: 14, lineHeight: 20 }}>Sua resposta muda o que eu sugiro para o seu dia.</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }} accessibilityRole="radiogroup" accessibilityLabel="Como você está hoje?">
          {MOODS.map((m) => (
            <Chip key={m.value} label={m.label} onPress={() => {
              void Haptics.selectionAsync();
              set.mutate(m.value);
            }} />
          ))}
        </View>
      </View>
    );
  }

  const suggestion = suggestionFor(mood, workoutToday);
  return (
    <View style={{ gap: Spacing.three }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Otto: ${suggestion.otto} Conversar com o Otto`} onPress={() => router.push('/coach')}
        style={({ pressed }) => ({ flexDirection: 'row', gap: Spacing.four, opacity: pressed ? 0.5 : 1 })}>
        <OttoAvatar size={36} />
        <View style={{ flex: 1, gap: Spacing.one }}>
          <LightTitle size={22}>{suggestion.otto}</LightTitle>
          <Text muted style={{ fontSize: 14, lineHeight: 20 }}>Conversar com o Otto</Text>
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingLeft: 36 + Spacing.four }}>
        <Text muted style={{ fontSize: 14, lineHeight: 20 }}>{`Hoje: ${moodLabel(mood).toLowerCase()}`}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Mudar como você está hoje" hitSlop={12} onPress={() => set.mutate(null)}
          style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
          <Text style={{ fontSize: 14, lineHeight: 20, textDecorationLine: 'underline' }}>Mudar</Text>
        </Pressable>
      </View>
      {!suggestion.train && workoutToday ? (
        <PlainList>
          <PlainRow icon={Dumbbell} title="Treinar mesmo assim" caption="Seu treino de hoje continua no plano" onPress={onTrain} />
        </PlainList>
      ) : null}
    </View>
  );
}

/** The short sessions as plain rows, with a check on the ones done today. */
export function SessionRows({ exclude }: { exclude?: SessionId }) {
  const colors = useColors();
  const done = new Set(useSessionsDone().data ?? []);
  return (
    <PlainList>
      {SESSION_LIST.filter((s) => s.id !== exclude).map((s) => (
        <PlainRow key={s.id} icon={SESSION_ICONS[s.id]} title={sessionLabel(s)} caption={done.has(s.id) ? 'Feito hoje' : s.caption}
          onPress={() => openSession(s.id)}
          trailing={done.has(s.id) ? <Check size={18} color={colors.ink} strokeWidth={1.6} /> : undefined} />
      ))}
    </PlainList>
  );
}

