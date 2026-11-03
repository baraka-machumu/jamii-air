// The full-screen photo viewer: a tap on a photo on the post itself opens it (App Flow §5). Pinch
// to zoom up to 4×, drag to look around, double-tap to zoom in on a spot and again to see the
// whole photo. A carousel swipes from photo to photo while none is zoomed. ✕, Back or a swipe up
// or down on a photo that is not zoomed closes it.
//
// Built on React Native's own responder system and Animated rather than a gesture library:
// gesture-handler and reanimated are not in the app's native build, and this way the viewer ships
// as an EAS Update. It shows the file the card already loaded, so opening a photo costs no data
// (BRS §11). The arithmetic is in media/zoom.ts.
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Animated, FlatList, type GestureResponderEvent, type LayoutChangeEvent, Modal, PanResponder, Pressable, StyleSheet,
  useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { PostMediaItem } from '@/api/posts';
import {
  clampView, distance, doubleTap, FITTED, fitted, MAX_ZOOM, midpoint, MIN_PINCH, type Point, type Size,
  type View as Zoom, zoomAbout,
} from '@/media/zoom';
import { useTheme } from '@/theme/ThemeProvider';
import { Icon } from './Icon';
import { Text } from './Text';

/** Two taps closer than this are a double-tap (the same window as a double-tap like on the card). */
const DOUBLE_TAP_MS = 250;
/** A touch that moves less than this is a tap. */
const TAP_SLOP = 10;
/** How far a photo at its fitted size is dragged up or down, or how fast, before it closes. */
const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 1;

export function PhotoViewer({ photos, start, label, onClose }: {
  photos: PostMediaItem[];
  start: number;
  /** What a screen reader calls each photo ("Photo by juma"). */
  label: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { overlay } = useTheme();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [frame, setFrame] = useState<Size>({ width: window.width, height: window.height });
  const [page, setPage] = useState(start);
  // While a photo is zoomed or being pinched, the pager stays put so a drag looks around the photo.
  const [locked, setLocked] = useState(false);
  // How far the photo has been dragged towards closing; the black behind it fades as it goes.
  const [drag] = useState(() => new Animated.Value(0));

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width !== frame.width || height !== frame.height) setFrame({ width, height });
  };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <StatusBar style="light" />
      <View testID="photo-viewer" accessibilityViewIsModal style={styles.fill} onLayout={onLayout}>
        <Animated.View style={[StyleSheet.absoluteFill, {
          backgroundColor: overlay.behindVideo,
          opacity: drag.interpolate({ inputRange: [0, 2 * DISMISS_DISTANCE], outputRange: [1, 0.3], extrapolate: 'clamp' }),
        }]} />
        <FlatList data={photos} keyExtractor={(item) => item.id} horizontal pagingEnabled scrollEnabled={!locked}
          showsHorizontalScrollIndicator={false} initialScrollIndex={start}
          getItemLayout={(_, index) => ({ length: frame.width, offset: frame.width * index, index })}
          onMomentumScrollEnd={(event) => setPage(Math.round(event.nativeEvent.contentOffset.x / frame.width))}
          renderItem={({ item }) => (
            <ZoomablePhoto item={item} frame={frame} label={label} drag={drag} onZoom={setLocked} onDismiss={onClose} />
          )} />
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={8}
          style={[styles.close, { top: insets.top + 8, backgroundColor: overlay.scrim }]}>
          <Icon name="close" size={22} color={overlay.onScrim} />
        </Pressable>
        {photos.length > 1 ? (
          <View style={[styles.counter, { top: insets.top + 16, backgroundColor: overlay.scrim }]} pointerEvents="none">
            <Text variant="caption" color={overlay.onScrim}>
              {t('feed.carouselPosition', { position: page + 1, total: photos.length })}
            </Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/** Where one touch sequence began, whether it can still be a tap, and whether it is dragging the photo away. */
type Gesture = { start: Zoom; touches: number; focal: Point; spread: number; tap: boolean; at: number; dismissing?: boolean };

/**
 * One photo, which takes every touch on it. It does not block the pager natively, so on a photo
 * at its fitted size a sideways swipe is still the pager's; zooming locks the pager (`onZoom`),
 * and from then on a drag pans the photo.
 */
const ZoomablePhoto = memo(function ZoomablePhoto({ item, frame, label, drag, onZoom, onDismiss }: {
  item: PostMediaItem; frame: Size; label: string; drag: Animated.Value;
  onZoom: (zoomed: boolean) => void; onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const photo = fitted(frame, item.width && item.height ? item.width / item.height : null);

  // What is on screen: Animated values for the screen, a ref for the handlers (never read in render).
  const [values] = useState(() => ({ scale: new Animated.Value(1), x: new Animated.Value(0), y: new Animated.Value(0) }));
  const view = useRef<Zoom>(FITTED);
  const gesture = useRef<Gesture | null>(null);
  const lastTap = useRef(0);

  const geometry = useRef({ frame, photo, onZoom, onDismiss });
  useEffect(() => { geometry.current = { frame, photo, onZoom, onDismiss }; }, [frame, photo, onZoom, onDismiss]);

  const show = (next: Zoom) => {
    view.current = next;
    values.scale.setValue(next.scale);
    values.x.setValue(next.x);
    values.y.setValue(next.y);
  };

  const settle = (next: Zoom) => {
    view.current = next;
    geometry.current.onZoom(next.scale > 1);
    const to = (value: Animated.Value, toValue: number) => Animated.spring(value, { toValue, bounciness: 0, useNativeDriver: true });
    Animated.parallel([to(values.scale, next.scale), to(values.x, next.x), to(values.y, next.y), to(drag, 0)]).start();
  };

  /** Touches measured from the frame's centre, where the scale pivots (the viewer fills the screen). */
  const centred = (event: GestureResponderEvent): Point[] => {
    const { frame: f } = geometry.current;
    return event.nativeEvent.touches.map((touch) => ({ x: touch.pageX - f.width / 2, y: touch.pageY - f.height / 2 }));
  };

  /** A finger came down or lifted: carry on from where the photo is now. */
  const begin = (points: Point[], tap: boolean, at: number): Gesture => {
    const [a = { x: 0, y: 0 }, b] = points;
    if (b) geometry.current.onZoom(true);
    return { start: view.current, touches: points.length, focal: b ? midpoint(a, b) : a, spread: b ? distance(a, b) : 0, tap, at };
  };

  const end = (velocity: number) => {
    const current = gesture.current;
    gesture.current = null;
    if (!current) return;
    const { frame: f, photo: p, onDismiss: dismiss } = geometry.current;

    if (current.tap) {
      const now = Date.now();
      if (now - lastTap.current < DOUBLE_TAP_MS) {
        lastTap.current = 0;
        settle(doubleTap(view.current, current.focal, f, p));
      } else {
        lastTap.current = now;
      }
      return;
    }
    // A drag on a photo at its fitted size: far or fast enough closes the viewer, otherwise it goes back.
    if (current.dismissing && (Math.abs(view.current.y) > DISMISS_DISTANCE || Math.abs(velocity) > DISMISS_VELOCITY)) {
      dismiss();
      return;
    }
    settle(clampView(view.current, f, p));
  };

  // The handlers read the refs only when a touch event fires, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    // Zoomed or pinching, the touch stays here; otherwise the pager may take a sideways swipe.
    onPanResponderTerminationRequest: () => view.current.scale <= 1 && (gesture.current?.touches ?? 1) < 2,
    onShouldBlockNativeResponder: () => false,
    onPanResponderGrant: (event) => { gesture.current = begin(centred(event), true, Date.now()); },
    onPanResponderMove: (event) => {
      const points = centred(event);
      let current = gesture.current;
      if (!current) return;
      if (points.length !== current.touches) current = gesture.current = begin(points, false, current.at);
      const [a, b] = points;
      if (!a) return;

      if (b) {
        current.tap = false;
        const scale = Math.min(MAX_ZOOM, Math.max(MIN_PINCH, current.start.scale * distance(a, b) / (current.spread || 1)));
        show(zoomAbout(current.start, current.focal, midpoint(a, b), scale));
        return;
      }
      const dx = a.x - current.focal.x;
      const dy = a.y - current.focal.y;
      if (Math.abs(dx) > TAP_SLOP || Math.abs(dy) > TAP_SLOP) current.tap = false;
      if (current.start.scale > 1) {
        const { frame: f, photo: p } = geometry.current;
        show(clampView({ scale: current.start.scale, x: current.start.x + dx, y: current.start.y + dy }, f, p));
      } else if (!current.tap && Math.abs(dy) > Math.abs(dx)) {
        current.dismissing = true;
        show({ scale: 1, x: 0, y: dy });
        drag.setValue(Math.abs(dy));
      }
    },
    onPanResponderRelease: (_event, state) => end(state.vy),
    onPanResponderTerminate: () => {
      if (gesture.current) gesture.current.tap = false;
      end(0);
    },
  }));

  return (
    <View {...responder.panHandlers} style={{ width: frame.width, height: frame.height }}>
      <Animated.View style={{
        width: frame.width, height: frame.height,
        transform: [{ translateX: values.x }, { translateY: values.y }, { scale: values.scale }],
      }}>
        <Image source={item.url ? { uri: item.url } : null} placeholder={item.blurhash ? { blurhash: item.blurhash } : undefined}
          recyclingKey={item.id} contentFit="contain" accessible accessibilityLabel={label} accessibilityHint={t('feed.zoomHint')}
          accessibilityIgnoresInvertColors style={styles.fill} />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  close: { position: 'absolute', right: 12, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  counter: { position: 'absolute', alignSelf: 'center', paddingHorizontal: 10, paddingVertical: 2, borderRadius: 10 },
});
