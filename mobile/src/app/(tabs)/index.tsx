import { router } from 'expo-router';
import { useWindowDimensions, View } from 'react-native';

import { BUBBLE_CLEARANCE, OttoBubble } from '@/components/action-menu';

import { useDayDashboard } from '@/components/dashboard-sections';
import { HomeBody, HomeHero } from '@/components/home-editorial';
import { Avatar, BellButton, HeaderBrand, HeaderButton, Page, QueryError, TopBar } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useUnreadNotifications } from '@/hooks/queries';

/** Início: today's workout as a full-bleed photo with one action, then the day in light type. The public feed lives on Comunidade. */
export default function HomeScreen() {
  const day = useDayDashboard();
  const { data: unread } = useUnreadNotifications();
  // The photo leaves a glimpse of the next block, so the page reads as scrollable.
  const heroHeight = Math.round(Math.min(640, useWindowDimensions().height * 0.7));

  if (day.error && !day.dashboard.data) return <QueryError title="FitGen" tab error={day.error} onRetry={day.refetch} />;

  return (
    <View style={{ flex: 1 }}>
    <Page
      tab
      spread
      hero={<HomeHero d={day} height={heroHeight} />}
      topBar={<TopBar
        center={<HeaderBrand />}
        leading={<HeaderButton label="Perfil" onPress={() => router.push('/profile')}>
          <Avatar name={day.profile.data?.name} uri={day.profile.data?.profile_picture} size={36} />
        </HeaderButton>}
        action={<BellButton unread={unread?.length ?? 0} />} />}
      refreshing={day.isRefetching}
      onRefresh={day.refetch}
      contentStyle={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: 48, paddingTop: Spacing.two, paddingBottom: BUBBLE_CLEARANCE }}>
      <HomeBody d={day} />
    </Page>
    <OttoBubble />
    </View>
  );
}
