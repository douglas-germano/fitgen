/**
 * "Como você está hoje?": a daily check-in that changes what Otto suggests (a heavier day, the plan as is,
 * mobility, breathing or rest). Kept on the phone, one answer per local day, plus the short sessions done today.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { deleteItemAsync, getItemAsync, setItemAsync } from '@/lib/storage';
import type { SessionId } from '@/lib/sessions';

export type Mood = 'energia' | 'bem' | 'cansado' | 'estressado' | 'dor';

export const MOODS: { value: Mood; label: string }[] = [
  { value: 'energia', label: 'Com energia' },
  { value: 'bem', label: 'Bem' },
  { value: 'cansado', label: 'Com cansaço' },
  { value: 'estressado', label: 'Com estresse' },
  { value: 'dor', label: 'Com dor' },
];

export const moodLabel = (mood: Mood) => MOODS.find((m) => m.value === mood)?.label ?? '';

/** What the day turns into. `train` = the planned workout stays the main thing. */
export type DaySuggestion = {
  kind: 'carga' | 'plano' | 'mobilidade' | 'respirar' | 'descanso';
  /** What Otto says. */
  otto: string;
  /** The short session Otto suggests, if any. */
  session?: SessionId;
  train: boolean;
};

/** `workoutToday`: a workout is planned today and not done yet. */
export function suggestionFor(mood: Mood, workoutToday: boolean): DaySuggestion {
  switch (mood) {
    case 'energia':
      return workoutToday
        ? { kind: 'carga', train: true, otto: 'Você está com energia. Se o corpo pedir, suba um pouco a carga hoje.' }
        : { kind: 'mobilidade', train: false, session: 'despertar', otto: 'Aproveite a energia: movimente o corpo ou caminhe ao ar livre.' };
    case 'bem':
      return workoutToday
        ? { kind: 'plano', train: true, otto: 'Siga o plano no seu ritmo.' }
        : { kind: 'descanso', train: false, session: 'yoga', otto: 'Dia leve. Um fluxo de yoga e uma boa noite de sono já contam.' };
    case 'cansado':
      return { kind: 'mobilidade', train: false, session: 'mobilidade',
        otto: workoutToday ? 'Hoje é dia de mobilidade. Se quiser treinar, reduza a carga.' : 'Hoje é dia de mobilidade: solta o corpo sem cansar.' };
    case 'estressado':
      return { kind: 'respirar', train: false, session: 'respiracao', otto: 'Antes de tudo, respire. Cinco minutos acalmam a cabeça.' };
    case 'dor':
      return { kind: 'descanso', train: false, session: 'alongamento', otto: 'Descanse a região que dói. Um alongamento leve ajuda a recuperar.' };
  }
}

/** Local date as YYYY-MM-DD (the device's day, not UTC). */
export function localDay(date = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

const MOOD_VALUES = new Set<string>(MOODS.map((m) => m.value));

async function read(key: string) {
  try { return await getItemAsync(key); } catch { return null; }
}

// ---------- Check-in ----------

const checkinKey = (day: string) => `checkin-${day}`;

export function useCheckin() {
  const day = localDay();
  return useQuery({
    queryKey: ['checkin', day],
    queryFn: async () => {
      const value = await read(checkinKey(day));
      return value && MOOD_VALUES.has(value) ? (value as Mood) : null;
    },
    staleTime: Infinity,
  });
}

export function useSetCheckin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (mood: Mood | null) => {
      const day = localDay();
      await (mood ? setItemAsync(checkinKey(day), mood) : deleteItemAsync(checkinKey(day))).catch(() => undefined);
      return { day, mood };
    },
    // The answer shows at once; storage only has to remember it for the rest of the day.
    onMutate: (mood) => client.setQueryData(['checkin', localDay()], mood),
  });
}

// ---------- "Agora não" ----------

const skipKey = (day: string) => `checkin-skip-${day}`;

/** The check-in sheet was closed without an answer today: it does not open by itself again until tomorrow. */
export function useCheckinSkipped() {
  const day = localDay();
  return useQuery({
    queryKey: ['checkin-skip', day],
    queryFn: async () => (await read(skipKey(day))) === '1',
    staleTime: Infinity,
  });
}

export function useSkipCheckin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => { await setItemAsync(skipKey(localDay()), '1').catch(() => undefined); },
    onMutate: () => client.setQueryData(['checkin-skip', localDay()], true),
  });
}

// ---------- Short sessions done today ----------

const doneKey = (day: string) => `pausas-${day}`;

export function useSessionsDone() {
  const day = localDay();
  return useQuery({
    queryKey: ['sessions-done', day],
    queryFn: async () => {
      const value = await read(doneKey(day));
      return value ? value.split(',').filter(Boolean) as SessionId[] : [];
    },
    staleTime: Infinity,
  });
}

export function useMarkSessionDone() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: SessionId) => {
      const day = localDay();
      const done = new Set((await read(doneKey(day)))?.split(',').filter(Boolean) ?? []);
      done.add(id);
      const list = [...done] as SessionId[];
      await setItemAsync(doneKey(day), list.join(',')).catch(() => undefined);
      return list;
    },
    onSuccess: (list) => client.setQueryData(['sessions-done', localDay()], list),
  });
}
