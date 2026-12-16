import { api } from "@/lib/api/client";
import type { EnrollResult, Enrollment, Sequence, SequenceStep, SequenceSummary } from "../types";

export interface SaveSequence {
  name: string;
  steps: SequenceStep[];
  tagId?: string | null;
  channelId?: string | null;
  isActive?: boolean;
}

const limpiar = (steps: SequenceStep[]) => steps.map(({ waitDays, text, templateName, templateLanguage }) => ({ waitDays, text, templateName, templateLanguage: templateLanguage || undefined }));

export const sequencesService = {
  list: () => api.get<SequenceSummary[]>("/sequences"),
  get: (id: string) => api.get<Sequence>(`/sequences/${id}`),
  create: (d: SaveSequence) => api.post<Sequence>("/sequences", { name: d.name, steps: limpiar(d.steps), tagId: d.tagId ?? null }),
  update: (id: string, d: Partial<SaveSequence>) => api.patch<Sequence>(`/sequences/${id}`, { ...d, ...(d.steps ? { steps: limpiar(d.steps) } : {}) }),
  remove: (id: string) => api.delete<void>(`/sequences/${id}`),
  enrollments: (id: string) => api.get<Enrollment[]>(`/sequences/${id}/enrollments`),
  enroll: (id: string, personIds: string[]) => api.post<EnrollResult>(`/sequences/${id}/enroll`, { personIds }),
  stop: (id: string, enrollmentId: string) => api.post<void>(`/sequences/${id}/enrollments/${enrollmentId}/stop`),
};
