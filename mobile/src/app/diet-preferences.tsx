import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import { ChoiceField } from '@/components/choice-field';

import { PhotoStory } from '@/components/editorial';
import { SCREEN_COLUMN } from '@/components/grouped';
import { Button, Input, LargeTitle, Page, PageSkeleton, QueryError, Text, TopBar } from '@/components/ui';
import { useColors } from '@/providers/theme';
import { Spacing } from '@/constants/theme';
import { api, errorMessage, isPremiumRequired } from '@/lib/api';
import { decimal } from '@/lib/forms';
import { generateDietAndWait } from '@/lib/generate-diet';
import { usePremium } from '@/hooks/use-premium';

type Saved = {
  goal?: string | null; budget?: string | null; ingredient_access?: string | null; prep_time?: string | null; meals_per_day?: number | null;
  calorie_goal?: number | null; restrictions?: string[] | null; allergies?: string | null; dislikes?: string | null; cooks_at_home?: string | boolean | null;
};
const RESTRICTIONS = [{ value: 'vegetariano', label: 'Vegetariano' }, { value: 'vegano', label: 'Vegano' }, { value: 'sem_lactose', label: 'Sem lactose' }, { value: 'sem_gluten', label: 'Sem glúten' }];

/** What the person already told us, so saving this form never erases it. */
export default function DietPreferencesScreen() {
  const saved = useQuery({
    queryKey: ['diet-preferences'], staleTime: 0, gcTime: 0,
    queryFn: async () => {
      try { return await api<Saved>('/diet/onboarding'); }
      catch (e) { if (e instanceof Error && 'status' in e && e.status === 404) return {} as Saved; throw e; }
    },
  });
  if (saved.isPending) return <PageSkeleton title="Preferências" back tab={false} />;
  if (saved.error) return <QueryError title="Preferências" back error={saved.error} onRetry={saved.refetch} />;
  return <DietPreferencesForm saved={saved.data ?? {}} />;
}

function DietPreferencesForm({ saved }: { saved: Saved }) {
  const savedCooks = saved.cooks_at_home === false || saved.cooks_at_home === 'nao' ? 'no' : 'yes';
  const Colors = useColors();
  const { requirePremium } = usePremium();
  const qc = useQueryClient();
  const [goal, setGoal] = useState(saved.goal || 'saude');
  const [budget, setBudget] = useState(saved.budget || '300_500');
  const [ingredients, setIngredients] = useState(saved.ingredient_access || 'basicos');
  const [prep, setPrep] = useState(saved.prep_time || '15_30');
  const [meals, setMeals] = useState(String(Math.min(6, Math.max(3, saved.meals_per_day || 3))));
  const [calories, setCalories] = useState(saved.calorie_goal ? String(saved.calorie_goal) : '');
  const [restrictions, setRestrictions] = useState<string[]>(saved.restrictions ?? []);
  const [allergies, setAllergies] = useState(saved.allergies ?? '');
  const [dislikes, setDislikes] = useState(saved.dislikes ?? '');
  const [cooks, setCooks] = useState(savedCooks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (busy) return;
    const calorieGoal = calories.trim() ? decimal(calories) : null;
    if (calorieGoal !== null && (!calorieGoal || !Number.isInteger(calorieGoal))) { setError('Informe a meta de calorias em um número inteiro, ou deixe em branco.'); return; }
    setBusy(true); setError('');
    try {
      await api('/diet/onboarding', { method: 'POST', body: { goal, restrictions, allergies: allergies.trim(), dislikes: dislikes.trim(), budget, ingredient_access: ingredients, meals_per_day: Number(meals), cooks_at_home: cooks === savedCooks ? saved.cooks_at_home ?? true : cooks === 'yes', prep_time: prep, calorie_goal: calorieGoal } });
      // Preferences are free to save; generating the AI diet plan is Premium.
      if (!requirePremium('diet_plan')) { setBusy(false); return; }
      await generateDietAndWait();
      await qc.invalidateQueries({ queryKey: ['diet-plan'] });
      router.replace('/diet-plan');
    } catch (error) { if (isPremiumRequired(error)) return; setError(errorMessage(error, 'Não foi possível montar o plano. Suas preferências continuam nesta tela para tentar de novo.')); }
    finally { setBusy(false); }
  };
  return (
    <Page topBar={<TopBar back />} contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five }}>
      <LargeTitle title="Preferências" />
      <PhotoStory cover="mesa" title="Do jeito que você come" meta="Escolha o que combina com você e o Otto monta a semana." style={{ height: 300 }} />
      <ChoiceField label="Objetivo" value={goal} onChange={setGoal} options={[{ value: 'saude', label: 'Saúde' }, { value: 'emagrecimento', label: 'Perder peso' }, { value: 'ganho_massa', label: 'Ganhar massa' }, { value: 'manutencao', label: 'Manter peso' }]} />
      <Input label="Meta diária em kcal (opcional)" placeholder="Se já tiver uma" value={calories} onChangeText={setCalories} keyboardType="number-pad" />
      <ChoiceField label="Refeições por dia" value={meals} onChange={setMeals} options={['3', '4', '5', '6'].map((value) => ({ value, label: value }))} />
      <ChoiceField label="Orçamento mensal" value={budget} onChange={setBudget} options={[{ value: 'ate_300', label: 'Até R$ 300' }, { value: '300_500', label: 'R$ 300–500' }, { value: '500_800', label: 'R$ 500–800' }, { value: 'acima_800', label: 'Acima de R$ 800' }]} />
      <ChoiceField label="Ingredientes" value={ingredients} onChange={setIngredients} options={[{ value: 'basicos', label: 'Básicos' }, { value: 'intermediarios', label: 'Variados' }, { value: 'sofisticados', label: 'Sofisticados' }]} />
      <ChoiceField label="Você cozinha em casa?" value={cooks} onChange={setCooks} options={[{ value: 'yes', label: 'Sim' }, { value: 'no', label: 'Não' }]} />
      <ChoiceField label="Tempo de preparo" value={prep} onChange={setPrep} options={[{ value: 'menos_15', label: 'Até 15 min' }, { value: '15_30', label: '15–30 min' }, { value: '30_60', label: '30–60 min' }, { value: 'mais_60', label: 'Mais de 1h' }]} />
      <ChoiceField label="Restrições alimentares" value={restrictions} onChange={(v) => setRestrictions(restrictions.includes(v) ? restrictions.filter((x) => x !== v) : [...restrictions, v])} options={[...RESTRICTIONS, ...(saved.restrictions ?? []).filter((r) => !RESTRICTIONS.some((o) => o.value === r)).map((r) => ({ value: r, label: r.charAt(0).toUpperCase() + r.slice(1) }))]} />
      <Input label="Alergias (opcional)" value={allergies} onChangeText={setAllergies} multiline />
      <Input label="Alimentos que não gosta (opcional)" value={dislikes} onChangeText={setDislikes} multiline />
      {!!error && <Text accessibilityRole="alert" color={Colors.danger}>{error}</Text>}
      <Button size="lg" title={busy ? 'Montando seu plano…' : 'Montar meu plano alimentar'} onPress={submit} loading={busy} />
    </Page>
  );
}
