import { Radio, ShieldCheck } from 'lucide-react-native';
import { ActivityIndicator, StyleSheet, Switch, View } from 'react-native';

import { Button } from '@/components/Button';
import { Banner } from '@/components/ui/Banner';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { colors, radius, spacing } from '@/constants/theme';
import {
  locationAccessMessage,
  type AccessAction,
  type BatteryAdvice,
  type LocationAccess,
  type TrackingMode,
} from '@/lib/riderOnline';
import type { OnlinePhase } from '@/lib/useRiderOnline';
import { Text } from '@/components/ui/Text';

type OnlineCardProps = {
  phase: OnlinePhase;
  access: Exclude<LocationAccess, 'ready'> | null;
  error: string | null;
  lastSentAt: number | null;
  sendFailing: boolean;
  noFix: boolean;
  onToggle: (online: boolean) => void;
  onFixAccess: (action: AccessAction) => void;
  /** How location is being shared while online. */
  mode: TrackingMode | null;
  /** Online, foreground only, although this build can share in the background. */
  backgroundOff: boolean;
  onShareInBackground: () => void;
  onShowDisclosure: () => void;
  battery: BatteryAdvice | null;
  onOpenBatterySettings: () => void;
};

export function OnlineCard({
  phase,
  access,
  error,
  lastSentAt,
  sendFailing,
  noFix,
  onToggle,
  onFixAccess,
  mode,
  backgroundOff,
  onShareInBackground,
  onShowDisclosure,
  battery,
  onOpenBatterySettings,
}: OnlineCardProps) {
  const online = phase === 'online';
  const busy = phase === 'loading' || phase === 'going_online' || phase === 'going_offline';
  const accessHelp = access ? locationAccessMessage(access) : null;

  return (
    <Card style={online ? styles.onlineCard : undefined}>
      <View style={styles.row}>
        <View style={[styles.dot, online ? styles.dotOnline : styles.dotOffline]} />
        <View style={styles.titleBlock}>
          <Text variant="label" style={styles.muted}>
            Rider status
          </Text>
          <Text variant="title2" style={styles.ink}>
            {online ? 'You are online' : 'You are offline'}
          </Text>
        </View>
        {busy ? (
          <ActivityIndicator color={colors.adire} />
        ) : (
          <Switch
            value={online}
            onValueChange={onToggle}
            accessibilityLabel={online ? 'Go offline' : 'Go online'}
            trackColor={{ true: colors.success, false: colors.lineStrong }}
            thumbColor={colors.surface}
            style={styles.switch}
          />
        )}
      </View>

      {online ? (
        <>
          <View style={styles.sentLine}>
            <Icon icon={Radio} size={16} color={colors.success} />
            <Text style={styles.sentText}>
              {lastSentAt ? `Sharing your location · last sent ${formatTime(lastSentAt)}` : 'Sharing your location…'}
            </Text>
          </View>
          {mode === 'background' ? (
            <Text style={styles.caption}>
              Sharing continues with your screen off or the app in the background. A Dispatch notification stays on your
              phone while you are online, and new requests arrive as notifications.
            </Text>
          ) : (
            // Foreground only: this notice must stay visible (docs/rider-online-location.md).
            <Banner
              tone="warn"
              title="Keep Dispatch open while you are online"
              message="Right now Dispatch shares your location only while the app is open on your screen. If you close it, lock your phone or switch apps, Dispatch stops sharing your location and sets you offline after a few minutes."
            >
              {backgroundOff ? (
                <Button title="Share in background" variant="secondary" onPress={onShareInBackground} />
              ) : null}
            </Banner>
          )}
          {battery ? (
            <Banner tone="warn" title={battery.message}>
              {battery.tips.length > 0 ? (
                <View style={styles.tips}>
                  {battery.tips.map((tip) => (
                    <Text key={tip} style={styles.tip}>
                      • {tip}
                    </Text>
                  ))}
                </View>
              ) : null}
              <Button title="Open battery settings" variant="secondary" onPress={onOpenBatterySettings} />
            </Banner>
          ) : null}
        </>
      ) : (
        <Text style={styles.body}>
          Go online to receive deliveries. Dispatch shares your location only while you are online, and only with
          Dispatch.
        </Text>
      )}

      {online && sendFailing ? (
        <Banner tone="warn" title="No connection. We will keep trying; you may be set offline if it lasts." />
      ) : null}
      {online && noFix && !sendFailing ? (
        <Banner
          tone="warn"
          title="We cannot get your location. Check that location is on, or you will be set offline in a few minutes."
        />
      ) : null}

      {accessHelp ? (
        <Banner tone="danger" title={accessHelp.message}>
          <Button title={accessHelp.actionLabel} variant="secondary" onPress={() => onFixAccess(accessHelp.action)} />
        </Banner>
      ) : null}
      {error ? <Banner tone="danger" title={error} /> : null}
      <Button title="What location we share, and when" variant="ghost" icon={ShieldCheck} onPress={onShowDisclosure} />
    </Card>
  );
}

function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' });
}

const styles = StyleSheet.create({
  onlineCard: { borderWidth: 2, borderColor: colors.success },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.s3 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  dotOnline: { backgroundColor: colors.success },
  dotOffline: { backgroundColor: colors.lineStrong },
  titleBlock: { flex: 1, gap: 2 },
  switch: { transform: [{ scale: 1.2 }] },
  ink: { color: colors.ink },
  muted: { color: colors.inkMuted },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
  caption: { fontSize: 13, lineHeight: 18, color: colors.inkMuted },
  sentLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s2,
    alignSelf: 'flex-start',
    backgroundColor: colors.successTint,
    borderRadius: radius.full,
    paddingHorizontal: spacing.s3,
    paddingVertical: spacing.s1,
  },
  sentText: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.success },
  tips: { gap: spacing.s1 },
  tip: { fontSize: 14, lineHeight: 20, color: colors.ink },
});
