import { AppAlert } from '@/lib/feedback';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { SCREEN_COLUMN, SectionLabel } from '@/components/grouped';
import { Button, Chip, Input, LargeTitle, Page, Row, Text, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, errorMessage } from '@/lib/api';
import { DAY_LABELS } from '@/lib/workout';
import { useWorkoutPlans } from '@/hooks/queries';

const WEEK = Object.keys(DAY_LABELS);
const LETTERS = 'ABCDEFG';

/** "Montar minha ficha": pick the days and name each one; the exercises are added on the next screen. Free for everyone. */
export default function NewWorkoutPlanScreen() {
  const queryClient = useQueryClient();
  const current = useWorkoutPlans().data?.find((plan) => plan.is_active);
  const [name, setName] = useState('Minha ficha');
  const [days, setDays] = useState<string[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const chosen = WEEK.filter((day) => days.includes(day));

  const create = useMutation({
    mutationFn: async () => {
      const plan = await api<{ id: string }>('/workouts', {
        method: 'POST',
        body: { name: name.trim(), days: chosen.map((day, i) => ({ day_of_week: day, name: names[day]?.trim() || `Treino ${LETTERS[i]}` })) },
      });
      await api(`/workouts/${plan.id}/activate`, { method: 'PUT' });
      return plan.id;
    },
    onSuccess: (id) => {
      for (const key of ['workouts', 'workout', 'dashboard']) void queryClient.invalidateQueries({ queryKey: [key] });
      router.replace(`/workout/${id}`);
    },
    onError: (e) => AppAlert.alert('Não foi possível criar a ficha', errorMessage(e)),
  });

  const save = () => current
    ? AppAlert.alert('Trocar a ficha atual?', `“${current.name}” deixa de ser a ficha em uso. Ela e o seu histórico continuam guardados.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Trocar', onPress: () => create.mutate() },
    ])
    : create.mutate();

  return (
    <Page topBar={<TopBar back />} contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five }}
      footer={<Button size="lg" title="Criar ficha" onPress={save} loading={create.isPending} disabled={!name.trim() || !chosen.length || create.isPending} />}>
      <LargeTitle title="Montar minha ficha" />
      <Text muted style={{ fontSize: 15, lineHeight: 22 }}>Escolha os dias em que você treina. Os exercícios entram na próxima tela.</Text>
      <Input label="Nome da ficha" value={name} onChangeText={setName} maxLength={80} />
      <View style={{ gap: Spacing.three }}>
        <SectionLabel text="Dias de treino" />
        <Row style={{ gap: Spacing.two, flexWrap: 'wrap' }}>
          {WEEK.map((day) => (
            <Chip key={day} label={DAY_LABELS[day]} selected={days.includes(day)}
              onPress={() => setDays(days.includes(day) ? days.filter((d) => d !== day) : [...days, day])} />
          ))}
        </Row>
      </View>
      {chosen.map((day, i) => (
        <Input key={day} label={DAY_LABELS[day]} value={names[day] ?? ''} placeholder={`Treino ${LETTERS[i]}`} maxLength={80}
          onChangeText={(value) => setNames({ ...names, [day]: value })} />
      ))}
    </Page>
  );
}
