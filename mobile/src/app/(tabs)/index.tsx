import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { DashboardOverview, useDayDashboard } from '@/components/dashboard-sections';
import { Avatar, BellButton, Page, QueryError, TopBar } from '@/components/ui';
import { Control, Spacing } from '@/constants/theme';
import { useUnreadNotifications } from '@/hooks/queries';

/** Início: the day summary ("Resumo"), the same layout as the iPhone app. The public feed lives on Comunidade. */
export default function HomeScreen() {
  const day = useDayDashboard();
  const { data: unread } = useUnreadNotifications();

  if (day.error && !day.dashboard.data) return <QueryError title="FitGen" tab error={day.error} onRetry={day.refetch} />;

  return (
    <Page
      tab
      topBar={<TopBar
        title="FitGen"
        leading={<Pressable onPress={() => router.push('/profile')} accessibilityRole="button" accessibilityLabel="Perfil" hitSlop={6}>
          <Avatar name={day.profile.data?.name} uri={day.profile.data?.profile_picture} size={Control.lg} />
        </Pressable>}
        action={<BellButton size="lg" unread={unread?.length ?? 0} />} />}
      refreshing={day.isRefetching}
      onRefresh={day.refetch}
      contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: Spacing.six }}>
      <DashboardOverview d={day} />
    </Page>
  );
}
