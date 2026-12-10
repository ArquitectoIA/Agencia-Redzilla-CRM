"use client";

import { useActiveAccount } from "@/features/auth/store/session.store";
import { formatMoney } from "@/lib/format";
import type { Board } from "../types";

/** Un vistazo al embudo: cuántos contactos hay, cuánto dinero está abierto y ganado, el cierre y el reparto por columna. */
export function ResumenDelEmbudo({ board }: { board: Board }) {
  const moneda = useActiveAccount()?.currency;
  const total = board.columns.reduce((s, c) => s + c.count, 0);
  if (!total) return null;
  const abiertas = board.columns.filter((c) => c.stage.kind === "OPEN");
  const ganadas = board.columns.filter((c) => c.stage.kind === "WON");
  const perdidas = board.columns.filter((c) => c.stage.kind === "LOST");
  const abierto = abiertas.reduce((s, c) => s + c.total, 0);
  const esperado = abiertas.reduce((s, c) => s + c.expected, 0);
  const ganado = ganadas.reduce((s, c) => s + c.total, 0);
  const nGanadas = ganadas.reduce((s, c) => s + c.count, 0);
  const nPerdidas = perdidas.reduce((s, c) => s + c.count, 0);
  const cierre = nGanadas + nPerdidas > 0 ? Math.round((nGanadas / (nGanadas + nPerdidas)) * 100) : null;
  const datos: { etiqueta: string; valor: string; detalle?: string }[] = [
    { etiqueta: "Contactos", valor: String(total), detalle: `${abiertas.reduce((s, c) => s + c.count, 0)} abiertos` },
    { etiqueta: "Dinero abierto", valor: formatMoney(abierto, moneda, true), detalle: `esperado ${formatMoney(esperado, moneda, true)}` },
    { etiqueta: "Ganado", valor: formatMoney(ganado, moneda, true), detalle: `${nGanadas} ${nGanadas === 1 ? "venta" : "ventas"}` },
    { etiqueta: "Cierre", valor: cierre == null ? "—" : `${cierre}%`, detalle: cierre == null ? "sin ventas cerradas" : `${nGanadas} ganadas · ${nPerdidas} perdidas` },
  ];
  return (
    <section aria-label="Resumen del embudo" className="rounded-xl border border-border bg-surface px-4 py-2.5">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-4">
        {datos.map((d) => (
          <div key={d.etiqueta} className="min-w-0">
            <dt className="text-[11.5px] font-semibold tracking-wide text-muted uppercase">{d.etiqueta}</dt>
            <dd className="font-display text-[17px] leading-tight font-bold tabular">{d.valor}</dd>
            {d.detalle ? <dd className="truncate text-[12px] text-muted">{d.detalle}</dd> : null}
          </div>
        ))}
      </dl>
      <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={board.columns.map((c) => `${c.stage.name}: ${c.count}`).join(", ")}>
        {board.columns.filter((c) => c.count > 0).map((c) => (
          <div key={c.stage.id} title={`${c.stage.name}: ${c.count}`} style={{ width: `${(c.count / total) * 100}%`, background: c.stage.color ?? "var(--muted)" }} />
        ))}
      </div>
    </section>
  );
}
