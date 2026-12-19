import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditService, type PuntoDeLectura } from '../audit/audit.service.js';
import { ACCION_DE_LLAVE, ENTIDADES_DE_CUENTA, ETIQUETAS_DEL_EQUIPO, ETIQUETAS_DE_LLAVES, LLAVE_DE_ACCION } from '../audit/acciones-del-equipo.js';
import { TenancyService } from '../tenancy/tenancy.service.js';
import { PlatformAiKeysService } from '../ai/platform-ai-keys.service.js';
import type { ConsultaDeAuditoria } from './admin-audit.schemas.js';

export interface AnotacionDelEquipo {
  id: string;
  at: string;
  /** Código de la acción (account.suspended, ia.llave_puesta…). */
  accion: string;
  /** La acción en palabras de la persona. */
  etiqueta: string;
  persona: { id: string; name: string; email: string } | null;
  cuenta: { id: string; name: string } | null;
  motivo: string | null;
  /** Lo que cambió, ya en una línea (p. ej. «Plan: Básico»); null si no hay más que decir. */
  detalle: string | null;
}

type Fila = { clave: string; at: Date; id: string; origen: 'auditoria' | 'llave'; datos: Record<string, unknown> };

/** El cursor es «fecha|id» de la última anotación entregada. */
function leerCursor(cursor?: string): PuntoDeLectura | undefined {
  if (!cursor) return undefined;
  const [fecha, ...resto] = cursor.split('|');
  const at = new Date(fecha);
  const id = resto.join('|');
  if (Number.isNaN(at.getTime()) || !id) throw new BadRequestException('El cursor no es válido');
  return { at, id };
}

/** El equipo trabaja en Colombia (UTC-5, sin horario de verano) y la pantalla muestra esa hora: «un día» es el día de allá. */
const inicioDelDia = (fecha: string) => new Date(`${fecha}T00:00:00.000-05:00`);
const finDelDia = (fecha: string) => new Date(`${fecha}T23:59:59.999-05:00`);

function texto(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v : null;
}

/** Lo que cambió, en una línea, según la acción. */
function detalleDe(accion: string, diff: Record<string, unknown> | null): string | null {
  if (!diff) return null;
  switch (accion) {
    case 'account.plan_changed':
      return texto(diff.plan) ? `Plan: ${diff.plan as string}` : null;
    case 'account.plan_due_changed':
      return diff.vence === null ? 'Sin fecha de renovación' : texto(diff.vence) ? `Renueva el ${diff.vence as string}` : null;
    case 'account.plan_period_changed':
      return texto(diff.periodo) ? `Periodo: ${diff.periodo as string}` : null;
    case 'account.trial_extended':
      return typeof diff.dias === 'number' ? `${diff.dias} día${diff.dias === 1 ? '' : 's'} más` : null;
    case 'account.activated':
      return texto(diff.hasta) ? `Activa hasta el ${diff.hasta as string}${texto(diff.plan) ? ` · plan ${diff.plan as string}` : ''}` : null;
    case 'agency.created':
      return texto(diff.name) ? `Agencia: ${diff.name as string}` : null;
    case 'agency.status_changed':
      return diff.status === 'SUSPENDED' ? 'Quedó suspendida' : diff.status === 'ACTIVE' ? 'Quedó activa' : null;
    default:
      return null;
  }
}

/**
 * G3 · Consulta del panel «Auditoría»: lo que el equipo de Redzy hizo sobre las cuentas. Une el registro general con las llaves de IA de la
 * plataforma (que ya se anotan en su tabla: no se anotan dos veces). Solo la lee el operador; no abre contexto de cuenta.
 */
@Injectable()
export class AdminAuditService {
  constructor(
    private readonly audit: AuditService,
    private readonly tenancy: TenancyService,
    private readonly keys: PlatformAiKeysService,
  ) {}

  equipo() {
    return this.tenancy.equipoDeLaPlataforma();
  }

  async consultar(q: ConsultaDeAuditoria): Promise<{ items: AnotacionDelEquipo[]; siguiente: string | null }> {
    const despuesDe = leerCursor(q.cursor);
    const desde = q.desde ? inicioDelDia(q.desde) : undefined;
    const hasta = q.hasta ? finDelDia(q.hasta) : undefined;
    if (desde && hasta && desde > hasta) throw new BadRequestException('La fecha «desde» no puede ser posterior a «hasta»');
    const take = q.limite + 1;
    const esLlave = q.accion ? q.accion in LLAVE_DE_ACCION : false;
    const esDelRegistro = q.accion ? !esLlave : true;
    // Las llaves de IA no son de una cuenta: con una cuenta elegida no aplican.
    const conLlaves = !q.cuentaId && (!q.accion || esLlave);

    const [registro, llaves] = await Promise.all([
      esDelRegistro ? this.audit.listTeam({ cuentaId: q.cuentaId, personaId: q.personaId, acciones: q.accion ? [q.accion] : undefined, desde, hasta, despuesDe, take }) : [],
      conLlaves ? this.keys.cambios({ personaId: q.personaId, acciones: q.accion ? [LLAVE_DE_ACCION[q.accion]] : undefined, desde, hasta, despuesDe, take }) : [],
    ]);

    const filas: Fila[] = [
      ...registro.map((r) => ({ clave: `a:${r.id}`, at: r.createdAt, id: r.id, origen: 'auditoria' as const, datos: r as unknown as Record<string, unknown> })),
      ...llaves.map((k) => ({ clave: `k:${k.id}`, at: k.createdAt, id: k.id, origen: 'llave' as const, datos: k as unknown as Record<string, unknown> })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));

    const pagina = filas.slice(0, q.limite);
    const hayMas = filas.length > q.limite;

    const idsDePersonas = [...new Set(pagina.map((f) => (f.origen === 'auditoria' ? (f.datos.actorId as string | null) : (f.datos.userId as string | null))).filter((x): x is string => !!x))];
    const cuentaDe = (f: Fila): string | null => {
      if (f.origen !== 'auditoria') return null;
      const accountId = f.datos.accountId as string | null;
      if (accountId) return accountId;
      return ENTIDADES_DE_CUENTA.includes(f.datos.entity as string) ? ((f.datos.entityId as string | null) ?? null) : null;
    };
    const idsDeCuentas = [...new Set(pagina.map(cuentaDe).filter((x): x is string => !!x))];
    const [personas, cuentas] = await Promise.all([this.tenancy.nombresDePersonas(idsDePersonas), this.tenancy.nombresDe(idsDeCuentas)]);

    const items = pagina.map((f): AnotacionDelEquipo => {
      const at = f.at.toISOString();
      if (f.origen === 'llave') {
        const accion = ACCION_DE_LLAVE[f.datos.action as string] ?? `ia.${String(f.datos.action).toLowerCase()}`;
        const ok = f.datos.ok as boolean | null;
        const detalle = `${f.datos.provider as string} · ${f.datos.slot === 'BACKUP' ? 'respaldo' : 'principal'}${accion === 'ia.llave_probada' && ok !== null ? (ok ? ' · funcionó' : ' · falló') : ''}`;
        return { id: f.clave, at, accion, etiqueta: ETIQUETAS_DE_LLAVES[accion] ?? 'Cambió una llave de IA', persona: personas.find((p) => p.id === f.datos.userId) ?? null, cuenta: null, motivo: null, detalle };
      }
      const accion = f.datos.action as string;
      const diff = (f.datos.diff as Record<string, unknown> | null) ?? null;
      const cuentaId = cuentaDe(f);
      return {
        id: f.clave,
        at,
        accion,
        etiqueta: ETIQUETAS_DEL_EQUIPO[accion] ?? accion,
        persona: personas.find((p) => p.id === f.datos.actorId) ?? null,
        cuenta: cuentaId ? (cuentas.find((c) => c.id === cuentaId) ? { id: cuentaId, name: cuentas.find((c) => c.id === cuentaId)!.name } : { id: cuentaId, name: 'Empresa eliminada' }) : null,
        motivo: texto(diff?.motivo),
        detalle: detalleDe(accion, diff),
      };
    });
    const ultima = pagina[pagina.length - 1];
    return { items, siguiente: hayMas && ultima ? `${ultima.at.toISOString()}|${ultima.id}` : null };
  }
}
