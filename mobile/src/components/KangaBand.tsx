// The kanga band (Baraza, Design Brief §16.3): the patterned border of an East African kanga, a run
// of diamonds and dots. Decoration only, at most once per screen: the profile cover, empty states.
import Svg, { Circle, Defs, Path, Pattern, Rect } from 'react-native-svg';

export function KangaBand({ height = 12, diamond, dot }: { height?: number; diamond: string; dot: string }) {
  const w = height * 2;
  const h = height / 2;
  return (
    <Svg width="100%" height={height} accessible={false} importantForAccessibility="no-hide-descendants">
      <Defs>
        <Pattern id="kanga" width={w} height={height} patternUnits="userSpaceOnUse">
          <Path d={`M0 ${h} L${h} 0 L${height} ${h} L${h} ${height} Z`} fill={diamond} />
          <Circle cx={height * 1.5} cy={h} r={height * 0.21} fill={dot} />
        </Pattern>
      </Defs>
      <Rect width="100%" height={height} fill="url(#kanga)" />
    </Svg>
  );
}
