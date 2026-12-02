// Picking days for the seller's lists (K6 P8), in a sheet: one day (Transactions) or a first and a
// last day (Sales summary, at most 93 days). The phone's own date picker (DateField); nothing after
// today.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { addDays, type DayRange, MAX_SALES_DAYS, tzToday } from '@/api/orders';
import { parseIsoDate, toIsoDate } from '@/auth/validation';
import { formatDay } from '@/i18n/time';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from '../Button';
import { DateField } from '../DateField';
import { closeSheet, openSheet } from '../Sheet';
import { Text } from '../Text';

/** Days between two YYYY-MM-DD days, both counted. */
export const daysIn = (r: DayRange) => Math.round((Date.parse(`${r.to}T00:00:00Z`) - Date.parse(`${r.from}T00:00:00Z`)) / 86_400_000) + 1;

/** "Today", "Yesterday", "Monday 30 Nov", or "1 Nov – 30 Nov". */
export function rangeLabel(r: DayRange, language: string, t: (key: string, options?: Record<string, unknown>) => string): string {
  const day = (d: string) => formatDay(`${d}T12:00:00`, language);
  return r.from === r.to ? day(r.from) : t('shopSales.rangeLabel', { from: day(r.from), to: day(r.to) });
}

/** Opens the sheet; `single` asks for one day. */
export function pickDays(current: DayRange | null, onPick: (range: DayRange) => void, { single = false } = {}): void {
  openSheet(<DaysForm current={current} onPick={(r) => { closeSheet(); onPick(r); }} single={single} />);
}

function DaysForm({ current, onPick, single }: { current: DayRange | null; onPick: (range: DayRange) => void; single: boolean }) {
  const { t } = useTranslation();
  const { space } = useTheme();
  const today = tzToday();
  const [from, setFrom] = useState(current?.from ?? (single ? today : addDays(today, -6)));
  const [to, setTo] = useState(current?.to ?? today);
  const max = parseIsoDate(today)!;
  const range = single ? { from, to: from } : { from, to };
  const error = range.to < range.from ? t('shopSales.backwards') : daysIn(range) > MAX_SALES_DAYS ? t('shopSales.tooLong') : undefined;

  return (
    <View accessibilityViewIsModal style={{ gap: space.md, paddingBottom: space.xs }} testID="days-sheet">
      <Text variant="heading" accessibilityRole="header">{single ? t('shopTransactions.pickDay') : t('shopSales.pickTitle')}</Text>
      <DateField label={single ? t('shopTransactions.pickDay') : t('shopSales.from')} value={parseIsoDate(from)} initial={max} maximumDate={max}
        onChange={(d) => setFrom(toIsoDate(d))} />
      {single ? null : (
        <DateField label={t('shopSales.to')} value={parseIsoDate(to)} initial={max} maximumDate={max} error={error}
          onChange={(d) => setTo(toIsoDate(d))} />
      )}
      <Button label={t('shopSales.show')} disabled={!!error} onPress={() => onPick(range)} testID="days-show" />
      <Button kind="tertiary" label={t('common.cancel')} onPress={closeSheet} />
    </View>
  );
}
