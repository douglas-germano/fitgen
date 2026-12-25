import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { uploadableFile } from '@/lib/upload';
import type { MetricsEntry } from '@/hooks/queries';

export type Pose = 'front' | 'side' | 'back';
export const POSES: { value: Pose; label: string }[] = [
  { value: 'front', label: 'Frente' },
  { value: 'side', label: 'Lado' },
  { value: 'back', label: 'Costas' },
];

export type ProgressPhoto = { id: string; pose: Pose; taken_at: string; url: string | null };

/** GET /progress/photos — newest first, signed URLs. */
export const useProgressPhotos = () =>
  useQuery({ queryKey: ['progress-photos'], queryFn: () => api<ProgressPhoto[]>('/progress/photos') });

export function useUploadProgressPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ uri, pose }: { uri: string; pose: Pose }) => {
      const form = new FormData();
      form.append('image', await uploadableFile(uri));
      form.append('pose', pose);
      form.append('taken_at', new Date().toISOString());
      return api<ProgressPhoto>('/progress/photos', { method: 'POST', body: form });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['progress-photos'] }),
  });
}

export function useDeleteProgressPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/progress/photos/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['progress-photos'] }),
  });
}

export type MetricEntryRow = {
  id: string;
  recorded_at: string;
  weight_kg: number | null;
  body_fat_percentage: number | null;
  muscle_mass_kg: number | null;
  waist_cm: number | null;
  notes: string | null;
};

/** GET /metrics/entries — the latest body measurements, editable. */
export const useMetricEntries = () =>
  useQuery({ queryKey: ['metric-entries'], queryFn: () => api<MetricEntryRow[]>('/metrics/entries?limit=60') });

function useInvalidateMetrics() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['metric-entries'] });
    void qc.invalidateQueries({ queryKey: ['metric-history'] });
    void qc.invalidateQueries({ queryKey: ['profile'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
}

export function useUpdateMetric() {
  const invalidate = useInvalidateMetrics();
  return useMutation({
    mutationFn: ({ id, entry }: { id: string; entry: { [K in keyof MetricsEntry]: MetricsEntry[K] | null } }) => api(`/metrics/${id}`, { method: 'PUT', body: entry }),
    onSuccess: invalidate,
  });
}

export function useDeleteMetric() {
  const invalidate = useInvalidateMetrics();
  return useMutation({
    mutationFn: (id: string) => api(`/metrics/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
