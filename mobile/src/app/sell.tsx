// Apply to sell (App Flow §16.9 step 1; BR-SH-02, Kidili K6a, K6a.2), from + → Sell a product or
// Profile → Start selling. The steps Apply → Kidili reviews → Start selling sit on top. With no
// application (or after a rejection, on Apply again) it starts with Your Lipa account: the Lipa code
// and password, checked by the API with Lipa (the password is kept nowhere). Then the form, filled
// from Lipa where it can be: shop name, what you sell (a category and a line), region, payout network
// and number (in your name), the name on your ID and the NIDA number — both locked when they come
// from Lipa — a photo of the ID and the seller rules → Send application. Signed in more than 30
// minutes ago: back to the Lipa step, with everything typed kept. Then "Application in review" with what
// was sent; a rejection shows Kidili's reason. An approved seller is sent on to My shop, or to New
// product when they came from + → Sell a product (?next=product, K6b).
// The ID photo is uploaded with purpose SELLER_ID: private to Kidili's reviewers, deleted on a
// rejection (NFR-11), so it is never shown back here.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import {
  applyToSell, checkMerchant, localPhone, MAX_LEGAL_NAME, MAX_REGION, MAX_SHOP_ABOUT, MAX_SHOP_NAME, type MerchantCheck, type MySeller,
  NETWORK_NAME, PAYOUT_NETWORKS, type PayoutNetwork, SHOP_CATEGORIES, type ShopCategory, toLipaCode, toMsisdn, toNida, useMySeller,
} from '@/api/sellers';
import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { FormMessage } from '@/components/FormScreen';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { pickImage, type PhotoSource, type PickedImage } from '@/media/pickImage';
import { prepareImage, uploadImage } from '@/media/upload';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale } from '@/theme/tokens';

/** The seller rules' keys in `sellers.rules`, in the order they are read. */
const RULES = ['own', 'honest', 'banned', 'send', 'paid', 'refund', 'suspend'] as const;
/** A merchant token this close to expiring is not worth sending: sign in to Lipa again first. */
const TOKEN_MARGIN_MS = 60_000;

export default function ApplyToSell() {
  const { t } = useTranslation();
  const { space } = useTheme();
  const seller = useMySeller();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const [again, setAgain] = useState(false);

  if (seller.data?.isSeller) return <Redirect href={next === 'product' ? '/product/edit' : '/my-shop'} />;

  let body;
  if (!seller.data) {
    body = seller.isError ? (
      <View style={[styles.center, { gap: space.sm }]}>
        <Text muted style={styles.textCenter}>{errorMessage(seller.error, t)}</Text>
        <Button kind="secondary" label={t('common.retry')} onPress={() => void seller.refetch()} />
      </View>
    ) : <Spinner style={styles.center} />;
  } else {
    const application = seller.data.application;
    if (application?.status === 'PENDING') body = <InReview state={seller.data} />;
    else if (application?.status === 'REJECTED' && !again) body = <Rejected state={seller.data} onAgain={() => setAgain(true)} />;
    else body = <ApplicationForm shopName={application?.shopName ?? ''} onPendingElsewhere={() => void seller.refetch()} />;
  }

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={t('sellers.apply')} />
      {body}
    </Screen>
  );
}

/** Apply → Kidili reviews → Start selling, with the current one filled in. */
function Steps({ at }: { at: 0 | 1 }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const steps = [t('sellers.stepApply'), t('sellers.stepReview'), t('sellers.stepSell')];
  return (
    <View accessible accessibilityLabel={t('sellers.stepsLabel', { step: at + 1, name: steps[at] })} style={styles.steps}>
      {steps.map((label, i) => {
        const done = i < at;
        const current = i === at;
        return (
          <View key={label} style={styles.step}>
            <View style={[styles.dot, {
              backgroundColor: done || current ? colors.primary : colors.surface,
              borderColor: done || current ? colors.primary : colors.border,
            }]}>
              {done ? <Icon name="check" size={14} color={colors.onPrimary} strokeWidth={3} />
                : <Text variant="caption" color={current ? colors.onPrimary : colors.textMuted} maxFontSizeMultiplier={maxFontScale.compact}>{i + 1}</Text>}
            </View>
            <Text variant="caption" color={current ? colors.text : colors.textMuted} numberOfLines={1} maxFontSizeMultiplier={maxFontScale.compact}>{label}</Text>
          </View>
        );
      })}
    </View>
  );
}

function InReview({ state }: { state: MySeller }) {
  const { t, i18n } = useTranslation();
  const { colors, space, radius } = useTheme();
  const application = state.application!;
  const sent = new Date(application.appliedAt).toLocaleDateString(i18n.language === 'sw' ? 'sw-TZ' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
      <Steps at={1} />
      <View style={{ gap: space.xs }}>
        <Text variant="heading" accessibilityRole="header">{t('sellers.inReviewTitle')}</Text>
        <Text muted>{t('sellers.inReviewBody')}</Text>
      </View>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md, gap: space.xs }]}>
        <Text variant="caption" muted>{t('sellers.whatYouSent')}</Text>
        <Row label={t('sellers.shopName')} value={application.shopName} />
        <Row label={t('sellers.sentOn')} value={sent} />
        <Text variant="caption" muted>{t('sellers.privateNote')}</Text>
      </View>
    </ScrollView>
  );
}

function Rejected({ state, onAgain }: { state: MySeller; onAgain: () => void }) {
  const { t } = useTranslation();
  const { colors, space, radius } = useTheme();
  const application = state.application!;
  return (
    <ScrollView contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
      <View style={{ gap: space.xs }}>
        <Text variant="heading" accessibilityRole="header">{t('sellers.rejectedTitle')}</Text>
        <Text muted>{t('sellers.rejectedBody', { shop: application.shopName })}</Text>
      </View>
      {application.reason ? (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md, gap: space.xs }]}>
          <Text variant="caption" muted>{t('sellers.reason')}</Text>
          <Text>{application.reason}</Text>
        </View>
      ) : null}
      <Text muted>{t('sellers.rejectedDeleted')}</Text>
      <Button label={t('sellers.applyAgain')} onPress={onAgain} testID="seller-apply-again" />
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text muted style={styles.fill}>{label}</Text>
      <Text variant="bodyStrong" style={styles.value}>{value}</Text>
    </View>
  );
}

type Field = 'shopName' | 'region' | 'phone' | 'legalName' | 'nida';

function ApplicationForm({ shopName: firstName, onPendingElsewhere }: { shopName: string; onPendingElsewhere: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { colors, space, radius } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const [shopName, setShopName] = useState(firstName);
  const [category, setCategory] = useState<ShopCategory | null>(null);
  const [about, setAbout] = useState('');
  const [region, setRegion] = useState('');
  const [network, setNetwork] = useState<PayoutNetwork | null>(null);
  const [phone, setPhone] = useState('');
  const [legalName, setLegalName] = useState('');
  const [nida, setNida] = useState('');
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const [rules, setRules] = useState(false);
  const [left, setLeft] = useState<ReadonlySet<Field>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [merchant, setMerchant] = useState<MerchantCheck | null>(null);
  const [notice, setNotice] = useState<string>();

  // The name and NIDA number are typed only when Lipa has none.
  const needName = !merchant?.legalName;
  const needNida = !merchant?.nidaLast4;
  const msisdn = toMsisdn(phone);
  const nidaNumber = toNida(nida);
  const fieldError: Record<Field, string | undefined> = {
    shopName: shopName.trim().length < 2 ? t('sellers.shopNameError') : undefined,
    region: region.trim().length < 2 ? t('sellers.regionError') : undefined,
    phone: msisdn ? undefined : t('sellers.phoneError'),
    legalName: needName && legalName.trim().length < 3 ? t('sellers.legalNameError') : undefined,
    nida: needNida && !nidaNumber ? t('sellers.nidaError') : undefined,
  };
  // A field says what is wrong once you have left it, not while you are still typing.
  const shown = (field: Field) => (left.has(field) ? fieldError[field] : undefined);
  const leave = (field: Field) => () => setLeft((was) => new Set(was).add(field));
  const valid = !Object.values(fieldError).some(Boolean) && !!category && !!network && !!photo && rules;

  /** Lipa's details fill what is still empty; nothing already typed is overwritten. */
  const signedIn = (m: MerchantCheck) => {
    if (!shopName.trim() && m.lipaName) setShopName(m.lipaName.slice(0, MAX_SHOP_NAME));
    if (!region.trim() && m.region) setRegion(m.region.slice(0, MAX_REGION));
    if (!network && m.payoutNetwork) setNetwork(m.payoutNetwork);
    if (!phone.trim() && m.payoutMsisdn) setPhone(localPhone(m.payoutMsisdn));
    setNotice(undefined);
    setError(undefined);
    setMerchant(m);
  };
  const signInAgain = (why?: string) => {
    setMerchant(null);
    setNotice(why);
    setBusy(false);
  };

  const choosePhoto = async (source: PhotoSource) => {
    const picked = await pickImage(source, t);
    if (picked) setPhoto(picked);
  };

  const submit = async () => {
    if (!valid || busy || !merchant) return;
    if (Date.parse(merchant.expiresAt) - Date.now() < TOKEN_MARGIN_MS) { signInAgain(t('sellers.lipaExpired')); return; }
    setBusy(true);
    setError(undefined);
    try {
      const idMediaId = await uploadImage(await prepareImage(photo!.uri, photo!.width, photo!.height), 'SELLER_ID');
      await applyToSell(queryClient, {
        merchantToken: merchant.merchantToken, shopName: shopName.trim(), category: category!,
        ...(about.trim() && { about: about.trim() }), region: region.trim(), payoutNetwork: network!, payoutMsisdn: msisdn!,
        ...(needName && { legalName: legalName.trim() }), ...(needNida && { nidaNumber: nidaNumber! }), idMediaId,
        rulesAccepted: true,
      });
    } catch (e) {
      const code = (e as { code?: string }).code;
      // Sent from another phone a moment ago: show that one rather than an error.
      if (code === 'APPLICATION_PENDING') { onPendingElsewhere(); return; }
      if (code === 'MERCHANT_CHECK_EXPIRED') { signInAgain(t('sellers.lipaExpired')); return; }
      setError(errorMessage(e, t));
      setBusy(false);
    }
  };

  if (!merchant) return <LipaSignIn notice={notice} onSignedIn={signedIn} onPendingElsewhere={onPendingElsewhere} />;

  return (
    <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
        <Steps at={0} />
        <Text muted>{t('sellers.intro')}</Text>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md, gap: space.xs }]}
          testID="seller-lipa-account">
          <View style={[styles.photoRow, { gap: space.xs }]}>
            <Icon name="check" size={18} color={colors.success} strokeWidth={3} />
            <Text variant="caption" muted>{t('sellers.lipaSignedIn')}</Text>
          </View>
          {merchant.lipaName ? <Text variant="bodyStrong">{merchant.lipaName}</Text> : null}
          <Text muted>{t('sellers.lipaCodeValue', { code: merchant.lipaCode })}</Text>
          <Pressable onPress={() => signInAgain()} disabled={busy} accessibilityRole="button" hitSlop={6} testID="seller-lipa-other">
            <Text variant="button" color={colors.primary}>{t('sellers.lipaOther')}</Text>
          </Pressable>
        </View>

        <Section title={t('sellers.yourShop')}>
          <TextField label={t('sellers.shopName')} value={shopName} onChangeText={setShopName} maxLength={MAX_SHOP_NAME}
            autoCapitalize="words" error={shown('shopName')} onBlur={leave('shopName')} testID="seller-shop-name" />
          <Choices label={t('sellers.category')} options={SHOP_CATEGORIES} value={category} onChange={setCategory}
            name={(c) => t(`sellers.categories.${c}`)} testID="seller-category" />
          <TextField label={t('sellers.about')} value={about} onChangeText={setAbout} maxLength={MAX_SHOP_ABOUT} multiline
            helper={t('sellers.aboutHelper')} testID="seller-about" />
          <TextField label={t('sellers.region')} value={region} onChangeText={setRegion} maxLength={MAX_REGION}
            autoCapitalize="words" placeholder={t('sellers.regionPlaceholder')} error={shown('region')} onBlur={leave('region')}
            testID="seller-region" />
        </Section>

        <Section title={t('sellers.payouts')} body={t('sellers.payoutsBody')}>
          <Choices label={t('sellers.network')} options={PAYOUT_NETWORKS} value={network} onChange={setNetwork}
            name={(n) => NETWORK_NAME[n]} testID="seller-network" />
          <TextField label={t('sellers.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad"
            autoComplete="tel" placeholder="0712 345 678" maxLength={16} error={shown('phone')} onBlur={leave('phone')}
            helper={t('sellers.phoneHelper')} testID="seller-phone" />
        </Section>

        <Section title={t('sellers.identity')} body={t('sellers.identityBody')}>
          {needName ? (
            <TextField label={t('sellers.legalName')} value={legalName} onChangeText={setLegalName} maxLength={MAX_LEGAL_NAME}
              autoCapitalize="words" autoComplete="name" error={shown('legalName')} onBlur={leave('legalName')} testID="seller-legal-name" />
          ) : <Locked label={t('sellers.legalName')} value={merchant.legalName!} testID="seller-legal-name-lipa" />}
          {needNida ? (
            <TextField label={t('sellers.nida')} value={nida} onChangeText={setNida} keyboardType="number-pad" maxLength={23}
              autoComplete="off" autoCorrect={false} error={shown('nida')} onBlur={leave('nida')} helper={t('sellers.nidaHelper')}
              testID="seller-nida" />
          ) : <Locked label={t('sellers.nida')} value={t('sellers.nidaOnFile', { last4: merchant.nidaLast4 })} testID="seller-nida-lipa" />}
          {!needName || !needNida ? <Text variant="caption" muted>{t('sellers.fromLipa')}</Text> : null}
          <View style={{ gap: space.xs }}>
            <Text variant="caption" muted>{t('sellers.idPhoto')}</Text>
            {photo ? (
              <View style={[styles.photoRow, { gap: space.sm }]}>
                <Image source={{ uri: photo.uri }} style={[styles.photo, { borderRadius: radius.sm, backgroundColor: colors.surfaceMuted }]}
                  contentFit="cover" accessibilityLabel={t('sellers.idPhotoAdded')} accessibilityIgnoresInvertColors />
                <View style={styles.fill}>
                  <Text variant="bodyStrong">{t('sellers.idPhotoAdded')}</Text>
                  <Pressable onPress={() => void choosePhoto('library')} disabled={busy} accessibilityRole="button" hitSlop={6}>
                    <Text variant="button" color={colors.primary}>{t('sellers.idPhotoChange')}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={[styles.photoRow, { gap: space.xs }]}>
                <Button kind="secondary" label={t('media.takePhoto')} onPress={() => void choosePhoto('camera')} style={styles.fill}
                  testID="seller-id-camera" />
                <Button kind="secondary" label={t('media.chooseFromLibrary')} onPress={() => void choosePhoto('library')} style={styles.fill}
                  testID="seller-id-library" />
              </View>
            )}
            <Text variant="caption" muted>{t('sellers.idPhotoHelper')}</Text>
          </View>
        </Section>

        <Section title={t('sellers.rulesTitle')}>
          <View style={{ gap: space.xs }}>
            {RULES.map((rule) => (
              <View key={rule} style={styles.rule}>
                <Text color={colors.primary} accessibilityElementsHidden importantForAccessibility="no">•</Text>
                <Text style={styles.fill}>{t(`sellers.rules.${rule}`)}</Text>
              </View>
            ))}
          </View>
          <Checkbox checked={rules} onChange={setRules} label={t('sellers.acceptRules')} />
        </Section>

        <FormMessage text={error} />
        <Button label={t('sellers.send')} onPress={() => void submit()} loading={busy} disabled={!valid} testID="seller-send" />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Apply to sell, step one (K6a.2): the Lipa code and password, checked by the API with Lipa. */
function LipaSignIn({ notice, onSignedIn, onPendingElsewhere }: {
  notice?: string; onSignedIn: (merchant: MerchantCheck) => void; onPendingElsewhere: () => void;
}) {
  const { t } = useTranslation();
  const { space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [leftCode, setLeftCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const lipaCode = toLipaCode(code);
  const valid = !!lipaCode && password.length > 0;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    try {
      onSignedIn(await checkMerchant(lipaCode!, password));
    } catch (e) {
      if ((e as { code?: string }).code === 'APPLICATION_PENDING') { onPendingElsewhere(); return; }
      setError(errorMessage(e, t));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
        <Steps at={0} />
        <Text muted>{t('sellers.intro')}</Text>
        <FormMessage text={notice} tone="info" />
        <Section title={t('sellers.lipaTitle')} body={t('sellers.lipaBody')}>
          <TextField label={t('sellers.lipaCode')} value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={24}
            autoComplete="off" autoCorrect={false} error={leftCode && !lipaCode ? t('sellers.lipaCodeError') : undefined}
            onBlur={() => setLeftCode(true)} testID="seller-lipa-code" />
          <TextField label={t('sellers.lipaPassword')} value={password} onChangeText={setPassword} secure maxLength={100}
            autoComplete="off" autoCorrect={false} autoCapitalize="none" helper={t('sellers.lipaPrivate')} returnKeyType="go"
            onSubmitEditing={() => void submit()} testID="seller-lipa-password" />
        </Section>
        <FormMessage text={error} />
        <Button label={t('sellers.lipaContinue')} onPress={() => void submit()} loading={busy} disabled={!valid} testID="seller-lipa-continue" />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** A value that came from Lipa: shown like a field, not editable. */
function Locked({ label, value, testID }: { label: string; value: string; testID: string }) {
  const { colors, radius } = useTheme();
  return (
    <View style={styles.lockedRoot} accessible accessibilityLabel={`${label}: ${value}`} testID={testID}>
      <Text variant="caption" muted>{label}</Text>
      <View style={[styles.locked, { backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radius.sm }]}>
        <Text style={styles.fill}>{value}</Text>
        <Icon name="lock" size={16} color={colors.textMuted} />
      </View>
    </View>
  );
}

function Section({ title, body, children }: { title: string; body?: string; children: ReactNode }) {
  const { space } = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ gap: 2 }}>
        <Text variant="title" accessibilityRole="header">{title}</Text>
        {body ? <Text variant="caption" muted>{body}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Choices<T extends string>({ label, options, value, onChange, name, testID }: {
  label: string; options: readonly T[]; value: T | null; onChange: (value: T) => void; name: (value: T) => string; testID: string;
}) {
  const { colors, space } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="caption" muted>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.chips}>
        {options.map((option) => {
          const on = value === option;
          return (
            <Pressable key={option} onPress={() => onChange(option)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              accessibilityLabel={name(option)} testID={`${testID}-${option}`}
              style={[styles.chip, { backgroundColor: on ? colors.primary : colors.surface, borderColor: on ? colors.primary : colors.border }]}>
              <Text variant="chip" color={on ? colors.onPrimary : colors.text} maxFontSizeMultiplier={maxFontScale.compact}>{name(option)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  steps: { flexDirection: 'row', gap: 8, paddingTop: 4 },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  dot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  card: { borderWidth: 1, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  value: { flexShrink: 1, textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  photoRow: { flexDirection: 'row', alignItems: 'center' },
  photo: { width: 72, height: 72 },
  rule: { flexDirection: 'row', gap: 8 },
  lockedRoot: { gap: 4 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, paddingHorizontal: 14, minHeight: 52 },
});
