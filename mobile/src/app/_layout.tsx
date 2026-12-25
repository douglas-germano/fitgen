import { useFonts } from 'expo-font';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { AppThemeProvider, useAppTheme } from '@/providers/theme';
import { FontAssets } from '@/constants/theme';
import { EntryCurtain } from '@/components/entry-curtain';
import { QueryError } from '@/components/ui';
import { useProfile } from '@/hooks/queries';
import { FeedbackRoot } from '@/components/feedback';
import { usePushRegistration } from '@/hooks/use-push-registration';
import { AuthProvider, useAuth } from '@/providers/auth';
import { EntryRevealed } from '@/providers/entry';
import { useHealthAutoSync } from '@/hooks/use-health-sync';
import { useLocalDayRefresh } from '@/hooks/use-local-day';
import { usePurchasesIdentity } from '@/hooks/use-purchases';
import { useAnalyticsIdentity, useScreenTracking } from '@/hooks/use-analytics';
import { MonitoredErrorBoundary, reportRequestError, withMonitoring } from '@/lib/analytics';
import { PaywallView } from '@/components/paywall-view';
import { PremiumSheetHost } from '@/components/premium-sheet';
import { stopOutdoorLocation } from '@/lib/outdoor-location';
import { recoverOutdoorDraft } from '@/lib/outdoor-recording';

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 300 });

function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 5 * 60 * 1000, retry: 1 } },
        // Every failed request goes through here once; analytics decides what becomes a Sentry issue.
        queryCache: new QueryCache({ onError: (error, query) => reportRequestError(error, { kind: 'query', key: query.queryKey }) }),
        mutationCache: new MutationCache({ onError: (error, _v, _c, mutation) => reportRequestError(error, { kind: 'mutation', key: mutation.options.mutationKey }) }),
      }),
  );

  useEffect(() => {
    try {
      if (!recoverOutdoorDraft()) return;
    } catch {
      // A blocked storage API must not prevent access to the rest of FitGen.
    }
    void stopOutdoorLocation().catch(() => {});
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AppThemeProvider>
        <AuthProvider>
          <RootNavigator />
          <FeedbackRoot />
        </AuthProvider>
      </AppThemeProvider>
    </QueryClientProvider>
  );
}

export default withMonitoring(RootLayout);

/** A screen that throws while rendering shows Expo Router's "try again" screen and is reported to Sentry. */
export const ErrorBoundary = MonitoredErrorBoundary;

/** Sign-in screens share a black page, so one dissolves into the next. */
const FADE = { animation: 'fade', ...(Platform.OS === 'ios' ? { statusBarStyle: 'light' as const } : null) } as const;

function RootNavigator() {
  const { colors: Colors, scheme, ready: themeReady } = useAppTheme();
  const baseTheme = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: Colors.ink,
      background: Colors.surface,
      card: Colors.surface,
      text: Colors.ink,
      border: Colors.line,
    },
  };

  const { status, entry } = useAuth();
  const signedIn = status === 'signedIn';
  // The curtain covers the sign-in screen, the app takes its place behind it, then it opens.
  const [curtain, setCurtain] = useState<'closing' | 'closed' | 'opening' | 'gone'>('closing');
  if (!signedIn && curtain !== 'closing') setCurtain('closing');
  const revealed = !signedIn || curtain === 'opening' || curtain === 'gone';
  const profile = useProfile(signedIn);
  useHealthAutoSync(signedIn ? profile.data?.id : undefined);
  usePurchasesIdentity(profile.data?.id, signedIn);
  useAnalyticsIdentity(profile.data, signedIn);
  useScreenTracking();
  useLocalDayRefresh();
  const needsOnboarding = signedIn && profile.data?.onboarding_completed === false;
  // The server says the trial/subscription is over (or never started): nothing else is reachable.
  const locked = signedIn && profile.data?.has_access === false;
  const [fontsLoaded, fontError] = useFonts(FontAssets);
  const ready = themeReady && status !== 'loading' && (fontsLoaded || !!fontError);

  // After the curtain, so the permission request does not cut the greeting.
  usePushRegistration(signedIn && curtain === 'gone');

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  // Signing in keeps its screen mounted until the curtain has covered it.
  const covering = signedIn && entry === 'signingIn' && curtain === 'closing';
  const loading = signedIn && profile.isLoading;
  const inside = signedIn && !covering && !!profile.data;
  const failed = signedIn && !covering && !loading && !profile.data;
  const firstName = profile.data?.name?.trim().split(/\s+/)[0];

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <EntryRevealed value={revealed}>
        {failed ? <QueryError title="Seu perfil" error={profile.error} onRetry={profile.refetch} />
          : locked && inside ? <PaywallView gate />
          // Opening the app with a session: nothing to show until the profile says where to go.
          : signedIn && entry === 'restored' && !inside ? <View style={{ flex: 1, backgroundColor: '#000000' }} />
          : <Screens inside={inside} needsOnboarding={needsOnboarding} />}
      </EntryRevealed>
      {signedIn && curtain !== 'gone' && (
        <EntryCurtain
          signingIn={entry === 'signingIn'}
          greeting={entry === 'signingIn' && firstName ? (needsOnboarding ? `Boas-vindas, ${firstName}` : `Olá, ${firstName}`) : undefined}
          settled={curtain !== 'closing' && (inside || failed)}
          onCovered={() => setCurtain('closed')}
          onReveal={() => setCurtain('opening')}
          onDone={() => setCurtain('gone')}
        />
      )}
    </ThemeProvider>
  );
}

function Screens({ inside, needsOnboarding }: { inside: boolean; needsOnboarding: boolean }) {
  const { colors: Colors, scheme } = useAppTheme();
  // The iPhone takes the status bar color from the stack's screens (a photo page sets its own, see Page).
  const statusBar = Platform.OS === 'ios' ? { statusBarStyle: scheme === 'dark' ? 'light' : 'dark' } as const : null;
  return (
    <>
      {/* Every screen draws its own TopBar. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.surface }, ...statusBar }}>
        <Stack.Protected guard={inside} redirectTo="/welcome">
          <Stack.Protected guard={!needsOnboarding} redirectTo="/onboarding">
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="community" />
          <Stack.Screen name="hydration" />
          <Stack.Screen name="pausa/[id]" />
          <Stack.Screen name="coach" />
          <Stack.Screen name="workout/[id]/index" />
          <Stack.Screen name="workout/history" />
          <Stack.Screen name="workout/session/[id]" />
          <Stack.Screen name="outdoor/index" />
          <Stack.Screen name="outdoor/[id]" />
          <Stack.Screen name="outdoor/history" />
          <Stack.Screen name="exercises/index" />
          <Stack.Screen name="exercises/[id]" />
          <Stack.Screen name="workout/[id]/play/[dayId]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="diet-plan" />
          <Stack.Screen name="progress-photos" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="otto-notifications" />
          <Stack.Screen name="achievements" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="referrals" />
          <Stack.Screen name="profile-edit" />
          <Stack.Screen name="diet-preferences" />
          <Stack.Screen name="shopping-list" />
          <Stack.Screen name="nutrition-history" />
          <Stack.Screen name="privacy" />
          <Stack.Screen name="about" />
          <Stack.Screen name="delete-account" />
          <Stack.Screen name="paywall" />
          </Stack.Protected>
          <Stack.Screen name="onboarding" options={{ gestureEnabled: !needsOnboarding }} />
        </Stack.Protected>

        <Stack.Protected guard={!inside} redirectTo="/">
          <Stack.Screen name="welcome" options={FADE} />
          <Stack.Screen name="login" options={FADE} />
          <Stack.Screen name="forgot-password" options={FADE} />
          <Stack.Screen name="register" options={FADE} />
          <Stack.Screen name="reset-password" options={FADE} />
        </Stack.Protected>
      </Stack>
      {inside && <PremiumSheetHost />}
    </>
  );
}
