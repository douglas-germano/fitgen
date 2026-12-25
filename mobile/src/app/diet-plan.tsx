import { AppAlert } from '@/lib/feedback';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, RefreshCw, ShoppingBasket, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Eyebrow, MetricRow, Panel } from '@/components/cinematic';
import { PhotoStory } from '@/components/editorial';
import { Group, GroupRow, GroupTitle, SCREEN_COLUMN } from '@/components/grouped';
import { Button, Page, PageSkeleton, QueryError, Row, Text, TopBar, LargeTitle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useColors } from '@/providers/theme';
import { useDietPlan } from '@/hooks/queries';
import { api, errorMessage, isPremiumRequired } from '@/lib/api';
import { currentWeek, formatInt, WEEKDAY_LONG, WEEKDAY_SHORT } from '@/lib/workout';
import type { DietPlan, PlannedDay } from '@/types/api';
import { usePremium } from '@/hooks/use-premium';

/** JS getDay() → weekly_plan key. */
const DAY_KEYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const MEALS: { key: keyof PlannedDay; label: string }[] = [
  { key: 'cafe', label: 'Café da manhã' },
  { key: 'lanche_manha', label: 'Lanche da manhã' },
  { key: 'pre_treino', label: 'Pré-treino' },
  { key: 'almoco', label: 'Almoço' },
  { key: 'lanche', label: 'Lanche' },
  { key: 'pos_treino', label: 'Pós-treino' },
  { key: 'jantar', label: 'Jantar' },
  { key: 'ceia', label: 'Ceia' },
];

const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

function planForDay(plan: DietPlan | null | undefined, day: string): PlannedDay {
  if (!plan?.weekly_plan) return {};
  const key = Object.keys(plan.weekly_plan).find((k) => normalize(k).startsWith(day));
  return key ? plan.weekly_plan[key] ?? {} : {};
}

export default function DietPlanScreen() {
  const { requirePremium } = usePremium();
  const Colors = useColors();
  const queryClient = useQueryClient();
  const { data: plan, isLoading, refetch, isRefetching, error } = useDietPlan();
  const [day, setDay] = useState(DAY_KEYS[new Date().getDay()]);
  const [regenerating, setRegenerating] = useState(false);
  const [openMeals, setOpenMeals] = useState<string[]>([]);

  if (isLoading) return <PageSkeleton title="Plano alimentar" back tab={false} />;
  if (error) return <QueryError title="Plano alimentar" back error={error} onRetry={refetch} />;
  if (!plan?.weekly_plan) {
    return (
      <Page tab={false} topBar={<TopBar back />} contentStyle={SCREEN_COLUMN}>
        <LargeTitle title="Plano alimentar" />
        <PhotoStory title="Seu cardápio" meta="Defina suas preferências e o Otto monta a semana. Leva 1 minuto." cover="mesa" style={{ height: 360 }} />
        <Button size="lg" title="Criar plano alimentar" onPress={() => router.push('/diet-preferences')} />
      </Page>
    );
  }

  const t = plan.macro_targets;
  const calories = plan.calories || (t ? t.protein * 4 + t.carbs * 4 + t.fats * 9 : 0);
  const dayPlan = planForDay(plan, day);
  const dayIndex = DAY_KEYS.indexOf(day);

  const regenerateDay = async () => {
    if (regenerating || !requirePremium('diet_plan')) return;
    setRegenerating(true);
    try {
      await api('/diet/regenerate-day', { method: 'POST', body: { day } });
      await queryClient.invalidateQueries({ queryKey: ['diet-plan'] });
    } catch (e) {
      if (!isPremiumRequired(e)) AppAlert.alert('Não foi possível montar o cardápio.', errorMessage(e));
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <Page
      tab={false}
      topBar={<TopBar back />}
      contentStyle={{ ...SCREEN_COLUMN, gap: Spacing.five }}
      refreshing={isRefetching}
      onRefresh={refetch}>
      <LargeTitle title="Plano alimentar" />
      <Row style={{ justifyContent: 'space-between', gap: 0 }}>
        {currentWeek().map((d) => {
          const key = DAY_KEYS[d.getDay()];
          const selected = key === day;
          return (
            <Pressable key={key} onPress={() => { setDay(key); setOpenMeals([]); }} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={WEEKDAY_LONG[d.getDay()]}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: Spacing.two, minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
              <Text muted={!selected} style={{ fontSize: 15, lineHeight: 20, fontWeight: selected ? '600' : '400' }}>{WEEKDAY_SHORT[d.getDay()]}</Text>
              <View style={{ height: 2, width: 20, borderRadius: 1, backgroundColor: selected ? Colors.volt : 'transparent' }} />
            </Pressable>
          );
        })}
      </Row>
      <PhotoStory cover="cafe" over={dayIndex === new Date().getDay() ? 'Hoje' : 'Nesta semana'} title={`Cardápio de ${WEEKDAY_LONG[dayIndex].toLowerCase()}`} style={{ height: 300 }} />

      <Panel>
        <Eyebrow text="Meta diária" />
        <Row style={{ alignItems: 'baseline', gap: 4 }}>
          <Text font="display" style={{ fontSize: 40, lineHeight: 48, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{formatInt(calories)}</Text>
          <Text font="display" muted style={{ fontSize: 18, fontWeight: '500' }}>kcal</Text>
        </Row>
        {t && <MetricRow items={[
          { value: formatInt(t.protein), unit: 'g', label: 'Proteína' },
          { value: formatInt(t.carbs), unit: 'g', label: 'Carboidratos' },
          { value: formatInt(t.fats), unit: 'g', label: 'Gorduras' },
        ]} />}
      </Panel>

      <GroupTitle title="Refeições" />
      {Object.keys(dayPlan).length === 0 ? (
        <Panel>
          <Text muted style={{ fontSize: 13 }}>Nenhuma refeição planejada para este dia.</Text>
          <Button variant="outline" icon={RefreshCw} title={regenerating ? 'Montando…' : 'Montar o cardápio deste dia'} disabled={regenerating} onPress={regenerateDay} />
        </Panel>
      ) : (
        MEALS.map(({ key, label }) => {
          const meal = dayPlan[key];
          if (!meal) return null;
          const open = openMeals.includes(key);
          return (
            <Panel key={key}>
              <Pressable onPress={() => setOpenMeals(open ? openMeals.filter((k) => k !== key) : [...openMeals, key])}
                accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityHint={open ? 'Recolher detalhes' : 'Mostrar ingredientes e preparo'}
                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two }}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text font="display" style={{ fontSize: 17, lineHeight: 22, fontWeight: '600' }}>{label}</Text>
                  {meal.nome ? <Text muted style={{ fontSize: 13 }}>{meal.nome}</Text> : null}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Row style={{ alignItems: 'baseline', gap: 3 }}>
                    <Text font="display" color={Colors.volt} style={{ fontSize: 20, lineHeight: 25, fontWeight: '600' }}>{formatInt(meal.calorias)}</Text>
                    <Text font="display" muted style={{ fontSize: 12, fontWeight: '500' }}>kcal</Text>
                  </Row>
                  <ChevronDown size={14} color={Colors.inkMuted} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
                </View>
              </Pressable>
              {open && !!meal.ingredientes?.length && (
                <View style={{ gap: 6 }}>
                  <Text color={Colors.volt} style={{ fontSize: 13, fontWeight: '600' }}>Ingredientes</Text>
                  {meal.ingredientes.map((ing, i) => (
                    <Row key={i} style={{ alignItems: 'flex-start', gap: Spacing.two }}>
                      <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: Colors.volt, marginTop: 8 }} />
                      <Text style={{ flex: 1, fontSize: 13 }}>{ing}</Text>
                    </Row>
                  ))}
                </View>
              )}
              {open && meal.preparo ? (
                <View style={{ gap: 6 }}>
                  <Text color={Colors.volt} style={{ fontSize: 13, fontWeight: '600' }}>Modo de preparo</Text>
                  <Text muted style={{ fontSize: 13, lineHeight: 20 }}>{meal.preparo}</Text>
                </View>
              ) : null}
            </Panel>
          );
        })
      )}

      <Group title="Opções">
        <GroupRow icon={ShoppingBasket} title="Lista de compras" value={plan.shopping_list?.length ? `${plan.shopping_list.length} itens` : undefined} onPress={() => router.push('/shopping-list')} />
        <GroupRow icon={RefreshCw} title="Montar outro cardápio para este dia"
          caption={regenerating ? 'Gerando…' : 'O Otto troca as refeições do dia'} onPress={regenerating ? undefined : regenerateDay} />
        <GroupRow icon={Sparkles} title="Criar outro plano alimentar" onPress={() => router.push('/diet-preferences')} />
      </Group>
    </Page>
  );
}
