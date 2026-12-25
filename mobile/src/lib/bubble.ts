/**
 * Whether the floating Otto is out of the way. A tab's page writes it from its scroll (`Page` in ui.tsx) and the
 * bubble reads it (`OttoBubble`), both on the UI thread, so nothing re-renders while the finger moves.
 */
import { makeMutable } from 'react-native-reanimated';

export const bubbleAway = makeMutable(false);

/** Finger travel in one direction before he leaves or comes back. */
export const BUBBLE_TRAVEL = 24;
