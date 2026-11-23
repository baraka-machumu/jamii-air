// Checkout, one shop (App Flow §16.8 step 4; design §5.2; P-1; K6 P3.2), from that shop's Checkout
// in the cart or Buy now on a product. *How you get it*: delivery (the shop's fee) or pick-up (free,
// when the shop and every product allow it); *Deliver to* (address, region, a landmark); the phone
// the agent or shop calls; a note; *Pay with* (the channels the API lists, and for a prompt the
// number to send it to); the items, delivery and total; **Pay TSh …**. Placing the order holds the
// stock for 30 minutes (P-6) and the pay screen takes over. The details typed here are remembered
// on the phone for the next checkout (src/stores/checkout.ts).
//
// The order is placed with an Idempotency-Key: a retry after a lost answer returns the same order.
// Changing anything makes a new key, since the API refuses a key reused for a different order.
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/errors';
import {
  type CartShop, type ChannelCode, checkout, type CheckoutBody, MAX_ADDRESS, MAX_LANDMARK, MAX_NOTE, MIN_ADDRESS, newKey, type PaymentChannel, useCart,
  usePaymentChannels,
} from '@/api/orders';
import { MAX_REGION, toMsisdn } from '@/api/sellers';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormScreen';
import { Header } from '@/components/Header';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { ChannelPicker } from '@/components/orders/ChannelPicker';
import { Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { formatTzs } from '@/i18n/format';
import { setPayIntent } from '@/orders/pay';
import { useCheckoutMemory } from '@/stores/checkout';
import { useTheme } from '@/theme/ThemeProvider';

type Fulfilment = 'DELIVERY' | 'PICKUP';

export default function CheckoutScreen() {
  const { sellerId } = useLocalSearchParams<{ sellerId: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { space } = useTheme();
  const cart = useCart();
  const channels = usePaymentChannels();
  const shop = cart.data?.shops.find((s) => s.sellerId === sellerId);

  let body;
  if (cart.isPending || channels.isPending) {
    body = <Spinner style={styles.center} />;
  } else if ((cart.isError && !cart.data) || (channels.isError && !channels.data)) {
    body = (
      <View style={[styles.center, { gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{errorMessage(cart.error ?? channels.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => { void cart.refetch(); void channels.refetch(); }} />
      </View>
    );
  } else if (!shop) {
    body = (
      <View style={[styles.center, { gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{t('errors.CART_EMPTY')}</Text>
        <Button kind="secondary" label={t('cart.title')} onPress={() => router.replace('/cart')} />
      </View>
    );
  } else {
    body = <CheckoutForm shop={shop} channels={channels.data?.channels ?? []} testMode={!!channels.data?.testMode} />;
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={shop ? t('checkout.titleShop', { shop: shop.shopName }) : t('checkout.title')} />
      {body}
    </Screen>
  );
}

function CheckoutForm({ shop, channels, testMode }: { shop: CartShop; channels: PaymentChannel[]; testMode: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space, radius } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const memory = useCheckoutMemory();
  const [fulfilment, setFulfilment] = useState<Fulfilment>('DELIVERY');
  const [address, setAddress] = useState(memory.address);
  const [region, setRegion] = useState(memory.region);
  const [landmark, setLandmark] = useState(memory.landmark);
  const [phone, setPhone] = useState(memory.phone);
  const [note, setNote] = useState('');
  const [channel, setChannel] = useState<ChannelCode | null>(
    () => channels.find((c) => c.code === memory.channel)?.code ?? channels[0]?.code ?? null);
  const [payFrom, setPayFrom] = useState<string | null>(null); // null: the phone above
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const sent = useRef<{ key: string; body: string } | null>(null);

  const delivery = fulfilment === 'DELIVERY';
  const chosen = channels.find((c) => c.code === channel);
  const msisdn = toMsisdn(phone);
  const pushNumber = payFrom ?? phone;
  const pushMsisdn = toMsisdn(pushNumber);
  const errors = {
    address: delivery && address.trim().length < MIN_ADDRESS ? t('checkout.addressError') : undefined,
    phone: msisdn ? undefined : t('sellers.phoneError'),
    payFrom: chosen?.kind === 'PUSH' && !pushMsisdn ? t('sellers.phoneError') : undefined,
    channel: chosen ? undefined : t('checkout.channelError'),
  };
  const valid = !errors.address && !errors.phone && !errors.payFrom && !errors.channel;
  const deliveryTzs = delivery ? shop.deliveryFeeTzs : 0;
  const total = shop.itemsTzs + deliveryTzs;
  const show = (e?: string) => (tried ? e : undefined);

  const pay = async () => {
    setTried(true);
    if (!valid || busy || !shop.canCheckout) return;
    const body: CheckoutBody = {
      sellerId: shop.sellerId, fulfilment, phone: msisdn!,
      ...(delivery && { address: { text: address.trim(), ...(region.trim() && { region: region.trim() }), ...(landmark.trim() && { landmark: landmark.trim() }) } }),
      ...(note.trim() && { note: note.trim() }),
    };
    const json = JSON.stringify(body);
    if (!sent.current || sent.current.body !== json) sent.current = { key: newKey('checkout'), body: json };
    setBusy(true);
    setError(undefined);
    try {
      const order = await checkout(queryClient, body, sent.current.key);
      memory.remember({ phone: phone.trim(), address: address.trim(), region: region.trim(), landmark: landmark.trim(), channel: chosen!.code });
      setPayIntent(order.id, { channel: chosen!.code, ...(chosen!.kind === 'PUSH' && { msisdn: pushMsisdn! }), attemptId: undefined, redirectUrl: null });
      router.replace({ pathname: '/order/[id]/pay', params: { id: order.id } });
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'CART_CHANGED' || e.code === 'OUT_OF_STOCK' || e.code === 'NOT_ENOUGH_STOCK')) {
        void queryClient.invalidateQueries({ queryKey: ['cart'] });
      }
      setError(errorMessage(e, t));
    } finally {
      setBusy(false);
    }
  };

  const card = { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md };
  return (
    <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
        {shop.pickupAvailable ? (
          <Segmented<Fulfilment> label={t('checkout.howYouGetIt')} value={fulfilment} onChange={setFulfilment} options={[
            { value: 'DELIVERY', label: shop.deliveryFeeTzs > 0 ? t('checkout.deliveryFee', { fee: formatTzs(shop.deliveryFeeTzs) }) : t('checkout.deliveryFree') },
            { value: 'PICKUP', label: t('checkout.pickup') },
          ]} />
        ) : null}

        {delivery ? (
          <View style={{ gap: space.sm }}>
            <Text variant="title" accessibilityRole="header">{t('checkout.deliverTo')}</Text>
            <TextField label={t('checkout.address')} value={address} onChangeText={setAddress} placeholder={t('checkout.addressPlaceholder')}
              maxLength={MAX_ADDRESS} multiline error={show(errors.address)} testID="checkout-address" />
            <TextField label={t('checkout.region')} value={region} onChangeText={setRegion} placeholder={t('sellers.regionPlaceholder')}
              maxLength={MAX_REGION} testID="checkout-region" />
            <TextField label={t('checkout.landmark')} value={landmark} onChangeText={setLandmark} placeholder={t('checkout.landmarkPlaceholder')}
              maxLength={MAX_LANDMARK} testID="checkout-landmark" />
          </View>
        ) : (
          <View style={[styles.box, card]}>
            <Text>{t('checkout.pickupBody', { shop: shop.shopName })}</Text>
          </View>
        )}

        <TextField label={t('checkout.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" maxLength={16}
          helper={delivery ? t('checkout.phoneHelper') : t('checkout.phoneHelperPickup')} error={show(errors.phone)} testID="checkout-phone" />
        <TextField label={t('checkout.note')} value={note} onChangeText={setNote} maxLength={MAX_NOTE} multiline testID="checkout-note" />

        <View style={{ gap: space.sm }}>
          <Text variant="title" accessibilityRole="header">{t('pay.payWith')}</Text>
          {testMode ? <FormMessage tone="info" text={t('pay.testMode')} /> : null}
          {channels.length === 0 ? <Text muted>{t('pay.noChannels')}</Text> : (
            <ChannelPicker channels={channels} value={channel} onChange={setChannel} msisdn={pushNumber} onMsisdn={setPayFrom}
              msisdnError={show(errors.payFrom)} />
          )}
        </View>

        <View style={[styles.box, card, { gap: 4 }]}>
          <Row label={t('cart.itemsCount', { count: shop.lines.reduce((n, l) => n + l.quantity, 0) })} value={formatTzs(shop.itemsTzs)} />
          <Row label={t('cart.delivery')} value={deliveryTzs > 0 ? formatTzs(deliveryTzs) : t('cart.free')} />
          <Row label={t('cart.total')} value={formatTzs(total)} strong />
        </View>
        <Text variant="caption" muted>{t('checkout.holdNote')}</Text>

        {shop.canCheckout ? null : <FormMessage text={t('cart.checkChanges')} />}
        <FormMessage text={error} />
        <Button label={t('checkout.pay', { total: formatTzs(total) })} onPress={() => void pay()} loading={busy}
          disabled={!shop.canCheckout || channels.length === 0} testID="checkout-pay" />
        {shop.canCheckout ? null : <Button kind="secondary" label={t('cart.title')} onPress={() => router.replace('/cart')} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <Text variant={strong ? 'bodyStrong' : 'body'} style={styles.fill}>{label}</Text>
      <Text variant={strong ? 'bodyStrong' : 'body'}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
  box: { borderWidth: 1, padding: 14 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
