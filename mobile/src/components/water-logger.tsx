import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { CupSoda, GlassWater, SquarePen } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { StartTile } from '@/components/meal-logger';
import { Button, Dialog, Input, Row, Text, type DialogHandle } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useHydration, useLogWater } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { formatLiters } from '@/lib/workout';
import { useColors } from '@/providers/theme';

/**
 * "Registrar água": the same kind of sheet as "Registrar refeição". How much today against the goal,
 * then three big tiles: a glass, a bottle, or another amount typed in.
 */
export function WaterLogger({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const Colors = useColors();
  const sheet = useRef<DialogHandle>(null);
  const water = useHydration();
  const log = useLogWater();
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');

  const total = water.data?.total_intake_ml ?? 0;
  const goal = water.data?.daily_goal_ml ?? 2000;
  const progress = Math.max(0, Math.min(1, total / goal));

  const add = (ml: number) => {
    if (log.isPending) return;
    if (!Number.isInteger(ml) || ml <= 0 || ml > 3000) { setError('Informe uma quantidade entre 1 e 3.000 ml.'); return; }
    setError('');
    log.mutate(ml, {
      onSuccess: () => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        sheet.current?.dismiss();
      },
      onError: (e) => setError(errorMessage(e)),
    });
  };

  return (
    <Dialog ref={sheet} visible={visible} onClose={onClose} title={custom ? 'Outra quantidade' : 'Registrar água'}
      onBack={custom && !log.isPending ? () => { setCustom(false); setError(''); } : undefined}
      footer={custom ? <Button size="lg" title={log.isPending ? 'Salvando…' : 'Registrar'} loading={log.isPending} disabled={!amount.trim()}
        onPress={() => add(Math.round(Number(amount.replace(',', '.'))))} /> : undefined}>
      {/* Today, in light type, with a thin line toward the goal. */}
      <View style={{ gap: Spacing.three }}>
        <Row style={{ alignItems: 'baseline', gap: 6 }}>
          <Text style={{ fontSize: 40, lineHeight: 48, fontWeight: '300', letterSpacing: -1, fontVariant: ['tabular-nums'] }}>{formatLiters(total, false)}</Text>
          <Text muted style={{ fontSize: 15 }}>de {formatLiters(goal)} hoje</Text>
        </Row>
        <View style={{ height: 2, backgroundColor: Colors.line }}>
          <View style={{ height: 2, width: `${Math.round(progress * 100)}%`, backgroundColor: Colors.volt }} />
        </View>
      </View>

      {custom ? (
        <Input label="Quantidade em ml" value={amount} onChangeText={(v) => { setAmount(v.replace(/[^\d]/g, '')); setError(''); }}
          keyboardType="number-pad" placeholder="Ex: 400" autoFocus maxLength={4} returnKeyType="done"
          onSubmitEditing={() => add(Math.round(Number(amount)))} />
      ) : (
        <>
          <Row style={{ gap: Spacing.three }}>
            <StartTile icon={GlassWater} label="Copo" caption="250 ml" onPress={() => add(250)} disabled={log.isPending} />
            <StartTile icon={CupSoda} label="Garrafa" caption="500 ml" onPress={() => add(500)} disabled={log.isPending} />
            <StartTile icon={SquarePen} label="Outra" caption="quantidade" onPress={() => setCustom(true)} disabled={log.isPending} />
          </Row>
          <Pressable accessibilityRole="button" onPress={() => { sheet.current?.dismiss(); setTimeout(() => router.push('/hydration'), 300); }}
            style={{ alignSelf: 'center', minHeight: 36, justifyContent: 'center' }}>
            <Text muted style={{ fontSize: 14 }}>Ver hidratação e objetivo</Text>
          </Pressable>
        </>
      )}
      {log.isPending && !custom ? <Text muted style={{ fontSize: 13, textAlign: 'center' }}>Salvando…</Text> : null}
      {!!error && <Text color={Colors.danger} style={{ fontSize: 13 }}>{error}</Text>}
    </Dialog>
  );
}
