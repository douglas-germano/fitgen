import { NativeTabs } from 'expo-router/native-tabs';

import BottomTabs from '@/components/app-tabs-layout';
import { IS_IPAD } from '@/constants/layout';
import { useColors } from '@/providers/theme';

/**
 * iPhone tab bar — kept native on purpose (Liquid Glass), tinted with the Cinematic palette.
 * The iPad moves the native bar to the top, over the page's own bar, so it uses the app's bottom bar instead.
 * Labeled like the Android bar (`app-tabs-layout`); Android and web use their own layout files.
 */
export default IS_IPAD ? BottomTabs : PhoneTabs;

function PhoneTabs() {
  const Colors = useColors();
  return (
    <NativeTabs
      backgroundColor={Colors.surface}
      iconColor={{ default: Colors.inkMuted, selected: Colors.volt }}
      labelStyle={{ default: { color: Colors.inkMuted }, selected: { color: Colors.volt } }}
      tintColor={Colors.volt}>
      <NativeTabs.Trigger disableAutomaticContentInsets name="index" accessibilityLabel="Início">
        <NativeTabs.Trigger.Label>Início</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger disableAutomaticContentInsets name="workouts" accessibilityLabel="Movimento">
        <NativeTabs.Trigger.Label>Movimento</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'figure.mind.and.body', selected: 'figure.mind.and.body' }} md="self_improvement" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger disableAutomaticContentInsets name="social" accessibilityLabel="Comunidade">
        <NativeTabs.Trigger.Label>Comunidade</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="group" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger disableAutomaticContentInsets name="diet" accessibilityLabel="Nutrição">
        <NativeTabs.Trigger.Label>Nutrição</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="fork.knife" md="restaurant" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger disableAutomaticContentInsets name="metrics" accessibilityLabel="Progresso">
        <NativeTabs.Trigger.Label>Progresso</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.xyaxis.line" md="monitoring" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
