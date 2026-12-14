"use client";

import { useCallback, useEffect, useState } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useActiveAccount, useSession } from "@/features/auth/store/session.store";
import { ApiError } from "@/lib/api/client";
import { contactsService } from "@/features/contacts/api/contacts.service";
import { inboxService, type SendInput } from "../api/inbox.service";
import { aplicarEnLote, resumenDelLote } from "../lib/lote";
import type { DuracionSilencio, InboxFilters, Message } from "../types";

/** Llaves de caché de la bandeja: un solo lugar para invalidar desde el tiempo real. */
export const inboxKeys = {
  all: (acc: string | null) => ["inbox", acc] as const,
  list: (acc: string | null, f: InboxFilters) => ["inbox", acc, "list", f] as const,
  counts: (acc: string | null) => ["inbox", acc, "counts"] as const,
  detail: (acc: string | null, id: string) => ["inbox", acc, "conversation", id] as const,
  messages: (acc: string | null, id: string) => ["inbox", acc, "messages", id] as const,
};

function useAcc() {
  return useSession((s) => s.activeAccountId);
}

export function useConversations(filters: InboxFilters) {
  const acc = useAcc();
  return useInfiniteQuery({
    queryKey: inboxKeys.list(acc, filters),
    queryFn: ({ pageParam }) => inboxService.list({ ...filters, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!acc,
  });
}

export function useInboxCounts() {
  const acc = useAcc();
  return useQuery({ queryKey: inboxKeys.counts(acc), queryFn: inboxService.counts, enabled: !!acc, refetchInterval: 60_000 });
}

/** Chats abiertos por asesor (el selector de asignar). Solo se pide al abrir el selector. */
export function useConteoPorAsesor(habilitado: boolean) {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "assignee-counts"], queryFn: inboxService.countsByAssignee, enabled: !!acc && habilitado, staleTime: 10_000 });
}

/** Chats por etiqueta (las listas de la barra). Se renueva con las demás consultas de la Bandeja al etiquetar. */
export function useConteoPorEtiqueta() {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "tag-counts"], queryFn: inboxService.countsByTag, enabled: !!acc, refetchInterval: 60_000 });
}

/** Cuántos favoritos tiene esta persona (el número de «Favoritos» en Listas). */
export function useConteoFavoritos() {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "favorites-count"], queryFn: inboxService.countFavorites, enabled: !!acc, refetchInterval: 60_000 });
}

export function useConversation(id: string | undefined) {
  const acc = useAcc();
  return useQuery({ queryKey: inboxKeys.detail(acc, id ?? ""), queryFn: () => inboxService.get(id!), enabled: !!acc && !!id });
}

export function useMessages(id: string | undefined) {
  const acc = useAcc();
  return useQuery({ queryKey: inboxKeys.messages(acc, id ?? ""), queryFn: () => inboxService.messages(id!), enabled: !!acc && !!id });
}

/** Fallo de conexión (sin respuesta) o del proxy: el servidor pudo no haber recibido nada, o haber guardado ya el mensaje. */
function esCorteDeRed(error: unknown) {
  return !(error instanceof ApiError) || [502, 503, 504].includes(error.status);
}

function comoDireccionDeDatos(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(String(lector.result));
    lector.onerror = () => reject(lector.error);
    lector.readAsDataURL(blob);
  });
}

/** La imagen recién elegida, lista para mostrarse: `null` mientras se lee o si no hay, `""` si no se pudo leer. */
export function useImagenLocal(archivo: File | null | undefined) {
  const [vista, setVista] = useState<{ archivo: File; url: string } | null>(null);
  useEffect(() => {
    if (!archivo) return;
    let vigente = true;
    comoDireccionDeDatos(archivo).then(
      (url) => (vigente ? setVista({ archivo, url }) : undefined),
      () => (vigente ? setVista({ archivo, url: "" }) : undefined),
    );
    return () => {
      vigente = false;
    };
  }, [archivo]);
  return archivo && vista?.archivo === archivo ? vista.url : null;
}

/**
 * Imagen o sticker de un mensaje recibido. Se pide con la sesión y se guarda como dirección de datos (no como enlace de
 * blob) para no tener que liberarla a mano. Una vez cargada no se vuelve a pedir; si WhatsApp ya no la tiene, no se insiste.
 */
export function useImagenDelMensaje(conversationId: string, messageId: string, activa: boolean) {
  const acc = useAcc();
  return useQuery({
    queryKey: ["inbox", acc, "media", messageId],
    queryFn: async () => comoDireccionDeDatos(await inboxService.media(conversationId, messageId)),
    enabled: !!acc && activa,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
  });
}

/** Lo que se ve del mensaje citado dentro de la respuesta. */
export interface CitaVista {
  id: string;
  preview: string;
  fromContact: boolean;
}

/** Reaccionar a un mensaje (o quitar la reacción): se refleja al volver el servidor; si falla, se avisa. */
export function useReaccionar(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, emoji }: { messageId: string; emoji: string | null }) => inboxService.react(conversationId, messageId, emoji),
    onSuccess: (reactions, { messageId }) => {
      qc.setQueryData<Message[]>(inboxKeys.messages(acc, conversationId), (old) => old?.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "WINDOW_CLOSED") {
        toast.error("La ventana de 24 h cerró", { description: "Ya no se puede reaccionar a este mensaje." });
      } else toast.error(error.message);
    },
  });
}

/** Destacar un mensaje (o quitarle el destacado): se refleja al instante y se vuelve a pedir la hoja de vida del contacto. */
export function useDestacarMensaje(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, starred }: { messageId: string; starred: boolean }) => inboxService.star(conversationId, messageId, starred),
    onSuccess: (r) => {
      qc.setQueryData<Message[]>(inboxKeys.messages(acc, conversationId), (old) => old?.map((m) => (m.id === r.id ? { ...m, starredAt: r.starred ? new Date().toISOString() : null } : m)));
      qc.invalidateQueries({ queryKey: ["contacts", acc] });
      toast.success(r.starred ? "Mensaje destacado: lo verás en la hoja de vida del contacto" : "Se quitó el destacado");
    },
    onError: (error) => toast.error(error.message),
  });
}

/** Envío optimista: el mensaje aparece al instante y se confirma después (umbral de Doherty). */
export function useSendMessage(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const key = inboxKeys.messages(acc, conversationId);
  return useMutation({
    // `cita` solo sirve para dibujar el mensaje optimista con su cita; al servidor va `replyToMessageId`.
    mutationFn: (vars: SendInput & { cita?: CitaVista }) => {
      const input: SendInput & { cita?: CitaVista } = { ...vars };
      delete input.cita;
      return inboxService.send(conversationId, input);
    },
    // Si se cortó la conexión (o el proxy respondió 502/503/504) se reintenta con el MISMO clientId: no se duplica.
    retry: (intento, error) => intento < 2 && esCorteDeRed(error),
    retryDelay: (intento) => 800 * (intento + 1),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<Message[]>(key);
      const temp: Message = {
        id: `tmp_${Date.now()}`,
        conversationId,
        direction: "OUTBOUND",
        senderType: "USER",
        senderUserId: useSession.getState().user?.id ?? null,
        type: input.type,
        body: input.type === "LOCATION" ? ([input.name, input.address].filter(Boolean).join(" · ") || null) : input.body,
        mediaUrl: null,
        // Una ubicación se dibuja desde sus coordenadas, igual que las que llegan.
        payload:
          input.type === "LOCATION"
            ? { lat: input.latitude, lng: input.longitude, ...(input.name ? { name: input.name } : {}), ...(input.address ? { address: input.address } : {}) }
            : input.cita
              ? { replyTo: input.cita }
              : input.type === "TEMPLATE" && input.buttons?.length
                ? { buttons: input.buttons }
                : null,
        templateName: input.type === "TEMPLATE" ? input.name : null,
        status: "PENDING",
        error: null,
        aiModel: null,
        createdAt: new Date().toISOString(),
        optimistic: true,
      };
      qc.setQueryData<Message[]>(key, (old) => [...(old ?? []), temp]);
      return { previous, tempId: temp.id };
    },
    onError: (error, _input, ctx) => {
      qc.setQueryData(key, ctx?.previous);
      if (error instanceof ApiError && error.code === "WINDOW_CLOSED") {
        toast.error("La ventana de 24 h cerró", { description: "Envía una plantilla aprobada para retomar la conversación." });
      } else toast.error(error.message);
    },
    onSuccess: (message, _input, ctx) => {
      qc.setQueryData<Message[]>(key, (old) => {
        const list = (old ?? []).filter((m) => m.id !== ctx?.tempId && m.id !== message.id);
        return [...list, message];
      });
      qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, conversationId) });
    },
  });
}

/** Envío de un archivo: el avance lo da la propia subida. Al terminar, el mensaje entra en la conversación. */
export function useEnviarArchivo(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const key = inboxKeys.messages(acc, conversationId);
  return useMutation({
    mutationFn: (vars: { file: File; caption?: string; clientId: string; notaDeVoz?: boolean; onProgress?: (fraccion: number) => void; signal?: AbortSignal }) =>
      inboxService.sendFile(conversationId, vars.file, vars),
    onSuccess: (message) => {
      qc.setQueryData<Message[]>(key, (old) => [...(old ?? []).filter((m) => m.id !== message.id), message]);
      qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, conversationId) });
    },
  });
}

/** Los archivos guardados de la cuenta. Solo se piden cuando se abre la biblioteca. */
export function useBiblioteca(activa: boolean) {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "library"], queryFn: inboxService.library, enabled: !!acc && activa });
}

/** La miniatura de una imagen de la biblioteca: una vez cargada no se vuelve a pedir. */
export function useMiniaturaDeBiblioteca(id: string, activa: boolean) {
  const acc = useAcc();
  return useQuery({
    queryKey: ["inbox", acc, "library-file", id],
    queryFn: async () => comoDireccionDeDatos(await inboxService.libraryFile(id)),
    enabled: !!acc && activa,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
  });
}

/** Guardar un archivo en la biblioteca sin enviarlo. */
export function useSubirABiblioteca() {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => inboxService.uploadToLibrary(file),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", acc, "library"] }),
  });
}

export function useBorrarDeBiblioteca() {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => inboxService.deleteFromLibrary(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", acc, "library"] }),
  });
}

/** Los stickers de la cuenta. Solo se piden cuando se abre esa pestaña del selector. */
export function useStickers(activa: boolean) {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "stickers"], queryFn: inboxService.stickers, enabled: !!acc && activa });
}

/** La miniatura de un sticker: una vez cargada no se vuelve a pedir. */
export function useMiniaturaDeSticker(id: string) {
  const acc = useAcc();
  return useQuery({
    queryKey: ["inbox", acc, "sticker-file", id],
    queryFn: async () => comoDireccionDeDatos(await inboxService.stickerFile(id)),
    enabled: !!acc,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
  });
}

export function useSubirSticker() {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => inboxService.uploadSticker(file),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", acc, "stickers"] }),
  });
}

/** «Añadir a mis stickers»: guarda el sticker de un mensaje del chat para reusarlo desde el selector. */
/** Reenviar mensajes de este chat a otros. El resultado dice, por cada chat, qué salió; lo nuevo aparece en cada chat de destino por el tiempo real. */
export function useReenviar(conversationId: string) {
  return useMutation({
    mutationFn: (vars: { messageIds: string[]; destinationIds: string[]; clientId: string }) => inboxService.forward(conversationId, vars),
  });
}

export function useGuardarStickerDeMensaje() {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { conversationId: string; messageId: string }) => inboxService.saveStickerFromMessage(vars),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", acc, "stickers"] }),
  });
}

export function useBorrarSticker() {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => inboxService.deleteSticker(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", acc, "stickers"] }),
  });
}

/** Enviar un sticker de la cuenta a la conversación: no se vuelve a subir. */
export function useEnviarSticker(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const key = inboxKeys.messages(acc, conversationId);
  return useMutation({
    mutationFn: (vars: { stickerId: string; clientId: string }) => inboxService.sendSticker(conversationId, vars),
    onSuccess: (message) => {
      qc.setQueryData<Message[]>(key, (old) => [...(old ?? []).filter((m) => m.id !== message.id), message]);
      qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, conversationId) });
    },
  });
}

/** Enviar a la conversación un archivo ya guardado: no se vuelve a subir. */
export function useEnviarDeBiblioteca(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const key = inboxKeys.messages(acc, conversationId);
  return useMutation({
    mutationFn: (vars: { fileId: string; caption?: string; clientId: string }) => inboxService.sendFromLibrary(conversationId, vars),
    onSuccess: (message) => {
      qc.setQueryData<Message[]>(key, (old) => [...(old ?? []).filter((m) => m.id !== message.id), message]);
      qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, conversationId) });
    },
  });
}

export function useConversationActions(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: inboxKeys.all(acc) });
  };
  return {
    setAi: useMutation({
      mutationFn: (enabled: boolean) => inboxService.setAi(conversationId, enabled),
      onSuccess: (_d, enabled) => {
        refresh();
        toast.success(enabled ? "El agente de IA atiende esta conversación" : "Agente de IA en pausa en esta conversación");
      },
      onError: (e) => toast.error(e.message),
    }),
    assign: useMutation({
      mutationFn: (userId: string | null) => inboxService.assign(conversationId, userId),
      onSuccess: () => {
        refresh();
        toast.success("Conversación asignada");
      },
      onError: (e) => toast.error(e.message),
    }),
    markRead: useMutation({
      mutationFn: () => inboxService.markRead(conversationId),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: inboxKeys.counts(acc) });
        qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
      },
    }),
  };
}

/** Lo personal de una fila de la lista: marcar leído o no leído y fijar. No avisa al equipo, solo cambia mi lista. */
export function useEstadoPersonal(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
    qc.invalidateQueries({ queryKey: inboxKeys.counts(acc) });
    qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, conversationId) });
    // Favorito, archivado y bloqueo también se ven en las tarjetas del embudo.
    qc.invalidateQueries({ queryKey: ["pipeline", acc] });
  };
  return {
    marcarLeida: useMutation({ mutationFn: () => inboxService.markRead(conversationId), onSuccess: refrescar, onError: (e) => toast.error(e.message) }),
    marcarNoLeida: useMutation({ mutationFn: () => inboxService.markUnread(conversationId), onSuccess: refrescar, onError: (e) => toast.error(e.message) }),
    // Favorito y silencio son de esta persona. Si falla, la fila no cambia (solo se actualiza al guardar) y se avisa.
    favorito: useMutation({ mutationFn: (favorito: boolean) => inboxService.setFavorite(conversationId, favorito), onSuccess: () => { refrescar(); qc.invalidateQueries({ queryKey: ["inbox", acc, "favorites-count"] }); }, onError: (e) => toast.error(e.message) }),
    silenciar: useMutation({
      mutationFn: (duracion: DuracionSilencio | null) => inboxService.setMuted(conversationId, duracion),
      onSuccess: (_, duracion) => {
        refrescar();
        toast(duracion ? "Chat silenciado" : "Chat con sonido otra vez");
      },
      onError: (e) => toast.error(e.message),
    }),
    fijar: useMutation({ mutationFn: (fijada: boolean) => inboxService.setPinned(conversationId, fijada), onSuccess: refrescar, onError: (e) => toast.error(e.message) }),
    // Archivar y desarchivar son de esta persona. Al archivar se ofrece «Deshacer» para devolver el chat al instante.
    archivar: useMutation({
      mutationFn: (archivada: boolean) => inboxService.setArchived(conversationId, archivada),
      onSuccess: (_, archivada) => {
        refrescar();
        if (archivada) {
          toast("Chat archivado", {
            action: {
              label: "Deshacer",
              onClick: () => inboxService.setArchived(conversationId, false).then(refrescar, (e: Error) => toast.error(e.message)),
            },
          });
        } else {
          toast("Chat devuelto a la bandeja");
        }
      },
      onError: (e) => toast.error(e.message),
    }),
    // Bloquear es de la persona (todos sus chats y canales). En el CRM siempre queda hecho; en el canal de origen se
    // intenta y, si la plataforma no deja, se dice claro en vez de fingir que se logró.
    // Vaciar el chat es definitivo y para todo el equipo: limpia mensajes, notas y etiquetas, pero el chat sigue en la bandeja.
    vaciar: useMutation({
      mutationFn: () => inboxService.clearChat(conversationId),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ["inbox", acc] });
        qc.invalidateQueries({ queryKey: ["contacts", acc] });
        qc.invalidateQueries({ queryKey: ["pipeline", acc] });
        toast("Chat vaciado");
      },
      onError: (e) => toast.error(e.message),
    }),
    // Eliminar el chat: lo vacía igual y además lo saca de la bandeja (como en WhatsApp: solo vuelve al buscarlo o si escribe de nuevo).
    eliminar: useMutation({
      mutationFn: () => inboxService.deleteChat(conversationId),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ["inbox", acc] });
        qc.invalidateQueries({ queryKey: ["contacts", acc] });
        toast("Chat eliminado de la bandeja");
      },
      onError: (e) => toast.error(e.message),
    }),
    bloquear: useMutation({
      mutationFn: (bloqueada: boolean) => inboxService.setBlocked(conversationId, bloqueada),
      onSuccess: (r) => {
        refrescar();
        const fallos = r.channels.filter((c) => !c.ok);
        const hecho = r.blocked ? "bloqueado" : "desbloqueado";
        if (!fallos.length) {
          toast(`Contacto ${hecho} en el CRM y en ${r.channels.map((c) => c.channel).join(", ")}`);
          return;
        }
        toast.warning(`Contacto ${hecho} en el CRM`, {
          description: fallos.map((c) => `No se pudo en ${c.channel}: ${c.reason}`).join(" · "),
          duration: 10_000,
        });
      },
      onError: (e) => toast.error(e.message),
    }),
  };
}

/** El siguiente mensaje programado de un chat (o nada). Se vuelve a leer cuando el servidor avisa que el chat cambió. */
export function useSiguienteMensaje(conversationId: string) {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "siguiente-mensaje", conversationId], queryFn: () => inboxService.nextMessage(conversationId), enabled: !!acc, staleTime: 0 });
}

/** Programar (o reemplazar) y cancelar el siguiente mensaje de un chat. */
export function useAccionesSiguienteMensaje(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["inbox", acc, "siguiente-mensaje", conversationId] });
    qc.invalidateQueries({ queryKey: ["inbox", acc, "recordatorios", conversationId] });
    qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
    qc.invalidateQueries({ queryKey: ["tasks", acc] });
  };
  return {
    programar: useMutation({
      mutationFn: (input: { body: string; runAt: string }) => inboxService.scheduleNextMessage(conversationId, input),
      onSuccess: () => {
        refrescar();
        toast("Mensaje programado correctamente", { duration: 2500 });
      },
      onError: (e) => toast.error(e.message),
    }),
    cancelar: useMutation({
      mutationFn: () => inboxService.cancelNextMessage(conversationId),
      onSuccess: refrescar,
      onError: (e) => toast.error(e.message),
    }),
  };
}

/** Recordatorios programados de un chat (pendientes y fallidos). Siempre se lee al abrir: la lista está al día. */
export function useRecordatorios(conversationId: string, enabled: boolean) {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "recordatorios", conversationId], queryFn: () => inboxService.reminders(conversationId), enabled: !!acc && enabled, staleTime: 0, gcTime: 0 });
}

/** Flujos activos para elegir. Se leen cada vez que se abre la ventana, así aparecen los que se acaban de activar. */
export function useFlujosActivos(enabled: boolean) {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "flujos-activos"], queryFn: inboxService.reminderFlows, enabled: !!acc && enabled, staleTime: 0, gcTime: 0 });
}

/** Flujos con los que se le puede escribir primero a quien aún no ha escrito en este chat. */
export function useFlujosDePrimerContacto(conversationId: string) {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "primer-contacto", conversationId], queryFn: () => inboxService.firstContactFlows(conversationId), enabled: !!acc, staleTime: 0, gcTime: 0 });
}

/** Lanza al momento un flujo de primer contacto. La plantilla que envía entra al chat: se vuelve a leer. */
export function useIniciarFlujo(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (flowId: string) => inboxService.startFirstContactFlow(conversationId, flowId),
    onError: (e) => toast.error(e.message),
    // También si falló: el flujo puede haber dejado algo en el chat (una nota, un mensaje no entregado).
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
      qc.invalidateQueries({ queryKey: inboxKeys.messages(acc, conversationId) });
      qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, conversationId) });
    },
  });
}

/** Programar y cancelar recordatorios de un chat. Al terminar refresca la lista (el icono de la fila) y el detalle. */
export function useAccionesRecordatorio(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
    qc.invalidateQueries({ queryKey: ["inbox", acc, "recordatorios", conversationId] });
    qc.invalidateQueries({ queryKey: inboxKeys.detail(acc, conversationId) });
  };
  return {
    programar: useMutation({
      mutationFn: (input: Parameters<typeof inboxService.createReminder>[1]) => inboxService.createReminder(conversationId, input),
      onSuccess: () => {
        refrescar();
        toast("Recordatorio programado correctamente", { duration: 2500 });
      },
      onError: (e) => toast.error(e.message),
    }),
    cancelar: useMutation({
      mutationFn: (reminderId: string) => inboxService.cancelReminder(conversationId, reminderId),
      onSuccess: refrescar,
      onError: (e) => toast.error(e.message),
    }),
  };
}

/**
 * Guarda el borrador de respuesta en el servidor y refresca la lista para que muestre «Borrador: …». Si falla, no
 * molesta con un aviso: el texto sigue en la caja y se vuelve a guardar en el siguiente cambio.
 */
export function useGuardarBorrador(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  return useCallback(
    async (texto: string) => {
      await inboxService.setDraft(conversationId, texto);
      qc.invalidateQueries({ queryKey: ["inbox", acc, "list"] });
    },
    [acc, qc, conversationId],
  );
}

export function useQuickReplies() {
  const acc = useAcc();
  return useQuery({ queryKey: ["quick-replies", acc], queryFn: inboxService.quickReplies, enabled: !!acc, staleTime: 5 * 60_000 });
}

/** Crear, editar y borrar respuestas rápidas (solo equipo con permiso); refresca la lista al terminar. */
export function useGestionarRespuestasRapidas() {
  const acc = useAcc();
  const qc = useQueryClient();
  const refrescar = () => qc.invalidateQueries({ queryKey: ["quick-replies", acc] });
  const alFallar = (e: Error) => toast.error(e.message);
  return {
    crear: useMutation({ mutationFn: inboxService.createQuickReply, onSuccess: refrescar, onError: alFallar }),
    editar: useMutation({ mutationFn: (v: { id: string; shortcut?: string; content?: string }) => inboxService.updateQuickReply(v.id, { shortcut: v.shortcut, content: v.content }), onSuccess: refrescar, onError: alFallar }),
    borrar: useMutation({ mutationFn: inboxService.deleteQuickReply, onSuccess: refrescar, onError: alFallar }),
  };
}

/** Lugares guardados de la cuenta, para mandarlos como ubicación. */
export function useLugaresGuardados(enabled = true) {
  const acc = useAcc();
  return useQuery({ queryKey: ["saved-places", acc], queryFn: inboxService.savedPlaces, enabled: !!acc && enabled, staleTime: 5 * 60_000 });
}

/** Busca «dirección, ciudad» en el mapa (hasta 3 coincidencias). El error trae la frase del servidor para mostrarla en el diálogo. */
export function useBuscarDireccion() {
  return useMutation({ mutationFn: inboxService.searchPlaces });
}

/** Guardar y borrar lugares (solo dueño, administrador y gerente); refresca la lista al terminar. */
export function useGestionarLugares() {
  const acc = useAcc();
  const qc = useQueryClient();
  const refrescar = () => qc.invalidateQueries({ queryKey: ["saved-places", acc] });
  const alFallar = (e: Error) => toast.error(e.message);
  return {
    guardar: useMutation({ mutationFn: inboxService.createSavedPlace, onSuccess: () => { refrescar(); toast.success("Lugar guardado"); }, onError: alFallar }),
    borrar: useMutation({ mutationFn: inboxService.deleteSavedPlace, onSuccess: refrescar, onError: alFallar }),
  };
}

export function useTemplates() {
  const acc = useAcc();
  return useQuery({ queryKey: ["templates", acc], queryFn: inboxService.templates, enabled: !!acc, staleTime: 5 * 60_000 });
}

/** Las plantillas que se pueden enviar en esta conversación (de la cuenta de WhatsApp de su número). */
export function useConversationTemplates(conversationId: string, enabled: boolean) {
  const acc = useAcc();
  return useQuery({ queryKey: ["templates", acc, "conversacion", conversationId], queryFn: () => inboxService.conversationTemplates(conversationId), enabled: !!acc && enabled });
}

/** Si esta persona puede gestionar plantillas y en qué cuentas de WhatsApp. */
export function useTemplateManagement() {
  const acc = useAcc();
  return useQuery({ queryKey: ["templates", acc, "gestion"], queryFn: inboxService.templateManagement, enabled: !!acc, staleTime: 60_000 });
}

/** El archivo guardado del encabezado de una plantilla, como dirección de datos (para la vista previa). */
export function useTemplateMedia(templateId: string, version: string | number | undefined, activa: boolean) {
  const acc = useAcc();
  return useQuery({
    queryKey: ["templates", acc, "archivo", templateId, version],
    queryFn: async () => comoDireccionDeDatos(await inboxService.templateMedia(templateId)),
    enabled: !!acc && activa,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    retry: false,
  });
}

/** Crear, editar, borrar y subir el archivo de una plantilla. Cada cambio refresca las listas. */
export function useTemplateMutations() {
  const acc = useAcc();
  const qc = useQueryClient();
  const refrescar = () => qc.invalidateQueries({ queryKey: ["templates", acc] });
  return {
    crear: useMutation({ mutationFn: (v: { datos: unknown; archivo?: File | null }) => inboxService.createTemplate(v.datos, v.archivo), onSuccess: refrescar }),
    editar: useMutation({ mutationFn: (v: { id: string; datos: unknown; archivo?: File | null }) => inboxService.updateTemplate(v.id, v.datos, v.archivo), onSuccess: refrescar }),
    borrar: useMutation({ mutationFn: inboxService.deleteTemplate, onSuccess: refrescar }),
    quitarArchivo: useMutation({ mutationFn: inboxService.removeTemplateMedia, onSuccess: refrescar, onError: (e: Error) => toast.error(e.message) }),
    subirArchivo: useMutation({ mutationFn: (v: { id: string; archivo: File }) => inboxService.setTemplateMedia(v.id, v.archivo), onSuccess: refrescar, onError: (e) => toast.error(e.message) }),
  };
}

/** Trae de Meta las plantillas de cada cuenta de WhatsApp y refresca las listas. */
export function useSyncTemplates() {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: inboxService.syncTemplates,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["templates", acc] }),
    onError: (e) => toast.error(e.message),
  });
}

/** Trae los mensajes anteriores a los que ya se ven y los pone al principio, sin tocar lo demás. */
export function useCargarAnteriores(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  const key = inboxKeys.messages(acc, conversationId);
  return useMutation({
    mutationFn: async () => {
      const actuales = qc.getQueryData<Message[]>(key) ?? [];
      const primero = actuales[0];
      if (!primero) return { traidos: 0 };
      const anteriores = await inboxService.messages(conversationId, primero.createdAt);
      qc.setQueryData<Message[]>(key, (old) => {
        const ya = new Set((old ?? []).map((m) => m.id));
        return [...anteriores.filter((m) => !ya.has(m.id)), ...(old ?? [])];
      });
      return { traidos: anteriores.length };
    },
    onError: () => toast.error("No se pudieron cargar los mensajes anteriores"),
  });
}

/** Lo que se puede hacer a varios chats a la vez desde la lista: lo mismo que el menú ⋯ de cada fila. */
export type AccionDeLote =
  | { tipo: "leer" }
  | { tipo: "noleer" }
  | { tipo: "archivar" }
  | { tipo: "desarchivar" }
  | { tipo: "asignarme" }
  | { tipo: "fijar" }
  | { tipo: "desfijar" }
  | { tipo: "favorito" }
  | { tipo: "quitarFavorito" }
  | { tipo: "silenciar"; duracion: DuracionSilencio }
  | { tipo: "activarSonido" }
  | { tipo: "etiquetar"; tagId: string }
  | { tipo: "quitarEtiqueta"; tagId: string }
  | { tipo: "bloquear" }
  | { tipo: "desbloquear" }
  | { tipo: "vaciar" }
  | { tipo: "eliminar" };

/** Un chat elegido: su id y el de la persona (las etiquetas son de la persona, no del chat). */
export interface ChatElegido {
  id: string;
  personId: string;
}

const VERBO_DE_LOTE: Record<AccionDeLote["tipo"], string> = {
  leer: "marcaste como leídos",
  noleer: "marcaste como no leídos",
  archivar: "archivaste",
  desarchivar: "devolviste a la bandeja",
  asignarme: "te asignaste",
  fijar: "fijaste",
  desfijar: "quitaste de fijadas a",
  favorito: "agregaste a favoritos",
  quitarFavorito: "quitaste de favoritos a",
  silenciar: "silenciaste",
  activarSonido: "devolviste el sonido a",
  etiquetar: "etiquetaste",
  quitarEtiqueta: "quitaste la etiqueta a",
  bloquear: "bloqueaste a los contactos de",
  desbloquear: "desbloqueaste a los contactos de",
  vaciar: "vaciaste",
  eliminar: "eliminaste",
};

/** Actúa sobre los chats elegidos de a pocos a la vez, cuenta qué salió bien y qué no, y refresca la lista. */
export function useAccionesEnLote() {
  const acc = useAcc();
  const qc = useQueryClient();
  const miId = useSession((s) => s.user?.id ?? null);
  return useMutation({
    mutationFn: ({ accion, chats }: { accion: AccionDeLote; chats: ChatElegido[] }) => {
      const porId = new Map(chats.map((c) => [c.id, c]));
      const hacer = (id: string): Promise<unknown> => {
        switch (accion.tipo) {
          case "leer":
            return inboxService.markRead(id);
          case "noleer":
            return inboxService.markUnread(id);
          case "archivar":
            return inboxService.setArchived(id, true);
          case "desarchivar":
            return inboxService.setArchived(id, false);
          case "asignarme":
            return inboxService.assign(id, miId);
          case "fijar":
            return inboxService.setPinned(id, true);
          case "desfijar":
            return inboxService.setPinned(id, false);
          case "favorito":
            return inboxService.setFavorite(id, true);
          case "quitarFavorito":
            return inboxService.setFavorite(id, false);
          case "silenciar":
            return inboxService.setMuted(id, accion.duracion);
          case "activarSonido":
            return inboxService.setMuted(id, null);
          case "etiquetar":
            return contactsService.tag(porId.get(id)!.personId, accion.tagId);
          case "quitarEtiqueta":
            return contactsService.untag(porId.get(id)!.personId, accion.tagId);
          case "bloquear":
            return inboxService.setBlocked(id, true);
          case "desbloquear":
            return inboxService.setBlocked(id, false);
          case "vaciar":
            return inboxService.clearChat(id);
          case "eliminar":
            return inboxService.deleteChat(id);
        }
      };
      return aplicarEnLote(chats.map((c) => c.id), hacer);
    },
    onSuccess: (resultado, { accion }) => {
      qc.invalidateQueries({ queryKey: inboxKeys.all(acc) });
      if (["etiquetar", "quitarEtiqueta", "vaciar", "eliminar", "bloquear", "desbloquear"].includes(accion.tipo)) qc.invalidateQueries({ queryKey: ["contacts", acc] });
      const resumen = resumenDelLote(VERBO_DE_LOTE[accion.tipo], resultado);
      if (resumen.tipo === "ok") toast.success(resumen.texto);
      else if (resumen.tipo === "parcial") toast.warning(resumen.texto, { description: resumen.detalle });
      else toast.error(resumen.texto);
    },
    onError: (e) => toast.error(e.message),
  });
}

/** La propuesta de la IA pendiente en un chat. Se vuelve a leer cuando el servidor avisa que el chat cambió. */
export function usePropuestaIa(conversationId: string) {
  const acc = useAcc();
  return useQuery({ queryKey: ["inbox", acc, "propuesta-ia", conversationId], queryFn: () => inboxService.propuestaIa(conversationId), enabled: !!acc, staleTime: 0 });
}

/** Los chats con una propuesta de la IA esperando, para marcarlos en la lista. El observador no la consulta. */
const comoConjunto = (r: { conversationIds: string[] }) => new Set(r.conversationIds);
export function usePropuestasPendientes() {
  const acc = useAcc();
  const rol = useActiveAccount()?.role;
  return useQuery({ queryKey: ["inbox", acc, "propuestas-pendientes"], queryFn: inboxService.propuestasPendientes, enabled: !!acc && !!rol && rol !== "VIEWER", staleTime: 15_000, select: comoConjunto });
}

/** Pide a la IA una respuesta para este chat («Sugerir» / «Pedir otra»). La nueva propuesta queda a la vista al instante. */
export function usePedirPropuestaIa(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => inboxService.suggest(conversationId),
    onSuccess: (res) => {
      if (res.id && res.text) qc.setQueryData(["inbox", acc, "propuesta-ia", conversationId], { id: res.id, text: res.text, model: res.model ?? undefined, source: "BUTTON" as const });
      else toast("La IA no tiene una sugerencia todavía");
    },
    onError: (e) => toast.error(e.message),
  });
}

/** «Corregir»: la persona dice qué estuvo mal y la IA rehace la propuesta. La nueva queda a la vista al instante. */
export function useCorregirPropuestaIa(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { feedback: string; asLesson: boolean }) => inboxService.correct(conversationId, v.feedback, v.asLesson),
    onSuccess: (res, v) => {
      qc.setQueryData(["inbox", acc, "propuesta-ia", conversationId], { id: res.id, text: res.text, model: res.model ?? undefined, source: "BUTTON" as const });
      if (v.asLesson) {
        if (res.lessonCreated) toast.success("Propuesta corregida. La lección quedó por aprobar en «Agente IA».");
        else toast("Propuesta corregida. Esa lección ya existía, no se creó otra.");
      }
    },
    onError: (e) => toast.error(e.message),
  });
}

export function useDescartarPropuestaIa(conversationId: string) {
  const acc = useAcc();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => inboxService.descartarPropuestaIa(conversationId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["inbox", acc, "propuesta-ia", conversationId] }),
    onError: (e) => toast.error(e.message),
  });
}
