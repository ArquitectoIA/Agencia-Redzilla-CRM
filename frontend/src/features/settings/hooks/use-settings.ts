"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useSession } from "@/features/auth/store/session.store";
import { refreshSession } from "@/lib/api/client";
import { settingsService, type AjustesLlamada } from "../api/settings.service";
import { hayHistorialEnCurso } from "../lib/historial";

/** B1 · Datos públicos para abrir el asistente de Meta; solo se piden cuando la hoja está abierta. */
export function useConfigGuiada(abierta: boolean) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["config-guiada", acc], queryFn: settingsService.configGuiada, enabled: !!acc && abierta, staleTime: 5 * 60_000 });
}

export function useChannels() {
  const acc = useSession((s) => s.activeAccountId);
  // B2 · Mientras el historial del teléfono se está trayendo, la lista se refresca sola para mostrar el avance.
  return useQuery({ queryKey: ["channels", acc], queryFn: settingsService.channels, enabled: !!acc, staleTime: 60_000, refetchInterval: (q) => (hayHistorialEnCurso(q.state.data) ? 5_000 : false) });
}

/** El horario de llamadas de un número; solo se pide cuando la ventana está abierta. */
export function useAjustesLlamada(channelId: string | null) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["call-settings", acc, channelId], queryFn: () => settingsService.callSettings(channelId!), enabled: !!acc && !!channelId });
}

export function useAccountSettings() {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["account", acc], queryFn: settingsService.account, enabled: !!acc });
}

export function useSettingsMutations() {
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const refrescarEtiquetas = () => {
    for (const clave of ["tags", "inbox", "contacts", "pipeline"]) qc.invalidateQueries({ queryKey: [clave, acc] });
  };
  return {
    saveCallSettings: useMutation({
      mutationFn: (v: { id: string; ajustes: AjustesLlamada }) => settingsService.saveCallSettings(v.id, v.ajustes),
      onSuccess: (_d, v) => {
        qc.invalidateQueries({ queryKey: ["call-settings", acc, v.id] });
        toast.success("Horario de llamadas guardado");
      },
      onError: (e) => toast.error(e.message),
    }),
    updateAccount: useMutation({
      mutationFn: settingsService.updateAccount,
      onSuccess: async () => {
        qc.invalidateQueries({ queryKey: ["account", acc] });
        await refreshSession(); // marca y nombre de la cuenta en la sesión
        toast.success("Ajustes guardados");
      },
      onError: (e) => toast.error(e.message),
    }),
    createChannel: useMutation({
      mutationFn: settingsService.createChannel,
      gcTime: 0, // lleva el token: no se queda en memoria después de usarlo
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ["channels", acc] });
        toast.success("Canal conectado");
      },
      onError: (e) => toast.error(e.message),
    }),
    conectarGuiada: useMutation({
      mutationFn: settingsService.conectarGuiada,
      gcTime: 0, // lleva el código de un solo uso de Meta: no se queda en memoria
      onSuccess: () => qc.invalidateQueries({ queryKey: ["channels", acc] }),
    }),
    updateChannel: useMutation({
      mutationFn: (v: { id: string; name?: string; status?: "CONNECTED" | "DISCONNECTED"; accessToken?: string; wabaId?: string }) => settingsService.updateChannel(v.id, v),
      gcTime: 0, // puede llevar el token
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ["channels", acc] });
        // Con otra cuenta cambian las plantillas que le corresponden a cada número.
        qc.invalidateQueries({ queryKey: ["templates", acc] });
      },
      onError: (e) => toast.error(e.message),
    }),
    createTag: useMutation({
      mutationFn: settingsService.createTag,
      onSuccess: () => qc.invalidateQueries({ queryKey: ["tags", acc] }),
      onError: (e) => toast.error(e.message),
    }),
    // Editar o borrar una etiqueta vale para todos los contactos: se refresca el catálogo y también lo que muestra cada chat y contacto.
    updateTag: useMutation({
      mutationFn: (v: { id: string; name?: string; color?: string }) => settingsService.updateTag(v.id, { name: v.name, color: v.color }),
      onSuccess: () => {
        refrescarEtiquetas();
        toast.success("Etiqueta actualizada");
      },
      onError: (e) => toast.error(e.message),
    }),
    restoreTag: useMutation({
      mutationFn: settingsService.restoreTag,
      onSuccess: () => {
        refrescarEtiquetas();
        toast.success("Nombre original restaurado");
      },
      onError: (e) => toast.error(e.message),
    }),
    deleteTag: useMutation({
      mutationFn: settingsService.deleteTag,
      onSuccess: () => {
        refrescarEtiquetas();
        toast.success("Etiqueta borrada");
      },
      onError: (e) => toast.error(e.message),
    }),
  };
}

/** B3 · El enlace de chat del número; solo se pide cuando la hoja está abierta. */
export function useCompartirCanal(channelId: string | null) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["canal-compartir", acc, channelId], queryFn: () => settingsService.compartirCanal(channelId as string), enabled: !!acc && !!channelId, staleTime: 60_000 });
}

/** E4 · Los números entre los que se elige para el botón de la web; solo se piden con la hoja abierta. */
export function useNumerosBotonWeb(abierto: boolean) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["boton-web-numeros", acc], queryFn: settingsService.numerosBotonWeb, enabled: !!acc && abierto, staleTime: 30_000 });
}

/** E4 · El código del botón para un número y un mensaje (el servidor lo arma y lo escapa). */
export function useBotonWeb(channelId: string | null, mensaje: string) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({ queryKey: ["boton-web", acc, channelId, mensaje], queryFn: () => settingsService.botonWeb(channelId as string, mensaje), enabled: !!acc && !!channelId, staleTime: 60_000, placeholderData: (previo) => previo });
}

/** B3 · Cómo va la prueba de recepción: se pregunta cada 2 segundos mientras se espera el «hola». */
export function useEstadoDePrueba(channelId: string, codigo: string | null) {
  const acc = useSession((s) => s.activeAccountId);
  return useQuery({
    queryKey: ["prueba-recepcion", acc, channelId, codigo],
    queryFn: () => settingsService.estadoDePrueba(channelId),
    enabled: !!acc && !!codigo,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data && q.state.data.estado !== "esperando" ? false : 2000),
  });
}

export function useIniciarPrueba() {
  return useMutation({ mutationFn: settingsService.iniciarPrueba, gcTime: 0 });
}
