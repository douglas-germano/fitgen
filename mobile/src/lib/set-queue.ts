/** One finished set, exactly as the server receives it. */
export type PendingSet = { session: string; exercise: string; set: number; reps: number; weight: number };

type Storage = { getItemSync(key: string): string | null; setItemSync(key: string, value: string): void; removeItemSync(key: string): void };
type Send = (item: PendingSet) => Promise<unknown>;

const KEY = 'workout.pending-sets';
const sameSlot = (a: PendingSet, b: PendingSet) => a.session === b.session && a.exercise === b.exercise && a.set === b.set;

/**
 * Finished sets wait here until the server has them, so a gym without signal (or the app closing) loses nothing.
 * `refused` tells an answer that will never change (the server said no) from a failure worth trying again.
 */
export function createSetQueue(storage: Storage, send: Send, refused: (error: unknown) => boolean) {
  let items: PendingSet[] | null = null;
  let running: Promise<{ left: number; rejected: { item: PendingSet; error: unknown }[] }> | null = null;

  const all = () => {
    if (!items) {
      try { items = JSON.parse(storage.getItemSync(KEY) ?? '[]') as PendingSet[]; } catch { items = []; }
    }
    return items;
  };
  const save = (next: PendingSet[]) => {
    items = next;
    try {
      if (next.length) storage.setItemSync(KEY, JSON.stringify(next));
      else storage.removeItemSync(KEY);
    } catch { /* storage blocked: the copy in memory still works while the app is open */ }
  };
  const pending = (session: string) => all().filter((item) => item.session === session);

  /** Only one workout can be open, so sets of any other one no longer have where to go. */
  const add = (item: PendingSet) => save([...pending(item.session).filter((other) => !sameSlot(other, item)), item]);
  const clear = (session: string) => save(all().filter((item) => item.session !== session));

  const run = async (session: string) => {
    const rejected: { item: PendingSet; error: unknown }[] = [];
    for (let item = pending(session)[0]; item; item = pending(session)[0]) {
      try {
        await send(item);
      } catch (error) {
        if (!refused(error)) break;
        rejected.push({ item, error });
      }
      // Corrected while it was on the way: the newer numbers stay in line.
      const sent = item;
      save(all().filter((other) => other !== sent));
    }
    return { left: pending(session).length, rejected };
  };
  const flush = (session: string) => (running ??= run(session).finally(() => { running = null; }));

  return { add, clear, flush, pending };
}
