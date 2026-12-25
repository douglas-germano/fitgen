import { getCalendars } from 'expo-localization';

/** The phone's timezone ("America/Manaus"), read again each time: it changes on a trip. Null if the phone won't say. */
export function deviceTimezone(): string | null {
  try {
    return getCalendars()[0]?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}
