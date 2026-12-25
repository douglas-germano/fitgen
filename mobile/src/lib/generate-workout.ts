import { api, ApiError } from '@/lib/api';

export type Job = { status: 'idle' | 'pending' | 'done' | 'failed'; plan_id?: string | null; plan_name?: string | null };

const POLL_MS = 3000;
const MAX_WAIT_MS = 4 * 60 * 1000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Starts something Otto writes on the server and waits for its end. A slow answer comes back as "pending" (202)
 * while the server keeps working, so this asks again until it is ready.
 */
export async function waitForJob(start: () => Promise<Job>, statusPath: string): Promise<Job> {
  let job: Job;
  try {
    job = await start();
  } catch (error) {
    // The connection dropped while waiting: the server may still be on it.
    if (error instanceof ApiError) throw error;
    job = { status: 'pending' };
  }
  const deadline = Date.now() + MAX_WAIT_MS;
  while (job.status === 'pending' && Date.now() < deadline) {
    await wait(POLL_MS);
    // One failed check is not a failed plan.
    job = await api<Job>(statusPath).catch((error): Job => {
      if (error instanceof ApiError && error.status < 500) throw error;
      return { status: 'pending' };
    });
  }
  return job;
}

/** Creates the active workout plan and resolves only when it is saved. Throws ApiError with a message to show. */
export async function generateWorkoutAndWait(): Promise<{ planId: string; planName: string | null }> {
  const job = await waitForJob(() => api<Job>('/onboarding/generate-workout', { method: 'POST' }), '/onboarding/generate-workout/status');
  if (job.status === 'done' && job.plan_id) return { planId: job.plan_id, planName: job.plan_name ?? null };
  throw new ApiError(
    job.status === 'pending'
      ? 'Sua ficha ainda está sendo montada. Volte em alguns minutos.'
      : 'Não consegui montar sua ficha agora. Tente de novo.',
    503,
  );
}
