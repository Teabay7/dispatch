import { router, usePathname } from 'expo-router';
import { Bike, ChevronRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/ui/Icon';
import { Text } from '@/components/ui/Text';
import { colors, onDeep, radius, shadow, spacing, type } from '@/constants/theme';
import { formatNaira } from '@/lib/commission';
import { distanceFromYou, formatCountdown, offerSecondsLeft } from '@/lib/dispatch';
import { useHomeData } from '@/lib/homeData';
import { useMode } from '@/lib/mode';
import { HOME_PATH, shouldShowOfferBanner } from '@/lib/offerBanner';

type OfferBannerProps = {
  /** Signed in and onboarded. */
  signedIn: boolean;
};

/**
 * An incoming offer while the rider is anywhere but Rider Home (for example
 * ordering in Customer mode). Tapping it switches to Rider mode and opens Home,
 * where the offer card accepts or declines. It shows only what the card shows
 * before accepting: price, area and distance, never an address.
 */
export function OfferBanner({ signedIn }: OfferBannerProps) {
  const { myOffer } = useHomeData();
  const { mode, setMode } = useMode();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const offer = myOffer.offer;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!offer) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [offer]);

  const secondsLeft = offer ? offerSecondsLeft(offer.seconds_left, myOffer.fetchedAt, now) : 0;
  if (!offer || !shouldShowOfferBanner({ signedIn, hasOffer: true, secondsLeft, mode, pathname })) return null;

  function openOffer() {
    setMode('rider');
    // Back to the tabs from any pushed screen, then to the Home tab.
    if (router.canDismiss()) router.dismissAll();
    router.navigate(HOME_PATH);
  }

  const countdown = formatCountdown(secondsLeft);
  const price = formatNaira(offer.price_kobo);
  const where = `Pickup in ${offer.area_name}, ${distanceFromYou(offer.distance_to_pickup_m, offer.direction)}`;

  return (
    <View pointerEvents="box-none" style={[styles.overlay, { top: insets.top + spacing.s2 }]}>
      <Pressable
        onPress={openOffer}
        accessibilityRole="button"
        accessibilityLabel={`New delivery request, ${price}. ${where}. ${countdown} left.`}
        accessibilityHint="Opens Rider Home to accept or decline"
        style={({ pressed }) => [styles.banner, pressed ? styles.pressed : null]}
      >
        <Icon icon={Bike} size={24} color={onDeep.text} />
        <View style={styles.text}>
          <View style={styles.topRow}>
            <Text style={styles.eyebrow}>New delivery request</Text>
            <Text style={[styles.countdown, secondsLeft <= 10 ? styles.urgent : null]}>{countdown}</Text>
          </View>
          <Text style={styles.price}>{price}</Text>
          <Text style={styles.where} numberOfLines={1}>
            {where}
          </Text>
        </View>
        <Icon icon={ChevronRight} size={20} color={onDeep.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: spacing.s4, right: spacing.s4 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s3,
    minHeight: 56,
    paddingVertical: spacing.s3,
    paddingHorizontal: spacing.s4,
    borderRadius: radius.lg,
    backgroundColor: colors.adireDeep,
    ...shadow.sheet,
  },
  pressed: { opacity: 0.9 },
  text: { flex: 1, gap: 2 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.s2 },
  eyebrow: { ...type.label, color: onDeep.textMuted },
  countdown: { ...type.code, color: onDeep.text },
  urgent: { color: onDeep.dash },
  price: { ...type.headline, color: onDeep.text },
  where: { ...type.caption, color: onDeep.textMuted },
});
