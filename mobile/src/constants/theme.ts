import { Platform } from 'react-native';

/**
 * FitGen design tokens — "Editorial", shared by iPhone, Android and web: black and white, large light Inter
 * titles, full-bleed black and white photos, hairlines instead of boxes. The accent is ink itself.
 * Legacy names (volt, surfaceSunken…) are kept so every screen picks up the look.
 */
const Dark = {
  /** The accent: white on black. Fills: chips, selected day, main button. */
  volt: '#ffffff',
  /** Pressed state of an accent surface. */
  voltStrong: '#d4d4d4',
  /** Progress track / soft highlight. */
  voltSoft: '#2a2a2a',
  /** Accent as text and small icons. */
  voltInk: '#ffffff',
  /** Text and icons on top of the accent. */
  onVolt: '#000000',

  ink: '#ffffff',
  /** Body copy, a little softer than ink. */
  inkBody: '#d9d9d9',
  inkMuted: '#a3a3a3',
  danger: '#ff8a7a',
  dangerSoft: '#33130f',
  /** Live / in-progress dot. */
  live: '#ffffff',
  /** GPS route line on maps: the one colour in the interface. */
  route: '#34d058',

  ground: '#000000',
  /** Screen background, sheets. */
  surface: '#000000',
  /** Quiet fill for the few surfaces that need one (inputs, bubbles, cards). */
  surfaceSunken: '#111111',
  /** Inactive chips, soft buttons, row press. */
  surfaceChip: '#1f1f1f',
  /** "Inverse" surfaces (user chat bubble, inverse buttons). */
  surfaceInverse: '#ffffff',
  inversePressed: '#d4d4d4',
  onInverse: '#000000',

  /** Hairlines. */
  line: '#262626',
  /** Control borders (chips, inputs, round buttons). */
  lineStrong: '#404040',
  focus: '#ffffff',
  scrim: 'rgba(0,0,0,0.72)',
  /** Dark glass behind labels on photos. */
  badgeBg: 'rgba(0,0,0,0.6)',
  /** Text on badgeBg and on photos (always light: photos are dark in both themes). */
  onBadge: '#ffffff',
  /** Behind a photo that is still loading: sand to warm brown, the covers' own grade. */
  photoWarmHi: '#b7a48f',
  photoWarmMid: '#7d6a58',
  photoWarmLow: '#3a2f27',
} as const;

/** Semantic palette shared by all screens and components. */
export type ThemeColors = { [Key in keyof typeof Dark]: string };
export type ThemePreference = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

export const DarkColors: ThemeColors = Dark;

export const LightColors: ThemeColors = {
  ...Dark,
  volt: '#000000',
  voltStrong: '#333333',
  voltSoft: '#e5e5e5',
  voltInk: '#000000',
  onVolt: '#ffffff',

  ink: '#000000',
  inkBody: '#262626',
  inkMuted: '#6b6b6b',
  danger: '#b42318',
  dangerSoft: '#fdecea',
  live: '#000000',
  route: '#16a34a',

  ground: '#f2f2f2',
  surface: '#ffffff',
  surfaceSunken: '#f7f7f7',
  surfaceChip: '#ededed',
  surfaceInverse: '#000000',
  inversePressed: '#333333',
  onInverse: '#ffffff',

  line: '#e5e5e5',
  lineStrong: '#c7c7c7',
  focus: '#000000',
  scrim: 'rgba(0,0,0,0.5)',
};

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

/** "Sistema" follows the device; when the device does not say, the signature dark look wins. */
export function resolveTheme(preference: ThemePreference, systemScheme: string | null | undefined): ColorScheme {
  if (preference !== 'system') return preference;
  return systemScheme === 'light' ? 'light' : 'dark';
}

/** Inter, one file per weight (custom fonts need one family per weight on Android). */
export const Fonts = {
  /** Large titles and numbers. */
  light: 'Inter-Light',
  regular: 'Inter-Regular',
  medium: 'Inter-Medium',
  semibold: 'Inter-SemiBold',
  /** The brand's second voice: one short line in italics near a title or a photo, never body text or numbers. */
  serif: 'EBGaramond-Italic',
} as const;

/** Font files loaded at startup (root layout). */
export const FontAssets = {
  'Inter-Light': require('../../assets/fonts/Inter-300.ttf'),
  'Inter-Regular': require('../../assets/fonts/Inter-400.ttf'),
  'Inter-Medium': require('../../assets/fonts/Inter-500.ttf'),
  'Inter-SemiBold': require('../../assets/fonts/Inter-600.ttf'),
  'EBGaramond-Italic': require('../../assets/fonts/EBGaramond-400-Italic.ttf'),
};

/** Maps a CSS-like font weight to Inter. Weights stay low on purpose: size and space do the emphasis. */
export function fontFor(weight?: string | number) {
  const w = Number(weight ?? 400);
  if (w >= 700) return Fonts.semibold;
  if (w >= 500) return Fonts.medium;
  if (w <= 300) return Fonts.light;
  return Fonts.regular;
}

/** Display type (titles, metrics): light when large, sturdier as it gets small. */
export function displayFontFor(size = 20) {
  if (size >= 20) return Fonts.light;
  return size >= 16 ? Fonts.regular : Fonts.medium;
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
  /** Photos, fills and inputs: almost square corners. */
  md: 8,
  /** Dialogs and bottom sheets. */
  lg: 24,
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
