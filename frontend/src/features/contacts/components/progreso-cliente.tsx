"use client";

import { useContactMutations } from "../hooks/use-contacts";
import { STATUS_LABEL, type Person, type PersonStatus } from "../types";
import { PasoAPaso } from "./paso-a-paso";

const ETAPAS: PersonStatus[] = ["NEW", "INTERESTED", "CUSTOMER"];

/** «Lleva 3 días»: cuánto tiempo hace desde `desde`, en palabras. */
export function llevaTiempo(desde: string | Date, ahora = Date.now()): string {
  const min = Math.max(0, Math.floor((ahora - new Date(desde).getTime()) / 60_000));
  if (min < 60) return "menos de una hora";
  const horas = Math.floor(min / 60);
  if (horas < 24) return horas === 1 ? "1 hora" : `${horas} horas`;
  const dias = Math.floor(horas / 24);
  if (dias < 30) return dias === 1 ? "1 día" : `${dias} días`;
  const meses = Math.floor(dias / 30);
  if (meses < 12) return meses === 1 ? "1 mes" : `${meses} meses`;
  const años = Math.floor(meses / 12);
  return años === 1 ? "1 año" : `${años} años`;
}

/**
 * Etapa del cliente: Nuevo → Interesado → Cliente. Las etapas ya recorridas van llenas, la actual resaltada con cuánto tiempo
 * lleva ahí. Un cliente perdido lo dice aparte. Quien puede editar toca una etapa para cambiarla.
 */
export function ProgresoCliente({ person, puedeEditar, ahora }: { person: Person; puedeEditar: boolean; ahora: number }) {
  const m = useContactMutations(person.id);
  const perdido = person.status === "LOST";
  const actual = ETAPAS.indexOf(person.status); // -1 si está perdido
  const desde = person.statusChangedAt ?? person.createdAt;

  return (
    <div className="mt-5 border-t border-border pt-4">
      <PasoAPaso
        etiqueta="Etapa del cliente"
        pasos={ETAPAS.map((e, i) => ({ id: e, nombre: STATUS_LABEL[e], hecha: !perdido && i < actual, actual: !perdido && i === actual, lineaLlena: !perdido && i <= actual }))}
        lleva={llevaTiempo(desde, ahora)}
        onElegir={(id) => m.update.mutate({ status: id as PersonStatus })}
        deshabilitado={!puedeEditar}
        ocupado={m.update.isPending}
        moviendo={m.update.isPending ? m.update.variables?.status : undefined}
      />
      {perdido ? (
        <p className="mt-3 rounded-lg bg-red-500/8 px-3 py-1.5 text-center text-[12.5px] font-medium text-red-600">
          Cliente perdido · hace {llevaTiempo(desde, ahora)}. Toca una etapa para recuperarlo.
        </p>
      ) : null}
    </div>
  );
}
