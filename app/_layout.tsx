import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque';
import { Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import 'react-native-reanimated';

// Defines the background location task when the app (or its background service) starts.
import '@/lib/backgroundLocation';

import { Button } from '@/components/Button';
import { OfferBanner } from '@/components/OfferBanner';
import { Text } from '@/components/ui/Text';
import { colors, spacing, type } from '@/constants/theme';
import { HomeDataProvider } from '@/lib/homeData';
import { ModeProvider } from '@/lib/mode';
import { SessionProvider, useSession } from '@/lib/session';
import { signOutAndStopNotifications } from '@/lib/pushDevice';
import { usePushNotifications } from '@/lib/usePushNotifications';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    // The brand faces: Bricolage Grotesque for display, Manrope for everything else.
    // Bundled with the app, so they work offline after install.
    BricolageGrotesque_700Bold,
    Manrope_500Medium,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  if (!loaded) {
    return null;
  }

  return (
    <SessionProvider>
      <RootNavigator />
    </SessionProvider>
  );
}

function RootNavigator() {
  const { loading, session, isOnboarded, error, refresh } = useSession();
  const signedIn = !!session;
  usePushNotifications(session?.user.id ?? null, !loading && signedIn && isOnboarded && !error);

  useEffect(() => {
    if (!loading) SplashScreen.hideAsync();
  }, [loading]);

  if (loading) {
    return null; // Splash screen stays visible.
  }

  if (signedIn && error) {
    return <AccountLoadError message={error} onRetry={refresh} />;
  }

  // Routes are only reachable when their guard is true; otherwise the user is
  // sent to the right starting screen for where they are in sign-up.
  const start = !signedIn ? '/sign-in' : !isOnboarded ? '/onboarding' : '/';

  // The providers sit around the whole stack: rider sharing and offers keep
  // running on every screen, and the offer banner floats over all of them.
  return (
    <ModeProvider>
      <HomeDataProvider>
        <View style={styles.fill}>
          <Stack screenOptions={stackOptions}>
            <Stack.Protected guard={!signedIn} redirectTo={start}>
              <Stack.Screen name="sign-in" options={{ title: 'Sign in', headerShown: false }} />
              <Stack.Screen name="verify" options={{ title: 'Enter code', headerShown: false }} />
            </Stack.Protected>

            <Stack.Protected guard={signedIn && !isOnboarded} redirectTo={start}>
              <Stack.Screen name="onboarding" options={{ title: 'About you', headerShown: false }} />
            </Stack.Protected>

            <Stack.Protected guard={signedIn && isOnboarded} redirectTo={start}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
            </Stack.Protected>

            <Stack.Protected guard={signedIn} redirectTo={start}>
              <Stack.Screen name="rider-kyc" options={{ title: 'Rider verification' }} />
              <Stack.Screen name="rider-bank" options={{ title: 'Bank account' }} />
              <Stack.Screen name="order/new" options={{ title: 'New delivery' }} />
              <Stack.Screen name="order/[id]" options={{ title: 'Your delivery' }} />
              <Stack.Screen name="job/[id]" options={{ title: 'Your job' }} />
              <Stack.Screen name="history" options={{ title: 'History' }} />
            </Stack.Protected>
          </Stack>
          <OfferBanner signedIn={signedIn && isOnboarded} />
        </View>
      </HomeDataProvider>
    </ModeProvider>
  );
}

function AccountLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.errorContainer}>
      <Text style={styles.errorText}>{message}</Text>
      <Button title="Try again" onPress={onRetry} />
      <Button title="Sign out" variant="secondary" onPress={signOutAndStopNotifications} />
    </View>
  );
}

// Pushed screens (order, job, forms): ground header, display-face title, no hairline.
const stackOptions = {
  headerStyle: { backgroundColor: colors.ground },
  headerShadowVisible: false,
  headerTintColor: colors.ink,
  headerTitleStyle: { fontFamily: type.title2.fontFamily, fontSize: 20, color: colors.ink },
  contentStyle: { backgroundColor: colors.ground },
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.background,
  },
  errorText: { fontSize: 16, color: colors.text, textAlign: 'center' },
});
