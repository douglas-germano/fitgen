import { api, ApiError } from '@/lib/api';
import { waitForJob, type Job } from '@/lib/generate-workout';

/** Creates the week's meal plan and resolves only when it is saved. Throws ApiError with a message to show. */
export async function generateDietAndWait() {
  const job = await waitForJob(() => api<Job>('/diet/generate', { method: 'POST' }), '/diet/generate/status');
  if (job.status === 'done') return;
  throw new ApiError(
    job.status === 'failed'
      ? 'Não consegui montar seu cardápio agora. Tente de novo.'
      : 'Seu cardápio ainda está sendo montado. Volte em alguns minutos.',
    503,
  );
}
