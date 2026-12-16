"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlays";
import { Input } from "@/components/ui/primitives";
import { useSession } from "@/features/auth/store/session.store";
import { contactsService } from "@/features/contacts/api/contacts.service";
import { useSettingsMutations } from "@/features/settings/hooks/use-settings";
import { COLORES, SelectorDeColor } from "./selector-de-color";
import { SelectorDeContactos } from "./selector-de-contactos";

/**
 * Crear una etiqueta nueva, como «Crea una nueva lista» de WhatsApp: su nombre, su color y, si se quiere, los contactos a
 * los que se les pone desde ya (con buscador). El catálogo es cerrado y lo usa también el agente de IA, así que solo se
 * crea aquí. Con `delSistema` nace como etiqueta del sistema (va al grupo «Del sistema»; la IA la ve en su catálogo igual que las demás).
 * Solo dueño, administrador y gerente.
 */
export function NuevaEtiqueta({ open, onOpenChange, delSistema = false }: { open: boolean; onOpenChange: (v: boolean) => void; delSistema?: boolean }) {
  const { createTag } = useSettingsMutations();
  const qc = useQueryClient();
  const acc = useSession((s) => s.activeAccountId);
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState(COLORES[5]!);
  const [elegidos, setElegidos] = useState<Map<string, string>>(new Map());
  const [guardando, setGuardando] = useState(false);

  function cerrar(v: boolean) {
    if (!v) {
      setNombre("");
      setElegidos(new Map());
    }
    onOpenChange(v);
  }

  function crear() {
    const limpio = nombre.trim();
    if (!limpio || guardando) return;
    setGuardando(true);
    createTag.mutate(
      { name: limpio, color, ...(delSistema && { system: true }) },
      {
        onSuccess: async (nueva) => {
          const ids = [...elegidos.keys()];
          const resultados = await Promise.allSettled(ids.map((id) => contactsService.tag(id, nueva.id)));
          const fallaron = resultados.filter((r) => r.status === "rejected").length;
          await Promise.all([qc.invalidateQueries({ queryKey: ["contacts", acc] }), qc.invalidateQueries({ queryKey: ["inbox", acc] })]);
          setGuardando(false);
          if (fallaron > 0) toast.error(`Se creó «${limpio}», pero no se pudo poner a ${fallaron} ${fallaron === 1 ? "contacto" : "contactos"}`);
          else toast.success(ids.length ? `Etiqueta «${limpio}» creada y puesta a ${ids.length} ${ids.length === 1 ? "contacto" : "contactos"}` : `Etiqueta «${limpio}» creada`);
          cerrar(false);
        },
        onError: () => setGuardando(false),
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={cerrar} title={delSistema ? "Nueva etiqueta del sistema" : "Nueva etiqueta"} description={delSistema ? "Ponle nombre y color. Redzy la podrá usar por su cuenta, y tú también a mano." : "Ponle nombre y color, y elige a quién se la pones (opcional)."} className="max-w-md">
      <div className="space-y-4">
        <div className="space-y-2">
          <Input value={nombre} onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && crear()} placeholder="Ej.: 💰 Por pagar" maxLength={40} aria-label={delSistema ? "Nombre de la nueva etiqueta del sistema" : "Nombre de la nueva etiqueta"} autoFocus />
          <SelectorDeColor color={color} onChange={setColor} />
        </div>
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-xs font-medium text-muted">Añadir contactos a esta etiqueta</p>
          <SelectorDeContactos elegidos={elegidos} onChange={setElegidos} />
        </div>
        <div className="flex justify-end gap-2 border-t border-border pt-3">
          <Button variant="ghost" onClick={() => cerrar(false)} disabled={guardando}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={crear} disabled={!nombre.trim() || guardando} loading={guardando} aria-label={delSistema ? "Crear etiqueta del sistema" : "Crear etiqueta"}>
            Crear etiqueta
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
