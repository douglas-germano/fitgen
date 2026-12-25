import { AppAlert } from '@/lib/feedback';
import { QueryError, Button, Dialog, Input, Page, PageSkeleton, ProgressBar, Row, Text, TopBar, LargeTitle } from '@/components/ui';
import { Eyebrow, Panel, QuickCard, Ring, Section } from '@/components/cinematic';
import { useColors } from '@/providers/theme';
import * as Haptics from 'expo-haptics';
import { CupSoda, Droplet, Droplets, GlassWater, Plus, Target, Undo2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { WeekChart } from '@/components/charts';
import { Group, GroupRow, SCREEN_COLUMN } from '@/components/grouped';
import { Spacing } from '@/constants/theme';
import { useHydration, useHydrationHistory, useLogWater, useSetWaterGoal, useUndoWater } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { decimal } from '@/lib/forms';
import { formatLiters, WEEKDAY_SHORT } from '@/lib/workout';

export default function HydrationScreen() {
  const Colors = useColors();
  const daily = useHydration();
  const history = useHydrationHistory();
  const logWater = useLogWater();
  const undo = useUndoWater();
  const [goalOpen, setGoalOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

  if (daily.isLoading) return <PageSkeleton title="Hidratação" back tab={false} />;

  if (daily.error) return <QueryError title="Hidratação" back error={daily.error} onRetry={daily.refetch} />;

  const total = daily.data?.total_intake_ml ?? 0;
  const goal = daily.data?.daily_goal_ml ?? 2500;
  const percentage = Math.min(Math.round(daily.data?.percentage ?? (total / goal) * 100), 100);

  /** Resolves to true when the amount was saved. */
  const add = async (amount: number) => {
    if (logWater.isPending) return false;
    if (!Number.isInteger(amount) || amount <= 0) { AppAlert.alert('Quantidade inválida', 'Informe uma quantidade positiva em ml.'); return false; }
    try {
      await logWater.mutateAsync(amount);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      if (total < goal && total + amount >= goal) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      return true;
    } catch (e) {
      AppAlert.alert('Não foi possível registrar a água.', errorMessage(e));
      return false;
    }
  };

  const chart = (history.data ?? []).slice(-7).map((p) => ({
    label: WEEKDAY_SHORT[new Date(`${p.date.slice(0, 10)}T12:00:00`).getDay()],
    value: p.value / 1000,
  }));

  return (
    <Page
      tab={false}
      topBar={<TopBar back />}
      contentStyle={SCREEN_COLUMN}
      refreshing={daily.isRefetching}
      onRefresh={() => {
        daily.refetch();
        history.refetch();
      }}>
      <LargeTitle title="Hidratação" />
      <Panel>
        <Row style={{ gap: Spacing.five }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Eyebrow text="Hoje" />
            <Row style={{ alignItems: 'baseline', gap: 4 }}>
              <Text font="display" style={{ fontSize: 44, lineHeight: 52, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{formatLiters(total, false)}</Text>
              <Text font="display" muted style={{ fontSize: 20, fontWeight: '500' }}>de {formatLiters(goal)}</Text>
            </Row>
          </View>
          <Ring progress={total / goal}><Droplet size={26} color={Colors.volt} /></Ring>
        </Row>
        <ProgressBar value={percentage} />
        <Text muted style={{ fontSize: 12 }}>{total < goal ? `Mais ${formatLiters(goal - total)} para o seu objetivo de hoje` : 'Você chegou ao seu objetivo de hoje'}</Text>
      </Panel>

      <Row style={{ gap: 10, alignItems: 'stretch' }}>
        <QuickCard icon={GlassWater} title="Copo" caption="200 ml" onPress={logWater.isPending ? undefined : () => { void add(200); }} />
        <QuickCard icon={CupSoda} title="Garrafa" caption="500 ml" onPress={logWater.isPending ? undefined : () => { void add(500); }} />
        <QuickCard icon={Plus} title="Outra" caption="quantidade" onPress={() => setCustomOpen(true)} />
      </Row>

      <Section title="Últimos 7 dias">
        <View>
          {chart.length ? (
            <WeekChart
              data={chart}
              max={Math.max(4, Math.ceil(Math.max(...chart.map((c) => c.value), goal / 1000)))}
              formatTick={(v) => `${formatLiters(v * 1000, false).replace(',0', '')}L`}
              accessibilityLabel="Consumo de água nos últimos 7 dias"
            />
          ) : (
            <Text muted>Sem registros ainda.</Text>
          )}
        </View>
      </Section>

      <Group>
        {total > 0 && (
          <GroupRow icon={Undo2} title="Desfazer último registro" onPress={undo.isPending ? undefined
            : () => undo.mutate(undefined, { onError: (e) => AppAlert.alert('Não foi possível desfazer.', errorMessage(e)) })} />
        )}
        <GroupRow icon={Target} title="Meta diária" value={formatLiters(goal)} onPress={() => setGoalOpen(true)} />
      </Group>

      {goalOpen && <GoalDialog visible goal={goal} onClose={() => setGoalOpen(false)} />}
      {customOpen && <CustomAmountDialog saving={logWater.isPending} onSave={add} onClose={() => setCustomOpen(false)} />}
    </Page>
  );
}

function CustomAmountDialog({ saving, onSave, onClose }: { saving: boolean; onSave: (ml: number) => Promise<boolean>; onClose: () => void }) {
  const [value, setValue] = useState('');
  const save = async () => {
    if (await onSave(decimal(value) ?? 0)) onClose();
  };
  return (
    <Dialog visible onClose={onClose} title="Outra quantidade" description="Quanto você bebeu (em ml)?"
      footer={<Button size="lg" icon={Droplets} title="Adicionar" onPress={save} disabled={!value} loading={saving} />}>
      <Input label="Quantidade (ml)" placeholder="Ex: 350" keyboardType="number-pad" value={value} onChangeText={setValue} autoFocus />
    </Dialog>
  );
}

function GoalDialog({ visible, goal, onClose }: { visible: boolean; goal: number; onClose: () => void }) {
  const setGoal = useSetWaterGoal();
  const [value, setValue] = useState(String(goal));

  const save = async () => {
    const n = decimal(value);
    if (!n || !Number.isInteger(n)) {
      AppAlert.alert('Meta inválida.');
      return;
    }
    try {
      await setGoal.mutateAsync(n);
      onClose();
    } catch (e) {
      AppAlert.alert('Não foi possível salvar o objetivo.', errorMessage(e));
    }
  };

  return (
    <Dialog visible={visible} onClose={onClose} title="Meta diária" description="Qual seu objetivo de consumo de água (em ml)?"
      footer={<Button size="lg" title="Salvar meta" onPress={save} loading={setGoal.isPending} />}>
      <Input label="Meta (ml)" keyboardType="number-pad" value={value} onChangeText={setValue} />
    </Dialog>
  );
}
