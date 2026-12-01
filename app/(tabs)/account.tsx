import { Bike, LogOut, Package, Phone, UserRound } from 'lucide-react-native';
import { StyleSheet } from 'react-native';

import { Screen } from '@/components/Screen';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { StatusPill } from '@/components/ui/StatusPill';
import { Text } from '@/components/ui/Text';
import { colors } from '@/constants/theme';
import { useHomeData } from '@/lib/homeData';
import { useMode } from '@/lib/mode';
import { formatNigerianPhone } from '@/lib/phone';
import { useSession } from '@/lib/session';
import type { AppRole } from '@/types';

const ROLE_LABELS: Record<AppRole, string> = {
  customer: 'Customer',
  rider: 'Rider',
  admin: 'Admin',
};

const ROLE_ICONS = { customer: Package, rider: Bike, admin: UserRound } as const;

/** Account tab: who you are, your roles and their status, becoming a rider, signing out. */
export default function AccountTab() {
  const { profile, roles } = useSession();
  const { setMode } = useMode();
  const home = useHomeData();

  async function becomeRider() {
    if (await home.becomeRider()) setMode('rider');
  }

  return (
    <Screen inTabs>
      <Card>
        <ListRow icon={UserRound} title={profile?.full_name ?? ''} subtitle="Name" />
        {profile?.phone ? (
          <ListRow icon={Phone} title={formatNigerianPhone(profile.phone)} subtitle="Phone number" divider={false} />
        ) : null}
      </Card>

      <SectionHeader title="Your roles" />
      <Card>
        {roles.map((r, i) => (
          <ListRow
            key={r.role}
            icon={ROLE_ICONS[r.role]}
            title={ROLE_LABELS[r.role]}
            divider={i < roles.length - 1}
            trailing={
              r.status === 'suspended' ? (
                <StatusPill tone="danger" label="Suspended" />
              ) : (
                <StatusPill tone="success" label="Active" />
              )
            }
          />
        ))}
      </Card>

      {!home.riderRole ? (
        <Button title="Become a rider" variant="secondary" icon={Bike} onPress={becomeRider} loading={home.addingRider} />
      ) : null}
      {home.error ? <Text style={styles.errorText}>{home.error}</Text> : null}

      <Button title="Sign out" variant="ghost" icon={LogOut} onPress={home.signOut} loading={home.signingOut} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  errorText: { fontSize: 14, color: colors.danger },
});
