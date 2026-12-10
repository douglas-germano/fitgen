import { NativeTabs } from 'expo-router/native-tabs';

import { useColors } from '@/providers/theme';

/**
 * iPhone tab bar — kept native on purpose (Liquid Glass), tinted with the Cinematic palette.
 * Labeled like the Android bar (`app-tabs-layout`); Android and web use their own layout files.
 */
export default function TabsLayout() {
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

      <NativeTabs.Trigger disableAutomaticContentInsets name="workouts" accessibilityLabel="Treino">
        <NativeTabs.Trigger.Label>Treino</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'dumbbell', selected: 'dumbbell.fill' }} md="fitness_center" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger disableAutomaticContentInsets name="social" accessibilityLabel="Comunidade">
        <NativeTabs.Trigger.Label>Comunidade</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="group" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger disableAutomaticContentInsets name="diet" accessibilityLabel="Dieta">
        <NativeTabs.Trigger.Label>Dieta</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="fork.knife" md="restaurant" />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger disableAutomaticContentInsets name="metrics" accessibilityLabel="Progresso">
        <NativeTabs.Trigger.Label>Progresso</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.xyaxis.line" md="monitoring" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
