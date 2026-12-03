import { Tabs } from 'expo-router';
import { Bike, House, Package, UserRound, Wallet, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Dash } from '@/components/ui/Dash';
import { Icon } from '@/components/ui/Icon';
import { colors, fonts, type } from '@/constants/theme';
import { HomeDataProvider } from '@/lib/homeData';
import { ModeProvider, useMode } from '@/lib/mode';

/** Signed-in shell. The providers sit above the tabs so rider sharing and offers survive tab changes. */
export default function TabsLayout() {
  return (
    <ModeProvider>
      <HomeDataProvider>
        <ModeTabs />
      </HomeDataProvider>
    </ModeProvider>
  );
}

function tabIcon(glyph: LucideIcon) {
  // The active tab carries the brand dash under its icon.
  function TabIcon({ focused }: { focused: boolean }) {
    const color = focused ? colors.adire : colors.inkMuted;
    return (
      <View style={styles.iconBox}>
        <Icon icon={glyph} size={24} color={color} />
        {focused ? <Dash color={colors.adire} width={14} height={3} /> : <View style={styles.dashSpace} />}
      </View>
    );
  }
  return TabIcon;
}

// Customer: Home · Orders · Account. Rider: Home · Jobs · Money · Account.
function ModeTabs() {
  const { mode } = useMode();
  const rider = mode === 'rider';

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.adire,
        tabBarInactiveTintColor: colors.inkMuted,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
        tabBarIconStyle: styles.tabIconSlot,
        headerStyle: styles.header,
        headerShadowVisible: false,
        headerTitleStyle: styles.headerTitle,
        headerTintColor: colors.ink,
        sceneStyle: { backgroundColor: colors.ground },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', headerShown: false, tabBarIcon: tabIcon(House) }} />
      <Tabs.Screen
        name="orders"
        options={{ title: 'Orders', headerTitle: 'Your orders', href: rider ? null : undefined, tabBarIcon: tabIcon(Package) }}
      />
      <Tabs.Screen
        name="jobs"
        options={{ title: 'Jobs', headerTitle: 'Your jobs', href: rider ? undefined : null, tabBarIcon: tabIcon(Bike) }}
      />
      <Tabs.Screen
        name="money"
        options={{ title: 'Money', href: rider ? undefined : null, tabBarIcon: tabIcon(Wallet) }}
      />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: tabIcon(UserRound) }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 64, paddingTop: 6 },
  tabLabel: { fontFamily: fonts.bold, fontSize: 12 },
  tabIconSlot: { height: 32 },
  iconBox: { alignItems: 'center', gap: 3 },
  dashSpace: { height: 3 },
  header: { backgroundColor: colors.ground },
  headerTitle: { ...type.title2, color: colors.ink },
});
