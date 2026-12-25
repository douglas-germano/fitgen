import { Check } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { BENEFITS, openSiteCheckout, PlanOptions, PurchaseFinePrint, SITE_CHECKOUT, subscribeTitle, usePurchaseFlow } from '@/components/paywall-view';
import { Button, Dialog, type DialogHandle, Row, Text } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { track } from '@/lib/analytics';
import { AppAlert } from '@/lib/feedback';
import { closePremiumSheet, type PremiumFeature, usePremiumSheetState } from '@/lib/premium-sheet';
import { purchasesEnabled } from '@/lib/purchases';
import { useColors } from '@/providers/theme';

const COPY: Record<PremiumFeature | 'default', { title: string; headline: string; description: string }> = {
  coach: {
    title: 'Otto, seu coach',
    headline: 'Alguém que conhece a sua rotina',
    description: 'Converse com o Otto a qualquer hora: ele troca exercícios, ajusta a alimentação e o movimento com base no seu histórico.',
  },
  diet_plan: {
    title: 'Plano alimentar',
    headline: 'Uma semana de comida boa, já pensada',
    description: 'Refeições da semana no equilíbrio certo para você, com receitas e lista de compras.',
  },
  meal_estimate: {
    title: 'Refeição pela foto',
    headline: 'Fotografe o prato, o resto é com a gente',
    description: 'O FitGen estima energia e nutrientes pela foto ou pela descrição. Registrar à mão continua grátis.',
  },
  workout_plan: {
    title: 'Novo plano',
    headline: 'Um plano novo a cada fase sua',
    description: 'O Otto monta novos planos para o seu nível, objetivo e equipamentos.',
  },
  exercise_history: {
    title: 'Histórico do exercício',
    headline: 'Acompanhe sua evolução neste exercício',
    description: 'Reveja as séries, cargas e repetições que você registrou nos treinos anteriores.',
  },
  pro_club: {
    title: 'Clube FitGen Premium',
    headline: 'Uma comunidade para caminhar junto',
    description: 'O clube de quem assina: desafios, novidades em primeira mão e gente que cuida do corpo e da cabeça como você.',
  },
  default: {
    title: 'FitGen Premium',
    headline: 'O FitGen inteiro, feito para você',
    description: 'Registrar movimento, refeições, água e medidas é grátis. O Premium traz o Otto, os planos personalizados e a refeição pela foto.',
  },
};

/** The purchase card itself. Mounted only while open so each opening loads fresh offers. */
function PremiumSheet({ feature }: { feature: PremiumFeature | null }) {
  const Colors = useColors();
  const sheet = useRef<DialogHandle>(null);
  const copy = COPY[feature ?? 'default'];
  // Closing a sheet clears alerts shown inside it: confirm the purchase after it is gone.
  const unlockedTitle = useRef<string | null>(null);
  const flow = usePurchaseFlow({
    source: `sheet:${feature ?? 'default'}`,
    onUnlocked: (title) => {
      unlockedTitle.current = title;
      sheet.current?.dismiss();
    },
  });
  const onClose = () => {
    closePremiumSheet();
    const title = unlockedTitle.current;
    if (title) setTimeout(() => AppAlert.alert(title, 'O FitGen Premium está ativo. Aproveite!'), 0);
  };
  useEffect(() => { track('paywall_viewed', { gate: false, sheet: true, feature }); }, [feature]);

  const canBuy = purchasesEnabled && !!flow.packages?.length && !flow.active;
  const footer = SITE_CHECKOUT && !flow.active ? (
    <Button size="lg" title="Começar 7 dias grátis" onPress={openSiteCheckout} />
  ) : canBuy ? (
    <Button
      size="lg"
      title={subscribeTitle(flow)}
      loading={flow.busy === 'buy' || flow.busy === 'confirm'}
      disabled={!flow.selected || flow.busy !== null}
      onPress={flow.subscribe}
    />
  ) : (
    <Button size="lg" variant="soft" title="Agora não" onPress={() => sheet.current?.dismiss()} />
  );

  return (
    <Dialog ref={sheet} sheetSize="registration" visible onClose={onClose} title={copy.title} footer={footer}>
      <View style={{ gap: Spacing.four }}>
        <View style={{ gap: Spacing.two }}>
          <Text variant="titleLg">{copy.headline}</Text>
          <Text muted>{copy.description}</Text>
        </View>

        <View style={{ gap: Spacing.two }}>
          {BENEFITS.map((benefit) => (
            <Row key={benefit} style={{ alignItems: 'flex-start' }}>
              <Check size={18} strokeWidth={1.4} color={Colors.voltInk} />
              <Text style={{ flex: 1 }}>{benefit}</Text>
            </Row>
          ))}
        </View>

        {SITE_CHECKOUT ? (
          <Text muted>A assinatura abre no site do FitGen e vale para esta mesma conta.</Text>
        ) : !purchasesEnabled ? (
          <Text muted>As assinaturas ainda não estão disponíveis neste aplicativo.</Text>
        ) : flow.active ? (
          <Text muted>Sua assinatura está ativa. Se algo ainda estiver bloqueado, toque em “Restaurar compras”.</Text>
        ) : (
          <PlanOptions flow={flow} />
        )}

        <PurchaseFinePrint flow={flow} />
      </View>
    </Dialog>
  );
}

/** Rendered once in the root layout; `openPremiumSheet(feature)` shows it. */
export function PremiumSheetHost() {
  const { open, feature } = usePremiumSheetState();
  return open ? <PremiumSheet feature={feature} /> : null;
}
