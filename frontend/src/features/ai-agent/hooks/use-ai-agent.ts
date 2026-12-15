"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { aiAgentService, type AiRole, type ChainStepInput, type LessonAction } from "../api/ai-agent.service";

export function useAgentConfig() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "config"], queryFn: aiAgentService.config, enabled: !!acc });
}

export function useLessons() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "lessons"], queryFn: aiAgentService.lessons, enabled: !!acc });
}

export function useProposeLessons() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: aiAgentService.proposeLessons,
    onSuccess: ({ created }) => {
      void qc.invalidateQueries({ queryKey: ["ai", acc, "lessons"] });
      toast(created ? `Se propusieron ${created} ${created === 1 ? "lección nueva" : "lecciones nuevas"}` : "No hay correcciones nuevas de las que aprender");
    },
    onError: (e) => toast.error(e.message),
  });
}

/** Aprobar, descartar o desactivar; al terminar se vuelven a leer las lecciones y el acierto (la mejora depende de ellas). */
export function useDecideLesson() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; action: LessonAction; text?: string }) => aiAgentService.decideLesson(v.id, v.action, v.text),
    onSuccess: (_d, v) => {
      void qc.invalidateQueries({ queryKey: ["ai", acc, "lessons"] });
      void qc.invalidateQueries({ queryKey: ["ai", acc, "training"] });
      toast.success(v.action === "approve" ? "Lección aprobada: la IA ya la usa" : v.action === "discard" ? "Lección descartada" : "Lección desactivada");
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useProviders(role: AiRole, enabled = true) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "providers", role], queryFn: () => aiAgentService.providers(role), enabled: !!acc && enabled });
}

export function useSaveProviders(role: AiRole) {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (chain: ChainStepInput[]) => aiAgentService.saveProviders(role, chain),
    onSuccess: (data) => {
      qc.setQueryData(["ai", acc, "providers", role], data);
      toast.success("Proveedores de IA guardados");
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useTestProvider() {
  return useMutation({ mutationFn: aiAgentService.testProvider });
}

export function useTrainingStats() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "training"], queryFn: aiAgentService.training, enabled: !!acc });
}

/** Enciende o apaga el entrenamiento al instante (sin «Guardar cambios»): es un interruptor, no un formulario. */
export function useSetTrainingMode() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: aiAgentService.setTrainingMode,
    onSuccess: (data) => {
      void qc.invalidateQueries({ queryKey: ["ai", acc, "training"] });
      void qc.invalidateQueries({ queryKey: ["ai", acc, "config"] });
      if (data.trainingMode && !data.enabled) toast.warning("Entrenamiento encendido, pero el agente está apagado", { description: "Un administrador debe encender el agente para que la IA empiece a proponer respuestas." });
      else
        toast.success(data.trainingMode ? "Entrenamiento encendido" : "Entrenamiento apagado", {
          description: data.trainingMode ? "La IA dejará su respuesta en el chat y una persona la envía, la corrige o la descarta." : data.enabled && data.autoReply ? "La IA vuelve a responder sola." : "La IA no responderá sola a los clientes.",
        });
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useAiUsage() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "usage"], queryFn: aiAgentService.usage, enabled: !!acc });
}

export function useDailyUse() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "daily-use"], queryFn: aiAgentService.dailyUse, enabled: !!acc });
}

export function useAgentMutations() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return {
    update: useMutation({
      mutationFn: aiAgentService.update,
      onSuccess: (data) => {
        qc.setQueryData(["ai", acc, "config"], data);
        toast.success("Agente actualizado", { description: "Los cambios aplican desde el próximo mensaje." });
      },
      onError: (e) => toast.error(e.message),
    }),
    preview: useMutation({ mutationFn: aiAgentService.preview, onError: (e) => toast.error(e.message) }),
  };
}

/** Preguntas que la IA no supo responder; `enabled` es falso para quien no puede verlas. */
export function useQuestions(enabled = true) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["ai", acc, "questions"], queryFn: aiAgentService.questions, enabled: !!acc && enabled });
}

/** Responder una pregunta crea una lección por aprobar: se vuelven a leer las dos listas. */
export function useAnswerQuestion() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; answer: string }) => aiAgentService.answerQuestion(v.id, v.answer),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ["ai", acc, "questions"] });
      void qc.invalidateQueries({ queryKey: ["ai", acc, "lessons"] });
      toast.success(r.lessonCreated ? "Listo: tu respuesta quedó como lección por aprobar" : "Listo: ya existía una lección igual");
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useDiscardQuestion() {
  const acc = useSession((s) => s.activeAccountId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: aiAgentService.discardQuestion,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["ai", acc, "questions"] });
      toast("Pregunta quitada de la lista");
    },
    onError: (e) => toast.error(e.message),
  });
}
