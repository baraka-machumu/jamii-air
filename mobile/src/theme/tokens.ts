// Design tokens (Design Brief §4, with the Kidili palette of §15.3). The one source of colour,
// type, spacing and shape for the app: components read them through useTheme(), never as literals.

export type ColorScheme = 'light' | 'dark';

export interface Palette {
  /** Screen background (Kidili cream in light). */
  bg: string;
  /** Cards, sheets, bars and inputs: they sit on `bg`. */
  surface: string;
  /** Chips, placeholders, chat and room backgrounds. */
  surfaceMuted: string;
  text: string;
  textMuted: string;
  /** Kidili terracotta: buttons, the active tab, the centre +. */
  primary: string;
  onPrimary: string;
  /** Tinted tile or chip behind a `primary` icon (non-text). */
  primarySoft: string;
  /** Kidili purple: logo, wordmark, story rings, own chat bubbles, links, unread counts. */
  brand: string;
  onBrand: string;
  /** Tinted tile or chip behind a `brand` icon or label. */
  brandSoft: string;
  accent: string;
  /** Tinted tile behind an `accent` icon (Udaku in the Create menu). */
  accentSoft: string;
  like: string;
  /** Behind a liked heart and its count: the Like chip once liked (Baraza). */
  likeSoft: string;
  danger: string;
  success: string;
  border: string;
}

/** Every text / background pair is WCAG 2.1 AA (≥ 4.5 : 1); tokens.test.ts checks it (BR-BN-05). */
export const palettes: Record<ColorScheme, Palette> = {
  light: {
    bg: '#FAF7F2',
    surface: '#FFFFFF',
    surfaceMuted: '#F3EEE6',
    text: '#1E1A16',
    textMuted: '#6B6259',
    primary: '#B4502A', // Kidili terracotta, darkened from #C0603A for AA
    onPrimary: '#FFFFFF',
    primarySoft: '#F8E9E1',
    brand: '#5B2EBF', // Kidili purple
    onBrand: '#FFFFFF',
    brandSoft: '#EEE8FB',
    accent: '#0F766E', // Lake Teal
    accentSoft: '#DCEFEC',
    like: '#D91C47', // darker than #E11D48, which is 4.4 : 1 on the cream
    likeSoft: '#FCE7EC',
    danger: '#B91C1C',
    success: '#15803D',
    border: '#ECE6DC',
  },
  dark: {
    bg: '#14121A',
    surface: '#1E1B25',
    surfaceMuted: '#27232F',
    text: '#F3EFE9',
    textMuted: '#A9A1B3',
    primary: '#F08A5D',
    onPrimary: '#14121A',
    primarySoft: '#3A241B',
    brand: '#C9B8F5',
    onBrand: '#14121A',
    brandSoft: '#2A2340',
    accent: '#2DD4BF',
    accentSoft: '#143A37',
    like: '#FB7185',
    likeSoft: '#3A1E27',
    danger: '#F87171',
    success: '#4ADE80',
    border: '#2E2A36',
  },
};

/**
 * Chrome drawn ON TOP of media — the carousel counter, a video's play button and duration
 * (BR-CT-07/09). Media is a photo or video, not a theme surface, so these do not change with the
 * colour scheme: the same translucent black and white read correctly over both.
 */
export const overlay = {
  scrim: 'rgba(0, 0, 0, 0.55)',
  onScrim: '#FFFFFF',
  /** Behind a playing video, so letterbox bars are black rather than grey. */
  behindVideo: '#000000',
  /** The Ocean's ground and its dark bottom bar (Design Brief §15.4), the same in both schemes. */
  ocean: '#0B0A0D',
  /** Inactive labels on the Ocean's bar: about 9 : 1 on `ocean`. */
  onOceanMuted: '#B7AFA6',
  /** The dock over the Ocean (Baraza): ink, and its open tab's pill. */
  dockOcean: '#1E1A16',
  dockOnOcean: 'rgba(255, 255, 255, 0.14)',
  /** Glass chips and the rail over a video (Baraza §16.6). */
  glass: 'rgba(255, 255, 255, 0.16)',
  glassDark: 'rgba(11, 10, 13, 0.42)',
  /** The Ocean video tile in the Create menu: deep water, white on it about 11 : 1. */
  oceanTile: '#173A44',
} as const;

/** 4-pt grid; screen side padding is `md`. */
export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32 } as const;

/**
 * 8 inputs · 12 sheets and dialogs · 16 tiles · 18 media inside a card · 24 cards and the + bubble
 * family (Baraza, Design Brief §16) · full pills.
 */
export const radius = { sm: 8, md: 12, lg: 16, media: 18, card: 24, full: 999 } as const;

/** Baraza's squircle (Design Brief §16.3): avatars and icon buttons are rounded squares, not circles. */
export const squircle = (size: number) => Math.round(size * 0.34);

/**
 * The + bubble (Design Brief §16.3): round with one tight corner, the Kidili speech-bubble mark.
 * `corner` is which corner points, as a chat bubble's tail does.
 */
export const bubble = (size: number, corner: 'bottomLeft' | 'bottomRight' = 'bottomLeft') => ({
  width: size, height: size, borderRadius: size / 2,
  [corner === 'bottomLeft' ? 'borderBottomLeftRadius' : 'borderBottomRightRadius']: Math.round(size * 0.14),
});

/** Nunito speaks (names, titles, chips, buttons); the system font reads (captions, comments). */
export const nunito = { bold: 'Nunito_700Bold', extraBold: 'Nunito_800ExtraBold', black: 'Nunito_900Black' } as const;
/** Onboarding and greeting headlines. */
export const displayFont = nunito.black;
/** The KIDILI wordmark's weight (Design Brief §15.2). */
export const wordmarkFont = nunito.black;

/** Custom faces carry their own weight: no fontWeight beside them, or Android fakes a bold. */
export const type = {
  display: { fontSize: 28, lineHeight: 34, fontFamily: nunito.black },
  heading: { fontSize: 24, lineHeight: 30, fontFamily: nunito.black },
  title: { fontSize: 20, lineHeight: 26, fontFamily: nunito.extraBold },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontFamily: nunito.extraBold },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  button: { fontSize: 15, lineHeight: 20, fontFamily: nunito.extraBold },
  chip: { fontSize: 14, lineHeight: 18, fontFamily: nunito.bold },
} as const;

/**
 * Initials avatars get one of these by name, so people tell each other apart at a glance (Baraza,
 * Design Brief §16.2). Letter on tile ≥ 4.5 : 1 in both schemes (tokens.test.ts).
 */
export const avatarTones: Record<ColorScheme, { bg: string; fg: string }[]> = {
  light: [
    { bg: '#E4DCF7', fg: '#5B2EBF' },
    { bg: '#D5EBE8', fg: '#0B5E57' },
    { bg: '#F4E4C2', fg: '#7A4F00' },
    { bg: '#F8E9E1', fg: '#9A4120' },
  ],
  dark: [
    { bg: '#2A2340', fg: '#C9B8F5' },
    { bg: '#143A37', fg: '#2DD4BF' },
    { bg: '#3A2E14', fg: '#F2C86B' },
    { bg: '#3A241B', fg: '#F08A5D' },
  ],
};

export type TypeVariant = keyof typeof type;

/** Minimum touch target (Design Brief §8). */
export const touchTarget = 44;

/**
 * How far text may grow with the OS font size (task 3.12.c). Android and iOS allow roughly 2x,
 * which a screen that can scroll handles: `text` lets it grow nearly that far. `compact` is for
 * text inside something of a fixed height - a pill button, an input row, a badge, a tab - where a
 * larger size would be clipped instead of read. The cap is a ceiling, not a target: at the phone's
 * default (1) nothing changes.
 */
export const maxFontScale = { text: 1.8, compact: 1.3 } as const;
