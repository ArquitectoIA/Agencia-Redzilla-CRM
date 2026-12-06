import { api } from "@/lib/api/client";
import type { Broadcast, BroadcastsAccess, ConfirmacionDeArchivo, DefinicionDeDifusion, EnvioDeDifusion, LecturaDeArchivo, VistaPreviaDeDifusion } from "../types";

export const broadcastsService = {
  access: () => api.get<BroadcastsAccess>("/broadcasts/access"),
  list: () => api.get<{ broadcasts: Broadcast[] }>("/broadcasts").then((r) => r.broadcasts),
  cancel: (id: string) => api.post<Broadcast>(`/broadcasts/${id}/cancel`),
  /** No escribe nada en el servidor: solo cuenta. */
  preview: (definicion: DefinicionDeDifusion) => api.post<VistaPreviaDeDifusion>("/broadcasts/preview", definicion),
  /** Lee el archivo (campo `file`) y devuelve títulos, muestra y columnas sugeridas; todavía no crea contactos. */
  leerArchivo: (archivo: File) => {
    const formulario = new FormData();
    formulario.append("file", archivo, archivo.name);
    return api.post<LecturaDeArchivo>("/broadcasts/imports/read", formulario);
  },
  /** Crea los contactos del archivo con las columnas elegidas (por título). */
  confirmarArchivo: (importId: string, columnas: { phoneColumn: string; nameColumn?: string }) => api.post<ConfirmacionDeArchivo>(`/broadcasts/imports/${encodeURIComponent(importId)}/confirm`, columnas),
  /** Descarta una carga leída que no se confirmó (libera su lugar entre las 20 sin terminar). Una confirmada responde 409. */
  descartarArchivo: (importId: string) => api.delete<void>(`/broadcasts/imports/${encodeURIComponent(importId)}`),
  /** Sin `at` envía ahora; con `at` programa. */
  create: (envio: EnvioDeDifusion) => api.post<Broadcast>("/broadcasts", envio),
};
