import { Platform } from 'react-native';

/**
 * FitGen design tokens — "FitGen Cinematic", the same system as the native iPhone app
 * (`ios-native/FitGen/Design/Theme.swift`): near-black screens, one amber accent, condensed
 * uppercase display type (Oswald) over Inter, warm side-lit photos, hairline borders, no shadows.
 * Dark only: both schemes resolve to the same palette. Legacy names (volt, surfaceSunken…) are kept
 * so every screen picks up the new look.
 */
const Cinematic = {
  /** The single accent (amber). Fills: chips, selected day, CTA, active tab. */
  volt: '#f2b23a',
  /** Pressed state of an accent surface. */
  voltStrong: '#ffc95e',
  /** Dim amber track / soft highlight. */
  voltSoft: '#3a2d1a',
  /** Accent as text and small icons. */
  voltInk: '#f2b23a',
  /** Text and icons on top of the accent. Never white on amber. */
  onVolt: '#1a1208',

  ink: '#f5f0e8',
  /** Body copy on cards (warmer, a little dimmer than ink). */
  inkBody: '#d6cec3',
  inkMuted: '#a8a096',
  danger: '#ff8a6b',
  dangerSoft: '#3a1a12',
  /** Live / in-progress dot. */
  live: '#4ade80',

  ground: '#050504',
  /** Screen background, sheets. */
  surface: '#0a0908',
  /** Cards and grouped lists. */
  surfaceSunken: '#141210',
  /** Inactive chips, inputs, soft buttons, row press. */
  surfaceChip: '#1e1b18',
  /** "Inverse" surfaces (user chat bubble, inverse buttons) use the accent, like the iPhone. */
  surfaceInverse: '#f2b23a',
  inversePressed: '#ffc95e',
  onInverse: '#1a1208',

  /** Card borders and dividers. */
  line: '#24201c',
  /** Control borders (chips, inputs, round buttons). */
  lineStrong: '#3a342e',
  focus: '#f2b23a',
  scrim: 'rgba(0,0,0,0.72)',
  /** Dark glass behind badges on photos. */
  badgeBg: 'rgba(10,9,8,0.82)',
  photoWarmHi: '#b9782a',
  photoWarmMid: '#5a3412',
  photoWarmLow: '#1a0f07',
} as const;

export const LightColors = Cinematic;

/** Semantic palette shared by all screens and components. */
export type ThemeColors = { [Key in keyof typeof Cinematic]: string };
export type ThemePreference = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

export const DarkColors: ThemeColors = Cinematic;

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

/** The Cinematic look is dark only, like the iPhone app: every preference resolves to dark. */
export function resolveTheme(_preference: ThemePreference, _systemScheme: string | null | undefined): ColorScheme {
  return 'dark';
}

/** Inter (text family), one file per weight (custom fonts need one family per weight on Android). */
export const Fonts = {
  regular: 'Inter-Regular',
  medium: 'Inter-Medium',
  semibold: 'Inter-SemiBold',
  bold: 'Inter-Bold',
  extrabold: 'Inter-Bold',
} as const;

/** Oswald (display family): screen titles, workout names, metrics. */
export const DisplayFonts = {
  medium: 'Oswald-Medium',
  semibold: 'Oswald-SemiBold',
  bold: 'Oswald-Bold',
} as const;

/** Font files loaded at startup (root layout). */
export const FontAssets = {
  'Inter-Regular': require('../../assets/fonts/Inter-400.ttf'),
  'Inter-Medium': require('../../assets/fonts/Inter-500.ttf'),
  'Inter-SemiBold': require('../../assets/fonts/Inter-600.ttf'),
  'Inter-Bold': require('../../assets/fonts/Inter-700.ttf'),
  'Oswald-Medium': require('../../assets/fonts/Oswald-500.ttf'),
  'Oswald-SemiBold': require('../../assets/fonts/Oswald-600.ttf'),
  'Oswald-Bold': require('../../assets/fonts/Oswald-700.ttf'),
};

/** Maps a CSS-like font weight to the matching Inter family. */
export function fontFor(weight?: string | number) {
  const w = Number(weight ?? 400);
  if (w >= 700) return Fonts.bold;
  if (w >= 600) return Fonts.semibold;
  if (w >= 500) return Fonts.medium;
  return Fonts.regular;
}

/** Maps a CSS-like font weight to the matching Oswald family. */
export function displayFontFor(weight?: string | number) {
  const w = Number(weight ?? 600);
  if (w >= 700) return DisplayFonts.bold;
  if (w >= 600) return DisplayFonts.semibold;
  return DisplayFonts.medium;
}

export function alpha(hex: string, opacity: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${opacity})`;
}

export const Spacing = {
  one: 4,
  two: 8,
  three: 12,
  four: 16,
  five: 20,
  six: 24,
  eight: 32,
} as const;

export const Radius = {
  sm: 8,
  /** Cards, panels and grouped lists. */
  md: 16,
  /** Dialogs and bottom sheets. */
  lg: 24,
  /** Buttons and inputs (rounded rectangles, not pills). */
  control: 14,
  full: 999,
} as const;

export const Control = {
  sm: 28,
  md: 40,
  lg: 44,
} as const;

/** Content and fade dimensions of the shared Android and web tab bar. */
export const AppTabBar = { height: 64, fadeHeight: 24 } as const;

/** Space reserved at the bottom of tab screens so content clears the native tab bar. */
export const BottomTabInset = Platform.select({ ios: 50, android: 0 }) ?? 0;

/** Bottom space a tab screen needs so its content and the "+" clear the tab bar. */
export function tabBarClearance(insetBottom: number) {
  if (Platform.OS === 'android' || Platform.OS === 'web') return insetBottom + AppTabBar.height;
  return Math.max(insetBottom, BottomTabInset);
}
