import { router } from 'expo-router';
import { Check, Flower2, Leaf, MessageCircleHeart, Moon, PersonStanding, Sparkle, Sunrise, Wind, type LucideIcon } from 'lucide-react-native';
import { ScrollView, useWindowDimensions } from 'react-native';

import { MOOD_ICONS } from '@/components/checkin-sheet';
import { PhotoStory, PlainList, PlainRow } from '@/components/editorial';
import { Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { moodLabel, suggestionFor, useCheckin, useSessionsDone, type DaySuggestion } from '@/lib/checkin';
import { pausesFor, SESSION_LIST, sessionLabel, sessionMinutes, type SessionId } from '@/lib/sessions';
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
 * "Como você está hoje?" as the first row of Início's "Hoje" list; the question itself lives in
 * `CheckInSheet`. Unanswered: Otto asks. Answered: how you are, what Otto suggests, and "Mudar".
 */
export function CheckInRow({ workoutToday, onOpen }: { workoutToday: boolean; onOpen: () => void }) {
  const colors = useColors();
  const checkin = useCheckin();
  if (checkin.isLoading) return null;
  const mood = checkin.data;
  if (!mood) {
    return <PlainRow icon={MessageCircleHeart} title="Como você está hoje?" caption="Conte para o Otto e ele ajusta o seu dia" onPress={onOpen} />;
  }
  return (
    <PlainRow icon={MOOD_ICONS[mood]} title={moodLabel(mood)} caption={suggestionFor(mood, workoutToday).otto} onPress={onOpen}
      trailing={<Text style={{ fontSize: 14, lineHeight: 20 }} color={colors.inkMuted}>Mudar</Text>} />
  );
}

/** The pauses that fit this hour, as photos (Início). The full list lives on Movimento. */
export function SessionShelf({ exclude }: { exclude?: SessionId }) {
  const width = Math.min(220, Math.round(useWindowDimensions().width * 0.52));
  const done = new Set(useSessionsDone().data ?? []);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={width + Spacing.three}
      style={{ marginHorizontal: -Spacing.five }} contentContainerStyle={{ paddingHorizontal: Spacing.five, gap: Spacing.three }}>
      {pausesFor(new Date().getHours()).filter((s) => s.id !== exclude).map((s) => (
        <PhotoStory key={s.id} cover={s.cover} over={`${sessionMinutes(s)} min`} title={s.title} titleSize={22} done={done.has(s.id)}
          style={{ width, height: Math.round(width * 1.25) }} onPress={() => openSession(s.id)} />
      ))}
    </ScrollView>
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

