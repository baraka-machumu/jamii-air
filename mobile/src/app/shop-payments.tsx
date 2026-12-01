// My shop → Payments received (App Flow §16.13): the money buyers paid into the shop's Lipa account
// (D-23), newest first, with the order, the buyer and the gateway's receipt. A row opens its details.
import { useTranslation } from 'react-i18next';
import { Header } from '@/components/Header';
import { PaymentList } from '@/components/orders/PaymentList';
import { Screen } from '@/components/Screen';

export default function ShopPaymentsScreen() {
  const { t } = useTranslation();
  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('payments.receivedTitle')} />
      <PaymentList role="seller" empty={{ title: t('payments.receivedEmptyTitle'), body: t('payments.receivedEmptyBody') }} />
    </Screen>
  );
}
