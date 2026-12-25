import { api, ApiError } from './api';
import { outdoorStorage } from './outdoor-storage';
import { createSetQueue } from './set-queue';

/** The sets of the open workout, sent in order and kept on the phone until the server confirms each one. */
export const workoutSets = createSetQueue(
  outdoorStorage,
  (item) => api(`/exercises/sessions/${item.session}/log-set`, {
    method: 'POST',
    timeoutMs: 15_000,
    body: { exercise_id: item.exercise, set_number: item.set, reps_done: item.reps, weight_used_kg: item.weight },
  }),
  (error) => error instanceof ApiError && error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status),
);
