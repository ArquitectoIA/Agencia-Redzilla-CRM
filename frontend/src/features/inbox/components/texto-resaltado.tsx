import { Fragment } from "react";
import { partirPorBusqueda } from "../lib/resumen";

/** Texto con lo buscado resaltado. Sin búsqueda, el texto queda igual. */
export function TextoResaltado({ texto, termino }: { texto: string; termino?: string }) {
  return (
    <>
      {partirPorBusqueda(texto, termino).map((parte, i) =>
        parte.coincide ? (
          <mark key={i} className="rounded-sm bg-warning/25 px-px text-foreground">
            {parte.texto}
          </mark>
        ) : (
          <Fragment key={i}>{parte.texto}</Fragment>
        ),
      )}
    </>
  );
}
