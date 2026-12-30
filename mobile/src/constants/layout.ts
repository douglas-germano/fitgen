import { Platform, useWindowDimensions } from 'react-native';

import { Spacing } from '@/constants/theme';

/**
 * Screen widths. On a phone every page is one column of at most 480 pt. On a tablet (or a wide browser window)
 * reading pages (forms, lists, chats) get a wider column, and the main tabs (`<Page spread>`) take the whole
 * screen and put their blocks side by side (`<Columns>`). Everything follows the window, so an iPad in Split View
 * falls back to the phone layout by itself.
 */
export const PHONE_COLUMN = 480;
const READING_COLUMN = 680;
const SPREAD_COLUMN = 1280;
/** Bottom cards stay this wide at most, centered, instead of running edge to edge. */
const SHEET_COLUMN = 600;
/** From this window width on, the page column grows. */
const WIDE_FROM = 600;
/** From this one on, there is room for two blocks side by side (an iPad mini held upright is 744). */
const SPLIT_FROM = 740;

/** On the iPad the native tab bar moves to the top, over the page's own bar, so tablets use the app's bar at the bottom. */
export const IS_IPAD = Platform.OS === 'ios' && Platform.isPad;

export function layoutFor(width: number, fontScale = 1) {
  const wide = width >= WIDE_FROM;
  const column = wide ? READING_COLUMN : PHONE_COLUMN;
  return {
    width,
    wide,
    split: width >= SPLIT_FROM && fontScale < 1.6,
    column,
    spread: wide ? SPREAD_COLUMN : PHONE_COLUMN,
    /** Side padding that centers the reading column inside a full-width list or bar, so its scroll still reaches the edges. */
    gutter: wide ? Math.max(Spacing.five, (width - column) / 2) : Spacing.five,
    /** Spread over a bottom card's style. */
    sheet: wide ? { width: '100%', maxWidth: SHEET_COLUMN, alignSelf: 'center' } as const : undefined,
  };
}

export function useLayout() {
  const { width, fontScale } = useWindowDimensions();
  return layoutFor(width, fontScale);
}
