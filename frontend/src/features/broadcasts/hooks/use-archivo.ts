"use client";

import { useMutation } from "@tanstack/react-query";
import { broadcastsService } from "../api/broadcasts.service";

/** Leer el archivo: no crea contactos todavía, solo trae columnas y muestra. */
export function useLeerArchivo() {
  return useMutation({ mutationFn: (archivo: File) => broadcastsService.leerArchivo(archivo) });
}

/** Descartar la carga leída que ya no se quiere. Si falla no pasa nada: la pantalla ya la quitó y el servidor la borra al vencer. */
export function useDescartarArchivo() {
  return useMutation({ mutationFn: (importId: string) => broadcastsService.descartarArchivo(importId), onError: () => undefined });
}

/** Confirmar las columnas: crea los contactos y dice cuántos entraron y cuántos no. */
export function useConfirmarArchivo() {
  return useMutation({ mutationFn: (p: { importId: string; phoneColumn: string; nameColumn?: string }) => broadcastsService.confirmarArchivo(p.importId, { phoneColumn: p.phoneColumn, ...(p.nameColumn ? { nameColumn: p.nameColumn } : {}) }) });
}
