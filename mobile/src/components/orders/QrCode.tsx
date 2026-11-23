// Scan to pay (P-2, design §5.3): the bill's QR payload drawn as a code any banking or wallet app
// reads. Dark modules on white with a 4-module quiet zone, whatever the theme: scanners need the
// contrast. Drawn with react-native-svg (already in the build); `qrcode` (MIT) makes the matrix.
import QRCode from 'qrcode';
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

const QUIET = 4;
const LIGHT = '#FFFFFF';
const DARK = '#000000';

/** The modules as one SVG path, and the side in modules (quiet zone included). */
export function qrPath(value: string): { d: string; side: number } {
  const { modules } = QRCode.create(value, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (modules.data[y * n + x]) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    }
  }
  return { d, side: n + QUIET * 2 };
}

export function QrCode({ value, size, label }: { value: string; size: number; label: string }) {
  const { d, side } = useMemo(() => qrPath(value), [value]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} testID="pay-qr">
      <Svg width={size} height={size} viewBox={`0 0 ${side} ${side}`}>
        <Rect width={side} height={side} fill={LIGHT} />
        <Path d={d} fill={DARK} />
      </Svg>
    </View>
  );
}
