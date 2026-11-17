// New product and Edit product (App Flow §16.9 step 2; BR-SH-04, Kidili K6b), from + → Sell a product
// or My shop → New product, and from a product's Edit. Photos (up to 10, the first is the cover, from
// the camera or the gallery), name, category, price in shillings, stock — or options such as colours
// or sizes, each with its own stock — a description, and whether buyers may pick it up. The delivery
// fee is the shop's, once per order (Q-K5), set in My shop. List product puts it on sale; Shops shows
// it as soon as its first photo is processed. A field says what is wrong once you have left it.
// Someone who is not an approved seller is sent to Apply to sell.
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { errorMessage } from '@/api/errors';
import { SHOP_CATEGORIES, type ShopCategory, useMySeller } from '@/api/sellers';
import {
  MAX_OPTION_LABEL, MAX_OPTIONS, MAX_PRODUCT_DESCRIPTION, MAX_PRODUCT_NAME, MAX_PRODUCT_PHOTOS, MAX_STOCK, MIN_PRICE, MAX_PRICE,
  type Product, toPrice, useProduct,
} from '@/api/shops';
import { Button } from '@/components/Button';
import { FormMessage } from '@/components/FormScreen';
import { Header } from '@/components/Header';
import { Icon } from '@/components/Icon';
import { useAndroidKeyboardHeight } from '@/components/keyboard';
import { Screen } from '@/components/Screen';
import { Spinner } from '@/components/Spinner';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { showToast } from '@/components/Toast';
import { formatTzs } from '@/i18n/format';
import { pickImage, pickImages } from '@/media/pickImage';
import { type DraftPhoto, newProductKey, saveProduct } from '@/shops/save';
import { useTheme } from '@/theme/ThemeProvider';
import { maxFontScale, radius, touchTarget } from '@/theme/tokens';

export default function EditProductScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation();
  const { space } = useTheme();
  const seller = useMySeller();
  const product = useProduct(id ?? '');
  const title = id ? t('shops.editTitle') : t('shops.newTitle');

  if (seller.data && !seller.data.isSeller) return <Redirect href="/sell" />;
  const ready = seller.data && (!id || product.data);
  const failed = seller.isError || (id && product.isError);

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={title} />
      {ready ? (
        <ProductForm product={id ? product.data! : undefined} shop={seller.data!.shop!} />
      ) : failed ? (
        <View style={[styles.center, { gap: space.sm }]}>
          <Text muted style={styles.textCenter}>{errorMessage(seller.error ?? product.error, t)}</Text>
          <Button kind="secondary" label={t('common.retry')} onPress={() => { void seller.refetch(); if (id) void product.refetch(); }} />
        </View>
      ) : <Spinner style={styles.center} />}
    </Screen>
  );
}

type Field = 'name' | 'price' | 'stock' | 'options';
interface OptionRow { key: string; id?: string; label: string; stock: string }

const digits = (v: string) => v.replace(/\D/g, '');
const stockOf = (v: string) => (/^\d{1,6}$/.test(v) && Number(v) <= MAX_STOCK ? Number(v) : null);
let rowSeq = 0;
const rowKey = () => `o${++rowSeq}`;

function ProductForm({ product, shop }: { product?: Product; shop: { deliveryFeeTzs: number; offersPickup: boolean; suspended: boolean } }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors, space } = useTheme();
  const keyboard = useAndroidKeyboardHeight();
  const key = useRef(newProductKey()).current;

  const named = product?.options.filter((o) => o.label) ?? [];
  const [photos, setPhotos] = useState<DraftPhoto[]>(() =>
    product?.photos.map((p) => ({ kind: 'kept' as const, id: p.id, uri: p.thumbUrl ?? p.url })) ?? []);
  const [name, setName] = useState(product?.name ?? '');
  const [category, setCategory] = useState<ShopCategory | null>((product?.category as ShopCategory | undefined) ?? null);
  const [price, setPrice] = useState(product ? String(product.priceTzs) : '');
  const [hasOptions, setHasOptions] = useState(named.length > 0);
  const [stock, setStock] = useState(product && named.length === 0 ? String(product.options[0]?.stock ?? 0) : '1');
  const [rows, setRows] = useState<OptionRow[]>(() => named.length > 0
    ? named.map((o) => ({ key: rowKey(), id: o.id, label: o.label!, stock: String(o.stock) }))
    : [{ key: rowKey(), label: '', stock: '1' }, { key: rowKey(), label: '', stock: '1' }]);
  const [description, setDescription] = useState(product?.description ?? '');
  const [pickup, setPickup] = useState(product?.pickupAllowed ?? true);
  const [left, setLeft] = useState<ReadonlySet<Field>>(new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string>();

  const priceValue = toPrice(price);
  const stockValue = stockOf(stock);
  const optionsError = useMemo(() => {
    if (!hasOptions) return undefined;
    const labels = rows.map((r) => r.label.trim().toLowerCase());
    if (rows.length === 0 || labels.some((l) => !l)) return t('shops.optionsNameError');
    if (new Set(labels).size !== labels.length) return t('shops.optionsSameError');
    if (rows.some((r) => stockOf(r.stock) === null)) return t('shops.stockError', { max: MAX_STOCK.toLocaleString('en') });
    return undefined;
  }, [hasOptions, rows, t]);
  const fieldError: Record<Field, string | undefined> = {
    name: name.trim().length < 2 ? t('shops.nameError') : undefined,
    price: priceValue === null ? t('shops.priceError', { min: formatTzs(MIN_PRICE), max: formatTzs(MAX_PRICE) }) : undefined,
    stock: !hasOptions && stockValue === null ? t('shops.stockError', { max: MAX_STOCK.toLocaleString('en') }) : undefined,
    options: optionsError,
  };
  const shown = (field: Field) => (left.has(field) ? fieldError[field] : undefined);
  const leave = (field: Field) => () => setLeft((was) => new Set(was).add(field));
  const valid = !Object.values(fieldError).some(Boolean) && !!category && photos.length > 0 && !shop.suspended;

  const room = MAX_PRODUCT_PHOTOS - photos.length;
  const addPhotos = async (source: 'camera' | 'library') => {
    const picked = source === 'camera' ? [await pickImage('camera', t)].filter((p) => p !== null) : await pickImages(room, t);
    setPhotos((was) => [...was, ...picked.slice(0, MAX_PRODUCT_PHOTOS - was.length).map((p) => ({ kind: 'new' as const, key: rowKey(), picked: p }))]);
  };
  const removePhoto = (index: number) => setPhotos((was) => was.filter((_, i) => i !== index));
  const makeCover = (index: number) => setPhotos((was) => [was[index]!, ...was.filter((_, i) => i !== index)]);

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(undefined);
    setProgress(0);
    try {
      const saved = await saveProduct(queryClient, {
        name, category: category!, description, priceTzs: priceValue!, pickupAllowed: pickup, photos,
        options: hasOptions
          ? rows.map((r) => ({ ...(r.id && { id: r.id }), label: r.label, stock: stockOf(r.stock)! }))
          : { stock: stockValue!, ...(product && named.length === 0 && product.options[0] && { id: product.options[0].id }) },
      }, product ? { id: product.id } : { key }, setProgress);
      showToast(product ? t('shops.saved') : t('shops.listed'));
      if (product) router.back();
      else router.replace({ pathname: '/product/[id]', params: { id: saved.id } });
    } catch (e) {
      setError(errorMessage(e, t));
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={[styles.fill, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.md, paddingBottom: space.lg }}>
        {shop.suspended ? (
          <View accessibilityRole="alert" style={[styles.box, { borderColor: colors.danger, gap: 2 }]}>
            <Text variant="bodyStrong" color={colors.danger}>{t('sellers.suspendedTitle')}</Text>
            <Text muted>{t('shops.suspendedNoEdit')}</Text>
          </View>
        ) : null}

        <Section title={t('shops.photos')} body={t('shops.photosBody', { max: MAX_PRODUCT_PHOTOS })}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs, paddingTop: 6, paddingRight: 6 }}>
            {photos.map((photo, i) => (
              <View key={photo.kind === 'kept' ? photo.id : photo.key}>
                <Pressable onPress={() => makeCover(i)} disabled={i === 0} accessibilityRole="button"
                  accessibilityLabel={i === 0 ? t('shops.coverPhoto') : t('shops.makeCover', { n: i + 1 })}
                  style={[styles.thumb, { backgroundColor: colors.surfaceMuted, borderColor: i === 0 ? colors.primary : colors.border }]}>
                  {photo.kind === 'new' || photo.uri ? (
                    <Image source={{ uri: photo.kind === 'new' ? photo.picked.uri : photo.uri! }} style={StyleSheet.absoluteFill}
                      contentFit="cover" accessibilityIgnoresInvertColors />
                  ) : <Icon name="image" color={colors.textMuted} />}
                  {i === 0 ? (
                    <View style={[styles.coverTag, { backgroundColor: colors.primary }]}>
                      <Text variant="caption" color={colors.onPrimary} maxFontSizeMultiplier={maxFontScale.compact}>{t('shops.cover')}</Text>
                    </View>
                  ) : null}
                </Pressable>
                <Pressable onPress={() => removePhoto(i)} accessibilityRole="button" accessibilityLabel={t('shops.removePhoto', { n: i + 1 })}
                  hitSlop={8} testID={`product-photo-remove-${i}`} style={[styles.remove, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Icon name="close" size={14} color={colors.text} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
          {room > 0 ? (
            <View style={[styles.row, { gap: space.xs }]}>
              <Button kind="secondary" label={t('media.takePhoto')} onPress={() => void addPhotos('camera')} style={styles.fill}
                testID="product-camera" />
              <Button kind="secondary" label={t('media.chooseFromLibrary')} onPress={() => void addPhotos('library')} style={styles.fill}
                testID="product-library" />
            </View>
          ) : null}
        </Section>

        <Section title={t('shops.details')}>
          <TextField label={t('shops.name')} value={name} onChangeText={setName} maxLength={MAX_PRODUCT_NAME} autoCapitalize="sentences"
            error={shown('name')} onBlur={leave('name')} testID="product-name" />
          <View style={{ gap: space.xs }}>
            <Text variant="caption" muted>{t('sellers.category')}</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel={t('sellers.category')} style={styles.chips}>
              {SHOP_CATEGORIES.map((c) => {
                const on = category === c;
                return (
                  <Pressable key={c} onPress={() => setCategory(c)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                    accessibilityLabel={t(`sellers.categories.${c}`)} testID={`product-category-${c}`}
                    style={[styles.chip, { backgroundColor: on ? colors.primary : colors.surface, borderColor: on ? colors.primary : colors.border }]}>
                    <Text variant="chip" color={on ? colors.onPrimary : colors.text} maxFontSizeMultiplier={maxFontScale.compact}>
                      {t(`sellers.categories.${c}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <TextField label={t('shops.price')} value={price} onChangeText={(v) => setPrice(digits(v))} keyboardType="number-pad"
            maxLength={9} error={shown('price')} onBlur={leave('price')}
            helper={priceValue !== null ? formatTzs(priceValue) : t('shops.priceHelper')} testID="product-price" />
          <TextField label={t('shops.descriptionLabel')} value={description} onChangeText={setDescription}
            maxLength={MAX_PRODUCT_DESCRIPTION} multiline helper={t('shops.descriptionHelper')} testID="product-description" />
        </Section>

        <Section title={t('shops.stock')}>
          <View style={styles.switchRow}>
            <View style={styles.fill}>
              <Text variant="bodyStrong">{t('shops.hasOptions')}</Text>
              <Text variant="caption" muted>{t('shops.hasOptionsBody')}</Text>
            </View>
            <Switch value={hasOptions} onValueChange={setHasOptions} accessibilityLabel={t('shops.hasOptions')} testID="product-has-options" />
          </View>
          {hasOptions ? (
            <View style={{ gap: space.xs }}>
              {rows.map((r, i) => (
                <View key={r.key} style={[styles.row, { gap: space.xs }]}>
                  <View style={styles.optionName}>
                    <TextField label={t('shops.optionName', { n: i + 1 })} value={r.label} maxLength={MAX_OPTION_LABEL}
                      placeholder={t('shops.optionPlaceholder')} onBlur={leave('options')} testID={`product-option-${i}`}
                      onChangeText={(v) => setRows((was) => was.map((x) => (x.key === r.key ? { ...x, label: v } : x)))} />
                  </View>
                  <View style={styles.optionStock}>
                    <TextField label={t('shops.inStock')} value={r.stock} keyboardType="number-pad" maxLength={6} onBlur={leave('options')}
                      testID={`product-option-stock-${i}`}
                      onChangeText={(v) => setRows((was) => was.map((x) => (x.key === r.key ? { ...x, stock: digits(v) } : x)))} />
                  </View>
                  <Pressable onPress={() => setRows((was) => was.filter((x) => x.key !== r.key))} disabled={rows.length <= 1}
                    accessibilityRole="button" accessibilityLabel={t('shops.removeOption', { n: i + 1 })} hitSlop={6}
                    style={[styles.removeOption, { opacity: rows.length <= 1 ? 0.3 : 1 }]}>
                    <Icon name="close" size={18} color={colors.textMuted} />
                  </Pressable>
                </View>
              ))}
              <FormMessage text={shown('options')} />
              {rows.length < MAX_OPTIONS ? (
                <Button kind="soft" label={t('shops.addOption')} testID="product-add-option"
                  onPress={() => setRows((was) => [...was, { key: rowKey(), label: '', stock: '1' }])} />
              ) : null}
            </View>
          ) : (
            <TextField label={t('shops.inStock')} value={stock} onChangeText={(v) => setStock(digits(v))} keyboardType="number-pad"
              maxLength={6} error={shown('stock')} onBlur={leave('stock')} helper={t('shops.stockHelper')} testID="product-stock" />
          )}
        </Section>

        <Section title={t('shops.gettingIt')}>
          <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface, gap: 2 }]}>
            <Text variant="bodyStrong">
              {shop.deliveryFeeTzs > 0 ? t('shops.deliveryFee', { fee: formatTzs(shop.deliveryFeeTzs) }) : t('shops.freeDelivery')}
            </Text>
            <Text variant="caption" muted>{t('shops.deliveryFromShop')}</Text>
          </View>
          <View style={styles.switchRow}>
            <View style={styles.fill}>
              <Text variant="bodyStrong">{t('shops.pickupAllowed')}</Text>
              <Text variant="caption" muted>{shop.offersPickup ? t('shops.pickupAllowedBody') : t('shops.pickupShopOff')}</Text>
            </View>
            <Switch value={pickup} onValueChange={setPickup} accessibilityLabel={t('shops.pickupAllowed')} testID="product-pickup" />
          </View>
        </Section>

        <FormMessage text={error} />
        <Button label={product ? t('shops.save') : t('shops.list')} onPress={() => void submit()} loading={busy}
          disabled={!valid} testID="product-submit" />
        {busy && photos.some((p) => p.kind === 'new') ? (
          <Text variant="caption" muted accessibilityLiveRegion="polite" style={styles.textCenter}>
            {t('shops.uploading', { percent: Math.round(progress * 100) })}
          </Text>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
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

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
  textCenter: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, minHeight: 34, justifyContent: 'center' },
  thumb: { width: 88, height: 88, borderRadius: radius.md, borderWidth: 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  coverTag: { position: 'absolute', left: 4, bottom: 4, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 1 },
  remove: { position: 'absolute', top: -6, right: -6, width: 24, height: 24, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  box: { borderWidth: 1, borderRadius: radius.md, padding: 14 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  optionName: { flex: 3 },
  optionStock: { flex: 2 },
  removeOption: { minWidth: touchTarget * 0.8, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
});
