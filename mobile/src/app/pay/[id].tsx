// Back from the card page (design §5.3): the gateway's return page opens jamiiair://pay/<attemptId>.
// This asks the gateway about that attempt at once, hands it to its order's pay screen and goes back
// there (or opens it, when the app was not on it). The buyer coming back is not needed for the order
// to be paid: the server asks the gateway every 20 s on its own.
import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { checkPayment } from '@/api/orders';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { setPayIntent } from '@/orders/pay';
import { useTheme } from '@/theme/ThemeProvider';

export default function PaymentReturn() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { space } = useTheme();
  const [error, setError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const asked = useRef<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Once per attempt (and per Try again), however often the router or language re-render this.
  useEffect(() => {
    if (asked.current === `${id}:${attempt}`) return;
    asked.current = `${id}:${attempt}`;
    checkPayment(queryClient, id).then((payment) => {
      if (!mounted.current) return;
      setPayIntent(payment.orderId, { attemptId: payment.id, channel: payment.channel });
      router.dismissTo({ pathname: '/order/[id]/pay', params: { id: payment.orderId } });
    }, (e: unknown) => { if (mounted.current) setError(errorMessage(e, t)); });
  }, [id, attempt, queryClient, router, t]);

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('pay.title')} />
      <View style={[styles.center, { gap: space.sm }]}>
        {error ? (
          <>
            <Text muted style={styles.textCenter}>{error}</Text>
            <Button kind="secondary" label={t('common.retry')} onPress={() => { setError(undefined); setAttempt((n) => n + 1); }} />
          </>
        ) : (
          <>
            <Spinner />
            <Text muted>{t('pay.cardConfirming')}</Text>
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  textCenter: { textAlign: 'center' },
});
