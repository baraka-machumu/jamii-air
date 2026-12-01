// Payments (App Flow §16.13), from the profile menu, or from an order for that order's only: every
// payment you started — All, Paid, Waiting, Not paid — newest first. A row opens its details.
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { Header } from '@/components/Header';
import { PaymentList } from '@/components/orders/PaymentList';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, touchTarget } from '@/theme/tokens';

const FILTERS = [
  { key: 'all', status: null },
  { key: 'paid', status: 'SUCCEEDED' },
  { key: 'waiting', status: 'CREATED,SENT,PENDING_CONFIRMATION,HELD' },
  { key: 'notPaid', status: 'FAILED,EXPIRED,SUPERSEDED' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];

export default function PaymentsScreen() {
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const { t } = useTranslation();
  const { colors, space } = useTheme();
  const [filter, setFilter] = useState<Filter>('all');

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={orderId ? t('payments.forOrder') : t('payments.title')} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll}
        contentContainerStyle={[styles.chips, { paddingBottom: space.sm }]} accessibilityRole="tablist">
        {FILTERS.map((f) => {
          const on = f.key === filter;
          return (
            <Pressable key={f.key} onPress={() => setFilter(f.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              testID={`payments-${f.key}`}
              style={[styles.chip, { backgroundColor: on ? colors.primary : colors.surface, borderColor: on ? colors.primary : colors.border }]}>
              <Text variant="chip" color={on ? colors.onPrimary : colors.text} maxFontSizeMultiplier={maxFontScale.compact}>
                {t(`payments.filter.${f.key}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <PaymentList role="buyer" status={FILTERS.find((f) => f.key === filter)!.status} orderId={orderId}
        empty={{ title: t('payments.emptyTitle'), body: t('payments.emptyBody') }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipsScroll: { flexGrow: 0 },
  chips: { gap: 8 },
  chip: { borderRadius: 17, borderWidth: 1, paddingHorizontal: 14, minHeight: touchTarget - 8, justifyContent: 'center' },
});
