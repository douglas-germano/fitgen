import { router } from 'expo-router';

import { DashboardOverview, useDayDashboard } from '@/components/dashboard-sections';
import { Avatar, BellButton, HeaderButton, Page, QueryError, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useUnreadNotifications } from '@/hooks/queries';

/** Início: the day summary ("Resumo"), the same layout as the iPhone app. The public feed lives on Comunidade. */
export default function HomeScreen() {
  const day = useDayDashboard();
  const { data: unread } = useUnreadNotifications();

  if (day.error && !day.dashboard.data) return <QueryError title="FitGen" tab error={day.error} onRetry={day.refetch} />;

  return (
    <Page
      tab
      clearBar
      topBar={<TopBar
        title="FitGen"
        showTitle={false}
        leading={<HeaderButton label="Perfil" onPress={() => router.push('/profile')}>
          <Avatar name={day.profile.data?.name} uri={day.profile.data?.profile_picture} size={36} />
        </HeaderButton>}
        action={<BellButton unread={unread?.length ?? 0} />} />}
      refreshing={day.isRefetching}
      onRefresh={day.refetch}
      contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: Spacing.six }}>
      <DashboardOverview d={day} />
    </Page>
  );
}
