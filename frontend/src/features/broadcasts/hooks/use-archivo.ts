"use client";

import { useMutation } from "@tanstack/react-query";
import { broadcastsService } from "../api/broadcasts.service";

/** Leer el archivo: no crea contactos todavía, solo trae columnas y muestra. */
export function useLeerArchivo() {
  return useMutation({ mutationFn: (archivo: File) => broadcastsService.leerArchivo(archivo) });
}

/** Confirmar las columnas: crea los contactos y dice cuántos entraron y cuántos no. */
export function useConfirmarArchivo() {
  return useMutation({ mutationFn: (p: { importId: string; phoneColumn: string; nameColumn?: string }) => broadcastsService.confirmarArchivo(p.importId, { phoneColumn: p.phoneColumn, ...(p.nameColumn ? { nameColumn: p.nameColumn } : {}) }) });
}
