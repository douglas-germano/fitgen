import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { TextInput, View } from 'react-native';

import { FieldRow, Group, SectionLabel } from '@/components/grouped';
import { Button, Chip, Page, PageSkeleton, QueryError, Text, TopBar, LargeTitle } from '@/components/ui';
import { fontFor, Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import { useProfile } from '@/hooks/queries';
import { api, errorMessage } from '@/lib/api';
import { decimal } from '@/lib/forms';
import type { Profile } from '@/types/api';

const GOALS = [
  { value: 'lose_weight', label: 'Perder peso' }, { value: 'gain_muscle', label: 'Ganhar massa' },
  { value: 'maintain', label: 'Manter peso' }, { value: 'gain_strength', label: 'Ganhar força' }, { value: 'improve_health', label: 'Melhorar saúde' },
];
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((value, i) => ({ value, label: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][i] }));

export default function ProfileEditScreen() {
  const profile = useProfile();
  if (profile.isLoading) return <PageSkeleton title="Objetivos e dados" back tab={false} />;
  if (profile.error || !profile.data) return <QueryError title="Objetivos e dados" back error={profile.error} onRetry={profile.refetch} />;
  return <ProfileForm key={profile.data.id} profile={profile.data} />;
}

function ProfileForm({ profile }: { profile: Profile }) {
  const Colors = useColors();
  const qc = useQueryClient();
  const [form, setForm] = useState({ age: String(profile.age ?? ''), height: String(profile.height_cm ?? ''), weight: String(profile.current_weight_kg ?? ''), target: String(profile.target_weight_kg ?? ''), gender: profile.gender ?? 'male', activity: profile.activity_level ?? 'moderate', goal: profile.fitness_goal ?? 'improve_health', duration: String(profile.workout_duration_minutes ?? 60), injuries: profile.injuries_limitations ?? '', diet: profile.dietary_restrictions ?? '' });
  const [days, setDays] = useState(profile.available_days ?? []);
  const [equipment, setEquipment] = useState(profile.equipment_available ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (key: keyof typeof form, value: string) => setForm({ ...form, [key]: value });
  const toggle = (list: string[], value: string) => list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
  const save = async () => {
    if (busy) return;
    const age = decimal(form.age), height = decimal(form.height), weight = decimal(form.weight), target = decimal(form.target), duration = decimal(form.duration);
    const between = (value: number | undefined | null, low: number, high: number) => value != null && value >= low && value <= high;
    const problem = !between(age, 16, 100) || !Number.isInteger(age) ? 'Informe a idade, de 16 a 100 anos.'
      : !between(height, 100, 250) ? 'Informe a altura em centímetros, de 100 a 250.'
      : !between(weight, 30, 350) || !between(target, 30, 350) ? 'Informe os pesos em quilos, de 30 a 350.'
      : !between(duration, 5, 300) || !Number.isInteger(duration) ? 'Informe o tempo de treino, de 5 a 300 minutos.'
      : !days.length ? 'Escolha pelo menos um dia de treino.' : '';
    if (problem) { setError(problem); return; }
    setBusy(true); setError('');
    try {
      await api('/profile/me', { method: 'PUT', body: { age, gender: form.gender, height_cm: height, current_weight_kg: weight, target_weight_kg: target, activity_level: form.activity, fitness_goal: form.goal, available_days: days, equipment_available: equipment, workout_duration_minutes: duration, injuries_limitations: form.injuries, dietary_restrictions: form.diet } });
      await Promise.all([qc.invalidateQueries({ queryKey: ['profile'] }), qc.invalidateQueries({ queryKey: ['dashboard'] }), qc.invalidateQueries({ queryKey: ['metric-history'] })]);
      if (router.canGoBack()) router.back(); else router.replace('/profile');
    } catch (error) { setError(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const chips = (options: { value: string; label: string }[], selected: (v: string) => boolean, onPick: (v: string) => void) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, padding: Spacing.four }}>
      {options.map((o) => <Chip key={o.value} label={o.label} selected={selected(o.value)} onPress={() => onPick(o.value)} />)}
    </View>
  );
  const area = (key: 'injuries' | 'diet', placeholder: string) => (
    <TextInput value={form[key]} onChangeText={(v) => change(key, v)} placeholder={placeholder} placeholderTextColor={Colors.inkMuted} multiline
      selectionColor={Colors.volt} cursorColor={Colors.volt}
      style={{ minHeight: 64, padding: Spacing.four, color: Colors.ink, fontSize: 15, fontFamily: fontFor(400), textAlignVertical: 'top' }} />
  );
  return (
    // "Objetivos e dados" (iPhone ProfileEditView): grouped sections with small uppercase headers.
    <Page topBar={<TopBar back />} contentStyle={{ gap: Spacing.five }}>
      <LargeTitle title="Objetivos e dados" />
      <SectionLabel text="Dados físicos" />
      <Group>
        <FieldRow label="Idade" value={form.age} onChangeText={(v) => change('age', v)} unit="anos" decimal={false} />
        <FieldRow label="Altura" value={form.height} onChangeText={(v) => change('height', v)} unit="cm" />
        <FieldRow label="Peso atual" value={form.weight} onChangeText={(v) => change('weight', v)} unit="kg" />
        <FieldRow label="Peso desejado" value={form.target} onChangeText={(v) => change('target', v)} unit="kg" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.four, minHeight: 56 }}>
          <Text style={{ flex: 1, fontSize: 15, fontWeight: '500' }}>Sexo (cálculo metabólico)</Text>
          <Chip label="Masculino" selected={form.gender === 'male'} onPress={() => change('gender', 'male')} />
          <Chip label="Feminino" selected={form.gender === 'female'} onPress={() => change('gender', 'female')} />
        </View>
      </Group>
      <SectionLabel text="Objetivo" />
      <Group>
        {chips(GOALS, (v) => form.goal === v, (v) => change('goal', v))}
        {chips([{ value: 'sedentary', label: 'Sedentário' }, { value: 'light', label: 'Leve' }, { value: 'moderate', label: 'Moderado' }, { value: 'active', label: 'Intenso' }, { value: 'very_active', label: 'Muito intenso' }], (v) => form.activity === v, (v) => change('activity', v))}
      </Group>
      <SectionLabel text="Dias disponíveis" />
      <Group>
        {chips(DAYS, (v) => days.includes(v), (v) => setDays(toggle(days, v)))}
        <FieldRow label="Tempo por treino" value={form.duration} onChangeText={(v) => change('duration', v)} unit="min" decimal={false} />
      </Group>
      <SectionLabel text="Equipamentos disponíveis" />
      <Group>
        {chips([{ value: 'bodyweight', label: 'Peso corporal' }, { value: 'dumbbells', label: 'Halteres' }, { value: 'barbell', label: 'Barra' }, { value: 'machines', label: 'Máquinas' }, { value: 'bands', label: 'Elásticos' }], (v) => equipment.includes(v), (v) => setEquipment(toggle(equipment, v)))}
      </Group>
      <SectionLabel text="Lesões e limitações (opcional)" />
      <Group>{area('injuries', 'Ex.: dor no joelho')}</Group>
      <SectionLabel text="Restrições alimentares (opcional)" />
      <Group>{area('diet', 'Ex.: sem lactose')}</Group>
      {!!error && <Text accessibilityRole="alert" color={Colors.danger}>{error}</Text>}
      <Button size="lg" title="Salvar" onPress={save} loading={busy} />
    </Page>
  );
}
