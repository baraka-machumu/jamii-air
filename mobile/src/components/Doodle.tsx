// Hand-drawn doodles (Design Brief §16.14): small ink drawings for empty states and Welcome, so a
// quiet screen looks drawn by a person rather than generated. Loose ink lines over a soft blob, and
// the colour printed a few points off the line, as a riso print or a hand-coloured sketch would be.
// Decoration only: hidden from screen readers, the text beside it says what it means.
import type { ReactNode } from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';

export type DoodleName = 'chat' | 'feed' | 'stories' | 'bell' | 'rooms' | 'shop' | 'saved' | 'comments' | 'people' | 'shield' | 'tag';
export type DoodleTone = 'brand' | 'primary' | 'accent';

interface Ink {
  ink: string;
  paper: string;
  soft: string;
  pop: string;
  /** A second colour for one small detail (a heart, a sun). */
  dot: string;
}

const LINE = { strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
/** How far the colour is printed off the line. */
const MISS = 'translate(4 3.5)';

/** A shape coloured off-register: the fill shifted, the ink line where it belongs. */
function Riso({ d, c, fill }: { d: string; c: Ink; fill?: string }) {
  return (
    <>
      <Path d={d} fill={fill ?? c.pop} opacity={0.9} transform={MISS} />
      <Path d={d} stroke={c.ink} {...LINE} />
    </>
  );
}

/** A four-point glint, drawn as two short strokes. */
function Glint({ x, y, r = 5, color }: { x: number; y: number; r?: number; color: string }) {
  return <Path d={`M${x} ${y - r}v${2 * r}M${x - r} ${y}h${2 * r}`} stroke={color} {...LINE} strokeWidth={2.2} />;
}

const HEART = (x: number, y: number, s = 1) =>
  `M${x} ${y + 9 * s}C${x - 9 * s} ${y + 3 * s} ${x - 9 * s} ${y - 5 * s} ${x - 4 * s} ${y - 6 * s}C${x - 2 * s} ${y - 6.5 * s} ${x} ${y - 4.5 * s} ${x} ${y - 2.5 * s}C${x} ${y - 4.5 * s} ${x + 2 * s} ${y - 6.5 * s} ${x + 4 * s} ${y - 6 * s}C${x + 9 * s} ${y - 5 * s} ${x + 9 * s} ${y + 3 * s} ${x} ${y + 9 * s}Z`;

/** Two blobs, so neighbouring screens do not wear the same shape. */
const BLOB = [
  'M22 64C18 36 46 16 80 17C116 18 142 34 140 62C138 92 110 107 78 105C44 103 26 90 22 64Z',
  'M28 56C32 28 64 12 94 19C124 26 144 52 133 78C122 102 88 110 60 101C34 93 25 78 28 56Z',
];

const SCENES: Record<DoodleName, { blob: 0 | 1; draw: (c: Ink) => ReactNode }> = {
  chat: {
    blob: 0,
    draw: (c) => (
      <>
        <Path d="M44 30C62 26 90 27 101 33C109 38 109 64 101 71C91 77 68 77 57 75L43 88L46 73C35 68 33 39 44 30Z" stroke={c.ink} {...LINE} fill={c.paper} />
        <Circle cx={58} cy={52} r={3.3} fill={c.ink} />
        <Circle cx={71} cy={51} r={3.3} fill={c.ink} />
        <Circle cx={84} cy={52} r={3.3} fill={c.ink} />
        <Riso c={c} d="M97 59C108 55 126 55 132 61C138 67 136 82 128 86L131 97L120 89C108 91 98 86 95 78C92 70 92 62 97 59Z" />
        <Path d={HEART(114, 71, 0.8)} fill={c.paper} />
        <Glint x={127} y={31} color={c.ink} />
        <Circle cx={30} cy={42} r={2.4} fill={c.ink} />
      </>
    ),
  },
  feed: {
    blob: 1,
    draw: (c) => (
      <>
        <G transform="rotate(8 82 60)">
          <Path d="M52 26L110 25C112 25 113 27 113 29L112 94C112 96 111 97 109 97L53 96C51 96 50 95 50 93L50 28C50 27 51 26 52 26Z" stroke={c.ink} {...LINE} fill={c.paper} />
        </G>
        <G transform="rotate(-7 80 60)">
          <Path d="M49 22L109 23C111 23 112 24 112 26L111 94C111 96 110 97 108 97L49 96C47 96 46 95 46 93L47 24C47 23 48 22 49 22Z" stroke={c.ink} {...LINE} fill={c.paper} />
          <Riso c={c} d="M54 30L104 30L104 74L54 74Z" fill={c.soft} />
          <Path d="M54 72L68 56L78 65L89 51L104 68" stroke={c.ink} {...LINE} />
          <Circle cx={92} cy={39} r={5.5} fill={c.dot} transform={MISS} />
          <Circle cx={92} cy={39} r={5.5} stroke={c.ink} {...LINE} />
          <Path d="M58 85C64 82 70 87 77 84C82 82 86 85 90 84" stroke={c.ink} {...LINE} strokeWidth={2} />
        </G>
        <Path d={HEART(128, 40)} fill={c.pop} transform={MISS} />
        <Path d={HEART(128, 40)} stroke={c.ink} {...LINE} />
        <Glint x={32} y={34} color={c.ink} />
      </>
    ),
  },
  stories: {
    blob: 0,
    draw: (c) => (
      <>
        <Path d="M60 18L100 18C112 18 118 24 118 36L118 80C118 92 112 98 100 98L60 98C48 98 42 92 42 80L42 36C42 24 48 18 60 18Z"
          stroke={c.pop} {...LINE} strokeDasharray="9 7" />
        <Path d="M63 27L97 27C105 27 109 31 109 39L109 77C109 85 105 89 97 89L63 89C55 89 51 85 51 77L51 39C51 31 55 27 63 27Z" stroke={c.ink} {...LINE} fill={c.paper} />
        <Riso c={c} d="M80 37C87 37 91 42 91 48C91 55 86 59 80 59C73 59 69 54 69 48C69 42 73 37 80 37Z" fill={c.soft} />
        <Path d="M63 82C65 70 72 65 80 65C88 65 95 70 97 82" stroke={c.ink} {...LINE} />
        <Path d="M108 78C116 76 124 80 125 88C126 96 118 101 111 99L104 103L105 96C100 92 100 80 108 78Z" fill={c.dot} transform={MISS} />
        <Path d="M108 78C116 76 124 80 125 88C126 96 118 101 111 99L104 103L105 96C100 92 100 80 108 78Z" stroke={c.ink} {...LINE} />
        <Path d="M112 84v10M107 89h10" stroke={c.paper} {...LINE} strokeWidth={2.4} />
        <Glint x={30} y={30} color={c.ink} />
      </>
    ),
  },
  bell: {
    blob: 1,
    draw: (c) => (
      <>
        <G transform="rotate(-10 80 58)">
          <Riso c={c} d="M62 77C65 71 63 53 69 44C73 37 87 37 91 44C97 53 95 71 98 77Z" />
          <Path d="M57 78C66 76 94 76 103 78" stroke={c.ink} {...LINE} />
          <Circle cx={80} cy={84} r={4.2} stroke={c.ink} {...LINE} />
          <Path d="M80 33L80 37" stroke={c.ink} {...LINE} />
        </G>
        <Path d="M45 44C40 50 39 61 42 68" stroke={c.ink} {...LINE} />
        <Path d="M112 40C118 47 119 57 116 65" stroke={c.ink} {...LINE} />
        <Path d={HEART(126, 28, 0.8)} fill={c.dot} transform={MISS} />
        <Path d={HEART(126, 28, 0.8)} stroke={c.ink} {...LINE} />
        <Circle cx={34} cy={84} r={2.4} fill={c.ink} />
      </>
    ),
  },
  rooms: {
    blob: 0,
    draw: (c) => (
      <>
        <Riso c={c} d="M54 50L95 33C99 32 102 35 102 39L102 81C102 85 99 88 95 87L54 70Z" />
        <Path d="M54 50L43 50C38 50 37 70 43 70L54 70" stroke={c.ink} {...LINE} fill={c.paper} />
        <Path d="M57 71L61 88C62 90 69 90 70 88L67 75" stroke={c.ink} {...LINE} />
        <Path d="M111 46C116 52 116 67 111 73" stroke={c.ink} {...LINE} />
        <Path d="M120 37C130 49 130 71 120 83" stroke={c.ink} {...LINE} />
        <Glint x={36} y={32} color={c.ink} />
        <Circle cx={132} cy={98} r={2.4} fill={c.ink} />
      </>
    ),
  },
  shop: {
    blob: 1,
    draw: (c) => (
      <>
        <Path d="M66 46C65 33 72 27 80 27C88 27 95 33 94 46" stroke={c.ink} {...LINE} />
        <Riso c={c} d="M49 45L111 46L105 94C105 96 103 98 101 98L59 98C57 98 55 96 55 94Z" fill={c.paper} />
        {[60, 72, 84, 96].map((x) => (
          <Path key={x} d={`M${x} 64L${x + 5} 59L${x + 10} 64L${x + 5} 69Z`} fill={c.dot} />
        ))}
        <Path d="M53 58C70 57 92 57 108 58M52 71C70 72 92 72 107 71" stroke={c.ink} {...LINE} strokeWidth={1.8} />
        <Glint x={124} y={34} color={c.ink} />
        <Circle cx={34} cy={78} r={2.4} fill={c.ink} />
      </>
    ),
  },
  saved: {
    blob: 0,
    draw: (c) => (
      <>
        <Riso c={c} d="M61 24L99 25C101 25 103 27 103 29L102 95L81 80L59 95L58 28C58 26 59 24 61 24Z" />
        <Path d="M80 39L84 48L93 49L86 55L88 64L80 59L72 64L74 55L67 49L76 48Z" stroke={c.ink} {...LINE} strokeWidth={2} fill={c.paper} />
        <Glint x={122} y={36} color={c.ink} />
        <Glint x={38} y={78} r={4} color={c.ink} />
      </>
    ),
  },
  comments: {
    blob: 1,
    draw: (c) => (
      <>
        <Riso c={c} d="M42 29C62 25 101 26 113 33C121 38 121 66 113 73C102 80 74 80 62 78L46 92L49 76C37 70 32 38 42 29Z" fill={c.paper} />
        <Path d="M54 44C61 41 68 47 75 44C82 41 89 46 97 43" stroke={c.ink} {...LINE} />
        <Path d="M54 57C62 54 70 60 78 57C83 55 88 58 92 57" stroke={c.ink} {...LINE} />
        <Path d="M120 76L134 62L139 67L125 81L118 83Z" fill={c.dot} transform={MISS} />
        <Path d="M120 76L134 62L139 67L125 81L118 83Z" stroke={c.ink} {...LINE} />
        <Glint x={130} y={30} color={c.ink} />
      </>
    ),
  },
  people: {
    blob: 0,
    draw: (c) => (
      <>
        <Riso c={c} d="M44 40C44 33 48 30 55 30L71 30C78 30 81 33 81 40L81 74C81 81 78 84 71 84L55 84C48 84 44 81 44 74Z" fill={c.paper} />
        <Circle cx={56} cy={52} r={2.6} fill={c.ink} />
        <Circle cx={69} cy={52} r={2.6} fill={c.ink} />
        <Path d="M55 64C59 69 66 69 70 64" stroke={c.ink} {...LINE} />
        <Riso c={c} d="M86 34C86 27 90 24 97 24L113 24C120 24 123 27 123 34L123 68C123 75 120 78 113 78L97 78C90 78 86 75 86 68Z" />
        <Circle cx={98} cy={46} r={2.6} fill={c.ink} />
        <Circle cx={111} cy={46} r={2.6} fill={c.ink} />
        <Path d="M97 58C101 62 108 62 112 58" stroke={c.ink} {...LINE} />
        <Path d={HEART(84, 96, 0.7)} fill={c.dot} />
        <Glint x={132} y={92} r={4} color={c.ink} />
      </>
    ),
  },
  shield: {
    blob: 1,
    draw: (c) => (
      <>
        <Riso c={c} d="M80 22C91 30 103 33 112 33C113 65 101 86 80 97C59 86 47 65 48 33C57 33 69 30 80 22Z" fill={c.paper} />
        <Path d="M66 59L76 69L96 48" stroke={c.ink} {...LINE} strokeWidth={3.2} />
        <Glint x={126} y={40} color={c.ink} />
        <Circle cx={34} cy={74} r={2.4} fill={c.ink} />
      </>
    ),
  },
  tag: {
    blob: 0,
    draw: (c) => (
      <>
        <G transform="rotate(-12 80 62)">
          <Riso c={c} d="M48 40L91 39L116 62L91 85L48 84C44 84 42 82 42 78L42 46C42 42 44 40 48 40Z" fill={c.paper} />
          <Circle cx={54} cy={62} r={4} stroke={c.ink} {...LINE} />
          <Path d="M72 50L68 74M84 50L80 74M64 57L90 57M62 67L88 67" stroke={c.ink} {...LINE} strokeWidth={2.4} />
        </G>
        <Glint x={128} y={30} color={c.ink} />
        <Circle cx={32} cy={36} r={2.4} fill={c.ink} />
      </>
    ),
  },
};

export function useDoodleInk(tone: DoodleTone = 'brand'): Ink {
  const { colors } = useTheme();
  const pop = { brand: colors.brand, primary: colors.primary, accent: colors.accent }[tone];
  const soft = { brand: colors.brandSoft, primary: colors.primarySoft, accent: colors.accentSoft }[tone];
  return { ink: colors.text, paper: colors.surface, soft, pop, dot: tone === 'primary' ? colors.brand : colors.primary };
}

export function Doodle({ name, tone = 'brand', size = 168 }: { name: DoodleName; tone?: DoodleTone; size?: number }) {
  const c = useDoodleInk(tone);
  const scene = SCENES[name];
  return (
    <Svg width={size} height={size * 0.75} viewBox="0 0 160 120" accessible={false} importantForAccessibility="no-hide-descendants">
      <Path d={BLOB[scene.blob]} fill={c.soft} opacity={0.75} />
      {scene.draw(c)}
    </Svg>
  );
}

/** The little sun (morning, afternoon) or moon (evening) beside Home's greeting. */
export function DayMark({ evening, color, size = 16 }: { evening: boolean; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false} importantForAccessibility="no-hide-descendants">
      {evening ? (
        <Path d="M19.5 14.5A7.5 7.5 0 1 1 9.5 4.5a6 6 0 0 0 10 10Z" fill={color} />
      ) : (
        <>
          <Circle cx={12} cy={12} r={4.6} fill={color} />
          <Path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"
            stroke={color} strokeWidth={2} strokeLinecap="round" />
        </>
      )}
    </Svg>
  );
}

/**
 * Welcome's picture: a chat bubble, a photo and a shop bag drawn together on one blob, the three
 * things Kidili is for (Chat · Business · Shop).
 */
export function WelcomeDoodle({ width }: { width: number }) {
  const brand = useDoodleInk('brand');
  const primary = useDoodleInk('primary');
  const accent = useDoodleInk('accent');
  return (
    <Svg width={width} height={width * 0.8} viewBox="0 0 320 256" accessible={false} importantForAccessibility="no-hide-descendants">
      <Path d="M30 128C22 70 76 24 150 22C226 20 292 52 292 116C292 186 232 236 158 232C84 228 38 192 30 128Z" fill={brand.soft} opacity={0.8} />
      <G transform="translate(6 18) scale(1.05)">{SCENES.chat.draw(brand)}</G>
      <G transform="translate(150 6) scale(1.02)">{SCENES.feed.draw(primary)}</G>
      <G transform="translate(84 116) scale(1.0)">{SCENES.shop.draw(accent)}</G>
      <Glint x={286} y={208} color={brand.ink} />
      <Circle cx={22} cy={196} r={3} fill={brand.ink} />
    </Svg>
  );
}
