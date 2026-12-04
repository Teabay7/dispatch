import { ArrowRight, Bike } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { StatusPill } from '@/components/ui/StatusPill';
import { Text } from '@/components/ui/Text';
import { colors, radius, spacing } from '@/constants/theme';

type CurrentJobCardProps = {
  onOpen: () => void;
};

export function CurrentJobCard({ onOpen }: CurrentJobCardProps) {
  return (
    <Card tone="tint">
      <View style={styles.header}>
        <View style={styles.iconTile}>
          <Icon icon={Bike} size={24} color={colors.onAdire} />
        </View>
        <StatusPill tone="info" label="Current job" />
      </View>
      <View style={styles.text}>
        <Text variant="headline" style={styles.ink}>
          You have a delivery in progress
        </Text>
        <Text style={styles.body}>You won't get new requests until this job is finished.</Text>
      </View>
      <Button title="Open job" icon={ArrowRight} size="rider" onPress={onOpen} />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.adire,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { gap: spacing.s1 },
  ink: { color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, color: colors.ink },
});
