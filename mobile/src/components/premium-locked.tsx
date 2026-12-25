import { Check, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';

import type { CoverName } from '@/components/cinematic';
import { PhotoHero } from '@/components/editorial';
import { openSiteCheckout, SITE_CHECKOUT } from '@/components/paywall-view';
import { Button, Page, Row, Text, TopBar } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { openPremiumSheet, type PremiumFeature } from '@/lib/premium-sheet';
import { purchasesEnabled } from '@/lib/purchases';
import { useColors } from '@/providers/theme';

/** Full-screen state for a Premium-only screen: a photo with the promise, what it does and the way in. */
export function PremiumLocked({ feature, title, headline, description, perks, cover = 'casa' }: {
  feature: PremiumFeature;
  title: string;
  headline: string;
  description: string;
  perks: string[];
  cover?: CoverName;
  /** Older callers still send a glyph; the photo took its place. */
  icon?: LucideIcon;
}) {
  const Colors = useColors();
  return (
    <Page topBar={<TopBar back />} contentStyle={{ gap: Spacing.six }}
      hero={<PhotoHero height={440} cover={cover} radius={Radius.lg} over={title} title={headline} />}>
      <Text color={Colors.inkBody} style={{ fontSize: 16, lineHeight: 24 }}>{description}</Text>
      <View style={{ gap: Spacing.four }}>
        {perks.map((perk) => (
          <Row key={perk} style={{ alignItems: 'flex-start', gap: Spacing.three }}>
            <Check size={20} strokeWidth={1.4} color={Colors.ink} />
            <Text style={{ flex: 1 }}>{perk}</Text>
          </Row>
        ))}
      </View>
      <View style={{ gap: Spacing.three }}>
        {/* Without a store on this device there is nothing to start, so the button only explains. */}
        <Button size="lg" title={SITE_CHECKOUT || purchasesEnabled ? 'Começar 7 dias grátis' : 'Conhecer o Premium'} onPress={SITE_CHECKOUT ? openSiteCheckout : () => openPremiumSheet(feature)} />
        <Text variant="caption" style={{ textAlign: 'center' }}>Registrar treinos, sessões, refeições, água e medidas continua grátis.</Text>
      </View>
    </Page>
  );
}
