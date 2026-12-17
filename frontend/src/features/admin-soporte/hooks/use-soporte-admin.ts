"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { soporteAdminService, type VideoBorrador } from "../api/soporte.service";

const GRUPOS = ["admin", "soporte", "grupos"];
const NUMERO = ["admin", "soporte", "numero"];
const VIDEOS = ["admin", "soporte", "videos"];

export const useGruposDeSoporte = () => useQuery({ queryKey: GRUPOS, queryFn: soporteAdminService.grupos });
export const useNumeroDeAsistencia = () => useQuery({ queryKey: NUMERO, queryFn: soporteAdminService.numero });
export const useVideosDeAdmin = () => useQuery({ queryKey: VIDEOS, queryFn: soporteAdminService.videos });

export function useSoporteMutations() {
  const qc = useQueryClient();
  const onError = (e: Error) => toast.error(e.message);
  return {
    guardarEnlace: useMutation({
      mutationFn: (v: { accountId: string; url: string }) => soporteAdminService.guardarEnlace(v.accountId, v.url),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: GRUPOS });
        toast.success("Enlace guardado. El cliente ya lo ve en su Ayuda.");
      },
      onError,
    }),
    guardarNumero: useMutation({
      mutationFn: soporteAdminService.guardarNumero,
      onSuccess: (r) => {
        qc.invalidateQueries({ queryKey: NUMERO });
        qc.invalidateQueries({ queryKey: ["soporte-numero"] });
        toast.success(r.numero ? "Número de asistencia guardado" : "Se usará el número del servidor");
      },
      onError,
    }),
    crearVideo: useMutation({
      mutationFn: (v: VideoBorrador) => soporteAdminService.crearVideo(v),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: VIDEOS });
        qc.invalidateQueries({ queryKey: ["ayuda-videos"] });
        toast.success("Video agregado");
      },
      onError,
    }),
    editarVideo: useMutation({
      mutationFn: (v: { id: string; datos: VideoBorrador }) => soporteAdminService.editarVideo(v.id, v.datos),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: VIDEOS });
        qc.invalidateQueries({ queryKey: ["ayuda-videos"] });
        toast.success("Video guardado");
      },
      onError,
    }),
    borrarVideo: useMutation({
      mutationFn: soporteAdminService.borrarVideo,
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: VIDEOS });
        qc.invalidateQueries({ queryKey: ["ayuda-videos"] });
        toast.success("Video borrado");
      },
      onError,
    }),
    ordenarVideos: useMutation({
      mutationFn: soporteAdminService.ordenarVideos,
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: VIDEOS });
        qc.invalidateQueries({ queryKey: ["ayuda-videos"] });
      },
      onError,
    }),
  };
}
