/**
 * Finished guided sessions (yoga, pilates, meditation, mobility…) in the workout history. Saved on the phone
 * first and sent right after, so one finished without signal goes up later.
 */
import { randomUUID } from 'expo-crypto';

import { api } from './api';
import { outdoorStorage as storage } from './outdoor-storage';
import { SESSIONS, type SessionId } from './sessions';

export type PracticeRecord = {
  id: string;
  practice_key: SessionId;
  workout_name: string;
  started_at: string;
  completed_at: string;
  duration_seconds: number;
};

const pendingKey = (owner: string) => `practices.pending.${owner}`;
/** The server keeps 90 days and refuses anything older. */
const MAX_AGE = 89 * 864e5;

function readPending(owner: string): PracticeRecord[] {
  try {
    const raw = storage.getItemSync(pendingKey(owner));
    const list: PracticeRecord[] = raw ? JSON.parse(raw) : [];
    return list.filter((r) => Date.now() - new Date(r.started_at).getTime() < MAX_AGE);
  } catch { return []; }
}

function writePending(owner: string, list: PracticeRecord[]) {
  if (list.length) storage.setItemSync(pendingKey(owner), JSON.stringify(list));
  else storage.removeItemSync(pendingKey(owner));
}

async function upload(owner: string, record: PracticeRecord) {
  const saved = await api<PracticeRecord>(`/exercises/practices/${record.id}`, {
    method: 'PUT',
    body: {
      owner_id: owner, session_key: record.practice_key, duration_seconds: record.duration_seconds,
      started_at: record.started_at, completed_at: record.completed_at,
    },
  });
  writePending(owner, readPending(owner).filter((r) => r.id !== record.id));
  return saved;
}

/** `seconds`: time the session really ran, without pauses or skipped moves. */
export async function savePractice(owner: string, key: SessionId, startedAt: number, seconds: number) {
  const duration = Math.max(1, Math.floor(seconds));
  const record: PracticeRecord = {
    id: randomUUID(), practice_key: key, workout_name: SESSIONS[key].title,
    started_at: new Date(startedAt).toISOString(), completed_at: new Date(Math.max(Date.now(), startedAt + duration * 1000)).toISOString(),
    duration_seconds: duration,
  };
  writePending(owner, [...readPending(owner), record]);
  await upload(owner, record).catch(() => undefined);
}

export async function practiceHistory(owner: string): Promise<PracticeRecord[]> {
  await Promise.allSettled(readPending(owner).map((record) => upload(owner, record)));
  const saved = await api<PracticeRecord[]>('/exercises/practices?days=366').catch(() => []);
  // What the server already has wins over the copy still waiting here.
  return [...new Map([...readPending(owner), ...saved].map((r) => [r.id, r])).values()];
}
