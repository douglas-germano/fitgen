import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { deviceTimezone } from '@/lib/timezone';

const localDay = () => `${new Date().toDateString()} ${deviceTimezone()}`;

function untilMidnight() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime();
}

/** "Today" on screen follows the phone: when its day or timezone changes, everything loaded for the old day is refetched. */
export function useLocalDayRefresh() {
  const queryClient = useQueryClient();
  useEffect(() => {
    let seen = localDay();
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      timer = setTimeout(check, untilMidnight() + 1000);
      const current = localDay();
      if (current === seen) return;
      seen = current;
      void queryClient.invalidateQueries();
    };
    check();
    // Timers don't run in the background: look again when the app comes back.
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [queryClient]);
}
