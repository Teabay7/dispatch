import * as Location from 'expo-location';
import { Redirect, router } from 'expo-router';
import { Package, Phone, Tag, UserRound } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { OrderBlockBanner } from '@/components/OrderBlockBanner';
import { PaymentNotice } from '@/components/PaymentNotice';
import { PlaceSearchField } from '@/components/PlaceSearchField';
import { QuoteCard } from '@/components/QuoteCard';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { Banner } from '@/components/ui/Banner';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { brand } from '@/constants/brand';
import { colors, spacing } from '@/constants/theme';
import {
  hasErrors,
  isQuoteExpired,
  newSessionToken,
  quoteMinutesLeft,
  validateOrderForm,
  validatePlaces,
  type OrderFormErrors,
  type OrderFormValues,
  type PlaceChoice,
} from '@/lib/orders';
import { offerNotifications } from '@/lib/pushDevice';
import { createOrderFromQuote, requestQuote, type Quote } from '@/lib/ordersApi';
import { normalizeNigerianPhone } from '@/lib/phone';
import { useSession } from '@/lib/session';
import { useOrderBlock } from '@/lib/useDelivery';
import { Text } from '@/components/ui/Text';

export default function NewOrderScreen() {
  const { roles } = useSession();
  const isCustomer = roles.some((r) => r.role === 'customer' && r.status === 'active');

  const [sessionToken, setSessionToken] = useState(() => newSessionToken());
  const [values, setValues] = useState<OrderFormValues>({
    pickup: null,
    dropoff: null,
    packageDescription: '',
    receiverName: '',
    receiverPhone: '',
  });
  const [errors, setErrors] = useState<OrderFormErrors>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState<'quote' | 'confirm' | null>(null);
  const [locating, setLocating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const orderBlock = useOrderBlock(isCustomer);

  // Keep the "price held for N minutes" line current.
  useEffect(() => {
    if (!quote) return;
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [quote]);

  if (!isCustomer) return <Redirect href="/" />;

  function update<K extends keyof OrderFormValues>(field: K, value: OrderFormValues[K]) {
    setValues((v) => ({ ...v, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    setFormError(null);
    // A different place means a different price.
    if (field === 'pickup' || field === 'dropoff') setQuote(null);
  }

  async function useCurrentLocation() {
    setLocating(true);
    setFormError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setFormError('Allow location access to use your current location, or search for the pickup place.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const place: PlaceChoice = {
        kind: 'current',
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        label: 'Your current location',
      };
      update('pickup', place);
    } catch {
      setFormError('We could not get your location. Check that location is on, or search for the pickup place.');
    } finally {
      setLocating(false);
    }
  }

  async function getPrice() {
    const placeErrors = validatePlaces(values);
    setErrors(placeErrors);
    if (hasErrors(placeErrors) || !values.pickup || values.dropoff?.kind !== 'place') return;
    setBusy('quote');
    setFormError(null);
    const result = await requestQuote(values.pickup, values.dropoff, sessionToken);
    setBusy(null);
    // The search session ends with the place lookups; start a new one for any changes.
    setSessionToken(newSessionToken());
    if (result.error !== null) {
      setFormError(result.error);
      return;
    }
    setNow(Date.now());
    setQuote(result.data);
  }

  async function confirm() {
    const fieldErrors = validateOrderForm(values);
    setErrors(fieldErrors);
    if (hasErrors(fieldErrors) || !quote) return;
    if (isQuoteExpired(quote.expiresAt, Date.now())) {
      setFormError('This price has expired. Get a new price.');
      setQuote(null);
      return;
    }
    setBusy('confirm');
    setFormError(null);
    const result = await createOrderFromQuote({
      quoteId: quote.id,
      packageDescription: values.packageDescription.trim(),
      receiverName: values.receiverName.trim(),
      receiverPhone: normalizeNigerianPhone(values.receiverPhone) ?? '',
    });
    setBusy(null);
    if (result.error !== null) {
      setFormError(result.error);
      if (/expired|already been used/.test(result.error)) setQuote(null);
      return;
    }
    // The first order is when updates start to matter: offer notifications (once).
    await offerNotifications('customer');
    router.replace({ pathname: '/order/[id]', params: { id: result.data } });
  }

  const minutesLeft = quote ? quoteMinutesLeft(quote.expiresAt, now) : 0;

  if (orderBlock.block) {
    return (
      <Screen>
        <OrderBlockBanner
          reason={orderBlock.block.reason}
          onOpen={() => router.replace({ pathname: '/order/[id]', params: { id: orderBlock.block!.order_id } })}
        />
        <Button title="Back to home" variant="secondary" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.intro}>
        <Text variant="title1" style={styles.title}>
          Send a package
        </Text>
        <Text style={styles.body}>{brand.name} delivers within Ede for now.</Text>
      </View>

      <SectionHeader title="Route" />
      <PlaceSearchField
        label="Pickup"
        placeholder="Search for the pickup place"
        value={values.pickup}
        onChange={(p) => update('pickup', p)}
        sessionToken={sessionToken}
        error={errors.pickup}
        onUseCurrentLocation={useCurrentLocation}
        locating={locating}
        disabled={busy !== null}
      />
      <PlaceSearchField
        label="Drop-off"
        placeholder="Search for the drop-off place"
        value={values.dropoff}
        onChange={(p) => update('dropoff', p)}
        sessionToken={sessionToken}
        error={errors.dropoff}
        disabled={busy !== null}
      />

      <SectionHeader title="Package" />
      <TextField
        label="What are you sending?"
        icon={Package}
        value={values.packageDescription}
        onChangeText={(t) => update('packageDescription', t)}
        placeholder="e.g. Small box of documents"
        maxLength={200}
        error={errors.packageDescription}
      />
      <SectionHeader title="Receiver" />
      <TextField
        label="Receiver's name"
        icon={UserRound}
        value={values.receiverName}
        onChangeText={(t) => update('receiverName', t)}
        autoCapitalize="words"
        maxLength={100}
        error={errors.receiverName}
      />
      <TextField
        label="Receiver's phone number"
        icon={Phone}
        value={values.receiverPhone}
        onChangeText={(t) => update('receiverPhone', t)}
        placeholder="0803 123 4567"
        keyboardType="phone-pad"
        error={errors.receiverPhone}
      />

      {quote ? (
        <>
          <QuoteCard quote={quote} minutesLeft={minutesLeft} />
          <Button
            title={minutesLeft > 0 ? 'Confirm order' : 'Get a new price'}
            onPress={minutesLeft > 0 ? confirm : getPrice}
            loading={busy !== null}
          />
        </>
      ) : (
        <>
          <PaymentNotice />
          <Button title="Get price" icon={Tag} onPress={getPrice} loading={busy === 'quote'} />
        </>
      )}
      {formError ? <Banner tone="danger" title={formError} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.s1 },
  title: { color: colors.ink },
  body: { fontSize: 15, lineHeight: 22, color: colors.inkMuted },
});
