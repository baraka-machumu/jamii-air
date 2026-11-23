// Pay with (App Flow §16.8 step 4; integration §5): the channels the API lists — the mobile-money
// networks and wallets (a PIN prompt on the phone), Visa / Mastercard (the gateway's card page) and
// Scan to pay (QR) — one to choose, and for a prompt the number it goes to. The names are the
// gateway's brand names, the same in every language.
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ChannelCode, PaymentChannel } from '@/api/orders';
import { useTheme } from '@/theme/ThemeProvider';
import { touchTarget } from '@/theme/tokens';
import { Icon, type IconName } from '../Icon';
import { Text } from '../Text';
import { TextField } from '../TextField';

const KIND_ICON: Record<string, IconName> = { PUSH: 'phone', CARD: 'tag', QR: 'image' };

export function ChannelPicker({ channels, value, onChange, msisdn, onMsisdn, msisdnError }: {
  channels: PaymentChannel[];
  value: ChannelCode | null;
  onChange: (code: ChannelCode) => void;
  msisdn: string;
  onMsisdn: (typed: string) => void;
  msisdnError?: string;
}) {
  const { t } = useTranslation();
  const { colors, radius, space } = useTheme();
  const chosen = channels.find((c) => c.code === value);
  return (
    <View style={{ gap: space.xs }}>
      <View accessibilityRole="radiogroup" accessibilityLabel={t('pay.payWith')} style={{ gap: space.xs }}>
        {channels.map((c) => {
          const on = c.code === value;
          return (
            <Pressable key={c.code} onPress={() => onChange(c.code)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              accessibilityLabel={`${c.name}, ${t(`pay.kind.${c.kind}`)}`} testID={`pay-channel-${c.code}`}
              style={[styles.row, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface,
                borderRadius: radius.md }]}>
              <Icon name={KIND_ICON[c.kind] ?? 'bag'} size={20} color={on ? colors.primary : colors.textMuted} />
              <View style={styles.fill}>
                <Text variant="bodyStrong">{c.name}</Text>
                <Text variant="caption" muted>{t(`pay.kind.${c.kind}`)}</Text>
              </View>
              <View style={[styles.radio, { borderColor: on ? colors.primary : colors.border }]}>
                {on ? <View style={[styles.radioDot, { backgroundColor: colors.primary }]} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {chosen?.kind === 'PUSH' ? (
        <TextField label={t('pay.payFrom', { network: chosen.name })} value={msisdn} onChangeText={onMsisdn} keyboardType="phone-pad"
          autoComplete="tel" maxLength={16} error={msisdnError} helper={t('pay.payFromHelper')} testID="pay-msisdn" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, paddingHorizontal: 14, minHeight: touchTarget + 12, paddingVertical: 8 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});
