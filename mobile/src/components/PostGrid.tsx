// A posts grid as Baraza's mosaic (App Flow §8.2–8.3; Design Brief §16.8), used by a profile, Saved
// and a hashtag (BR-FD-11). Rows of three rounded tiles: every other row is a feature row, one big
// tile beside two stacked small ones, the big one alternating left and right; the rows between are
// three small tiles. A feature row with fewer than three posts (the end of the list) is a plain one.
// Your own grid also shows posts still processing, failed or removed. A tile is badged when there is
// more to the post than the one thumbnail: a play triangle for a video (BR-CT-07), a stack for a
// carousel (BR-CT-09).
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { GridItem } from '@/api/posts';
import { useTheme } from '@/theme/ThemeProvider';
import { squircle } from '@/theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

/** Tiles in a row, and the gap between them and between rows. */
export const GRID_COLUMNS = 3;
export const GRID_GAP = 6;
/** The grid's side margin. */
const GRID_MARGIN = 12;

export interface MosaicRow {
  key: string;
  kind: 'featureLeft' | 'featureRight' | 'plain';
  items: GridItem[];
}

/** Items → mosaic rows: feature-left, plain, feature-right, plain, and again. */
export function mosaicRows(items: GridItem[]): MosaicRow[] {
  const rows: MosaicRow[] = [];
  for (let i = 0, r = 0; i < items.length; i += GRID_COLUMNS, r++) {
    const chunk = items.slice(i, i + GRID_COLUMNS);
    const wanted = r % 4 === 0 ? 'featureLeft' : r % 4 === 2 ? 'featureRight' : 'plain';
    rows.push({ key: chunk[0]!.id, kind: chunk.length === GRID_COLUMNS ? wanted : 'plain', items: chunk });
  }
  return rows;
}

function ThumbView({ item, size }: { item: GridItem; size: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors, overlay } = useTheme();
  const badge = item.type === 'VIDEO' ? 'play' : item.mediaCount > 1 ? 'carousel' : null;
  const label = item.status === 'PROCESSING' ? t('create.processing')
    : item.status === 'FAILED' ? t('create.failed')
    : item.status === 'HIDDEN' ? t('feed.removed')
    : null;

  return (
    <Pressable onPress={() => router.push({ pathname: '/p/[id]', params: { id: item.id } })}
      accessibilityRole="button"
      accessibilityLabel={label ?? (item.type === 'VIDEO' ? t('feed.openVideo')
        : item.mediaCount > 1 ? t('feed.openCarousel', { count: item.mediaCount })
        : t('feed.openPost'))}
      style={[styles.tile, { width: size, height: size, backgroundColor: colors.surfaceMuted }]}>
      {item.thumbUrl ? (
        <Image source={{ uri: item.thumbUrl }} placeholder={item.blurhash ? { blurhash: item.blurhash } : undefined}
          recyclingKey={item.id} contentFit="cover" transition={100} style={styles.fill} accessibilityIgnoresInvertColors />
      ) : null}
      {badge ? (
        <View style={[styles.badge, { backgroundColor: overlay.scrim }]} pointerEvents="none">
          <Icon name={badge} size={14} color={overlay.onScrim} />
        </View>
      ) : null}
      {label ? (
        <View style={[StyleSheet.absoluteFill, styles.overlay]}>
          <Text variant="caption" color={overlay.onScrim} style={styles.center}>{label}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export const GridThumb = memo(ThumbView, (a, b) => a.item === b.item && a.size === b.size);

/** One mosaic row, laid out for the screen's width. */
function MosaicRowView({ row }: { row: MosaicRow }) {
  const { width } = useWindowDimensions();
  const small = (width - 2 * GRID_MARGIN - (GRID_COLUMNS - 1) * GRID_GAP) / GRID_COLUMNS;
  const big = small * 2 + GRID_GAP;
  const [a, b, c] = row.items;

  if (row.kind === 'plain') {
    return (
      <View style={styles.row}>
        {row.items.map((item) => <GridThumb key={item.id} item={item} size={small} />)}
      </View>
    );
  }
  const stack = (
    <View style={styles.stack}>
      <GridThumb item={b!} size={small} />
      <GridThumb item={c!} size={small} />
    </View>
  );
  return (
    <View style={styles.row}>
      {row.kind === 'featureRight' ? stack : null}
      <GridThumb item={a!} size={big} />
      {row.kind === 'featureLeft' ? stack : null}
    </View>
  );
}

export const GridRow = memo(MosaicRowView, (x, y) => x.row === y.row);

const styles = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: 'row', gap: GRID_GAP, paddingHorizontal: GRID_MARGIN, marginBottom: GRID_GAP },
  stack: { gap: GRID_GAP },
  tile: { borderRadius: 16, overflow: 'hidden' },
  overlay: { backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 4 },
  badge: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: squircle(24), alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
});
